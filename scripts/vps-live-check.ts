// End-to-end check of the RUNNING VPS platform through its PUBLIC HTTPS endpoints (the same way a browser / Telegram would
// call them), plus the test mail sink on the server's loopback. Run ON the VPS (it needs the sink):
//
//   VPS_APP_URL=https://app.<domain> VPS_API_URL=https://api.<domain> SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=...
//   TELEGRAM_BOT_TOKEN=<platform bot token of THIS VPS> MAIL_SINK_URL=http://127.0.0.1:8025 DEMO_SHOP=<seeded demo slug>
//   tsx scripts/vps-live-check.ts
//
// It creates two temporary REAL (non-demo) shops with an owner each, plus test users, orders and Storage objects, and
// deletes them at the end (best effort). The target is validated first (scripts/lib/vps-release.ts: only a public https
// domain of a VPS, never a hosted project). Exit code != 0 on any failure. Secrets are never printed.
import { randomBytes, randomUUID } from 'node:crypto';
import { DARK_PREMIUM_THEME } from '../src/domain/theme.ts';
import { signInitData } from '../supabase/functions/_shared/telegram-init-data.ts';
import { totp } from './lib/totp.ts';
import { assertVpsReleaseTarget } from './lib/vps-release.ts';

const req = (name: string): string => {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`environment variable ${name} is required`);
  return v;
};
const { app: APP, api: API } = assertVpsReleaseTarget({ appUrl: req('VPS_APP_URL'), apiUrl: req('VPS_API_URL') });
const ANON = req('SUPABASE_ANON_KEY');
const SERVICE = req('SUPABASE_SERVICE_ROLE_KEY');
const BOT = req('TELEGRAM_BOT_TOKEN');
const SINK = (process.env.MAIL_SINK_URL ?? 'http://127.0.0.1:8025').replace(/\/$/, '');
const DEMO = process.env.DEMO_SHOP?.trim() || '';
// /auth/v1/admin/* is blocked on the public host on purpose: admin calls of this check go through the server's loopback gateway.
const ADMIN = (process.env.ADMIN_API_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '');

