/// <reference types="vite/client" />
// (vite/client: the storefront modules imported below read import.meta.env at type level.)
//
// The storefront catalog AT A WAREHOUSE (task 0052), against the REAL PostgREST of the local / CI stack. The unit tests prove the
// shape of the request; only PostgreSQL + PostgREST can prove that the nested embedding and the nested filters mean what we think:
//   in_stock:product_variants!inner(id, variant_warehouse_stock!inner(stock_status))  +  in_stock.variant_warehouse_stock.warehouse_id = …
//   product_variants(…, wstock:variant_warehouse_stock(warehouse_id, stock_status))   +  product_variants.wstock.warehouse_id = …
//
// Like storefront-public-access.test.ts, the test calls the REAL storefront data layer (src/features/storefront/api.ts) — the very
// functions the browser uses — with its Supabase client swapped for a session-less anon client. LOCAL / CI STACK ONLY (helpers refuse others).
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
const { fetchProduct, fetchProductsPage, NotFoundError, PAGE_SIZE } = await import('@/features/storefront/api');

type Rpc = { data: unknown; error: { message: string } | null };
const call = (db: Db, fn: string, args: Record<string, unknown>) => db.rpc(fn as never, args as never) as unknown as Promise<Rpc>;
const ok = (r: Rpc) => {
  expect(r.error?.message ?? null).toBeNull();
  return r.data as Record<string, unknown>;
};

const ALL = { categoryId: null, search: '' };
const asAnon = () => {
  client.current = anon();
};
const idsOf = (items: Array<{ id: string }>) => items.map((i) => i.id).sort();
const statuses = (p: { variants: Array<{ id: string; stock_status: string }> }) => Object.fromEntries(p.variants.map((v) => [v.id, v.stock_status]));

async function listAll(shopId: string, warehouseId: string | null) {
  const out: Array<{ id: string }> = [];
  const pages: number[] = [];
  for (let page: number | null = 0; page !== null; ) {
    const res: Awaited<ReturnType<typeof fetchProductsPage>> = await fetchProductsPage(shopId, ALL, page, warehouseId);
    pages.push(res.items.length);
    out.push(...res.items);
    page = res.nextPage;
    if (pages.length > 10) throw new Error('pagination does not end');
  }
  return { items: out, pages };
}

let shopId: string;
let wh1: string;
let wh2: string;
let wh3Disabled: string;
let a: { id: string; v1: string; v2: string };
let b: { id: string; v: string };
let c: { id: string };
let d: { id: string };
let e: { id: string };
const bulkIds: string[] = [];
let otherWarehouse: string;
let plainShop: Awaited<ReturnType<typeof createTestShop>>;

async function product(name: string, published: boolean, variants: Array<{ flavor: string; active?: boolean; stock?: number }>) {
  const { data: p, error } = await admin
    .from('products')
    .insert({ shop_id: shopId, category_id: (await categoryId()), name, base_price_minor: 1000, is_published: published })
    .select('id')
    .single();
  if (error) throw error;
  const { data: vs, error: ve } = await admin
    .from('product_variants')
    .insert(variants.map((v, i) => ({ shop_id: shopId, product_id: p.id, flavor: v.flavor, stock_quantity: v.stock ?? 0, is_active: v.active ?? true, sort_order: i })))
    .select('id, flavor');
  if (ve) throw ve;
  return { id: p.id, byFlavor: Object.fromEntries(vs.map((v) => [v.flavor!, v.id])) };
}
let cachedCategory: string | null = null;
async function categoryId(): Promise<string> {
  if (cachedCategory) return cachedCategory;
  const { data, error } = await admin.from('categories').select('id').eq('shop_id', shopId).limit(1).single();
  if (error) throw error;
  cachedCategory = data.id;
  return data.id;
}

