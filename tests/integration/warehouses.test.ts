// Several warehouses per shop, part 1 (20261208090000): schema, administration RPCs, privileges, cleanup on deletion.
// LOCAL / CI STACK ONLY (the helpers refuse any other Supabase). Orders, cancellation and the DEMO clone by warehouse are covered by
// security/warehouse-orders.test.ts (part 2); the few places below that need an order use create_order_v2 directly.
// Roles: owner and manager of the shop, owner of another shop, a plain signed-in user, anon, a platform admin at aal1 / aal2.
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
  newTelegramUserId,
  stockOf,
  track,
  verifyTotp,
  type Db,
  type PlatformAdmin,
  type TestShop,
} from './helpers';
import { cleanupSecurity, psqlAsync } from './security/sec-helpers';

type Rpc = { data: unknown; error: { message: string; details?: string | null } | null };
/** RPC without the generated argument types (several arguments are deliberately null / malformed here). */
const call = (db: Db, fn: string, args: Record<string, unknown>) => db.rpc(fn as never, args as never) as unknown as Promise<Rpc>;
const msg = (r: Rpc) => r.error?.message ?? null;
const obj = (r: Rpc) => r.data as Record<string, unknown>;
const detail = (r: Rpc) => JSON.parse(r.error?.details ?? 'null') as Record<string, unknown> | null;
const DENIED = /permission denied/i;

async function sql(q: string): Promise<string> {
  const r = await psqlAsync(q);
  if (r.code !== 0) throw new Error(`psql failed: ${r.err}`);
  return r.out;
}

const toggle = (db: Db, shopId: string, enabled: boolean) => call(db, 'admin_set_multi_warehouse', { p_shop_id: shopId, p_enabled: enabled });
const upsert = (db: Db, shopId: string, id: string | null, name: string, address: string | null = null, description: string | null = null) =>
  call(db, 'admin_upsert_warehouse', { p_shop_id: shopId, p_warehouse_id: id, p_name: name, p_address: address, p_description: description });
const setActive = (db: Db, id: string, active: boolean) => call(db, 'admin_set_warehouse_active', { p_warehouse_id: id, p_active: active });
const remove = (db: Db, id: string) => call(db, 'admin_delete_warehouse', { p_warehouse_id: id });
const reorder = (db: Db, shopId: string, ids: string[]) => call(db, 'admin_reorder_warehouses', { p_shop_id: shopId, p_warehouse_ids: ids });
const setStock = (db: Db, variantId: string, quantities: Record<string, unknown>) =>
  call(db, 'admin_set_variant_warehouse_stock', { p_variant_id: variantId, p_quantities: quantities });
const addStock = (db: Db, variantId: string, warehouseId: string, delta: number) =>
  call(db, 'admin_add_variant_warehouse_stock', { p_variant_id: variantId, p_warehouse_id: warehouseId, p_delta: delta });
const transfer = (db: Db, variantId: string, from: string, to: string, quantity: number) =>
  call(db, 'admin_transfer_variant_stock', { p_variant_id: variantId, p_from: from, p_to: to, p_quantity: quantity });

async function warehousesOf(shopId: string) {
  const { data, error } = await admin.from('shop_warehouses').select('*').eq('shop_id', shopId).order('sort_order').order('id');
  if (error) throw error;
  return data;
}
/** { warehouse id: quantity } of a variant (service role: the only reader of the exact numbers besides the RPC). */
async function quantities(variantId: string): Promise<Record<string, number>> {
  const { data, error } = await admin.from('variant_warehouse_stock').select('warehouse_id, quantity').eq('variant_id', variantId);
  if (error) throw error;
  return Object.fromEntries(data.map((r) => [r.warehouse_id, r.quantity]));
}
async function movements(shopId: string, reason: string, variantId?: string) {
  let q = admin.from('inventory_movements').select('variant_id, delta, reason, warehouse_id, operation_key').eq('shop_id', shopId).eq('reason', reason);
  if (variantId) q = q.eq('variant_id', variantId);
  const { data, error } = await q.order('id');
  if (error) throw error;
  return data;
}
async function flag(shopId: string): Promise<boolean> {
  const { data, error } = await admin.from('shops').select('multi_warehouse').eq('id', shopId).single();
  if (error) throw error;
  return data.multi_warehouse;
}
async function statusOf(variantId: string): Promise<string | null> {
  const { data, error } = await admin.from('product_variants').select('stock_status').eq('id', variantId).single();
  if (error) throw error;
  return data.stock_status;
}
/** Variants of the shop whose total differs from the sum over their ACTIVE warehouses (must be 0 while the option is on). */
const inconsistent = (shopId: string) =>
  sql(`select count(*) from public.product_variants v where v.shop_id = '${shopId}' and v.stock_quantity <>
    coalesce((select sum(s.quantity) from public.variant_warehouse_stock s join public.shop_warehouses w on w.id = s.warehouse_id
              where s.variant_id = v.id and w.is_active), 0);`);
const negatives = (shopId: string) =>
  sql(`select (select count(*) from public.product_variants where shop_id = '${shopId}' and stock_quantity < 0)
            + (select count(*) from public.variant_warehouse_stock where shop_id = '${shopId}' and quantity < 0);`);

/** A shop with the option ON and `count` warehouses (the first one is «Основной склад»). Returns ids in sort order. */
async function shopWithWarehouses(variants: Array<{ flavor: string; stock: number }>, count: number) {
  const shop = await createTestShop({ variants });
  const owner = await createOwner(shop.id);
  const on = await toggle(owner.client, shop.id, true);
  expect(msg(on)).toBeNull();
  for (let i = 2; i <= count; i += 1) expect(msg(await upsert(owner.client, shop.id, null, `Склад ${i}`))).toBeNull();
  const wh = (await warehousesOf(shop.id)).map((w) => w.id);
  return { shop, owner, wh };
}

let T: TestShop; // a shop whose owner is "the owner of another shop" in the rights tests
let ownerT: Db;
let plain: Db;
let pa: PlatformAdmin;
let paAal1: PlatformAdmin;

beforeAll(async () => {
  T = await createTestShop({ variants: [{ flavor: 'Mint', stock: 4 }] });
  ownerT = (await createOwner(T.id)).client;
  const email = `plain-${randomBytes(4).toString('hex')}@it.local`;
  const password = randomBytes(12).toString('base64url');
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  track('user', data.user.id);
  plain = anon();
  const { error: se } = await plain.auth.signInWithPassword({ email, password });
  if (se) throw se;
  pa = await createPlatformAdmin();
  paAal1 = await createPlatformAdmin({ mfa: false });
});
afterAll(cleanupSecurity);

