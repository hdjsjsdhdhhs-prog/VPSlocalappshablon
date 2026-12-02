// Personal marks of platform admins on shops (20261202090000, agent-bridge goal 3). LOCAL ONLY.
// The mark lives in private.platform_shop_marks and is reachable only through the service-role functions
// platform_set_shop_mark / platform_list_shops, which require a platform admin in an aal2 session. Covered here:
// set / change / clear and the one-mark-per-shop rule, the exact keys of platform_list_shops, PRIVACY (shop owner,
// manager, anonymous key, a signed-in user without platform_admins, a platform admin without aal2 — on REST and on
// RPC), bad input, deletion of a shop (DEMO and live) with a mark, and that a mark changes nothing about the shop.
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  admin,
  anon,
  callAdminFunction,
  createMember,
  createOwner,
  createPlatformAdmin,
  createTestShop,
  env,
  serviceAs,
  track,
  verifyTotp,
  type Db,
  type PlatformAdmin,
  type TestShop,
} from '../helpers';
import { cleanupSecurity, psqlAsync } from './sec-helpers';

const MARKS = ['interested', 'declined', 'ready_to_ship'] as const;
const run = randomBytes(3).toString('hex');

type RpcResult = { data: unknown; error: { message: string } | null };
const rpc = (db: Db, fn: string, args: Record<string, unknown>) => db.rpc(fn as never, args as never) as unknown as Promise<RpcResult>;
const setMark = (db: Db, actor: string | null, shopId: string | null, mark: string | null) =>
  rpc(db, 'platform_set_shop_mark', { p_actor: actor, p_shop_id: shopId, p_mark: mark });
const listShops = (db: Db, actor: string) => rpc(db, 'platform_list_shops', { p_actor: actor });

async function sql(q: string): Promise<string> {
  const r = await psqlAsync(q);
  if (r.code !== 0) throw new Error(`psql failed: ${r.err}`);
  return r.out;
}
/** The stored mark of a shop ('' when there is no row) and the number of rows for it. */
const stored = (shopId: string) => sql(`select coalesce(max(mark), '') from private.platform_shop_marks where shop_id = '${shopId}';`);
const rows = async (shopId: string) => Number(await sql(`select count(*) from private.platform_shop_marks where shop_id = '${shopId}';`));
const setBy = (shopId: string) => sql(`select coalesce(max(set_by::text), '') from private.platform_shop_marks where shop_id = '${shopId}';`);

interface ListedShop {
  id: string;
  mark: string | null;
  [key: string]: unknown;
}
async function listedFor(pa: PlatformAdmin): Promise<ListedShop[]> {
  const res = await listShops(pa.svc, pa.userId);
  expect(res.error).toBeNull();
  return res.data as ListedShop[];
}
const markOf = async (pa: PlatformAdmin, shopId: string) => (await listedFor(pa)).find((s) => s.id === shopId)?.mark;

const mine = new Set<string>(); // shops of this file, to compare the order of the list for them only
async function newShop(opts: Parameters<typeof createTestShop>[0] = {}): Promise<TestShop> {
  const shop = await createTestShop(opts);
  mine.add(shop.id);
  return shop;
}

async function plainUser(): Promise<{ client: Db; userId: string }> {
  const email = `plain-${run}-${randomBytes(2).toString('hex')}@it.local`;
  const password = randomBytes(12).toString('base64url');
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  track('user', data.user.id);
  const client = anon();
  const { error: se } = await client.auth.signInWithPassword({ email, password });
  if (se) throw se;
  return { client, userId: data.user.id };
}

let pa: PlatformAdmin; // aal2 platform admin
let pa2: PlatformAdmin; // a second aal2 platform admin: the mark is shared
let paAal1: PlatformAdmin; // platform admin with a password-only session

beforeAll(async () => {
  pa = await createPlatformAdmin();
  pa2 = await createPlatformAdmin();
  paAal1 = await createPlatformAdmin({ mfa: false });
});
afterAll(cleanupSecurity);