beforeAll(async () => {
  if (!env.isLocal) throw new Error(`storefront warehouse tests run only against local Supabase, got ${env.url}`);

  // The shop: option ON, warehouses «Основной склад» (wh1), «Склад 2» (wh2) and a third one that is DISABLED at the end.
  const base = await createTestShop({ variants: [{ flavor: 'A1', stock: 0 }, { flavor: 'A2', stock: 0 }] });
  shopId = base.id;
  const owner = (await createOwner(shopId)).client;
  ok(await call(owner, 'admin_set_multi_warehouse', { p_shop_id: shopId, p_enabled: true }));
  const upsert = (name: string) => call(owner, 'admin_upsert_warehouse', { p_shop_id: shopId, p_warehouse_id: null, p_name: name, p_address: null, p_description: null });
  ok(await upsert('Склад 2'));
  ok(await upsert('Склад 3'));
  const { data: whs, error } = await admin.from('shop_warehouses').select('id, name').eq('shop_id', shopId).order('sort_order').order('id');
  if (error) throw error;
  [wh1, wh2, wh3Disabled] = whs.map((w) => w.id) as [string, string, string];

  const setStock = (variantId: string, quantities: Record<string, number>) => call(owner, 'admin_set_variant_warehouse_stock', { p_variant_id: variantId, p_quantities: quantities });

  // A: variant 1 — wh1: 5, wh2: 0 (an explicit zero row), disabled wh3: 9; variant 2 — only wh2: 1.
  const [a1, a2] = base.variants.map((v) => v.id) as [string, string];
  a = { id: base.productId, v1: a1, v2: a2 };
  ok(await setStock(a1, { [wh1]: 5, [wh2]: 0, [wh3Disabled]: 9 }));
  ok(await setStock(a2, { [wh2]: 1 }));
  // B: only wh1: 3.   C: nowhere.   D: unpublished with stock at wh1.   E: its only stocked variant is inactive.
  const pb = await product('B', true, [{ flavor: 'B1' }]);
  b = { id: pb.id, v: pb.byFlavor.B1! };
  ok(await setStock(b.v, { [wh1]: 3 }));
  const pc = await product('C', true, [{ flavor: 'C1' }]);
  c = { id: pc.id };
  const pd = await product('D', false, [{ flavor: 'D1' }]);
  d = { id: pd.id };
  ok(await setStock(pd.byFlavor.D1!, { [wh1]: 4 }));
  const pe = await product('E', true, [{ flavor: 'E1', active: false }]);
  e = { id: pe.id };
  ok(await setStock(pe.byFlavor.E1!, { [wh1]: 5 }));
  // 21 more at wh1 only: with A and B that is 23 products at wh1, a second page of 3.
  for (let i = 0; i < 21; i += 1) {
    const p = await product(`Bulk ${String(i).padStart(2, '0')}`, true, [{ flavor: `K${i}` }]);
    bulkIds.push(p.id);
    ok(await setStock(p.byFlavor[`K${i}`]!, { [wh1]: 3 }));
  }
  ok(await call(owner, 'admin_set_warehouse_active', { p_warehouse_id: wh3Disabled, p_active: false }));

  // Another shop with its own warehouse (its id is «a foreign warehouse» for the first one), and a shop without the option.
  const other = await createTestShop({ variants: [{ flavor: 'X', stock: 4 }] });
  const otherOwner = (await createOwner(other.id)).client;
  ok(await call(otherOwner, 'admin_set_multi_warehouse', { p_shop_id: other.id, p_enabled: true }));
  const { data: ow, error: oe } = await admin.from('shop_warehouses').select('id').eq('shop_id', other.id).single();
  if (oe) throw oe;
  otherWarehouse = ow.id;
  plainShop = await createTestShop({ variants: [{ flavor: 'Mint', stock: 5 }, { flavor: 'Out', stock: 0 }] });
}, 240_000);

afterAll(cleanup);