describe('the option is OFF: everything works as before', () => {
  it('a new shop has no warehouses and no per-warehouse stock; the flag is false', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 3 }] });
    expect(await flag(shop.id)).toBe(false);
    expect(await warehousesOf(shop.id)).toEqual([]);
    expect((await admin.from('variant_warehouse_stock').select('variant_id').eq('shop_id', shop.id)).data).toEqual([]);
  });

  it('admin_set_variant_stock, admin_variant_stock and stock_status behave as before', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 0 }, { flavor: 'B', stock: 5 }] });
    const owner = (await createOwner(shop.id)).client;
    const [a, b] = shop.variants;
    expect((await owner.rpc('admin_set_variant_stock', { p_variant_id: a!.id, p_quantity: 2 })).data).toEqual({ id: a!.id, stock_quantity: 2 });
    expect(await stockOf(a!.id)).toBe(2);
    expect(await statusOf(a!.id)).toBe('low_stock');
    expect(await statusOf(b!.id)).toBe('in_stock');
    const exact = await owner.rpc('admin_variant_stock', { p_shop_id: shop.id });
    expect(Object.fromEntries(exact.data!.map((r) => [r.variant_id, r.stock_quantity]))).toEqual({ [a!.id]: 2, [b!.id]: 5 });
    // The journal row of the old path carries no warehouse.
    const rows = await movements(shop.id, 'admin_set', a!.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ delta: 2, warehouse_id: null });
    expect((await owner.rpc('admin_set_variant_stock', { p_variant_id: a!.id, p_quantity: -1 })).error?.message).toBe('invalid_quantity');
    expect((await owner.rpc('admin_set_variant_stock', { p_variant_id: a!.id, p_quantity: 1000001 })).error?.message).toBe('invalid_quantity');
  });

  it('every warehouse action refuses with multi_warehouse_disabled', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 3 }] });
    const owner = (await createOwner(shop.id)).client;
    const other = randomUUID();
    expect(msg(await upsert(owner, shop.id, null, 'Склад'))).toBe('multi_warehouse_disabled');
    expect(msg(await setStock(owner, shop.variants[0]!.id, { [other]: 1 }))).toBe('multi_warehouse_disabled');
    expect(msg(await addStock(owner, shop.variants[0]!.id, other, 1))).toBe('multi_warehouse_disabled');
    expect(msg(await transfer(owner, shop.variants[0]!.id, other, randomUUID(), 1))).toBe('multi_warehouse_disabled');
    expect(await warehousesOf(shop.id)).toEqual([]);
    expect(await stockOf(shop.variants[0]!.id)).toBe(3);
  });

  it('switching OFF when it is already off is a no-op', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 3 }] });
    const owner = (await createOwner(shop.id)).client;
    const r = await toggle(owner, shop.id, false);
    expect(msg(r)).toBeNull();
    expect(obj(r)).toMatchObject({ multi_warehouse: false, changed: false });
    expect(await warehousesOf(shop.id)).toEqual([]);
    expect(await movements(shop.id, 'warehouse_collapse')).toEqual([]);
  });
});

describe('switching ON', () => {
  it('creates «Основной склад», puts the whole stock of every variant on it, keeps the totals and the status', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 5 }, { flavor: 'B', stock: 0 }, { flavor: 'C', stock: 2 }] });
    const owner = (await createOwner(shop.id)).client;
    const [a, b, c] = shop.variants;
    const before = [await statusOf(a!.id), await statusOf(b!.id), await statusOf(c!.id)];

    const r = await toggle(owner, shop.id, true);
    expect(msg(r)).toBeNull();
    expect(obj(r)).toMatchObject({ shop_id: shop.id, multi_warehouse: true, changed: true });
    expect(await flag(shop.id)).toBe(true);

    const whs = await warehousesOf(shop.id);
    expect(whs).toHaveLength(1);
    expect(whs[0]).toMatchObject({ name: 'Основной склад', is_active: true, sort_order: 0, address: null, description: null });
    const main = whs[0]!.id;
    expect(await quantities(a!.id)).toEqual({ [main]: 5 });
    expect(await quantities(b!.id)).toEqual({}); // sparse: no row = 0
    expect(await quantities(c!.id)).toEqual({ [main]: 2 });
    expect([await stockOf(a!.id), await stockOf(b!.id), await stockOf(c!.id)]).toEqual([5, 0, 2]);
    expect([await statusOf(a!.id), await statusOf(b!.id), await statusOf(c!.id)]).toEqual(before);
    expect(await inconsistent(shop.id)).toBe('0');

    const seed = await movements(shop.id, 'warehouse_seed');
    expect(seed.map((m) => [m.variant_id, m.delta, m.warehouse_id]).sort()).toEqual(
      [[a!.id, 5, main], [c!.id, 2, main]].sort(),
    );
    for (const m of seed) expect(m.operation_key).toMatch(new RegExp(`^wh-on:${shop.id}:${m.variant_id}:`));
  });

  it('repeating it changes nothing: no second warehouse, no second journal entry', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 1);
    const again = await toggle(owner.client, shop.id, true);
    expect(obj(again)).toMatchObject({ multi_warehouse: true, changed: false });
    expect(await warehousesOf(shop.id)).toHaveLength(1);
    expect(await movements(shop.id, 'warehouse_seed')).toHaveLength(1);
    expect(await quantities(shop.variants[0]!.id)).toEqual({ [wh[0]!]: 5 });
  });

  it('the old single-number path is closed: admin_set_variant_stock answers use_warehouses, a stranger learns nothing', async () => {
    const { shop, owner } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 1);
    const v = shop.variants[0]!.id;
    expect((await owner.client.rpc('admin_set_variant_stock', { p_variant_id: v, p_quantity: 9 })).error?.message).toBe('use_warehouses');
    expect(await stockOf(v)).toBe(5);
    expect((await ownerT.rpc('admin_set_variant_stock', { p_variant_id: v, p_quantity: 9 })).error?.message).toBe('variant_not_found');
    expect((await anon().rpc('admin_set_variant_stock', { p_variant_id: v, p_quantity: 9 })).error?.message).toMatch(DENIED);
  });

  it('exact numbers per warehouse come only from admin_variant_warehouse_stock', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }, { flavor: 'B', stock: 0 }], 1);
    const r = await owner.client.rpc('admin_variant_warehouse_stock', { p_shop_id: shop.id });
    expect(r.error).toBeNull();
    expect(r.data).toEqual([{ variant_id: shop.variants[0]!.id, warehouse_id: wh[0], quantity: 5 }]);
  });
});

describe('switching OFF', () => {
  it('totals = sum over ACTIVE warehouses, per-warehouse rows are deleted, warehouses stay hidden, the flag is reset', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }, { flavor: 'B', stock: 3 }], 3);
    const [a, b] = shop.variants;
    expect(msg(await setStock(owner.client, a!.id, { [wh[1]!]: 4, [wh[2]!]: 7 }))).toBeNull();
    expect(await stockOf(a!.id)).toBe(16);
    // A disabled warehouse keeps its stock but is not sold.
    expect(msg(await setActive(owner.client, wh[2]!, false))).toBeNull();
    expect(await stockOf(a!.id)).toBe(9);
    expect(await inconsistent(shop.id)).toBe('0');

    const r = await toggle(owner.client, shop.id, false);
    expect(msg(r)).toBeNull();
    expect(obj(r)).toMatchObject({ multi_warehouse: false, changed: true });
    expect(await flag(shop.id)).toBe(false);
    expect(await stockOf(a!.id)).toBe(9);
    expect(await stockOf(b!.id)).toBe(3);
    expect(await quantities(a!.id)).toEqual({});
    expect(await quantities(b!.id)).toEqual({});
    expect((await warehousesOf(shop.id)).map((w) => [w.id, w.is_active])).toEqual([[wh[0], true], [wh[1], true], [wh[2], false]]);
    // One journal entry per removed per-warehouse row with a non-zero quantity.
    const collapse = await movements(shop.id, 'warehouse_collapse');
    expect(collapse).toHaveLength(4);
    expect(collapse.every((m) => m.delta < 0 && m.warehouse_id)).toBe(true);
    // The old path works again.
    expect((await owner.client.rpc('admin_set_variant_stock', { p_variant_id: a!.id, p_quantity: 11 })).error).toBeNull();
    expect(await stockOf(a!.id)).toBe(11);
    // Anonymous buyers see no warehouse of a shop whose option is off.
    expect((await anon().from('shop_warehouses').select('id').eq('shop_id', shop.id)).data).toEqual([]);

    // Switching it ON again: the warehouses exist already; the whole total goes to the first ACTIVE warehouse.
    expect(msg(await toggle(owner.client, shop.id, true))).toBeNull();
    expect(await warehousesOf(shop.id)).toHaveLength(3);
    expect(await quantities(a!.id)).toEqual({ [wh[0]!]: 11 });
    expect(await quantities(b!.id)).toEqual({ [wh[0]!]: 3 });
    expect(await stockOf(a!.id)).toBe(11);
    expect(await inconsistent(shop.id)).toBe('0');
  });

  it('is refused while an order placed at a warehouse is open (with its count); goes through once it is cancelled', async () => {
    // The same with orders in every status, with several warehouses and in races: security/warehouse-orders.test.ts.
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    const placed = await call(admin, 'create_order_v2', {
      p_shop_slug: shop.slug, p_customer_tg_id: newTelegramUserId(), p_customer_snapshot: {}, p_items: [{ variant_id: v, quantity: 1 }],
      p_idempotency_key: randomUUID(), p_request_hash: 'h', p_fulfillment_method: 'pickup', p_delivery_address: null, p_comment: '',
      p_expected_currency: 'RUB', p_expected_total_minor: null, p_warehouse_id: wh[0],
    });
    expect(msg(placed)).toBeNull();
    const id = (obj(placed).order as { id: string }).id;
    const refused = await toggle(owner.client, shop.id, false);
    expect(msg(refused)).toBe('open_warehouse_orders');
    expect(detail(refused)).toEqual({ count: 1 });
    // Nothing happened.
    expect(await flag(shop.id)).toBe(true);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 4 });
    expect(await stockOf(v)).toBe(4);
    // Cancelled: nothing is open any more, the units are back, the switch goes through.
    expect(msg(await call(owner.client, 'admin_set_order_status', { p_order_id: id, p_status: 'cancelled' }))).toBeNull();
    expect(msg(await toggle(owner.client, shop.id, false))).toBeNull();
    expect(await flag(shop.id)).toBe(false);
    expect(await stockOf(v)).toBe(5);
  });
});