describe('set, change and clear', () => {
  let A: TestShop;
  beforeAll(async () => {
    A = await newShop();
  });

  it('every one of the three values can be set; the answer and the list show it', async () => {
    expect(await markOf(pa, A.id)).toBeNull();
    for (const mark of MARKS) {
      const res = await setMark(pa.svc, pa.userId, A.id, mark);
      expect(res.error).toBeNull();
      expect(res.data).toEqual({ shop_id: A.id, mark });
      expect(await markOf(pa, A.id)).toBe(mark);
      expect(await stored(A.id)).toBe(mark);
    }
  });

  it('setting the same value again is harmless; there is one mark per shop (a second write updates, never adds)', async () => {
    for (let i = 0; i < 3; i++) expect((await setMark(pa.svc, pa.userId, A.id, 'interested')).error).toBeNull();
    expect(await rows(A.id)).toBe(1);
    expect((await setMark(pa.svc, pa.userId, A.id, 'declined')).error).toBeNull();
    expect(await rows(A.id)).toBe(1);
    expect(await stored(A.id)).toBe('declined');
  });

  it('the mark is shared by all platform admins: the second admin sees it, changes it, and is recorded as the author', async () => {
    expect((await setMark(pa.svc, pa.userId, A.id, 'interested')).error).toBeNull();
    expect(await setBy(A.id)).toBe(pa.userId);
    expect(await markOf(pa2, A.id)).toBe('interested');
    expect((await setMark(pa2.svc, pa2.userId, A.id, 'ready_to_ship')).error).toBeNull();
    expect(await setBy(A.id)).toBe(pa2.userId);
    expect(await markOf(pa, A.id)).toBe('ready_to_ship');
    expect(await rows(A.id)).toBe(1);
  });

  it('null clears the mark (the row is deleted), also when there is none; "no mark" is never stored', async () => {
    const cleared = await setMark(pa.svc, pa.userId, A.id, null);
    expect(cleared.error).toBeNull();
    expect(cleared.data).toEqual({ shop_id: A.id, mark: null });
    expect(await rows(A.id)).toBe(0);
    expect(await markOf(pa, A.id)).toBeNull();
    expect((await setMark(pa.svc, pa.userId, A.id, null)).error).toBeNull();
    expect(await rows(A.id)).toBe(0);
    // And it can be set again afterwards.
    expect((await setMark(pa.svc, pa.userId, A.id, 'declined')).error).toBeNull();
    expect(await markOf(pa, A.id)).toBe('declined');
    await setMark(pa.svc, pa.userId, A.id, null);
  });

  it("a mark on one shop does not touch another shop's mark", async () => {
    const B = await newShop();
    expect((await setMark(pa.svc, pa.userId, A.id, 'interested')).error).toBeNull();
    expect((await setMark(pa.svc, pa.userId, B.id, 'declined')).error).toBeNull();
    expect(await markOf(pa, A.id)).toBe('interested');
    expect(await markOf(pa, B.id)).toBe('declined');
    await setMark(pa.svc, pa.userId, B.id, null);
    expect(await markOf(pa, A.id)).toBe('interested');
    await setMark(pa.svc, pa.userId, A.id, null);
  });
});