describe('the list at a warehouse (real PostgREST)', () => {
  it('warehouse 1: A and B and the bulk ones — not C (nowhere), not D (unpublished), not E (inactive variant only)', async () => {
    asAnon();
    const { items } = await listAll(shopId, wh1);
    expect(idsOf(items)).toEqual([a.id, b.id, ...bulkIds].sort());
    expect(items.some((i) => [c.id, d.id, e.id].includes(i.id))).toBe(false);
  });

  it('warehouse 2: only A — its variant 1 has an explicit zero row there, variant 2 has 1', async () => {
    asAnon();
    const { items } = await listAll(shopId, wh2);
    expect(idsOf(items)).toEqual([a.id]);
  });

  it('pagination at warehouse 1: pages of PAGE_SIZE, then the rest; no product twice, none lost', async () => {
    asAnon();
    const { items, pages } = await listAll(shopId, wh1);
    expect(pages).toEqual([PAGE_SIZE, items.length - PAGE_SIZE]);
    expect(items.length).toBe(2 + bulkIds.length);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    const first = await fetchProductsPage(shopId, ALL, 0, wh1);
    expect(first.items).toHaveLength(PAGE_SIZE);
    expect(first.nextPage).toBe(1);
    const second = await fetchProductsPage(shopId, ALL, 1, wh1);
    expect(second.nextPage).toBeNull();
    expect(second.items.length).toBe(3);
  });

  it('the variants of a product are statuses OF THAT WAREHOUSE: all active variants stay, a missing row is «нет в наличии»', async () => {
    asAnon();
    const at1 = (await fetchProductsPage(shopId, ALL, 0, wh1)).items.find((i) => i.id === a.id)!;
    expect(statuses(at1)).toEqual({ [a.v1]: 'in_stock', [a.v2]: 'out_of_stock' });
    const at2 = (await fetchProductsPage(shopId, ALL, 0, wh2)).items.find((i) => i.id === a.id)!;
    expect(statuses(at2)).toEqual({ [a.v1]: 'out_of_stock', [a.v2]: 'low_stock' });
  });

  it('a category and a search still narrow the list at a warehouse', async () => {
    asAnon();
    const category = await categoryId();
    expect(idsOf((await fetchProductsPage(shopId, { categoryId: category, search: 'bulk 0' }, 0, wh1)).items)).toEqual(bulkIds.slice(0, 10).sort());
    expect((await fetchProductsPage(shopId, { categoryId: null, search: 'Bulk 20' }, 0, wh2)).items).toEqual([]);
    expect(idsOf((await fetchProductsPage(shopId, { categoryId: null, search: 'liquid' }, 0, wh2)).items)).toEqual([a.id]);
  });

  it('a DISABLED warehouse gives an empty list, not an error (its stock rows are hidden by the policy)', async () => {
    asAnon();
    expect(await fetchProductsPage(shopId, ALL, 0, wh3Disabled)).toEqual({ items: [], nextPage: null });
  });

  it('a FOREIGN warehouse (of another shop) and an unknown id give an empty list', async () => {
    asAnon();
    expect(await fetchProductsPage(shopId, ALL, 0, otherWarehouse)).toEqual({ items: [], nextPage: null });
    expect(await fetchProductsPage(shopId, ALL, 0, '00000000-0000-4000-8000-000000000000')).toEqual({ items: [], nextPage: null });
  });
});