describe('warehouses', () => {
  it('at most 5 per shop, disabled ones count', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 1 }], 5);
    expect(wh).toHaveLength(5);
    const sixth = await upsert(owner.client, shop.id, null, 'Шестой');
    expect(msg(sixth)).toBe('warehouse_limit');
    expect(detail(sixth)).toEqual({ max: 5 });
    expect(msg(await setActive(owner.client, wh[4]!, false))).toBeNull();
    expect(msg(await upsert(owner.client, shop.id, null, 'Шестой'))).toBe('warehouse_limit');
    expect(await warehousesOf(shop.id)).toHaveLength(5);
  });

  it('creates with sort_order = max + 1, trims text, turns empty address / hours into null', async () => {
    const { shop, owner } = await shopWithWarehouses([{ flavor: 'A', stock: 1 }], 1);
    const r = await upsert(owner.client, shop.id, null, '  Центр  ', '   ', '');
    expect(msg(r)).toBeNull();
    expect(obj(r)).toMatchObject({ shop_id: shop.id, name: 'Центр', address: null, description: null, sort_order: 1, is_active: true });
    const u = await upsert(owner.client, shop.id, obj(r).id as string, 'Центр', ' ул. Ленина, 1 ', ' 10–20 ');
    expect(obj(u)).toMatchObject({ name: 'Центр', address: 'ул. Ленина, 1', description: '10–20', sort_order: 1 });
  });

  it('names are unique per shop ignoring case and edge spaces; renaming to its own name is fine', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 1 }], 1);
    const a = obj(await upsert(owner.client, shop.id, null, 'Склад А')).id as string;
    expect(msg(await upsert(owner.client, shop.id, null, '  склад а '))).toBe('warehouse_name_taken');
    expect(msg(await upsert(owner.client, shop.id, null, 'СКЛАД А'))).toBe('warehouse_name_taken');
    expect(msg(await upsert(owner.client, shop.id, wh[0]!, 'склад а'))).toBe('warehouse_name_taken');
    expect(msg(await upsert(owner.client, shop.id, a, 'СКЛАД А'))).toBeNull();
    expect((await warehousesOf(shop.id)).map((w) => w.name).sort()).toEqual(['Основной склад', 'СКЛАД А']);
    // Another shop may use the same name.
    const other = await shopWithWarehouses([{ flavor: 'A', stock: 1 }], 1);
    expect(msg(await upsert(other.owner.client, other.shop.id, null, 'Склад А'))).toBeNull();
  });

  it('length limits: name 1..60, address <= 200, hours <= 200', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 1 }], 1);
    expect(msg(await upsert(owner.client, shop.id, null, ''))).toBe('invalid_name');
    expect(msg(await upsert(owner.client, shop.id, null, '    '))).toBe('invalid_name');
    expect(msg(await upsert(owner.client, shop.id, null, 'я'.repeat(61)))).toBe('invalid_name');
    expect(msg(await upsert(owner.client, shop.id, null, 'N', 'a'.repeat(201)))).toBe('invalid_address');
    expect(msg(await upsert(owner.client, shop.id, null, 'N', null, 'h'.repeat(201)))).toBe('invalid_description');
    expect(msg(await upsert(owner.client, shop.id, null, 'я'.repeat(60), 'a'.repeat(200), 'h'.repeat(200)))).toBeNull();
    expect(await warehousesOf(shop.id)).toHaveLength(2);
    expect(msg(await upsert(owner.client, shop.id, wh[0]!, 'я'.repeat(61)))).toBe('invalid_name');
  });

  it('an unknown warehouse or one of another shop is warehouse_not_found', async () => {
    const A = await shopWithWarehouses([{ flavor: 'A', stock: 1 }], 1);
    const B = await shopWithWarehouses([{ flavor: 'A', stock: 1 }], 1);
    expect(msg(await upsert(A.owner.client, A.shop.id, randomUUID(), 'X'))).toBe('warehouse_not_found');
    expect(msg(await upsert(A.owner.client, A.shop.id, B.wh[0]!, 'X'))).toBe('warehouse_not_found');
    expect(msg(await setActive(A.owner.client, B.wh[0]!, false))).toBe('warehouse_not_found');
    expect(msg(await remove(A.owner.client, B.wh[0]!))).toBe('warehouse_not_found');
    expect(msg(await remove(A.owner.client, randomUUID()))).toBe('warehouse_not_found');
    expect((await warehousesOf(B.shop.id)).map((w) => w.id)).toEqual(B.wh);
  });

  it('the last active warehouse cannot be disabled or deleted; disabling and enabling recompute the totals', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await setStock(owner.client, v, { [wh[1]!]: 3 }))).toBeNull();
    expect(await stockOf(v)).toBe(8);
    expect(msg(await setActive(owner.client, wh[1]!, false))).toBeNull();
    expect(await stockOf(v)).toBe(5);
    expect(msg(await setActive(owner.client, wh[1]!, false))).toBeNull(); // repeat: no change
    expect(msg(await setActive(owner.client, wh[0]!, false))).toBe('last_active_warehouse');
    expect(msg(await remove(owner.client, wh[0]!))).toBe('warehouse_has_stock'); // it holds stock: that is reported first
    expect(await stockOf(v)).toBe(5);
    // An empty last active warehouse is still not deleted while the option is on.
    const empty = await shopWithWarehouses([{ flavor: 'A', stock: 0 }], 1);
    expect(msg(await remove(empty.owner.client, empty.wh[0]!))).toBe('last_active_warehouse');
    expect(msg(await setActive(empty.owner.client, empty.wh[0]!, false))).toBe('last_active_warehouse');
    expect(await warehousesOf(empty.shop.id)).toHaveLength(1);
    expect(msg(await setActive(owner.client, wh[1]!, true))).toBeNull();
    expect(await stockOf(v)).toBe(8);
    expect(msg(await setActive(owner.client, wh[0]!, false))).toBeNull();
    expect(await stockOf(v)).toBe(3);
    expect(await inconsistent(shop.id)).toBe('0');
  });

  it('delete: an empty warehouse goes (with its zero rows), one with stock is warehouse_has_stock', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 3);
    const v = shop.variants[0]!.id;
    expect(msg(await setStock(owner.client, v, { [wh[1]!]: 2 }))).toBeNull();
    expect(msg(await remove(owner.client, wh[1]!))).toBe('warehouse_has_stock');
    // Disabled stock still counts as stock.
    expect(msg(await setActive(owner.client, wh[1]!, false))).toBeNull();
    expect(msg(await remove(owner.client, wh[1]!))).toBe('warehouse_has_stock');
    // Moved away: a zero row stays behind and is removed with the warehouse.
    expect(msg(await transfer(owner.client, v, wh[1]!, wh[0]!, 2))).toBeNull();
    expect((await quantities(v))[wh[1]!]).toBe(0);
    expect(msg(await remove(owner.client, wh[1]!))).toBeNull();
    expect(msg(await remove(owner.client, wh[2]!))).toBeNull();
    expect((await warehousesOf(shop.id)).map((w) => w.id)).toEqual([wh[0]]);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 7 });
    expect(await stockOf(v)).toBe(7);
  });

  it('reorder: a permutation of ALL warehouses sets sort_order = index, anything else is invalid_order', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 1 }], 3);
    const foreign = (await shopWithWarehouses([{ flavor: 'A', stock: 1 }], 1)).wh[0]!;
    for (const bad of [[], [wh[0]!], [wh[0]!, wh[1]!], [wh[0]!, wh[0]!, wh[1]!], [wh[0]!, wh[1]!, foreign], [wh[0]!, wh[1]!, wh[2]!, wh[2]!], [wh[0]!, wh[1]!, randomUUID()]]) {
      expect(msg(await reorder(owner.client, shop.id, bad)), JSON.stringify(bad)).toBe('invalid_order');
    }
    expect(msg(await call(owner.client, 'admin_reorder_warehouses', { p_shop_id: shop.id, p_warehouse_ids: null }))).toBe('invalid_order');
    expect((await warehousesOf(shop.id)).map((w) => w.id)).toEqual(wh);
    const order = [wh[2]!, wh[0]!, wh[1]!];
    expect(msg(await reorder(owner.client, shop.id, order))).toBeNull();
    expect((await warehousesOf(shop.id)).map((w) => [w.id, w.sort_order])).toEqual([[wh[2], 0], [wh[0], 1], [wh[1], 2]]);
  });
});