describe('platform_list_shops: every former key is kept, `mark` is added', () => {
  /** The keys of 20261102090200 (the previous definition) — a missing one means the replacement lost a field. */
  const FORMER_KEYS = [
    'id', 'slug', 'name', 'mode', 'status', 'is_demo', 'logo_path', 'delivery_enabled', 'pickup_enabled', 'created_at', 'published_at',
    'last_transfer_at', 'last_handover_at', 'members', 'notifications', 'pending_handover', 'deletion',
  ];
  let L: TestShop;
  let M: TestShop;
  beforeAll(async () => {
    L = await newShop();
    M = await newShop({ isDemo: true });
    await createOwner(L.id);
  });

  it('a shop without a mark: exactly the former keys plus `mark: null`', async () => {
    const shop = (await listedFor(pa)).find((s) => s.id === L.id)!;
    expect(Object.keys(shop).sort()).toEqual([...FORMER_KEYS, 'mark'].sort());
    expect(shop.mark).toBeNull();
    expect((shop.members as unknown[]).length).toBe(1);
  });

  it('setting a mark changes `mark` and nothing else in the entry; the order of the list is the same', async () => {
    const before = await listedFor(pa);
    const entry = before.find((s) => s.id === L.id)!;
    expect((await setMark(pa.svc, pa.userId, L.id, 'ready_to_ship')).error).toBeNull();
    const after = await listedFor(pa);
    const changed = after.find((s) => s.id === L.id)!;
    expect(changed.mark).toBe('ready_to_ship');
    expect({ ...changed, mark: null }).toEqual(entry);
    const order = (list: ListedShop[]) => list.filter((s) => mine.has(s.id)).map((s) => s.id);
    expect(order(after)).toEqual(order(before));
    await setMark(pa.svc, pa.userId, L.id, null);
  });

  it('a DEMO shop is listed with its mark as well', async () => {
    expect((await setMark(pa.svc, pa.userId, M.id, 'interested')).error).toBeNull();
    expect(await markOf(pa, M.id)).toBe('interested');
    await setMark(pa.svc, pa.userId, M.id, null);
  });

  it('the platform-admin Edge Function returns it through the `list` action', async () => {
    expect((await setMark(pa.svc, pa.userId, L.id, 'declined')).error).toBeNull();
    const res = await callAdminFunction('platform-admin', pa.client, { action: 'list' });
    expect(res.status, res.text).toBe(200);
    const shops = res.body!.shops as ListedShop[];
    expect(shops.find((s) => s.id === L.id)?.mark).toBe('declined');
    expect(shops.find((s) => s.id === M.id)?.mark).toBeNull();
    await setMark(pa.svc, pa.userId, L.id, null);
  });
});

