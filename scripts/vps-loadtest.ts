// Stepwise load test of the RUNNING VPS platform through its public HTTPS endpoints (Caddy → Envoy → services).
// Run ON the VPS via infra/scripts/loadtest.sh (which also records CPU / memory). Writes TEMPORARY data (one real shop
// with a large stock, orders) and removes it at the end. Target is validated (a VPS domain only, never a hosted project).
//
//   VPS_APP_URL VPS_API_URL SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY TELEGRAM_BOT_TOKEN  (+ optional STEP_SECONDS=15)
//   AUTOCANNON_FROM=/opt/vpslocalappshablon/tools/loadtest   (directory where `npm i autocannon` was run)
import { randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { DARK_PREMIUM_THEME } from '../src/domain/theme.ts';
import { signInitData } from '../supabase/functions/_shared/telegram-init-data.ts';
import { assertVpsReleaseTarget } from './lib/vps-release.ts';

const req = (n: string): string => {
  const v = process.env[n]?.trim();
  if (!v) throw new Error(`environment variable ${n} is required`);
  return v;
};
const { app: APP, api: API } = assertVpsReleaseTarget({ appUrl: req('VPS_APP_URL'), apiUrl: req('VPS_API_URL') });
const ANON = req('SUPABASE_ANON_KEY');
const SERVICE = req('SUPABASE_SERVICE_ROLE_KEY');
const BOT = req('TELEGRAM_BOT_TOKEN');
const STEP = Number(process.env.STEP_SECONDS ?? 15);
const ADMIN = (process.env.ADMIN_API_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '');
const require = createRequire(`${process.env.AUTOCANNON_FROM ?? '/opt/vpslocalappshablon/tools/loadtest'}/`);
const autocannon = require('autocannon') as (opts: Record<string, unknown>) => Promise<{
  requests: { average: number; total: number };
  latency: { p50: number; p97_5: number; p99: number; max: number };
  errors: number;
  timeouts: number;
  non2xx: number;
  '2xx': number;
}>;

type J = Record<string, unknown>;
async function rest(path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}/rest/v1/${path}`, { ...init, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers ?? {}) } });
  const text = await res.text();
  return { status: res.status, json: (text ? JSON.parse(text) : null) as J[] | null };
}

// A real shop with a very large stock: checkout must keep succeeding for the whole test.
const slug = `load-${randomBytes(3).toString('hex')}`;
const shop = await rest('shops', { method: 'POST', body: JSON.stringify({ slug, name: `Load ${slug}`, theme_config: DARK_PREMIUM_THEME, currency: 'RUB', mode: 'live', is_demo: false, delivery_enabled: true, pickup_enabled: true }) });
if (shop.status !== 201) throw new Error(`cannot create the load-test shop (HTTP ${shop.status})`);
const shopId = String(shop.json![0]!.id);
const cat = (await rest('categories', { method: 'POST', body: JSON.stringify({ shop_id: shopId, name: 'Cat', slug: 'cat' }) })).json![0]!;
const prod = (await rest('products', { method: 'POST', body: JSON.stringify({ shop_id: shopId, category_id: cat.id, name: 'Liquid', base_price_minor: 50000, is_published: true }) })).json![0]!;
const variant = (await rest('product_variants', { method: 'POST', body: JSON.stringify({ shop_id: shopId, product_id: prod.id, flavor: 'Mint', stock_quantity: 5_000_000, sort_order: 0 }) })).json![0]!;

const buyer = 710_000_000 + Math.floor(Math.random() * 1_000_000);
const initData = await signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: `Q${buyer}`, user: JSON.stringify({ id: buyer, first_name: 'Load', username: `load${buyer}` }) }, BOT);
const fnHeaders = { 'Content-Type': 'application/json', apikey: ANON, Authorization: `Bearer ${ANON}`, 'X-Telegram-Init-Data': initData };

// Fresh signed identities for the checkout steps (initData expires quickly, so they are signed right before each step).
let buyerPool: string[] = [];
let buyerCursor = 0;
let poolBase = 730_000_000 + Math.floor(Math.random() * 100_000_000);
async function prepareBuyerPool(): Promise<void> {
  const authDate = String(Math.floor(Date.now() / 1000));
  const start = poolBase;
  poolBase += 20_000;
  buyerCursor = 0;
  buyerPool = await Promise.all(
    Array.from({ length: 20_000 }, (_, i) => {
      const id = start + i;
      return signInitData({ auth_date: authDate, query_id: `L${id}`, user: JSON.stringify({ id, first_name: 'Load', username: `load${id}` }) }, BOT);
    }),
  );
}

interface Scenario {
  name: string;
  levels: number[];
  opts: (c: number) => Record<string, unknown>;
  prepare?: () => Promise<void>;
}
const scenarios: Scenario[] = [
  { name: 'static: app shell (Caddy)', levels: [20, 100, 300], opts: () => ({ url: `${APP}/` }) },
  {
    name: 'API read: storefront catalog (Caddy → Envoy → PostgREST → PostgreSQL)',
    levels: [10, 50, 150],
    opts: () => ({ url: `${API}/rest/v1/products?shop_id=eq.${shopId}&select=id,name,base_price_minor,product_variants(id,stock_status)&limit=20`, headers: { apikey: ANON } }),
  },
  {
    name: 'Edge Function: my-orders (initData check + RPC)',
    levels: [5, 20, 50],
    opts: () => ({ url: `${API}/functions/v1/my-orders`, method: 'POST', headers: fnHeaders, body: JSON.stringify({ shopSlug: slug }) }),
  },
  {
    name: 'Edge Function: checkout (creates an order, deducts stock)',
    levels: [2, 5, 10, 20],
    prepare: prepareBuyerPool,
    opts: () => ({
      url: `${API}/functions/v1/checkout`,
      method: 'POST',
      headers: fnHeaders,
      requests: [
        {
          method: 'POST',
          setupRequest: (r: { body?: string; headers?: Record<string, string> }) => {
            // Every request is a DIFFERENT buyer: the per-buyer limits in SQL (rate_limited, too_many_open_orders) are a
            // security feature and would otherwise answer 429 to one synthetic buyer, i.e. measure the limiter, not checkout.
            r.headers = { ...fnHeaders, 'X-Telegram-Init-Data': buyerPool[buyerCursor++ % buyerPool.length]! };
            r.body = JSON.stringify({ shopSlug: slug, idempotencyKey: randomUUID(), currency: 'RUB', items: [{ variantId: variant.id, quantity: 1 }], fulfillment: { method: 'pickup' }, comment: 'load' });
            return r;
          },
        },
      ],
    }),
  },
];

console.log(`| scenario | connections | req/s (avg) | latency p50 ms | p97.5 ms | p99 ms | max ms | 2xx | non-2xx | errors+timeouts |`);
console.log(`|---|---|---|---|---|---|---|---|---|---|`);
for (const s of scenarios) {
  for (const c of s.levels) {
    await s.prepare?.();
    const r = await autocannon({ connections: c, duration: STEP, timeout: 30, ...s.opts(c) });
    console.log(`| ${s.name} | ${c} | ${r.requests.average.toFixed(0)} | ${r.latency.p50} | ${r.latency.p97_5} | ${r.latency.p99} | ${r.latency.max} | ${r['2xx']} | ${r.non2xx} | ${r.errors + r.timeouts} |`);
    await new Promise((res) => setTimeout(res, 3000));
  }
}

const orders = await fetch(`${API}/rest/v1/orders?shop_id=eq.${shopId}&select=id`, {
  method: 'HEAD',
  headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, Prefer: 'count=exact' },
});
console.log(`\norders created during the test (Content-Range): ${orders.headers.get('content-range') ?? 'unknown'}`);
// cleanup of the temporary shop and its data
await rest(`orders?shop_id=eq.${shopId}`, { method: 'DELETE' });
await rest(`shops?id=eq.${shopId}`, { method: 'DELETE' });
void ADMIN;
console.log('temporary load-test shop removed');