describe('stock per warehouse', () => {
  it('set: a batch is applied atomically (one bad key — nothing applied) and journaled per warehouse', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    const foreign = (await shopWithWarehouses([{ flavor: 'A', stock: 1 }], 1)).wh[0]!;
    const before = { q: await quantities(v), total: await stockOf(v), journal: (await movements(shop.id, 'admin_set')).length };
    const bad: Array<[string, Record<string, unknown>, string]> = [
      ['unknown warehouse', { [wh[1]!]: 4, [randomUUID()]: 1 }, 'warehouse_not_found'],
      ['warehouse of another shop', { [wh[1]!]: 4, [foreign]: 1 }, 'warehouse_not_found'],
      ['key is not a uuid', { [wh[1]!]: 4, nope: 1 }, 'warehouse_not_found'],
      ['negative', { [wh[1]!]: 4, [wh[0]!]: -1 }, 'invalid_quantity'],
      ['above the cap', { [wh[1]!]: 4, [wh[0]!]: 1000001 }, 'invalid_quantity'],
      ['not an integer', { [wh[1]!]: 4, [wh[0]!]: 1.5 }, 'invalid_quantity'],
      ['a string', { [wh[1]!]: 4, [wh[0]!]: '5' }, 'invalid_quantity'],
      ['null', { [wh[1]!]: 4, [wh[0]!]: null }, 'invalid_quantity'],
      ['empty object', {}, 'invalid_quantity'],
    ];
    for (const [name, body, code] of bad) {
      expect(msg(await setStock(owner.client, v, body)), name).toBe(code);
      expect(await quantities(v), name).toEqual(before.q);
      expect(await stockOf(v), name).toBe(before.total);
    }
    expect(msg(await call(owner.client, 'admin_set_variant_warehouse_stock', { p_variant_id: v, p_quantities: [1, 2] }))).toBe('invalid_quantity');
    expect(msg(await call(owner.client, 'admin_set_variant_warehouse_stock', { p_variant_id: v, p_quantities: null }))).toBe('invalid_quantity');
    expect((await movements(shop.id, 'admin_set')).length).toBe(before.journal);

    // Good batch: only the listed warehouses change; 1 000 000 is allowed; the result lists every warehouse of the variant.
    const ok = await setStock(owner.client, v, { [wh[1]!]: 4, [wh[0]!]: 1000000 });
    expect(msg(ok)).toBeNull();
    expect(obj(ok)).toMatchObject({ id: v, stock_quantity: 1000004, quantities: { [wh[0]!]: 1000000, [wh[1]!]: 4 } });
    expect(await quantities(v)).toEqual({ [wh[0]!]: 1000000, [wh[1]!]: 4 });
    const rows = await movements(shop.id, 'admin_set', v);
    expect(rows.map((m) => [m.warehouse_id, m.delta]).sort()).toEqual([[wh[0], 999995], [wh[1], 4]].sort());
    // An unchanged value writes no movement; keys that are not mentioned are not touched.
    expect(msg(await setStock(owner.client, v, { [wh[1]!]: 4 }))).toBeNull();
    expect((await movements(shop.id, 'admin_set', v)).length).toBe(2);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 1000000, [wh[1]!]: 4 });
    expect(msg(await setStock(owner.client, v, { [wh[0]!]: 0, [wh[1]!]: 0 }))).toBeNull();
    expect(await stockOf(v)).toBe(0);
    expect(await statusOf(v)).toBe('out_of_stock');
    expect(await inconsistent(shop.id)).toBe('0');
  });

  it('add: 1..1 000 000 per call, the warehouse keeps at most 1 000 000, journal admin_add', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    for (const delta of [0, -1, 1000001]) expect(msg(await addStock(owner.client, v, wh[1]!, delta)), String(delta)).toBe('invalid_quantity');
    expect(msg(await call(owner.client, 'admin_add_variant_warehouse_stock', { p_variant_id: v, p_warehouse_id: wh[1], p_delta: null }))).toBe('invalid_quantity');
    expect(msg(await addStock(owner.client, v, randomUUID(), 1))).toBe('warehouse_not_found');
    const a = await addStock(owner.client, v, wh[1]!, 3);
    expect(obj(a)).toMatchObject({ id: v, warehouse_id: wh[1], quantity: 3, stock_quantity: 8 });
    expect(obj(await addStock(owner.client, v, wh[0]!, 2))).toMatchObject({ quantity: 7, stock_quantity: 10 });
    expect(msg(await addStock(owner.client, v, wh[0]!, 999994))).toBe('invalid_quantity'); // 7 + 999994 > 1 000 000
    expect(msg(await addStock(owner.client, v, wh[0]!, 999993))).toBeNull(); // exactly 1 000 000
    expect(await quantities(v)).toEqual({ [wh[0]!]: 1000000, [wh[1]!]: 3 });
    const rows = await movements(shop.id, 'admin_add', v);
    expect(rows.map((m) => [m.warehouse_id, m.delta]).sort()).toEqual([[wh[1], 3], [wh[0], 2], [wh[0], 999993]].sort());
    expect(await inconsistent(shop.id)).toBe('0');
  });

  it('transfer: the total does not change, two movements, every refusal leaves everything as it was', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 3);
    const v = shop.variants[0]!.id;
    const snapshot = async () => [await quantities(v), await stockOf(v), (await movements(shop.id, 'transfer_out')).length];
    const before = await snapshot();
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[0]!, 1))).toBe('invalid_transfer');
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[1]!, 0))).toBe('invalid_transfer');
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[1]!, -3))).toBe('invalid_transfer');
    expect(msg(await call(owner.client, 'admin_transfer_variant_stock', { p_variant_id: v, p_from: wh[0], p_to: wh[1], p_quantity: null }))).toBe('invalid_transfer');
    expect(msg(await call(owner.client, 'admin_transfer_variant_stock', { p_variant_id: v, p_from: null, p_to: wh[1], p_quantity: 1 }))).toBe('invalid_transfer');
    expect(msg(await transfer(owner.client, v, wh[0]!, randomUUID(), 1))).toBe('warehouse_not_found');
    const over = await transfer(owner.client, v, wh[0]!, wh[1]!, 6);
    expect(msg(over)).toBe('insufficient_stock');
    expect(detail(over)).toEqual({ available: 5 });
    const empty = await transfer(owner.client, v, wh[1]!, wh[2]!, 1); // the source has no row at all
    expect(msg(empty)).toBe('insufficient_stock');
    expect(detail(empty)).toEqual({ available: 0 });
    expect(await snapshot()).toEqual(before);

    const ok = await transfer(owner.client, v, wh[0]!, wh[1]!, 3);
    expect(msg(ok)).toBeNull();
    expect(obj(ok)).toMatchObject({ id: v, from: { warehouse_id: wh[0], quantity: 2 }, to: { warehouse_id: wh[1], quantity: 3 }, stock_quantity: 5 });
    expect(await quantities(v)).toEqual({ [wh[0]!]: 2, [wh[1]!]: 3 });
    expect(await stockOf(v)).toBe(5);
    const out = await movements(shop.id, 'transfer_out', v);
    const inn = await movements(shop.id, 'transfer_in', v);
    expect(out.map((m) => [m.warehouse_id, m.delta])).toEqual([[wh[0], -3]]);
    expect(inn.map((m) => [m.warehouse_id, m.delta])).toEqual([[wh[1], 3]]);
    expect(out[0]!.operation_key.replace(/:out$/, '')).toBe(inn[0]!.operation_key.replace(/:in$/, ''));
    // Everything out: the source keeps a zero row.
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[2]!, 2))).toBeNull();
    expect(await quantities(v)).toEqual({ [wh[0]!]: 0, [wh[1]!]: 3, [wh[2]!]: 2 });
    // The cap of the target.
    expect(msg(await addStock(owner.client, v, wh[1]!, 999997))).toBeNull(); // 1 000 000
    expect(msg(await transfer(owner.client, v, wh[2]!, wh[1]!, 1))).toBe('invalid_quantity');
    expect(await inconsistent(shop.id)).toBe('0');
  });

  it('a disabled warehouse is not part of the total: its stock can be changed but is not sold; moving it out sells it', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await setActive(owner.client, wh[1]!, false))).toBeNull();
    expect(msg(await setStock(owner.client, v, { [wh[1]!]: 10 }))).toBeNull();
    expect(msg(await addStock(owner.client, v, wh[1]!, 5))).toBeNull();
    expect(await quantities(v)).toEqual({ [wh[0]!]: 5, [wh[1]!]: 15 });
    expect(await stockOf(v)).toBe(5);
    expect(msg(await transfer(owner.client, v, wh[1]!, wh[0]!, 4))).toBeNull();
    expect(await stockOf(v)).toBe(9);
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[1]!, 9))).toBeNull();
    expect(await stockOf(v)).toBe(0);
    expect(await statusOf(v)).toBe('out_of_stock');
    expect(await inconsistent(shop.id)).toBe('0');
    expect(await negatives(shop.id)).toBe('0');
  });

  it('variant_warehouse_stock.stock_status uses the thresholds of product_variants: 0 / 1-2 / >= 3', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 0 }], 1);
    const v = shop.variants[0]!.id;
    for (const [qty, status] of [[0, 'out_of_stock'], [1, 'low_stock'], [2, 'low_stock'], [3, 'in_stock'], [50, 'in_stock']] as const) {
      expect(msg(await setStock(owner.client, v, { [wh[0]!]: qty }))).toBeNull();
      const { data } = await admin.from('variant_warehouse_stock').select('stock_status').eq('variant_id', v).eq('warehouse_id', wh[0]!).single();
      expect(data!.stock_status, String(qty)).toBe(status);
      expect(await statusOf(v), String(qty)).toBe(status);
    }
  });

  it('a variant of another shop is variant_not_found; the foreign warehouse of the own shop is warehouse_not_found', async () => {
    const A = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 1);
    const B = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 1);
    expect(msg(await setStock(A.owner.client, B.shop.variants[0]!.id, { [B.wh[0]!]: 1 }))).toBe('variant_not_found');
    expect(msg(await addStock(A.owner.client, B.shop.variants[0]!.id, B.wh[0]!, 1))).toBe('variant_not_found');
    expect(msg(await setStock(A.owner.client, A.shop.variants[0]!.id, { [B.wh[0]!]: 1 }))).toBe('warehouse_not_found');
    expect(msg(await addStock(A.owner.client, A.shop.variants[0]!.id, B.wh[0]!, 1))).toBe('warehouse_not_found');
    expect(msg(await transfer(A.owner.client, A.shop.variants[0]!.id, A.wh[0]!, B.wh[0]!, 1))).toBe('warehouse_not_found');
    expect(await quantities(B.shop.variants[0]!.id)).toEqual({ [B.wh[0]!]: 5 });
  });
});