let failures = 0;
const results: string[] = [];
async function step(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    results.push(`OK    ${name}`);
  } catch (err) {
    failures += 1;
    results.push(`FAIL  ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
function expectEq<T>(actual: T, expected: T, what: string): void {
  if (actual !== expected) throw new Error(`${what}: expected ${String(expected)}, got ${String(actual)}`);
}
function expect(cond: unknown, what: string): asserts cond {
  if (!cond) throw new Error(what);
}

type J = Record<string, unknown>;
interface CallInit extends RequestInit {
  key?: string;
  token?: string;
}
async function call(url: string, init: CallInit = {}): Promise<{ status: number; json: J | null; text: string; headers: Headers }> {
  const { key = ANON, token, headers, ...rest } = init;
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000), ...rest, headers: { apikey: key, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers } });
  const text = await res.text();
  let json: J | null = null;
  try {
    json = JSON.parse(text) as J;
  } catch {
    /* not json */
  }
  return { status: res.status, json, text, headers: res.headers };
}
const jsonInit = (body: unknown, extra: CallInit = {}): CallInit => ({ method: 'POST', body: JSON.stringify(body), ...extra, headers: { 'Content-Type': 'application/json', ...(extra.headers ?? {}) } });
const svc = (extra: CallInit = {}): CallInit => ({ key: SERVICE, token: SERVICE, ...extra });
const rows = (r: { json: J | null }): J[] => (Array.isArray(r.json) ? (r.json as unknown as J[]) : []);
const claims = (jwt: string): J => JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString('utf8')) as J;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hex = (n: number) => randomBytes(n).toString('hex');

// ---- mail sink (Mailpit) -------------------------------------------------------------------------------------------
async function mailTo(address: string, subjectPart: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const list = (await call(`${SINK}/api/v1/messages`)).json as { messages?: Array<{ ID: string; Subject: string; To: Array<{ Address: string }> }> } | null;
    const hit = list?.messages?.find((m) => m.To.some((t) => t.Address.toLowerCase() === address.toLowerCase()) && m.Subject.toLowerCase().includes(subjectPart));
    if (hit) {
      const msg = (await call(`${SINK}/api/v1/message/${hit.ID}`)).json as { Text?: string; HTML?: string } | null;
      return `${msg?.Text ?? ''}\n${msg?.HTML ?? ''}`;
    }
    await sleep(500);
  }
  throw new Error(`no "${subjectPart}" mail for ${address} in the sink`);
}
function linkIn(body: string): string {
  const m = /(https:\/\/[^\s"'<>]+\/auth\/v1\/verify\?[^\s"'<>]+)/.exec(body.replaceAll('&amp;', '&'));
  if (!m) throw new Error('no verify link in the mail');
  return m[1]!;
}
/** Follows a mail link without a browser: GoTrue answers with a redirect whose fragment carries the session. */
async function tokensFromLink(link: string): Promise<{ access: string; refresh: string; location: string }> {
  expect(link.startsWith(`${API}/auth/v1/verify`), `mail link must point at the public API (${link.slice(0, 60)})`);
  const res = await call(link);
  const loc = res.headers.get('location') ?? '';
  expect(res.status >= 300 && res.status < 400 && loc.includes('access_token='), `verify did not redirect with a session (HTTP ${res.status}, ${loc.slice(0, 80)})`);
  const frag = new URLSearchParams(loc.slice(loc.indexOf('#') + 1));
  return { access: frag.get('access_token')!, refresh: frag.get('refresh_token')!, location: loc };
}
const login = (email: string, password: string) => call(`${API}/auth/v1/token?grant_type=password`, jsonInit({ email, password }));
const putPassword = (token: string, password: string) => call(`${API}/auth/v1/user`, { method: 'PUT', token, body: JSON.stringify({ password }), headers: { 'Content-Type': 'application/json' } });

// ---- 1. frontend ---------------------------------------------------------------------------------------------------
await step('app shell is served over HTTPS and its JS bundle loads, pointing at this platform only', async () => {
  const html = await call(`${APP}/`);
  expectEq(html.status, 200, 'GET /');
  expect(/<div id="root"/.test(html.text), 'index.html has no #root');
  const js = /src="(\/assets\/[^"]+\.js)"/.exec(html.text)?.[1];
  expect(js, 'no script tag');
  const bundle = await call(`${APP}${js}`);
  expectEq(bundle.status, 200, 'GET bundle');
  expect(bundle.text.includes(API), 'bundle does not point at this platform API');
  const hosted = [...bundle.text.matchAll(/https?:\/\/[a-z0-9-]+\.supabase\.(?:co|in)\b/gi)].map((m) => m[0]);
  expect(hosted.length === 0, `bundle references a hosted Supabase: ${hosted.join(', ')}`);
});
await step('SPA deep links are served (index.html fallback)', async () => {
  for (const p of ['/s/anything/', '/admin', '/admin/set-password']) expectEq((await call(`${APP}${p}`)).status, 200, `GET ${p}`);
});
await step('CORS: functions allow the app origin and refuse a foreign origin', async () => {
  const ok = await call(`${API}/functions/v1/checkout`, { method: 'OPTIONS', headers: { Origin: APP, 'Access-Control-Request-Method': 'POST' } });
  expectEq(ok.headers.get('access-control-allow-origin'), APP, 'allow-origin for the app');
  const foreign = await call(`${API}/functions/v1/checkout`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
  expect(foreign.headers.get('access-control-allow-origin') !== 'https://evil.example', 'a foreign origin was allowed');
});

// ---- 2. Auth: invite, password, refresh, recovery, TOTP MFA, sign-out -------------------------------------------------
const invitee = `invitee-${hex(3)}@mail.test`;
const pw1 = `Pw1-${hex(9)}`;
const pw2 = `Pw2-${hex(9)}`;
let session: { access: string; refresh: string } | null = null;

await step('public sign-up is closed (owners are created by the platform only)', async () => {
  const r = await call(`${API}/auth/v1/signup`, jsonInit({ email: `x-${hex(3)}@mail.test`, password: pw1 }));
  expect(r.status >= 400 && r.status < 500, `signup answered HTTP ${r.status}`);
  expect(/signup/i.test(JSON.stringify(r.json)), `unexpected body ${r.text.slice(0, 120)}`);
});
await step('invitation e-mail arrives; its link opens a session on the app; the invitee sets a password', async () => {
  expectEq((await call(`${API}/auth/v1/invite`, jsonInit({ email: invitee }, svc()))).status, 200, 'invite');
  const t = await tokensFromLink(linkIn(await mailTo(invitee, 'invite')));
  expect(t.location.startsWith(APP), `invite redirects to ${t.location.slice(0, 50)}, not the app`);
  expectEq((await putPassword(t.access, pw1)).status, 200, 'set password');
});
await step('sign-in with the new password; a wrong password is refused', async () => {
  const ok = await login(invitee, pw1);
  expectEq(ok.status, 200, 'login');
  session = { access: String(ok.json!.access_token), refresh: String(ok.json!.refresh_token) };
  expectEq(String(claims(session.access).aal), 'aal1', 'aal');
  expectEq((await login(invitee, `${pw1}x`)).status, 400, 'wrong password');
});
await step('refresh-token rotation issues a new session', async () => {
  const r = await call(`${API}/auth/v1/token?grant_type=refresh_token`, jsonInit({ refresh_token: session!.refresh }));
  expectEq(r.status, 200, 'refresh');
  expect(r.json!.refresh_token !== session!.refresh, 'refresh token was not rotated');
  session = { access: String(r.json!.access_token), refresh: String(r.json!.refresh_token) };
});
await step('password recovery: mail arrives, link opens a session, the new password works and the old one does not', async () => {
  expectEq((await call(`${API}/auth/v1/recover`, jsonInit({ email: invitee }))).status, 200, 'recover');
  const t = await tokensFromLink(linkIn(await mailTo(invitee, 'reset')));
  expectEq((await putPassword(t.access, pw2)).status, 200, 'set new password');
  const ok = await login(invitee, pw2);
  expectEq(ok.status, 200, 'login new');
  expectEq((await login(invitee, pw1)).status, 400, 'login old');
  session = { access: String(ok.json!.access_token), refresh: String(ok.json!.refresh_token) };
});
await step('TOTP MFA: enroll, wrong code refused, right code gives an aal2 session', async () => {
  const enr = await call(`${API}/auth/v1/factors`, jsonInit({ factor_type: 'totp', friendly_name: 'live-check', issuer: 'vpslocalappshablon' }, { token: session!.access }));
  expectEq(enr.status, 200, 'enroll');
  const id = String(enr.json!.id);
  const secret = String((enr.json!.totp as J).secret);
  const ch = await call(`${API}/auth/v1/factors/${id}/challenge`, jsonInit({}, { token: session!.access }));
  expectEq(ch.status, 200, 'challenge');
  const bad = await call(`${API}/auth/v1/factors/${id}/verify`, jsonInit({ challenge_id: ch.json!.id, code: '000000' }, { token: session!.access }));
  expectEq(bad.status, 422, 'wrong TOTP');
  const ch2 = await call(`${API}/auth/v1/factors/${id}/challenge`, jsonInit({}, { token: session!.access }));
  const good = await call(`${API}/auth/v1/factors/${id}/verify`, jsonInit({ challenge_id: ch2.json!.id, code: totp(secret) }, { token: session!.access }));
  expectEq(good.status, 200, 'right TOTP');
  expectEq(String(claims(String(good.json!.access_token)).aal), 'aal2', 'aal after MFA');
  session = { access: String(good.json!.access_token), refresh: String(good.json!.refresh_token) };
});
await step('step-up: with a verified factor a password reset by mail alone cannot change the password (needs aal2)', async () => {
  expectEq((await call(`${API}/auth/v1/recover`, jsonInit({ email: invitee }))).status, 200, 'recover');
  const t = await tokensFromLink(linkIn(await mailTo(invitee, 'reset')));
  const r = await putPassword(t.access, `Pw3-${hex(9)}`);
  expect(r.status >= 400, `password changed with an aal1 recovery session although MFA is enabled (HTTP ${r.status})`);
});
await step('sign-out kills the session: the old access token is refused', async () => {
  expectEq((await call(`${API}/auth/v1/logout`, { method: 'POST', token: session!.access })).status, 204, 'logout');
  const r = await call(`${API}/auth/v1/user`, { token: session!.access });
  expect(r.status === 401 || r.status === 403, `a signed-out token still works (HTTP ${r.status})`);
});

// ---- 3. two temporary REAL shops with an owner each --------------------------------------------------------------------
interface TestShop { id: string; slug: string; variant: string; owner: { id: string; email: string; password: string; token: string } }
const cleanup = { shops: [] as string[], users: [] as string[] };
async function makeShop(tag: string): Promise<TestShop> {
  const slug = `live-${tag}-${hex(3)}`;
  const shop = await call(`${API}/rest/v1/shops`, { ...svc(), method: 'POST', body: JSON.stringify({ slug, name: `Live check ${tag}`, theme_config: DARK_PREMIUM_THEME, currency: 'RUB', mode: 'live', is_demo: false, delivery_enabled: true, pickup_enabled: true }), headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' } });
  expectEq(shop.status, 201, `create shop: ${shop.text.slice(0, 120)}`);
  const id = String(rows(shop)[0]!.id);
  cleanup.shops.push(id);
  const post = async (table: string, body: J) => {
    const r = await call(`${API}/rest/v1/${table}`, { ...svc(), method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' } });
    expectEq(r.status, 201, `insert ${table}: ${r.text.slice(0, 120)}`);
    return rows(r)[0]!;
  };
  const cat = await post('categories', { shop_id: id, name: 'Cat', slug: 'cat' });
  const prod = await post('products', { shop_id: id, category_id: cat.id, name: 'Liquid', base_price_minor: 50000, is_published: true });
  const variant = await post('product_variants', { shop_id: id, product_id: prod.id, flavor: 'Mint', stock_quantity: 50, sort_order: 0 });
  const email = `owner-${tag}-${hex(3)}@mail.test`;
  const password = `Ow-${hex(10)}`;
  const user = await call(`${ADMIN}/auth/v1/admin/users`, jsonInit({ email, password, email_confirm: true }, svc()));
  expectEq(user.status, 200, 'create owner');
  const uid = String(user.json!.id);
  cleanup.users.push(uid);
  await post('shop_memberships', { shop_id: id, user_id: uid, role: 'owner' });
  const sess = await login(email, password);
  expectEq(sess.status, 200, 'owner login');
  return { id, slug, variant: String(variant.id), owner: { id: uid, email, password, token: String(sess.json!.access_token) } };
}
let A!: TestShop;
let B!: TestShop;
await step('two real shops with an owner each are created and the owners sign in', async () => {
  A = await makeShop('a');
  B = await makeShop('b');
});

await step('catalog of a seeded demo shop is readable by anyone (anon)', async () => {
  if (!DEMO) throw new Error('DEMO_SHOP not set');
  const shop = rows(await call(`${API}/rest/v1/shops?slug=eq.${DEMO}&select=id,name,slug`))[0];
  expect(shop, `demo shop ${DEMO} is not visible to anon`);
  const pub = await call(`${API}/rest/v1/products?shop_id=eq.${String(shop.id)}&select=id,name,product_variants(id,stock_status)&limit=5`);
  expectEq(pub.status, 200, 'anon catalog');
  expect(rows(pub).length > 0, 'demo catalog is empty');
});

// ---- 4. checkout / my-orders with Telegram initData ---------------------------------------------------------------------
const buyer1 = 700_000_000 + Math.floor(Math.random() * 1_000_000);
const buyer2 = buyer1 + 1;
const initFor = (id: number, token = BOT) => signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: `Q${id}`, user: JSON.stringify({ id, first_name: 'Live', username: `live${id}` }) }, token);
const fn = (name: string, init: string | null, body: unknown) => call(`${API}/functions/v1/${name}`, jsonInit(body, { headers: { Authorization: `Bearer ${ANON}`, ...(init ? { 'X-Telegram-Init-Data': init } : {}) } }));
const order = (shop: TestShop, key: string) => ({ shopSlug: shop.slug, idempotencyKey: key, currency: 'RUB', items: [{ variantId: shop.variant, quantity: 2 }], fulfillment: { method: 'pickup' }, comment: 'live-check' });
const idem = randomUUID();
let orderId = '';
await step('checkout creates an order (server-side price, stock deducted); a replay returns the same order', async () => {
  const r = await fn('checkout', await initFor(buyer1), order(A, idem));
  expectEq(r.status, 201, `checkout: ${r.text.slice(0, 160)}`);
  const o = r.json!.order as J;
  orderId = String(o.id);
  expectEq(Number(o.total_minor), 100000, 'total (2 x 500.00)');
  const again = await fn('checkout', await initFor(buyer1), order(A, idem));
  expectEq(again.status, 200, 'replay status');
  expectEq(String((again.json!.order as J).id), orderId, 'replay order id');
  const stock = rows(await call(`${API}/rest/v1/product_variants?id=eq.${A.variant}&select=stock_quantity`, svc()))[0]!.stock_quantity;
  expectEq(Number(stock), 48, 'stock after one order of 2 (replay must not deduct again)');
});
await step('checkout refuses: no initData; initData signed with another token', async () => {
  expectEq((await fn('checkout', null, order(A, randomUUID()))).status, 401, 'no initData');
  expectEq((await fn('checkout', await initFor(buyer1, '999999:forged-token-forged-token-forged-token'), order(A, randomUUID()))).status, 401, 'forged initData');
});
await step('my-orders: the buyer sees the order; another buyer does not; fetching it by id is refused; other shop is empty', async () => {
  const mine = await fn('my-orders', await initFor(buyer1), { shopSlug: A.slug });
  expectEq(mine.status, 200, 'my-orders');
  expect((mine.json!.orders as J[]).some((o) => o.id === orderId), 'own order missing');
  expectEq((((await fn('my-orders', await initFor(buyer2), { shopSlug: A.slug })).json!.orders) as J[]).length, 0, 'another buyer sees orders');
  const guess = await fn('my-orders', await initFor(buyer2), { shopSlug: A.slug, orderId });
  expect(((guess.json?.orders as J[] | undefined) ?? []).length === 0, 'order fetched by id by another buyer');
  expectEq((((await fn('my-orders', await initFor(buyer1), { shopSlug: B.slug })).json!.orders) as J[]).length, 0, 'orders of shop A leak into shop B');
});

// ---- 5. owners see and change only their own shop --------------------------------------------------------------------------
await step('RLS: owner A sees the order of shop A; owner B and anon do not', async () => {
  expectEq(rows(await call(`${API}/rest/v1/orders?id=eq.${orderId}&select=id`, { token: A.owner.token })).length, 1, 'owner A orders');
  expectEq(rows(await call(`${API}/rest/v1/orders?id=eq.${orderId}&select=id`, { token: B.owner.token })).length, 0, 'owner B sees A order');
  const anonRead = await call(`${API}/rest/v1/orders?id=eq.${orderId}&select=id`);
  expect(anonRead.status !== 200 || rows(anonRead).length === 0, 'anon reads orders');
});
await step('RLS: owner B cannot modify shop A, its products or its stock; owner A can modify own shop', async () => {
  const hdr = { 'Content-Type': 'application/json', Prefer: 'return=representation' };
  const patch = await call(`${API}/rest/v1/shops?id=eq.${A.id}`, { method: 'PATCH', token: B.owner.token, body: JSON.stringify({ name: 'hijacked' }), headers: hdr });
  expect(patch.status >= 400 || rows(patch).length === 0, `owner B modified shop A (HTTP ${patch.status})`);
  const stock = await call(`${API}/rest/v1/product_variants?id=eq.${A.variant}`, { method: 'PATCH', token: B.owner.token, body: JSON.stringify({ stock_quantity: 999999 }), headers: hdr });
  expect(stock.status >= 400 || rows(stock).length === 0, `owner B changed stock of shop A (HTTP ${stock.status})`);
  const check = rows(await call(`${API}/rest/v1/shops?id=eq.${A.id}&select=name`, svc()))[0]!;
  expect(check.name !== 'hijacked', 'shop A name was changed by owner B');
  const own = await call(`${API}/rest/v1/shops?id=eq.${A.id}`, { method: 'PATCH', token: A.owner.token, body: JSON.stringify({ name: 'Live check A (renamed)' }), headers: hdr });
  expect(own.status < 300 && rows(own).length === 1, `owner A could not modify own shop (HTTP ${own.status}: ${own.text.slice(0, 100)})`);
});

// ---- 6. Storage -----------------------------------------------------------------------------------------------------------
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const objPath = `${A.id}/live-check/${hex(3)}.png`;
const upload = (token: string, p: string) => call(`${API}/storage/v1/object/shop-media/${p}`, { method: 'POST', token, body: PNG, headers: { 'Content-Type': 'image/png' } });
const publicGet = (p: string) => fetch(`${API}/storage/v1/object/public/shop-media/${p}`, { headers: { apikey: ANON } });
await step('Storage: owner A uploads to the own shop path; the public URL serves identical bytes', async () => {
  expectEq((await upload(A.owner.token, objPath)).status, 200, 'upload');
  const pub = await publicGet(objPath);
  expectEq(pub.status, 200, 'public GET');
  expect(Buffer.from(await pub.arrayBuffer()).equals(PNG), 'bytes differ');
});
await step('Storage: owner B can neither upload into shop A path nor delete shop A object; anon cannot upload', async () => {
  const foreign = await upload(B.owner.token, `${A.id}/live-check/intruder.png`);
  expect(foreign.status >= 400, `owner B uploaded into shop A (HTTP ${foreign.status})`);
  await call(`${API}/storage/v1/object/shop-media/${objPath}`, { method: 'DELETE', token: B.owner.token });
  expectEq((await publicGet(objPath)).status, 200, 'object must survive a foreign delete attempt');
  expect((await upload(ANON, `${A.id}/live-check/anon.png`)).status >= 400, 'anon uploaded');
});
await step('Storage: owner A deletes the object; it is gone', async () => {
  expectEq((await call(`${API}/storage/v1/object/shop-media/${objPath}`, { method: 'DELETE', token: A.owner.token })).status, 200, 'delete');
  expect((await publicGet(objPath)).status >= 400, 'object still served');
});

// ---- cleanup (best effort: only what this run created) ---------------------------------------------------------------------
await step('cleanup of the temporary shops and users', async () => {
  for (const id of cleanup.shops) {
    await call(`${API}/rest/v1/orders?shop_id=eq.${id}`, { ...svc(), method: 'DELETE' });
    await call(`${API}/rest/v1/shops?id=eq.${id}`, { ...svc(), method: 'DELETE' });
  }
  for (const uid of cleanup.users) await call(`${ADMIN}/auth/v1/admin/users/${uid}`, { ...svc(), method: 'DELETE' });
  await call(`${ADMIN}/auth/v1/admin/users?per_page=1`, svc());
});

console.log(results.join('\n'));
console.log(failures === 0 ? `\nLIVE CHECK PASSED (${results.length} checks)` : `\nLIVE CHECK FAILED: ${failures} of ${results.length}`);
process.exit(failures === 0 ? 0 : 1);