describe('privacy: nobody but a platform admin in an aal2 session can read or write a mark', () => {
  let S: TestShop; // the shop whose mark everybody below tries to read
  let owner: Awaited<ReturnType<typeof createOwner>>;
  let manager: Awaited<ReturnType<typeof createMember>>;
  let plain: Awaited<ReturnType<typeof plainUser>>;
  let clients: Array<[string, Db]>;
  const SECRET_MARK = 'declined';
  const MARK_WORDS = /interested|declined|ready_to_ship/;

  beforeAll(async () => {
    S = await newShop();
    owner = await createOwner(S.id);
    manager = await createMember(S.id, 'manager');
    plain = await plainUser();
    expect((await setMark(pa.svc, pa.userId, S.id, SECRET_MARK)).error).toBeNull();
    clients = [
      ['shop owner', owner.client],
      ['shop manager', manager.client],
      ['anonymous key', anon()],
      ['signed-in user without platform_admins', plain.client],
      ['platform admin, password-only session (aal1)', paAal1.client],
      ['platform admin, aal2 session (through the API, not the function)', pa.client],
    ];
  });
  afterAll(async () => {
    await setMark(pa.svc, pa.userId, S.id, null);
  });

  const unchanged = async () => {
    expect(await stored(S.id)).toBe(SECRET_MARK);
    expect(await rows(S.id)).toBe(1);
  };

  async function rest(client: Db, method: string, path: string, headers: Record<string, string> = {}, body?: unknown) {
    const token = (await client.auth.getSession()).data.session?.access_token ?? env.anonKey;
    const res = await fetch(`${env.url}/rest/v1/${path}`, {
      method,
      headers: { apikey: env.anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, text: await res.text() };
  }

  it('REST read: the table is not exposed, in the default schema or in `private`; never any data', async () => {
    for (const [who, client] of clients) {
      for (const headers of [{}, { 'Accept-Profile': 'private' }] as Array<Record<string, string>>) {
        const res = await rest(client, 'GET', 'platform_shop_marks?select=*', headers);
        const label = `${who} ${JSON.stringify(headers)}`;
        expect(res.status >= 400 || res.text === '[]', `${label}: ${res.status} ${res.text}`).toBe(true);
        expect(res.text, label).not.toMatch(MARK_WORDS);
        expect(res.text, label).not.toContain(S.id);
      }
      // The same through supabase-js (schema switch to `private`).
      const viaClient = await client.schema('private' as never).from('platform_shop_marks' as never).select('*');
      expect(viaClient.error, who).not.toBeNull();
      expect(JSON.stringify(viaClient.data ?? null), who).not.toMatch(MARK_WORDS);
    }
    await unchanged();
  });

  it('REST write (insert / update / delete / upsert): refused for everyone, nothing changes', async () => {
    const T = await newShop();
    for (const [who, client] of clients) {
      for (const headers of [{}, { 'Content-Profile': 'private' }] as Array<Record<string, string>>) {
        const label = `${who} ${JSON.stringify(headers)}`;
        const calls = [
          rest(client, 'POST', 'platform_shop_marks', headers, { shop_id: T.id, mark: 'interested' }),
          rest(client, 'POST', 'platform_shop_marks', { ...headers, Prefer: 'resolution=merge-duplicates' }, { shop_id: S.id, mark: 'interested' }),
          rest(client, 'PATCH', `platform_shop_marks?shop_id=eq.${S.id}`, headers, { mark: 'interested' }),
          rest(client, 'DELETE', `platform_shop_marks?shop_id=eq.${S.id}`, headers),
        ];
        for (const [i, res] of (await Promise.all(calls)).entries()) expect(res.status, `${label} #${i}: ${res.text}`).toBeGreaterThanOrEqual(400);
      }
    }
    expect(await rows(T.id)).toBe(0);
    await unchanged();
  });

  it('RPC: platform_set_shop_mark and platform_list_shops are not callable by the API roles (permission denied)', async () => {
    for (const [who, client] of clients) {
      const set = await setMark(client, pa.userId, S.id, 'interested');
      expect(set.error?.message, who).toMatch(/permission denied/i);
      expect(set.data ?? null, who).toBeNull();
      const list = await listShops(client, pa.userId);
      expect(list.error?.message, who).toMatch(/permission denied/i);
      expect(JSON.stringify(list.data ?? null), who).not.toMatch(MARK_WORDS);
    }
    await unchanged();
  });

  it('service role with the actor of a non-admin: forbidden (set and list); the mark stays', async () => {
    const strangers: Array<[string, string | null]> = [
      ['shop owner', owner.userId],
      ['shop manager', manager.userId],
      ['user without platform_admins', plain.userId],
      ['unknown id', randomUUID()],
      ['no actor', null],
    ];
    for (const [who, actor] of strangers) {
      expect((await setMark(admin, actor, S.id, 'ready_to_ship')).error?.message, who).toBe('forbidden');
      expect((await setMark(admin, actor, S.id, null)).error?.message, who).toBe('forbidden');
      const list = await rpc(admin, 'platform_list_shops', { p_actor: actor });
      expect(list.error?.message, who).toBe('forbidden');
      expect(JSON.stringify(list.data ?? null), who).not.toMatch(MARK_WORDS);
      // A forwarded aal2 session of an admin does not help another actor.
      expect((await setMark(pa.svc, actor, S.id, 'ready_to_ship')).error?.message, `${who} with an admin's session`).toBe('forbidden');
    }
    await unchanged();
  });

  it('a platform admin without an aal2 session: mfa_required (no session, own aal1 session, another admin\'s session)', async () => {
    for (const db of [admin, serviceAs(paAal1.sessionId), pa.svc]) {
      expect((await setMark(db, paAal1.userId, S.id, 'interested')).error?.message).toBe('mfa_required');
      expect((await setMark(db, paAal1.userId, S.id, null)).error?.message).toBe('mfa_required');
      expect((await rpc(db, 'platform_list_shops', { p_actor: paAal1.userId })).error?.message).toBe('mfa_required');
    }
    await unchanged();
  });

  it('nothing a shop member can read carries the mark: shops has no `mark`, no public table or view has such a column', async () => {
    for (const [who, client] of clients.slice(0, 4)) {
      const { data, error } = await client.from('shops').select('*').eq('id', S.id);
      expect(error, who).toBeNull();
      for (const row of data ?? []) expect(Object.keys(row), who).not.toContain('mark');
      expect(JSON.stringify(data ?? []), who).not.toMatch(MARK_WORDS);
    }
    expect(await sql(`select count(*) from information_schema.columns where table_schema = 'public' and column_name in ('mark', 'marks', 'platform_mark');`)).toBe('0');
    expect(await sql(`select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname ilike '%mark%';`)).toBe('0');
  });

  it('the table itself: RLS on with no policy, no privilege for anon / authenticated, cascading key to shops', async () => {
    expect(await sql(`select relrowsecurity from pg_class where oid = 'private.platform_shop_marks'::regclass;`)).toBe('t');
    expect(await sql(`select count(*) from pg_policies where schemaname = 'private' and tablename = 'platform_shop_marks';`)).toBe('0');
    const priv = (role: string) =>
      sql(`select has_table_privilege('${role}', 'private.platform_shop_marks', 'select,insert,update,delete,truncate,references,trigger');`);
    expect(await priv('anon')).toBe('f');
    expect(await priv('authenticated')).toBe('f');
    expect(await sql(`select confdeltype from pg_constraint where conrelid = 'private.platform_shop_marks'::regclass and contype = 'f' and confrelid = 'public.shops'::regclass;`)).toBe('c');
    expect(await sql(`select count(*) from pg_attribute where attrelid = 'public.shops'::regclass and attname ilike '%mark%' and not attisdropped;`)).toBe('0');
  });
});

describe('bad input', () => {
  let A: TestShop;
  beforeAll(async () => {
    A = await newShop();
    expect((await setMark(pa.svc, pa.userId, A.id, 'interested')).error).toBeNull();
  });
  afterAll(async () => {
    await setMark(pa.svc, pa.userId, A.id, null);
  });

  it.each(['foo', '', 'INTERESTED', ' interested', 'interested ', 'ready-to-ship', 'null'])('value %j is refused (invalid_mark) and nothing changes', async (value) => {
    expect((await setMark(pa.svc, pa.userId, A.id, value)).error?.message).toBe('invalid_mark');
    expect(await stored(A.id)).toBe('interested');
    expect(await rows(A.id)).toBe(1);
  });

  it('a shop that does not exist (or no shop) is refused (shop_not_found), also when clearing', async () => {
    const ghost = randomUUID();
    for (const mark of [...MARKS, null]) expect((await setMark(pa.svc, pa.userId, ghost, mark)).error?.message).toBe('shop_not_found');
    expect((await setMark(pa.svc, pa.userId, null, 'interested')).error?.message).toBe('shop_not_found');
    expect(await rows(ghost)).toBe(0);
  });

  it('the table itself refuses garbage even for the database owner (check, not null, foreign key)', async () => {
    for (const mark of ["'foo'", "''", "'INTERESTED'"]) {
      const r = await psqlAsync(`insert into private.platform_shop_marks (shop_id, mark) values ('${A.id}', ${mark}) on conflict (shop_id) do update set mark = excluded.mark;`);
      expect(r.code, mark).not.toBe(0);
      expect(r.err, mark).toMatch(/check constraint/i);
    }
    const nul = await psqlAsync(`insert into private.platform_shop_marks (shop_id, mark) values ('${A.id}', null) on conflict (shop_id) do update set mark = excluded.mark;`);
    expect(nul.code).not.toBe(0);
    expect(nul.err).toMatch(/null value|not-null/i);
    const fk = await psqlAsync(`insert into private.platform_shop_marks (shop_id, mark) values ('${randomUUID()}', 'interested');`);
    expect(fk.code).not.toBe(0);
    expect(fk.err).toMatch(/foreign key/i);
    expect(await stored(A.id)).toBe('interested');
  });
});

describe('deleting a shop removes its mark, and the deletion still goes through', () => {
  it('DEMO shop (demo-delete)', async () => {
    const D = await newShop({ isDemo: true });
    expect((await setMark(pa.svc, pa.userId, D.id, 'ready_to_ship')).error).toBeNull();
    expect(await rows(D.id)).toBe(1);
    const res = await callAdminFunction('platform-admin', pa.client, { action: 'demo-delete', shopId: D.id, confirmSlug: D.slug });
    expect(res.status, res.text).toBe(200);
    expect((await admin.from('shops').select('id').eq('id', D.id)).data).toEqual([]);
    expect(await rows(D.id)).toBe(0);
    expect((await listedFor(pa)).find((s) => s.id === D.id)).toBeUndefined();
  });

  it('live shop (shop-delete with the step-up code)', async () => {
    const L = await newShop();
    await createOwner(L.id);
    expect((await setMark(pa.svc, pa.userId, L.id, 'declined')).error).toBeNull();
    const challenged = await callAdminFunction('platform-admin', pa.client, { action: 'shop-delete-challenge', shopId: L.id });
    expect(challenged.status, challenged.text).toBe(200);
    await verifyTotp(pa.client, pa.factorId!, pa.totpSecret!);
    const res = await callAdminFunction('platform-admin', pa.client, { action: 'shop-delete', shopId: L.id, confirmSlug: L.slug });
    expect(res.status, res.text).toBe(200);
    expect((await admin.from('shops').select('id').eq('id', L.id)).data).toEqual([]);
    expect(await rows(L.id)).toBe(0);
  });

  it('the shop row removed directly (cascade) leaves no mark; other shops keep theirs', async () => {
    const gone = await newShop();
    const kept = await newShop();
    for (const s of [gone, kept]) expect((await setMark(pa.svc, pa.userId, s.id, 'interested')).error).toBeNull();
    const { error } = await admin.from('shops').delete().eq('id', gone.id);
    expect(error).toBeNull();
    expect(await rows(gone.id)).toBe(0);
    expect(await rows(kept.id)).toBe(1);
    await setMark(pa.svc, pa.userId, kept.id, null);
  });
});

describe('a mark does not affect the shop', () => {
  it('shop row, members, catalogue and the public storefront are identical before, with each mark, and after clearing', async () => {
    const S = await newShop({ variants: [{ flavor: 'Mint', stock: 7 }] });
    const owner = await createOwner(S.id);
    await createMember(S.id, 'manager');
    const reader = anon();
    const snapshot = async () => {
      const { data: shop } = await admin.from('shops').select('*').eq('id', S.id).single();
      const { data: members } = await admin.from('shop_memberships').select('user_id, role').eq('shop_id', S.id).order('user_id');
      const { data: variants } = await admin.from('product_variants').select('id, stock_quantity').eq('shop_id', S.id).order('id');
      const { data: ownerView } = await owner.client.from('shops').select('*').eq('id', S.id);
      const { data: storefront } = await reader.from('shops').select('id, slug, name, mode, status, theme_config, currency').eq('slug', S.slug);
      const { data: catalogue } = await reader.from('products').select('id, name, base_price_minor').eq('shop_id', S.id);
      const listedWithoutMark = { ...(await listedFor(pa)).find((s) => s.id === S.id)!, mark: null };
      return { shop, members, variants, ownerView, storefront, catalogue, listedWithoutMark };
    };
    const before = await snapshot();
    expect(before.storefront).toHaveLength(1);
    expect(before.catalogue).toHaveLength(1);
    for (const mark of MARKS) {
      expect((await setMark(pa.svc, pa.userId, S.id, mark)).error).toBeNull();
      expect(await snapshot(), mark).toEqual(before);
    }
    expect((await setMark(pa.svc, pa.userId, S.id, null)).error).toBeNull();
    expect(await snapshot()).toEqual(before);
  });
});