describe('races', () => {
  it('two parallel transfers from one warehouse for more than it holds: exactly one is applied', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    const res = await Promise.all([transfer(owner.client, v, wh[0]!, wh[1]!, 4), transfer(owner.client, v, wh[0]!, wh[1]!, 4)]);
    const summary = JSON.stringify(res.map(msg));
    expect(res.filter((r) => !r.error), summary).toHaveLength(1);
    expect(res.filter((r) => msg(r) === 'insufficient_stock'), summary).toHaveLength(1);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 1, [wh[1]!]: 4 });
    expect(await stockOf(v)).toBe(5);
    expect(await negatives(shop.id)).toBe('0');
  });

  it('many parallel transfers never take the source below zero and never change the total', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 10 }], 2);
    const v = shop.variants[0]!.id;
    const res = await Promise.all(Array.from({ length: 8 }, () => transfer(owner.client, v, wh[0]!, wh[1]!, 3)));
    const ok = res.filter((r) => !r.error).length;
    expect(ok).toBe(3);
    expect(res.filter((r) => msg(r) === 'insufficient_stock')).toHaveLength(5);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 1, [wh[1]!]: 9 });
    expect(await stockOf(v)).toBe(10);
  });

  it('parallel adds lose no update', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 0 }], 2);
    const v = shop.variants[0]!.id;
    const res = await Promise.all(Array.from({ length: 12 }, (_, i) => addStock(owner.client, v, wh[i % 2]!, 1)));
    expect(res.map(msg)).toEqual(Array(12).fill(null));
    expect(await quantities(v)).toEqual({ [wh[0]!]: 6, [wh[1]!]: 6 });
    expect(await stockOf(v)).toBe(12);
    expect(await movements(shop.id, 'admin_add', v)).toHaveLength(12);
  });

  it('transfer || set || add on the same variant: all finish (no deadlock), the totals stay consistent', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 20 }, { flavor: 'B', stock: 20 }], 3);
    const [a, b] = shop.variants;
    const jobs: Array<Promise<Rpc>> = [];
    for (let i = 0; i < 4; i += 1) {
      jobs.push(transfer(owner.client, a!.id, wh[0]!, wh[1]!, 2));
      jobs.push(transfer(owner.client, a!.id, wh[1]!, wh[2]!, 1));
      jobs.push(setStock(owner.client, a!.id, { [wh[2]!]: 5 + i }));
      jobs.push(addStock(owner.client, a!.id, wh[1]!, 1));
      jobs.push(transfer(owner.client, b!.id, wh[0]!, wh[2]!, 1));
    }
    const res = await Promise.all(jobs);
    for (const r of res) expect(msg(r) ?? 'ok', JSON.stringify(res.map(msg))).toMatch(/^(ok|insufficient_stock)$/);
    expect(await inconsistent(shop.id)).toBe('0');
    expect(await negatives(shop.id)).toBe('0');
  });

  it('disabling / enabling a warehouse || stock writes: no deadlock, totals consistent', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 10 }, { flavor: 'B', stock: 10 }], 3);
    const [a, b] = shop.variants;
    const jobs: Array<Promise<Rpc>> = [];
    for (let i = 0; i < 5; i += 1) {
      jobs.push(setActive(owner.client, wh[1]!, i % 2 === 1));
      jobs.push(setStock(owner.client, a!.id, { [wh[1]!]: i, [wh[2]!]: i + 1 }));
      jobs.push(addStock(owner.client, b!.id, wh[1]!, 1));
      jobs.push(transfer(owner.client, a!.id, wh[0]!, wh[1]!, 1));
    }
    const res = await Promise.all(jobs);
    for (const r of res) expect(msg(r) ?? 'ok', JSON.stringify(res.map(msg))).toMatch(/^(ok|insufficient_stock)$/);
    expect(await inconsistent(shop.id)).toBe('0');
    expect(await negatives(shop.id)).toBe('0');
  });

  it('administration || checkout: no lock cycle through the shop row (orders and journal rows reference shops)', async () => {
    // Checkout holds variant locks and then inserts an order, which takes FOR KEY SHARE on the shop row. The administration
    // functions lock the shop row FOR NO KEY UPDATE (compatible) and then wait for the variant locks. With FOR UPDATE on the shop
    // this was a cycle that only a statement timeout ended. Checkout is called through the RPC with the first warehouse: while
    // the option is on it takes from that warehouse, while it is off the argument is ignored.
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 60 }, { flavor: 'B', stock: 60 }], 2);
    expect(msg(await toggle(owner.client, shop.id, false))).toBeNull();
    const buy = (i: number) =>
      call(admin, 'create_order_v2', {
        p_shop_slug: shop.slug, p_customer_tg_id: newTelegramUserId(), p_customer_snapshot: {}, p_items: [{ variant_id: shop.variants[i % 2]!.id, quantity: 1 }],
        p_idempotency_key: randomUUID(), p_request_hash: 'h', p_fulfillment_method: 'pickup', p_delivery_address: null, p_comment: '',
        p_expected_currency: 'RUB', p_expected_total_minor: null, p_warehouse_id: wh[0],
      });
    const buys: Array<ReturnType<typeof buy>> = [];
    const toggles: Array<Promise<Rpc>> = [];
    for (let i = 0; i < 8; i += 1) {
      buys.push(buy(i));
      toggles.push(toggle(owner.client, shop.id, i % 2 === 0));
    }
    const [bought, switched] = await Promise.all([Promise.all(buys), Promise.all(toggles)]);
    expect(bought.map(msg), JSON.stringify(bought.map(msg))).toEqual(Array(8).fill(null));
    // A switch OFF is refused while an order placed at a warehouse is still open: that is the only refusal allowed.
    for (const r of switched) expect(msg(r) ?? 'ok', JSON.stringify(switched.map(msg))).toMatch(/^(ok|open_warehouse_orders)$/);
  });

  it('switching OFF || stock writes: no deadlock; whatever wins, the shop ends consistent', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 10 }], 2);
    const v = shop.variants[0]!.id;
    const jobs: Array<Promise<Rpc>> = [toggle(owner.client, shop.id, false)];
    for (let i = 0; i < 4; i += 1) {
      jobs.push(addStock(owner.client, v, wh[i % 2]!, 1));
      jobs.push(transfer(owner.client, v, wh[0]!, wh[1]!, 1));
    }
    const res = await Promise.all(jobs);
    for (const r of res) expect(msg(r) ?? 'ok', JSON.stringify(res.map(msg))).toMatch(/^(ok|multi_warehouse_disabled)$/);
    expect(await flag(shop.id)).toBe(false);
    expect(await quantities(v)).toEqual({});
    expect(await negatives(shop.id)).toBe('0');
    // Every unit added before the switch is in the single total (adds never disappear, transfers do not change it).
    const added = res.slice(1).filter((r, i) => i % 2 === 0 && !r.error).length;
    expect(await stockOf(v)).toBe(10 + added);
  });
});

