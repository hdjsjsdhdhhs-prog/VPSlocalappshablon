/// <reference types="vite/client" />
// (vite/client: the storefront modules imported below read import.meta.env at type level.)
//
// The cart fitted to a warehouse (task 0053), against the REAL PostgREST of the local / CI stack. `fetchWarehouseStatuses` is what
// CartWarehouseSync asks when the buyer moves a non-empty cart to another warehouse: the stock STATUS of the cart's variants there.
// Only PostgreSQL + PostgREST can prove that the `in.(…)` filter, the grant (no quantity) and the policy (active warehouse, published
// product, active variant) answer what the client assumes: a row that is not in the answer means «нет в наличии».
//
// Like storefront-warehouse-catalog.test.ts, the test calls the REAL function of the storefront data layer — the one the browser
// uses — with its Supabase client swapped for a session-less anon client. LOCAL / CI STACK ONLY (helpers refuse others).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Db } from './helpers';

const client: { current: Db | null } = { current: null };

vi.mock('@/lib/supabase', () => ({
  get supabase() {
    if (!client.current) throw new Error('storefront client not set by the test');
    return client.current;
  },
  publicImageUrl: (path: string | null | undefined) => path ?? null,
  functionsUrl: (name: string) => `/functions/v1/${name}`,
}));

const { admin, anon, cleanup, createOwner, createTestShop, env } = await import('./helpers');
const { fetchWarehouseStatuses } = await import('@/features/storefront/warehouses/api');

type Rpc = { data: unknown; error: { message: string } | null };
const call = (db: Db, fn: string, args: Record<string, unknown>) => db.rpc(fn as never, args as never) as unknown as Promise<Rpc>;
const ok = (r: Rpc) => {
  expect(r.error?.message ?? null).toBeNull();
  return r.data as Record<string, unknown>;
};
const asAnon = () => {
  client.current = anon();
  return client.current;
};

let shopId: string;
let wh1: string;
let wh2: string;
let wh3Disabled: string;
let otherShopWarehouse: string;
/** A: v1 — wh1: 5, wh2: 1; v2 — wh1: 1, wh2: explicit 0; v3 — no row anywhere. */
let a: { v1: string; v2: string; v3: string };
/** U: a variant of an UNPUBLISHED product with stock at wh1. I: an INACTIVE variant of a published product with stock at wh1. */
let unpublishedVariant: string;
let inactiveVariant: string;
/** A variant with stock only at the disabled warehouse. */
let onlyAtDisabled: string;
let foreignVariant: string;
let bulk: string[] = [];
let categoryIdCache: string | null = null;

async function categoryId(): Promise<string> {
  if (categoryIdCache) return categoryIdCache;
  const { data, error } = await admin.from('categories').select('id').eq('shop_id', shopId).limit(1).single();
  if (error) throw error;
  categoryIdCache = data.id;
  return data.id;
}

async function product(name: string, published: boolean, variants: Array<{ flavor: string; active?: boolean }>) {
  const { data: p, error } = await admin
    .from('products')
    .insert({ shop_id: shopId, category_id: await categoryId(), name, base_price_minor: 1000, is_published: published })
    .select('id')
    .single();
  if (error) throw error;
  const { data: vs, error: ve } = await admin
    .from('product_variants')
    .insert(variants.map((v, i) => ({ shop_id: shopId, product_id: p.id, flavor: v.flavor, stock_quantity: 0, is_active: v.active ?? true, sort_order: i })))
    .select('id, flavor');
  if (ve) throw ve;
  return Object.fromEntries(vs.map((v) => [v.flavor!, v.id])) as Record<string, string>;
}

beforeAll(async () => {
  if (!env.isLocal) throw new Error(`storefront cart warehouse tests run only against local Supabase, got ${env.url}`);

  const base = await createTestShop({ variants: [{ flavor: 'A1', stock: 0 }, { flavor: 'A2', stock: 0 }] });
  shopId = base.id;
  const owner = (await createOwner(shopId)).client;
  ok(await call(owner, 'admin_set_multi_warehouse', { p_shop_id: shopId, p_enabled: true }));
  const upsert = (name: string) => call(owner, 'admin_upsert_warehouse', { p_shop_id: shopId, p_warehouse_id: null, p_name: name, p_address: null, p_description: null });
  ok(await upsert('Cart wh 2'));
  ok(await upsert('Cart wh 3'));
  const { data: whs, error } = await admin.from('shop_warehouses').select('id').eq('shop_id', shopId).order('sort_order').order('id');
  if (error) throw error;
  [wh1, wh2, wh3Disabled] = whs.map((w) => w.id) as [string, string, string];
  const setStock = (variantId: string, quantities: Record<string, number>) => call(owner, 'admin_set_variant_warehouse_stock', { p_variant_id: variantId, p_quantities: quantities });

  const [a1, a2] = base.variants.map((v) => v.id) as [string, string];
  const extra = await product('A-extra', true, [{ flavor: 'A3' }]);
  a = { v1: a1, v2: a2, v3: extra.A3! };
  ok(await setStock(a.v1, { [wh1]: 5, [wh2]: 1 }));
  ok(await setStock(a.v2, { [wh1]: 1, [wh2]: 0 }));

  unpublishedVariant = (await product('U', false, [{ flavor: 'U1' }])).U1!;
  ok(await setStock(unpublishedVariant, { [wh1]: 4 }));
  inactiveVariant = (await product('I', true, [{ flavor: 'I1', active: false }])).I1!;
  ok(await setStock(inactiveVariant, { [wh1]: 5 }));
  onlyAtDisabled = (await product('D', true, [{ flavor: 'D1' }])).D1!;
  ok(await setStock(onlyAtDisabled, { [wh3Disabled]: 7 }));

  // 60 more variants of one product, all in stock at wh1: the longest cart-sized `in.(…)` the client may send.
  const flavors = Array.from({ length: 60 }, (_, i) => ({ flavor: `B${String(i).padStart(2, '0')}` }));
  bulk = Object.values(await product('Bulk', true, flavors));
  for (const id of bulk) ok(await setStock(id, { [wh1]: 3 }));

  ok(await call(owner, 'admin_set_warehouse_active', { p_warehouse_id: wh3Disabled, p_active: false }));

  // Another shop: its warehouse is «a foreign warehouse» for the first one, its variant is a foreign variant.
  const other = await createTestShop({ variants: [{ flavor: 'X', stock: 4 }] });
  const otherOwner = (await createOwner(other.id)).client;
  ok(await call(otherOwner, 'admin_set_multi_warehouse', { p_shop_id: other.id, p_enabled: true }));
  const { data: ow, error: oe } = await admin.from('shop_warehouses').select('id').eq('shop_id', other.id).single();
  if (oe) throw oe;
  otherShopWarehouse = ow.id;
  foreignVariant = other.variants[0]!.id;
  ok(await call(otherOwner, 'admin_set_variant_warehouse_stock', { p_variant_id: foreignVariant, p_quantities: { [otherShopWarehouse]: 6 } }));
}, 240_000);