describe('the product at a warehouse (real PostgREST)', () => {
  it('the same statuses as in the list, per warehouse', async () => {
    asAnon();
    expect(statuses(await fetchProduct(shopId, a.id, wh1))).toEqual({ [a.v1]: 'in_stock', [a.v2]: 'out_of_stock' });
    expect(statuses(await fetchProduct(shopId, a.id, wh2))).toEqual({ [a.v1]: 'out_of_stock', [a.v2]: 'low_stock' });
  });

  it('a product that is not at the warehouse is still found, with «нет в наличии» on every variant', async () => {
    asAnon();
    const p = await fetchProduct(shopId, b.id, wh2);
    expect(p.variants.map((v) => v.stock_status)).toEqual(['out_of_stock']);
    expect((await fetchProduct(shopId, c.id, wh1)).variants.map((v) => v.stock_status)).toEqual(['out_of_stock']);
  });

  it('a disabled and a foreign warehouse: «нет в наличии», not an error', async () => {
    asAnon();
    expect(Object.values(statuses(await fetchProduct(shopId, a.id, wh3Disabled)))).toEqual(['out_of_stock', 'out_of_stock']);
    expect(Object.values(statuses(await fetchProduct(shopId, a.id, otherWarehouse)))).toEqual(['out_of_stock', 'out_of_stock']);
  });

  it('an unpublished product is not found at a warehouse either', async () => {
    asAnon();
    await expect(fetchProduct(shopId, d.id, wh1)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('WITHOUT a warehouse the statuses are the TOTALS of the variants, as before (disabled warehouses do not count)', async () => {
    asAnon();
    const p = await fetchProduct(shopId, a.id);
    // variant 1: wh1 5 + wh2 0 (+ disabled wh3 9, not counted) = 5; variant 2: 1.
    expect(statuses(p)).toEqual({ [a.v1]: 'in_stock', [a.v2]: 'low_stock' });
    const list = await fetchProductsPage(shopId, ALL, 0);
    expect(list.items.map((i) => i.id)).toContain(a.id);
    expect(list.items.map((i) => i.id)).not.toContain(c.id);
  });
});

describe('what the buyer gets and may ask for', () => {
  it('no exact number anywhere in the answers', async () => {
    asAnon();
    const listJson = JSON.stringify([await fetchProductsPage(shopId, ALL, 0, wh1), await fetchProductsPage(shopId, ALL, 1, wh1), await fetchProduct(shopId, a.id, wh2)]);
    for (const word of ['quantity', 'stock_quantity', 'wstock', 'warehouse_id', 'variant_warehouse_stock']) expect(listJson).not.toContain(word);
  });

  it('the columns of the request are exactly the ones granted: status yes, quantity no', async () => {
    const db = anon();
    const granted = await db.from('variant_warehouse_stock').select('variant_id, warehouse_id, shop_id, stock_status').eq('warehouse_id', wh1).limit(1);
    expect(granted.error).toBeNull();
    expect(granted.data).toHaveLength(1);
    const number = await db.from('variant_warehouse_stock').select('quantity').eq('warehouse_id', wh1).limit(1);
    expect(number.error?.message).toMatch(/permission denied/i);
    expect(number.data).toBeNull();
  });

  it('a disabled warehouse shows no stock rows to the buyer; an active one does', async () => {
    const db = anon();
    expect((await db.from('variant_warehouse_stock').select('variant_id').eq('warehouse_id', wh3Disabled)).data).toEqual([]);
    expect(((await db.from('variant_warehouse_stock').select('variant_id').eq('warehouse_id', wh2)).data ?? []).length).toBeGreaterThan(0);
  });
});

describe('a shop WITHOUT the option works as before', () => {
  it('no warehouse: the list shows what is in stock and hides what is not; the statuses are the variants own', async () => {
    asAnon();
    const { items } = await fetchProductsPage(plainShop.id, ALL, 0);
    expect(items.map((i) => i.id)).toEqual([plainShop.productId]);
    const p = await fetchProduct(plainShop.id, plainShop.productId);
    expect(statuses(p)).toEqual({ [plainShop.variants[0]!.id]: 'in_stock', [plainShop.variants[1]!.id]: 'out_of_stock' });
  });

  it('a warehouse id given to a shop without the option shows nothing (there are no stock rows): the client never sends it, the server does not break', async () => {
    asAnon();
    expect(await fetchProductsPage(plainShop.id, ALL, 0, wh1)).toEqual({ items: [], nextPage: null });
  });
});