describe('rights: RPC', () => {
  let P: { shop: TestShop; owner: Awaited<ReturnType<typeof createOwner>>; wh: string[]; manager: Db };
  beforeAll(async () => {
    const base = await shopWithWarehouses([{ flavor: 'A', stock: 6 }, { flavor: 'B', stock: 0 }], 2);
    P = { ...base, manager: (await createMember(base.shop.id, 'manager')).client };
  });

  const snapshot = async () => ({
    flag: await flag(P.shop.id),
    whs: await warehousesOf(P.shop.id),
    q: await Promise.all(P.shop.variants.map((v) => quantities(v.id))),
    totals: await Promise.all(P.shop.variants.map((v) => stockOf(v.id))),
    journal: (await admin.from('inventory_movements').select('id').eq('shop_id', P.shop.id)).data!.length,
  });

  /** Every function with arguments for shop P. */
  const calls = (db: Db): Array<[string, Promise<Rpc>]> => [
    ['admin_set_multi_warehouse', toggle(db, P.shop.id, false)],
    ['admin_upsert_warehouse', upsert(db, P.shop.id, null, 'Чужой')],
    ['admin_upsert_warehouse (rename)', upsert(db, P.shop.id, P.wh[0]!, 'Переименован')],
    ['admin_set_warehouse_active', setActive(db, P.wh[1]!, false)],
    ['admin_delete_warehouse', remove(db, P.wh[1]!)],
    ['admin_reorder_warehouses', reorder(db, P.shop.id, [P.wh[1]!, P.wh[0]!])],
    ['admin_set_variant_warehouse_stock', setStock(db, P.shop.variants[0]!.id, { [P.wh[1]!]: 9 })],
    ['admin_add_variant_warehouse_stock', addStock(db, P.shop.variants[0]!.id, P.wh[1]!, 1)],
    ['admin_transfer_variant_stock', transfer(db, P.shop.variants[0]!.id, P.wh[0]!, P.wh[1]!, 1)],
    ['admin_variant_warehouse_stock', call(db, 'admin_variant_warehouse_stock', { p_shop_id: P.shop.id })],
  ];
  const EXPECT_FOR_STRANGER: Record<string, string> = {
    admin_set_multi_warehouse: 'shop_not_found',
    admin_upsert_warehouse: 'shop_not_found',
    'admin_upsert_warehouse (rename)': 'shop_not_found',
    admin_set_warehouse_active: 'warehouse_not_found',
    admin_delete_warehouse: 'warehouse_not_found',
    admin_reorder_warehouses: 'shop_not_found',
    admin_set_variant_warehouse_stock: 'variant_not_found',
    admin_add_variant_warehouse_stock: 'variant_not_found',
    admin_transfer_variant_stock: 'variant_not_found',
    admin_variant_warehouse_stock: 'shop_not_found',
  };

  it('the owner of another shop, a signed-in user without membership and a platform admin at aal1: refused, nothing changes', async () => {
    const before = await snapshot();
    for (const [who, db] of [['owner of another shop', ownerT], ['plain user', plain], ['platform admin aal1', paAal1.client]] as const) {
      for (const [name, promise] of calls(db)) expect(msg(await promise), `${who}: ${name}`).toBe(EXPECT_FOR_STRANGER[name]);
    }
    expect(await snapshot()).toEqual(before);
  });

  it('anon has no EXECUTE on any of them', async () => {
    const before = await snapshot();
    for (const [name, promise] of calls(anon())) expect(msg(await promise), name).toMatch(DENIED);
    expect(await snapshot()).toEqual(before);
  });

  it('the manager and the platform admin at aal2 may read the exact numbers; the manager may do everything the owner may', async () => {
    const exact = [{ variant_id: P.shop.variants[0]!.id, warehouse_id: P.wh[0], quantity: 6 }];
    expect((await call(P.manager, 'admin_variant_warehouse_stock', { p_shop_id: P.shop.id })).data).toEqual(exact);
    expect((await call(P.owner.client, 'admin_variant_warehouse_stock', { p_shop_id: P.shop.id })).data).toEqual(exact);
    expect((await call(pa.client, 'admin_variant_warehouse_stock', { p_shop_id: P.shop.id })).data).toEqual(exact);

    const v = P.shop.variants[0]!.id;
    expect(msg(await upsert(P.manager, P.shop.id, null, 'Склад менеджера'))).toBeNull();
    expect(msg(await addStock(P.manager, v, P.wh[1]!, 2))).toBeNull();
    expect(msg(await transfer(P.manager, v, P.wh[1]!, P.wh[0]!, 1))).toBeNull();
    expect(msg(await setStock(P.manager, v, { [P.wh[1]!]: 1 }))).toBeNull();
    expect(msg(await reorder(P.manager, P.shop.id, (await warehousesOf(P.shop.id)).map((w) => w.id).reverse()))).toBeNull();
    expect(msg(await setActive(P.manager, P.wh[1]!, true))).toBeNull();
    expect(await inconsistent(P.shop.id)).toBe('0');
    // ... and the owner too: switch OFF and ON again.
    expect(msg(await toggle(P.owner.client, P.shop.id, false))).toBeNull();
    expect(msg(await toggle(P.manager, P.shop.id, true))).toBeNull();
    expect(await flag(P.shop.id)).toBe(true);
  });
});