afterAll(cleanup);

describe('the statuses of a warehouse for the variants of a cart (real PostgREST)', () => {
  it('warehouse 1: in_stock for 5, low_stock for 1; a variant with no row is NOT in the answer', async () => {
    asAnon();
    const got = await fetchWarehouseStatuses(wh1, [a.v1, a.v2, a.v3]);
    expect(got).toEqual({ [a.v1]: 'in_stock', [a.v2]: 'low_stock' });
    expect(Object.keys(got)).not.toContain(a.v3);
  });

  it('warehouse 2: another answer for the same variants; an explicit zero row is out_of_stock', async () => {
    asAnon();
    expect(await fetchWarehouseStatuses(wh2, [a.v1, a.v2, a.v3])).toEqual({ [a.v1]: 'low_stock', [a.v2]: 'out_of_stock' });
  });

  it('the variant of an unpublished product and an inactive variant are not in the answer, however much stock they have', async () => {
    asAnon();
    expect(await fetchWarehouseStatuses(wh1, [a.v1, unpublishedVariant, inactiveVariant])).toEqual({ [a.v1]: 'in_stock' });
  });

  it('a DISABLED warehouse gives an empty answer, not an error (its rows are hidden by the policy)', async () => {
    asAnon();
    expect(await fetchWarehouseStatuses(wh3Disabled, [onlyAtDisabled, a.v1, a.v2])).toEqual({});
  });

  it('a FOREIGN warehouse (of another shop) and an unknown id give an empty answer, not an error', async () => {
    asAnon();
    expect(await fetchWarehouseStatuses(otherShopWarehouse, [a.v1, a.v2])).toEqual({});
    expect(await fetchWarehouseStatuses('00000000-0000-4000-8000-000000000000', [a.v1, a.v2])).toEqual({});
  });

  it('a variant of ANOTHER shop asked at this shop\'s warehouse is not in the answer (and at its own warehouse it is: the policy is per row)', async () => {
    asAnon();
    expect(await fetchWarehouseStatuses(wh1, [a.v1, foreignVariant])).toEqual({ [a.v1]: 'in_stock' });
    expect(await fetchWarehouseStatuses(otherShopWarehouse, [foreignVariant])).toEqual({ [foreignVariant]: 'in_stock' });
  });

  it('no variants: no request at all (the client is not even asked)', async () => {
    const db = asAnon();
    const from = vi.spyOn(db, 'from');
    expect(await fetchWarehouseStatuses(wh1, [])).toEqual({});
    expect(from).not.toHaveBeenCalled();
  });

  it('a cart of 60 variants goes through in one request (the length of `in.(…)` is no problem)', async () => {
    const db = asAnon();
    const from = vi.spyOn(db, 'from');
    const got = await fetchWarehouseStatuses(wh1, bulk);
    expect(Object.keys(got).sort()).toEqual([...bulk].sort());
    expect(new Set(Object.values(got))).toEqual(new Set(['in_stock']));
    expect(from).toHaveBeenCalledTimes(1);
  });
});

describe('what the buyer gets and may ask for', () => {
  it('only statuses come back: no number, no extra key', async () => {
    asAnon();
    const got = await fetchWarehouseStatuses(wh1, [a.v1, a.v2]);
    for (const value of Object.values(got)) expect(['in_stock', 'low_stock', 'out_of_stock']).toContain(value);
    const raw = await anon().from('variant_warehouse_stock').select('variant_id, stock_status').eq('warehouse_id', wh1).in('variant_id', [a.v1, a.v2]);
    expect(raw.error).toBeNull();
    for (const row of raw.data ?? []) expect(Object.keys(row).sort()).toEqual(['stock_status', 'variant_id']);
    expect(JSON.stringify(raw.data)).not.toMatch(/quantity/);
  });

  it('the two columns of the request are granted (200); a quantity is refused (the grant has no such column)', async () => {
    const db = anon();
    const granted = await db.from('variant_warehouse_stock').select('variant_id, stock_status').eq('warehouse_id', wh1).in('variant_id', [a.v1]);
    expect(granted.error).toBeNull();
    expect(granted.data).toHaveLength(1);
    const number = await db.from('variant_warehouse_stock').select('variant_id, quantity').eq('warehouse_id', wh1).in('variant_id', [a.v1]);
    expect(number.error?.message).toMatch(/permission denied/i);
    expect(number.data).toBeNull();
  });
});