describe('rights: REST (PostgREST with the real roles)', () => {
  let P: { shop: TestShop; owner: Awaited<ReturnType<typeof createOwner>>; wh: string[]; manager: Db };
  beforeAll(async () => {
    const base = await shopWithWarehouses([{ flavor: 'A', stock: 6 }, { flavor: 'B', stock: 1 }], 2);
    P = { ...base, manager: (await createMember(base.shop.id, 'manager')).client };
    // Warehouse 2 is disabled and holds stock: buyers must not see it.
    expect(msg(await setStock(P.owner.client, P.shop.variants[0]!.id, { [P.wh[1]!]: 4 }))).toBeNull();
    expect(msg(await setActive(P.owner.client, P.wh[1]!, false))).toBeNull();
  });

  const buyers = (): Array<[string, Db]> => [['anon', anon()], ['signed-in non-member', plain], ['owner of another shop', ownerT]];

  it('buyers read only the ACTIVE warehouses of a live shop, only the public columns', async () => {
    for (const [who, db] of buyers()) {
      const { data, error } = await db.from('shop_warehouses').select('id, shop_id, name, address, description, sort_order').eq('shop_id', P.shop.id).order('sort_order');
      expect(error, who).toBeNull();
      expect(data, who).toEqual([{ id: P.wh[0], shop_id: P.shop.id, name: 'Основной склад', address: null, description: null, sort_order: 0 }]);
    }
    // Both client roles have the same column grant: everything outside it is refused (select * included), members too.
    for (const [who, db] of [...buyers(), ['owner', P.owner.client], ['manager', P.manager]] as Array<[string, Db]>) {
      expect((await db.from('shop_warehouses').select('*').eq('shop_id', P.shop.id)).error?.message ?? '', who).toMatch(DENIED);
      expect((await db.from('shop_warehouses').select('created_at').eq('shop_id', P.shop.id)).error?.message ?? '', who).toMatch(DENIED);
      expect((await db.from('shop_warehouses').select('updated_at').eq('shop_id', P.shop.id)).error?.message ?? '', who).toMatch(DENIED);
    }
  });

  it('members read all warehouses of their shop (also the disabled one) and nothing of another shop', async () => {
    for (const db of [P.owner.client, P.manager]) {
      const { data, error } = await db.from('shop_warehouses').select('id, is_active').eq('shop_id', P.shop.id).order('sort_order');
      expect(error).toBeNull();
      expect(data).toEqual([{ id: P.wh[0], is_active: true }, { id: P.wh[1], is_active: false }]);
    }
    const foreign = await ownerT.from('shop_warehouses').select('id').eq('id', P.wh[1]!);
    expect(foreign.data).toEqual([]);
  });

  it('variant_warehouse_stock gives buyers the status of the active warehouse and never the number', async () => {
    const [a, b] = P.shop.variants;
    for (const [who, db] of buyers()) {
      const { data, error } = await db.from('variant_warehouse_stock').select('variant_id, warehouse_id, shop_id, stock_status').eq('shop_id', P.shop.id).order('stock_status');
      expect(error, who).toBeNull();
      expect(data, who).toEqual([
        { variant_id: b!.id, warehouse_id: P.wh[0], shop_id: P.shop.id, stock_status: 'low_stock' },
        { variant_id: a!.id, warehouse_id: P.wh[0], shop_id: P.shop.id, stock_status: 'in_stock' },
      ].sort((x, y) => x.stock_status.localeCompare(y.stock_status)));
      for (const row of data!) expect(Object.keys(row).sort(), who).toEqual(['shop_id', 'stock_status', 'variant_id', 'warehouse_id']);
      // The number is neither selectable, nor filterable, nor sortable, nor reachable through select *.
      expect((await db.from('variant_warehouse_stock').select('quantity').eq('shop_id', P.shop.id)).error?.message ?? '', who).toMatch(DENIED);
      expect((await db.from('variant_warehouse_stock').select('variant_id').eq('quantity', 6)).error?.message ?? '', who).toMatch(DENIED);
      expect((await db.from('variant_warehouse_stock').select('variant_id').gt('quantity', 0)).error?.message ?? '', who).toMatch(DENIED);
      expect((await db.from('variant_warehouse_stock').select('variant_id').order('quantity')).error?.message ?? '', who).toMatch(DENIED);
      const star = await db.from('variant_warehouse_stock').select('*').eq('shop_id', P.shop.id);
      expect(JSON.stringify(star.data ?? null), who).not.toMatch(/quantity/);
    }
    // Even the members of the shop read numbers only through the RPC.
    for (const db of [P.owner.client, P.manager]) {
      expect((await db.from('variant_warehouse_stock').select('quantity').eq('shop_id', P.shop.id)).error?.message ?? '').toMatch(DENIED);
    }
  });

  it('a variant of an unpublished product is not visible to buyers', async () => {
    const { shop, owner } = await shopWithWarehouses([{ flavor: 'A', stock: 3 }], 1);
    expect((await anon().from('variant_warehouse_stock').select('variant_id').eq('shop_id', shop.id)).data).toHaveLength(1);
    expect((await admin.from('products').update({ is_published: false }).eq('id', shop.productId)).error).toBeNull();
    expect((await anon().from('variant_warehouse_stock').select('variant_id').eq('shop_id', shop.id)).data).toEqual([]);
    expect((await owner.client.rpc('admin_variant_warehouse_stock', { p_shop_id: shop.id })).data).toHaveLength(1);
  });

  it('a shop that is not live shows nothing to buyers', async () => {
    const shop = await createTestShop({ mode: 'preview', variants: [{ flavor: 'A', stock: 3 }] });
    const owner = await createOwner(shop.id);
    expect(msg(await toggle(owner.client, shop.id, true))).toBeNull();
    expect((await anon().from('shop_warehouses').select('id').eq('shop_id', shop.id)).data).toEqual([]);
    expect((await anon().from('variant_warehouse_stock').select('variant_id').eq('shop_id', shop.id)).data).toEqual([]);
    expect((await owner.client.from('shop_warehouses').select('id').eq('shop_id', shop.id)).data).toHaveLength(1);
  });

  it('nobody writes the tables or the flag directly', async () => {
    const [a] = P.shop.variants;
    const before = [await warehousesOf(P.shop.id), await quantities(a!.id), await flag(P.shop.id)];
    const roles: Array<[string, Db]> = [['anon', anon()], ['plain', plain], ['owner of another shop', ownerT], ['owner', P.owner.client], ['manager', P.manager]];
    for (const [who, db] of roles) {
      const errors = [
        (await db.from('shop_warehouses').insert({ shop_id: P.shop.id, name: `Прямой ${who}` })).error,
        (await db.from('shop_warehouses').update({ name: 'Взлом' }).eq('id', P.wh[0]!)).error,
        (await db.from('shop_warehouses').update({ is_active: false }).eq('id', P.wh[0]!)).error,
        (await db.from('shop_warehouses').delete().eq('id', P.wh[0]!)).error,
        (await db.from('variant_warehouse_stock').insert({ shop_id: P.shop.id, variant_id: a!.id, warehouse_id: P.wh[1]!, quantity: 999 })).error,
        (await db.from('variant_warehouse_stock').update({ quantity: 999 }).eq('variant_id', a!.id)).error,
        (await db.from('variant_warehouse_stock').delete().eq('variant_id', a!.id)).error,
        (await db.from('shops').update({ multi_warehouse: false } as never).eq('id', P.shop.id)).error,
      ];
      for (const [i, e] of errors.entries()) expect(e?.message ?? 'no error', `${who} #${i}`).toMatch(DENIED);
    }
    expect([await warehousesOf(P.shop.id), await quantities(a!.id), await flag(P.shop.id)]).toEqual(before);
  });

  it('the public catalogue of a shop without the option has the same shape as before', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 4 }] });
    const { data, error } = await anon()
      .from('products')
      .select('id, name, product_variants(id, flavor, color, stock_status, is_active, sort_order)')
      .eq('shop_id', shop.id);
    expect(error).toBeNull();
    expect(Object.keys((data![0] as unknown as { product_variants: Array<Record<string, unknown>> }).product_variants[0]!).sort()).toEqual(
      ['color', 'flavor', 'id', 'is_active', 'sort_order', 'stock_status'],
    );
    // No column-level SELECT grant appeared on product_variants (that is the later Contract step, as in stock-status.test.ts).
    const acl = await sql(`select count(*) from pg_attribute a where a.attrelid = 'public.product_variants'::regclass and a.attacl is not null
      and exists (select 1 from aclexplode(a.attacl) x where x.privilege_type = 'SELECT');`);
    expect(acl).toBe('0');
    const row = await anon().from('shops').select('multi_warehouse').eq('id', shop.id).single();
    expect(row.data).toEqual({ multi_warehouse: false });
  });

  it('the privileges of the new tables are exactly the intended ones', async () => {
    const tbl = await sql(`select table_name || ':' || grantee || ':' || privilege_type from information_schema.role_table_grants
      where table_schema = 'public' and table_name in ('shop_warehouses', 'variant_warehouse_stock') and grantee in ('anon', 'authenticated', 'PUBLIC')
      order by 1;`);
    expect(tbl.split(/\r?\n/).filter(Boolean)).toEqual([]); // no table-level privilege for any client role
    const cols = await sql(`select table_name || '.' || column_name || ':' || grantee || ':' || privilege_type from information_schema.column_privileges
      where table_schema = 'public' and table_name in ('shop_warehouses', 'variant_warehouse_stock') and grantee in ('anon', 'authenticated')
      order by 1;`);
    const both = (table: string, columns: string[]) => columns.flatMap((c) => [`${table}.${c}:anon:SELECT`, `${table}.${c}:authenticated:SELECT`]);
    expect(cols.split(/\r?\n/).filter(Boolean).sort()).toEqual(
      [
        ...both('shop_warehouses', ['id', 'shop_id', 'name', 'address', 'description', 'sort_order', 'is_active']),
        ...both('variant_warehouse_stock', ['variant_id', 'warehouse_id', 'shop_id', 'stock_status']),
      ].sort(),
    );
    const rls = await sql(`select relname || ':' || relrowsecurity from pg_class where relname in ('shop_warehouses', 'variant_warehouse_stock') and relnamespace = 'public'::regnamespace order by 1;`);
    expect(rls.split(/\r?\n/)).toEqual(['shop_warehouses:true', 'variant_warehouse_stock:true']);
    const fn = await sql(`select count(*) from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('sync_variant_total', 'sync_shop_totals', 'shop_open_warehouse_orders', 'warehouse_has_orders')
      and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'));`);
    expect(fn).toBe('0');
  });
});

describe('deleting a shop removes its warehouses', () => {
  const fill = async (opts: { isDemo: boolean }) => {
    const shop = await createTestShop({ isDemo: opts.isDemo, variants: [{ flavor: 'A', stock: 5 }, { flavor: 'B', stock: 3 }] });
    const owner = await createOwner(shop.id);
    expect(msg(await toggle(owner.client, shop.id, true))).toBeNull();
    expect(msg(await upsert(owner.client, shop.id, null, 'Второй склад', 'Адрес', 'Часы'))).toBeNull();
    const wh = (await warehousesOf(shop.id)).map((w) => w.id);
    expect(msg(await setStock(owner.client, shop.variants[0]!.id, { [wh[1]!]: 4 }))).toBeNull();
    expect(msg(await transfer(owner.client, shop.variants[1]!.id, wh[0]!, wh[1]!, 1))).toBeNull();
    expect(msg(await setActive(owner.client, wh[1]!, false))).toBeNull();
    expect(Number(await sql(`select count(*) from public.variant_warehouse_stock where shop_id = '${shop.id}';`))).toBeGreaterThan(0);
    return { shop, owner };
  };
  const gone = async (id: string) => {
    expect((await admin.from('shops').select('id').eq('id', id).maybeSingle()).data).toBeNull();
    expect(JSON.parse(await sql(`select private.shop_leftover_rows('${id}');`))).toEqual({});
    for (const t of ['shop_warehouses', 'variant_warehouse_stock', 'inventory_movements']) {
      expect(await sql(`select count(*) from public.${t} where shop_id = '${id}';`), t).toBe('0');
    }
  };

  it('a DEMO shop with the option on, warehouses, stock and journal is deleted completely', async () => {
    const { shop } = await fill({ isDemo: true });
    const res = await callAdminFunction('platform-admin', pa.client, { action: 'demo-delete', shopId: shop.id, confirmSlug: shop.slug });
    expect(res.status, res.text).toBe(200);
    expect(res.body!.deletion).toMatchObject({ status: 'deleted' });
    await gone(shop.id);
  });

  it('a LIVE shop (step-up with a fresh TOTP code) is deleted completely', async () => {
    const { shop } = await fill({ isDemo: false });
    const challenged = await callAdminFunction('platform-admin', pa.client, { action: 'shop-delete-challenge', shopId: shop.id });
    expect(challenged.status, challenged.text).toBe(200);
    await verifyTotp(pa.client, pa.factorId!, pa.totpSecret!);
    const res = await callAdminFunction('platform-admin', pa.client, { action: 'shop-delete', shopId: shop.id, confirmSlug: shop.slug });
    expect(res.status, res.text).toBe(200);
    expect(res.body!.deletion).toMatchObject({ status: 'deleted' });
    await gone(shop.id);
  });

  it('with the option switched off again (warehouses left, no stock rows) the deletion also passes', async () => {
    const { shop, owner } = await fill({ isDemo: true });
    expect(msg(await toggle(owner.client, shop.id, false))).toBeNull();
    expect(await warehousesOf(shop.id)).toHaveLength(2);
    const res = await callAdminFunction('platform-admin', pa.client, { action: 'demo-delete', shopId: shop.id, confirmSlug: shop.slug });
    expect(res.status, res.text).toBe(200);
    await gone(shop.id);
  });
});
