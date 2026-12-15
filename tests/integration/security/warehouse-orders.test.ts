// Several warehouses per shop, part 2 (20261208090100): orders by warehouse - checkout (create_order_v2 with p_warehouse_id),
// cancellation, order_to_json, DEMO clone, deleting a warehouse / a shop with orders. LOCAL / CI STACK ONLY.
// Checkout is called through the RPC with the service role (the Edge Function does not know the warehouse yet: next task).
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
} from '../helpers';
import { cleanupSecurity, psqlAsync, sleep } from './sec-helpers';

type Rpc = { data: unknown; error: { message: string; details?: string | null } | null };
const call = (db: Db, fn: string, args: Record<string, unknown>) => db.rpc(fn as never, args as never) as unknown as Promise<Rpc>;
const msg = (r: Rpc) => r.error?.message ?? null;
const obj = (r: Rpc) => r.data as Record<string, unknown>;
const detail = (r: Rpc) => JSON.parse(r.error?.details ?? 'null') as unknown;
const DENIED = /permission denied/i;

async function sql(q: string): Promise<string> {
  const r = await psqlAsync(q);
  if (r.code !== 0) throw new Error(`psql failed: ${r.err}`);
  return r.out;
}

const toggle = (db: Db, shopId: string, enabled: boolean) => call(db, 'admin_set_multi_warehouse', { p_shop_id: shopId, p_enabled: enabled });
const upsert = (db: Db, shopId: string, name: string, address: string | null = null, description: string | null = null) =>
  call(db, 'admin_upsert_warehouse', { p_shop_id: shopId, p_warehouse_id: null, p_name: name, p_address: address, p_description: description });
const rename = (db: Db, shopId: string, id: string, name: string, address: string | null = null) =>
  call(db, 'admin_upsert_warehouse', { p_shop_id: shopId, p_warehouse_id: id, p_name: name, p_address: address, p_description: null });
const setActive = (db: Db, id: string, active: boolean) => call(db, 'admin_set_warehouse_active', { p_warehouse_id: id, p_active: active });
const remove = (db: Db, id: string) => call(db, 'admin_delete_warehouse', { p_warehouse_id: id });
const setStock = (db: Db, variantId: string, quantities: Record<string, unknown>) =>
  call(db, 'admin_set_variant_warehouse_stock', { p_variant_id: variantId, p_quantities: quantities });
const addStock = (db: Db, variantId: string, warehouseId: string, delta: number) =>
  call(db, 'admin_add_variant_warehouse_stock', { p_variant_id: variantId, p_warehouse_id: warehouseId, p_delta: delta });
const transfer = (db: Db, variantId: string, from: string, to: string, quantity: number) =>
  call(db, 'admin_transfer_variant_stock', { p_variant_id: variantId, p_from: from, p_to: to, p_quantity: quantity });
const setStatus = (db: Db, orderId: string, status: string) => call(db, 'admin_set_order_status', { p_order_id: orderId, p_status: status });

type Line = { variantId: string; quantity: number };
/** create_order_v2 as the checkout Edge Function calls it (service role). `warehouse: undefined` = the argument is not sent at all. */
function placeOrder(shop: TestShop, lines: Line[], opts: { warehouse?: string | null; key?: string; tg?: number; hash?: string } = {}) {
  return call(admin, 'create_order_v2', {
    p_shop_slug: shop.slug,
    p_customer_tg_id: opts.tg ?? newTelegramUserId(),
    p_customer_snapshot: {},
    p_items: lines.map((l) => ({ variant_id: l.variantId, quantity: l.quantity })),
    p_idempotency_key: opts.key ?? randomUUID(),
    p_request_hash: opts.hash ?? 'h',
    p_fulfillment_method: 'pickup',
    p_delivery_address: null,
    p_comment: '',
    p_expected_currency: 'RUB',
    p_expected_total_minor: null,
    ...(opts.warehouse === undefined ? {} : { p_warehouse_id: opts.warehouse }),
  });
}
const orderOf = (r: Rpc) => (obj(r).order as Record<string, unknown>);
const orderId = (r: Rpc) => orderOf(r).id as string;

async function orderRow(id: string) {
  const { data, error } = await admin.from('orders').select('warehouse_id, warehouse_snapshot, status, stock_state, shop_id').eq('id', id).single();
  if (error) throw error;
  return data;
}
async function warehousesOf(shopId: string) {
  const { data, error } = await admin.from('shop_warehouses').select('*').eq('shop_id', shopId).order('sort_order').order('id');
  if (error) throw error;
  return data;
}
async function quantities(variantId: string): Promise<Record<string, number>> {
  const { data, error } = await admin.from('variant_warehouse_stock').select('warehouse_id, quantity').eq('variant_id', variantId);
  if (error) throw error;
  return Object.fromEntries(data.map((r) => [r.warehouse_id, r.quantity]));
}
async function movementsOf(orderIdValue: string) {
  const { data, error } = await admin.from('inventory_movements').select('variant_id, delta, reason, warehouse_id, operation_key').eq('order_id', orderIdValue).order('id');
  if (error) throw error;
  return data;
}
async function flag(shopId: string): Promise<boolean> {
  const { data, error } = await admin.from('shops').select('multi_warehouse').eq('id', shopId).single();
  if (error) throw error;
  return data.multi_warehouse;
}
/** Variants of the shop whose total differs from the sum over their ACTIVE warehouses (must be 0 while the option is on). */
const inconsistent = (shopId: string) =>
  sql(`select count(*) from public.product_variants v where v.shop_id = '${shopId}' and v.stock_quantity <>
    coalesce((select sum(s.quantity) from public.variant_warehouse_stock s join public.shop_warehouses w on w.id = s.warehouse_id
              where s.variant_id = v.id and w.is_active), 0);`);
const negatives = (shopId: string) =>
  sql(`select (select count(*) from public.product_variants where shop_id = '${shopId}' and stock_quantity < 0)
            + (select count(*) from public.variant_warehouse_stock where shop_id = '${shopId}' and quantity < 0);`);

/** A shop with the option ON and `count` warehouses (the first one is «Основной склад»). `wh` is in sort order. */
async function shopWithWarehouses(variants: Array<{ flavor: string; stock: number }>, count: number, opts: { isDemo?: boolean } = {}) {
  const shop = await createTestShop({ variants, ...opts });
  const owner = await createOwner(shop.id);
  expect(msg(await toggle(owner.client, shop.id, true))).toBeNull();
  for (let i = 2; i <= count; i += 1) expect(msg(await upsert(owner.client, shop.id, `Склад ${i}`, `Адрес ${i}`))).toBeNull();
  const wh = (await warehousesOf(shop.id)).map((w) => w.id);
  return { shop, owner, wh };
}

/** The signed-in owner simulated inside psql (JWT claims of the session): a transaction that can be held open. */
const asOwner = (userId: string, body: string) => `begin;
  select set_config('request.jwt.claims', '{"sub":"${userId}","role":"authenticated"}', true);
  select set_config('request.jwt.claim.sub', '${userId}', true);
  set local role authenticated;
  ${body}
  commit;`;

const OLD_ORDER_KEYS = [
  'comment', 'contact_name', 'contact_phone', 'created_at', 'currency', 'delivery_address', 'fulfillment_method', 'id', 'is_test', 'items',
  'order_number', 'shop_id', 'status', 'total_minor',
];

let pa: PlatformAdmin;
let ownerOther: Db; // owner of an unrelated shop
let plain: Db; // signed in, no membership anywhere

beforeAll(async () => {
  const other = await createTestShop({ variants: [{ flavor: 'X', stock: 1 }] });
  ownerOther = (await createOwner(other.id)).client;
  const email = `plain-${randomBytes(4).toString('hex')}@it.local`;
  const password = randomBytes(12).toString('base64url');
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  track('user', data.user.id);
  plain = anon();
  const { error: se } = await plain.auth.signInWithPassword({ email, password });
  if (se) throw se;
  pa = await createPlatformAdmin();
});
afterAll(cleanupSecurity);

describe('the option is OFF: orders, cancellation and the answer are as before', () => {
  it('an order without the argument, and with ANY warehouse id, is the same old order: nothing about warehouses anywhere', async () => {
    const foreign = await shopWithWarehouses([{ flavor: 'F', stock: 5 }], 1); // a real warehouse of ANOTHER shop
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 5 }, { flavor: 'B', stock: 4 }] });
    const [a, b] = shop.variants;
    for (const [i, warehouse] of ([undefined, null, randomUUID(), foreign.wh[0]!] as Array<string | null | undefined>).entries()) {
      const r = await placeOrder(shop, [{ variantId: a!.id, quantity: 1 }, { variantId: b!.id, quantity: 1 }], { warehouse });
      expect(msg(r), `case ${i}`).toBeNull();
      expect(obj(r).replayed).toBe(false);
      expect(Object.keys(orderOf(r)).sort(), `case ${i}`).toEqual(OLD_ORDER_KEYS);
      expect(await orderRow(orderId(r))).toMatchObject({ warehouse_id: null, warehouse_snapshot: null, stock_state: 'deducted' });
      const mv = await movementsOf(orderId(r));
      expect(mv.map((m) => [m.reason, m.delta, m.warehouse_id]).sort()).toEqual([['checkout', -1, null], ['checkout', -1, null]]);
    }
    expect([await stockOf(a!.id), await stockOf(b!.id)]).toEqual([1, 0]);
    expect((await admin.from('variant_warehouse_stock').select('variant_id').eq('shop_id', shop.id)).data).toEqual([]);
    expect(await warehousesOf(shop.id)).toEqual([]);
    // Not enough stock: the same refusal and detail as before.
    const refused = await placeOrder(shop, [{ variantId: a!.id, quantity: 2 }], { warehouse: randomUUID() });
    expect(msg(refused)).toBe('insufficient_stock');
    expect(detail(refused)).toEqual([{ variant_id: a!.id, available: 1 }]);
  });

  it('cancelling puts the units back into the single number; the journal row has no warehouse; a second cancel changes nothing', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 5 }] });
    const owner = (await createOwner(shop.id)).client;
    const v = shop.variants[0]!.id;
    const id = orderId(await placeOrder(shop, [{ variantId: v, quantity: 3 }]));
    expect(await stockOf(v)).toBe(2);
    const cancelled = await setStatus(owner, id, 'cancelled');
    expect(msg(cancelled)).toBeNull();
    expect(Object.keys(obj(cancelled)).sort()).toEqual(OLD_ORDER_KEYS);
    expect(await stockOf(v)).toBe(5);
    expect((await movementsOf(id)).map((m) => [m.reason, m.delta, m.warehouse_id])).toEqual([['checkout', -3, null], ['cancel_restore', 3, null]]);
    expect(msg(await setStatus(owner, id, 'cancelled'))).toBeNull();
    expect(await stockOf(v)).toBe(5);
    expect(await orderRow(id)).toMatchObject({ status: 'cancelled', stock_state: 'restored' });
  });
});

describe('the option is ON: placing an order', () => {
  it('without a warehouse: warehouse_required (also an explicit null); nothing changes', async () => {
    const { shop, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await placeOrder(shop, [{ variantId: v, quantity: 1 }]))).toBe('warehouse_required');
    expect(msg(await placeOrder(shop, [{ variantId: v, quantity: 1 }], { warehouse: null }))).toBe('warehouse_required');
    expect(await stockOf(v)).toBe(5);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 5 });
    expect((await admin.from('orders').select('id').eq('shop_id', shop.id)).data).toEqual([]);
  });

  it('a warehouse that is unknown, of another shop, or disabled: warehouse_unavailable', async () => {
    const A = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const B = await shopWithWarehouses([{ flavor: 'B', stock: 5 }], 1);
    const v = A.shop.variants[0]!.id;
    expect(msg(await setActive(A.owner.client, A.wh[1]!, false))).toBeNull();
    for (const warehouse of [randomUUID(), B.wh[0]!, A.wh[1]!]) {
      expect(msg(await placeOrder(A.shop, [{ variantId: v, quantity: 1 }], { warehouse }))).toBe('warehouse_unavailable');
    }
    expect(await stockOf(v)).toBe(5);
    expect((await admin.from('orders').select('id').eq('shop_id', A.shop.id)).data).toEqual([]);
  });

  it('stock is the stock OF THAT warehouse: no row = 0 (insufficient_stock, available 0); units elsewhere do not count', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 7 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await setStock(owner.client, v, { [wh[1]!]: 0 }))).toBeNull(); // a zero row ...
    const refused = await placeOrder(shop, [{ variantId: v, quantity: 1 }], { warehouse: wh[1]! });
    expect(msg(refused)).toBe('insufficient_stock');
    expect(detail(refused)).toEqual([{ variant_id: v, available: 0 }]);
    expect(await stockOf(v)).toBe(7); // ... or no row at all: the same
    expect(await quantities(v)).toEqual({ [wh[0]!]: 7, [wh[1]!]: 0 });
    expect(msg(await remove(owner.client, wh[1]!))).toBeNull();
    const third = obj(await upsert(owner.client, shop.id, 'Третий')).id as string;
    expect(msg(await placeOrder(shop, [{ variantId: v, quantity: 1 }], { warehouse: third }))).toBe('insufficient_stock');
  });

  it('a request above the stock of the warehouse is refused with THAT stock as `available`, although the total is larger', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 2 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await setStock(owner.client, v, { [wh[1]!]: 5 }))).toBeNull(); // 2 + 5 = 7 in total
    const refused = await placeOrder(shop, [{ variantId: v, quantity: 3 }], { warehouse: wh[0]! });
    expect(msg(refused)).toBe('insufficient_stock');
    expect(detail(refused)).toEqual([{ variant_id: v, available: 2 }]);
    expect(await stockOf(v)).toBe(7);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 2, [wh[1]!]: 5 });
  });

  it('success: the warehouse and the total go down, the order keeps the warehouse and a snapshot of its name and address', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 6 }, { flavor: 'B', stock: 3 }], 2);
    const [a, b] = shop.variants;
    expect(msg(await rename(owner.client, shop.id, wh[1]!, 'Северный', 'ул. Северная, 1'))).toBeNull();
    expect(msg(await setStock(owner.client, a!.id, { [wh[1]!]: 4 }))).toBeNull(); // A: 6 + 4
    const r = await placeOrder(shop, [{ variantId: a!.id, quantity: 2 }, { variantId: b!.id, quantity: 1 }], { warehouse: wh[1]! });
    // B has nothing at the second warehouse: refused as a whole, nothing was taken (atomic).
    expect(msg(r)).toBe('insufficient_stock');
    expect(await quantities(a!.id)).toEqual({ [wh[0]!]: 6, [wh[1]!]: 4 });
    expect(await stockOf(a!.id)).toBe(10);
    expect((await admin.from('orders').select('id').eq('shop_id', shop.id)).data).toEqual([]);

    const ok = await placeOrder(shop, [{ variantId: a!.id, quantity: 2 }], { warehouse: wh[1]! });
    expect(msg(ok)).toBeNull();
    const id = orderId(ok);
    expect(await quantities(a!.id)).toEqual({ [wh[0]!]: 6, [wh[1]!]: 2 });
    expect(await stockOf(a!.id)).toBe(8);
    expect(await quantities(b!.id)).toEqual({ [wh[0]!]: 3 });
    expect(await inconsistent(shop.id)).toBe('0');
    expect(await orderRow(id)).toMatchObject({ warehouse_id: wh[1], warehouse_snapshot: { name: 'Северный', address: 'ул. Северная, 1' }, stock_state: 'deducted' });
    expect(await movementsOf(id)).toEqual([{ variant_id: a!.id, delta: -2, reason: 'checkout', warehouse_id: wh[1], operation_key: `checkout:${id}:${a!.id}` }]);
    // The answer carries the warehouse, the old keys stay.
    expect(Object.keys(orderOf(ok)).sort()).toEqual([...OLD_ORDER_KEYS, 'warehouse', 'warehouse_id'].sort());
    expect(orderOf(ok)).toMatchObject({ warehouse_id: wh[1], warehouse: { name: 'Северный', address: 'ул. Северная, 1' } });

    // Later renames do not rewrite history: the snapshot is what the buyer saw.
    expect(msg(await rename(owner.client, shop.id, wh[1]!, 'Переименован', 'другой адрес'))).toBeNull();
    expect(await orderRow(id)).toMatchObject({ warehouse_snapshot: { name: 'Северный', address: 'ул. Северная, 1' } });
    const json = await call(admin, 'order_to_json', { p_order_id: id });
    expect(obj(json)).toMatchObject({ warehouse_id: wh[1], warehouse: { name: 'Северный', address: 'ул. Северная, 1' } });
  });

  it('a warehouse without an address keeps a null address in the snapshot', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 2 }], 1);
    expect(msg(await rename(owner.client, shop.id, wh[0]!, 'Без адреса', null))).toBeNull();
    const r = await placeOrder(shop, [{ variantId: shop.variants[0]!.id, quantity: 1 }], { warehouse: wh[0]! });
    expect(msg(r)).toBeNull();
    expect(orderOf(r)).toMatchObject({ warehouse: { name: 'Без адреса', address: null } });
  });

  it('an order of several lines: all of them are taken from the chosen warehouse, in one transaction', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 3 }, { flavor: 'B', stock: 3 }, { flavor: 'C', stock: 3 }], 2);
    const [a, b, c] = shop.variants;
    expect(msg(await transfer(owner.client, a!.id, wh[0]!, wh[1]!, 3))).toBeNull();
    expect(msg(await transfer(owner.client, b!.id, wh[0]!, wh[1]!, 1))).toBeNull();
    const r = await placeOrder(shop, [{ variantId: a!.id, quantity: 3 }, { variantId: b!.id, quantity: 1 }], { warehouse: wh[1]! });
    expect(msg(r)).toBeNull();
    expect(await quantities(a!.id)).toEqual({ [wh[0]!]: 0, [wh[1]!]: 0 });
    expect(await quantities(b!.id)).toEqual({ [wh[0]!]: 2, [wh[1]!]: 0 });
    expect(await quantities(c!.id)).toEqual({ [wh[0]!]: 3 });
    expect([await stockOf(a!.id), await stockOf(b!.id), await stockOf(c!.id)]).toEqual([0, 2, 3]);
    expect(await inconsistent(shop.id)).toBe('0');
    expect(await negatives(shop.id)).toBe('0');
  });

  it('idempotency: a repeat returns the same order and takes nothing twice; it does not depend on the warehouse any more', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    const tg = newTelegramUserId();
    const key = randomUUID();
    const first = await placeOrder(shop, [{ variantId: v, quantity: 2 }], { warehouse: wh[0]!, tg, key, hash: 'same' });
    expect(msg(first)).toBeNull();
    // The warehouse of the repeat is looked at only AFTER the replay branch: a warehouse disabled (or an argument forgotten)
    // since the first call never turns a repeat into an error.
    expect(msg(await setActive(owner.client, wh[0]!, false))).toBeNull();
    for (const warehouse of [wh[0]!, wh[1]!, null, undefined] as Array<string | null | undefined>) {
      const again = await placeOrder(shop, [{ variantId: v, quantity: 2 }], { warehouse, tg, key, hash: 'same' });
      expect(msg(again), String(warehouse)).toBeNull();
      expect(obj(again).replayed).toBe(true);
      expect(orderId(again)).toBe(orderId(first));
    }
    expect(msg(await placeOrder(shop, [{ variantId: v, quantity: 2 }], { warehouse: wh[0]!, tg, key, hash: 'other' }))).toBe('idempotency_conflict');
    expect(await quantities(v)).toEqual({ [wh[0]!]: 3 });
    expect((await admin.from('orders').select('id').eq('shop_id', shop.id)).data).toHaveLength(1);
  });

  it('the units at a DISABLED warehouse are not sold; enabling it again brings them back to the total', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 4 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await setStock(owner.client, v, { [wh[1]!]: 3 }))).toBeNull();
    expect(msg(await setActive(owner.client, wh[1]!, false))).toBeNull();
    expect(await stockOf(v)).toBe(4);
    const r = await placeOrder(shop, [{ variantId: v, quantity: 4 }], { warehouse: wh[0]! });
    expect(msg(r)).toBeNull();
    expect(await stockOf(v)).toBe(0);
    expect(msg(await setActive(owner.client, wh[1]!, true))).toBeNull();
    expect(await stockOf(v)).toBe(3);
    expect(await inconsistent(shop.id)).toBe('0');
  });
});

describe('the answer about an order without a warehouse is exactly the old one', () => {
  it('order_to_json of an order without a warehouse has none of the new keys, also after the option was switched on', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 5 }] });
    const owner = await createOwner(shop.id);
    const id = orderId(await placeOrder(shop, [{ variantId: shop.variants[0]!.id, quantity: 1 }]));
    const before = obj(await call(admin, 'order_to_json', { p_order_id: id }));
    expect(Object.keys(before).sort()).toEqual(OLD_ORDER_KEYS);
    expect(msg(await toggle(owner.client, shop.id, true))).toBeNull();
    const after = obj(await call(admin, 'order_to_json', { p_order_id: id }));
    expect(after).toEqual(before);
    // The member's answer to a status change has the same shape.
    const confirmed = await setStatus(owner.client, id, 'confirmed');
    expect(Object.keys(obj(confirmed)).sort()).toEqual(OLD_ORDER_KEYS);
  });
});

describe('cancelling an order puts the units where they belong', () => {
  it('order with a warehouse, option on: back to THAT warehouse, once; a disabled warehouse takes them but does not sell them', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[1]!, 3))).toBeNull(); // 2 | 3
    const id = orderId(await placeOrder(shop, [{ variantId: v, quantity: 2 }], { warehouse: wh[1]! })); // 2 | 1
    expect(await quantities(v)).toEqual({ [wh[0]!]: 2, [wh[1]!]: 1 });
    expect(msg(await setStatus(owner.client, id, 'confirmed'))).toBeNull();
    expect(msg(await setActive(owner.client, wh[1]!, false))).toBeNull(); // the warehouse of the order is switched off meanwhile
    expect(await stockOf(v)).toBe(2);

    const cancelled = await setStatus(owner.client, id, 'cancelled');
    expect(msg(cancelled)).toBeNull();
    expect(await quantities(v)).toEqual({ [wh[0]!]: 2, [wh[1]!]: 3 }); // THAT warehouse got them back (not the first one)
    expect(await stockOf(v)).toBe(2); // ... and it is still not sold
    expect(await inconsistent(shop.id)).toBe('0');
    expect((await movementsOf(id)).map((m) => [m.reason, m.delta, m.warehouse_id])).toEqual([['checkout', -2, wh[1]], ['cancel_restore', 2, wh[1]]]);
    expect(await orderRow(id)).toMatchObject({ status: 'cancelled', stock_state: 'restored', warehouse_id: wh[1] });

    // Exactly once: a repeat and a late status change change nothing.
    expect(msg(await setStatus(owner.client, id, 'cancelled'))).toBeNull();
    expect(msg(await setStatus(owner.client, id, 'confirmed'))).toBe('invalid_transition');
    expect(await quantities(v)).toEqual({ [wh[0]!]: 2, [wh[1]!]: 3 });
    expect(msg(await setActive(owner.client, wh[1]!, true))).toBeNull();
    expect(await stockOf(v)).toBe(5);
  });

  it('order with a warehouse, option on, warehouse active: the total is restored too', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 4 }], 2);
    const v = shop.variants[0]!.id;
    const id = orderId(await placeOrder(shop, [{ variantId: v, quantity: 4 }], { warehouse: wh[0]! }));
    expect(await stockOf(v)).toBe(0);
    expect(msg(await setStatus(owner.client, id, 'cancelled'))).toBeNull();
    expect(await stockOf(v)).toBe(4);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 4 });
  });

  it('order with a warehouse but the option is off now (the window of a switch): back into the single number only, no warehouse rows', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    const id = orderId(await placeOrder(shop, [{ variantId: v, quantity: 2 }], { warehouse: wh[0]! }));
    // Switching off is refused while this order is open; the state "option off, open order with a warehouse" is produced by hand,
    // as it would be left by a switch that committed between the check for open orders and the checkout (the cancel must cope).
    expect(msg(await toggle(owner.client, shop.id, false))).toBe('open_warehouse_orders');
    await sql(`delete from public.variant_warehouse_stock where shop_id = '${shop.id}'; update public.shops set multi_warehouse = false where id = '${shop.id}';`);
    expect(await flag(shop.id)).toBe(false);
    expect(await stockOf(v)).toBe(3);
    expect(msg(await setStatus(owner.client, id, 'cancelled'))).toBeNull();
    expect(await stockOf(v)).toBe(5);
    expect(await quantities(v)).toEqual({});
    expect((await movementsOf(id)).map((m) => [m.reason, m.delta, m.warehouse_id])).toEqual([['checkout', -2, wh[0]], ['cancel_restore', 2, null]]);
  });

  it('order WITHOUT a warehouse (placed before the option was switched on), option on now: back to the FIRST ACTIVE warehouse', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 5 }] });
    const owner = (await createOwner(shop.id)).client;
    const v = shop.variants[0]!.id;
    const id = orderId(await placeOrder(shop, [{ variantId: v, quantity: 2 }])); // option off: no warehouse
    expect(msg(await toggle(owner, shop.id, true))).toBeNull(); // the 3 left go to «Основной склад»
    const second = obj(await upsert(owner, shop.id, 'Второй')).id as string;
    const wh0 = (await warehousesOf(shop.id)).find((w) => w.name === 'Основной склад')!.id;
    expect(await quantities(v)).toEqual({ [wh0]: 3 });
    expect(msg(await setActive(owner, wh0, false))).toBeNull(); // the first ACTIVE one is now the second
    expect(await stockOf(v)).toBe(0);

    expect(msg(await setStatus(owner, id, 'cancelled'))).toBeNull();
    expect(await quantities(v)).toEqual({ [wh0]: 3, [second]: 2 });
    expect(await stockOf(v)).toBe(2);
    expect(await inconsistent(shop.id)).toBe('0');
    expect((await movementsOf(id)).map((m) => [m.reason, m.delta, m.warehouse_id])).toEqual([['checkout', -2, null], ['cancel_restore', 2, second]]);
    expect(msg(await setStatus(owner, id, 'cancelled'))).toBeNull();
    expect(await stockOf(v)).toBe(2);
  });

  it('private.cancel_open_test_orders (hand-over of a DEMO shop) returns the units to the warehouse of the order, exactly once', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 6 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[1]!, 4))).toBeNull(); // 2 | 4
    const withWarehouse = orderId(await placeOrder(shop, [{ variantId: v, quantity: 3 }], { warehouse: wh[1]! })); // 2 | 1
    const other = orderId(await placeOrder(shop, [{ variantId: v, quantity: 1 }], { warehouse: wh[0]! })); // 1 | 1
    await sql(`update public.orders set is_test = true where id in ('${withWarehouse}', '${other}');`);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 1, [wh[1]!]: 1 });
    expect(await sql(`select private.cancel_open_test_orders('${shop.id}', null);`)).toBe('2');
    expect(await quantities(v)).toEqual({ [wh[0]!]: 2, [wh[1]!]: 4 });
    expect(await stockOf(v)).toBe(6);
    expect(await inconsistent(shop.id)).toBe('0');
    expect((await movementsOf(withWarehouse)).map((m) => [m.reason, m.delta, m.warehouse_id])).toEqual([['checkout', -3, wh[1]], ['cancel_restore', 3, wh[1]]]);
    expect((await movementsOf(other)).map((m) => [m.reason, m.delta, m.warehouse_id])).toEqual([['checkout', -1, wh[0]], ['cancel_restore', 1, wh[0]]]);
    expect(await sql(`select private.cancel_open_test_orders('${shop.id}', null);`)).toBe('0');
    expect(await stockOf(v)).toBe(6);
  });
});

describe('open orders block the switch OFF; orders keep a warehouse from being deleted', () => {
  it('new / confirmed / ready block it (with the count); completed and cancelled do not', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 10 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[1]!, 5))).toBeNull();
    const o1 = orderId(await placeOrder(shop, [{ variantId: v, quantity: 1 }], { warehouse: wh[0]! }));
    const o2 = orderId(await placeOrder(shop, [{ variantId: v, quantity: 1 }], { warehouse: wh[1]! }));
    const blocked = await toggle(owner.client, shop.id, false);
    expect(msg(blocked)).toBe('open_warehouse_orders');
    expect(detail(blocked)).toEqual({ count: 2 });
    expect(msg(await setStatus(owner.client, o1, 'confirmed'))).toBeNull();
    expect(detail(await toggle(owner.client, shop.id, false))).toEqual({ count: 2 });
    expect(msg(await setStatus(owner.client, o1, 'ready'))).toBeNull();
    expect(detail(await toggle(owner.client, shop.id, false))).toEqual({ count: 2 });
    expect(msg(await setStatus(owner.client, o1, 'completed'))).toBeNull();
    expect(detail(await toggle(owner.client, shop.id, false))).toEqual({ count: 1 });
    expect(await flag(shop.id)).toBe(true);
    expect(msg(await setStatus(owner.client, o2, 'cancelled'))).toBeNull();
    // Both orders are closed now: the switch goes through, the total is the sum of the active warehouses.
    expect(msg(await toggle(owner.client, shop.id, false))).toBeNull();
    expect(await flag(shop.id)).toBe(false);
    expect(await stockOf(v)).toBe(9); // 10 - 1 completed, the cancelled one came back
    expect(await quantities(v)).toEqual({});
    // An order placed before without a warehouse never blocks (and a shop without orders neither).
    expect(await sql(`select private.shop_open_warehouse_orders('${shop.id}');`)).toBe('0');
  });

  it('a warehouse with an order, even a closed one, is warehouse_in_use; without orders and stock it is deleted', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 3 }], 3);
    const v = shop.variants[0]!.id;
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[1]!, 3))).toBeNull();
    const id = orderId(await placeOrder(shop, [{ variantId: v, quantity: 3 }], { warehouse: wh[1]! }));
    expect(msg(await setStatus(owner.client, id, 'cancelled'))).toBeNull(); // the units are back at wh[1]
    expect(msg(await transfer(owner.client, v, wh[1]!, wh[0]!, 3))).toBeNull(); // wh[1] is empty again
    expect(msg(await remove(owner.client, wh[1]!))).toBe('warehouse_in_use');
    expect(await sql(`select private.warehouse_has_orders('${wh[1]}');`)).toBe('t');
    expect(await sql(`select private.warehouse_has_orders('${wh[2]}');`)).toBe('f');
    expect(msg(await remove(owner.client, wh[2]!))).toBeNull();
    expect((await warehousesOf(shop.id)).map((w) => w.id)).toEqual([wh[0], wh[1]]);
    // The order still has its warehouse and its snapshot.
    expect(await orderRow(id)).toMatchObject({ warehouse_id: wh[1], warehouse_snapshot: { name: 'Склад 2' } });
  });

  it('the foreign key keeps a warehouse that an order refers to even against a direct delete', async () => {
    const { shop, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 3 }], 2);
    await placeOrder(shop, [{ variantId: shop.variants[0]!.id, quantity: 1 }], { warehouse: wh[0]! });
    const r = await psqlAsync(`delete from public.shop_warehouses where id = '${wh[0]}';`);
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/violates foreign key constraint/);
  });
});

describe('races', () => {
  it('two buyers for the last unit of a warehouse: exactly one order, the other is insufficient_stock; nothing below zero', async () => {
    const { shop, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 1 }], 2);
    const v = shop.variants[0]!.id;
    const res = await Promise.all([0, 1].map(() => placeOrder(shop, [{ variantId: v, quantity: 1 }], { warehouse: wh[0]! })));
    const summary = JSON.stringify(res.map(msg));
    expect(res.filter((r) => !r.error), summary).toHaveLength(1);
    expect(res.filter((r) => msg(r) === 'insufficient_stock'), summary).toHaveLength(1);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 0 });
    expect(await stockOf(v)).toBe(0);
    expect(await inconsistent(shop.id)).toBe('0');
    expect(await negatives(shop.id)).toBe('0');
    expect((await admin.from('orders').select('id').eq('shop_id', shop.id)).data).toHaveLength(1);
  });

  it('many parallel buyers: as many orders as there are units AT THAT warehouse, the other warehouse is untouched', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 3 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await setStock(owner.client, v, { [wh[1]!]: 20 }))).toBeNull();
    const res = await Promise.all(Array.from({ length: 8 }, () => placeOrder(shop, [{ variantId: v, quantity: 1 }], { warehouse: wh[0]! })));
    expect(res.filter((r) => !r.error)).toHaveLength(3);
    expect(res.filter((r) => msg(r) === 'insufficient_stock')).toHaveLength(5);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 0, [wh[1]!]: 20 });
    expect(await stockOf(v)).toBe(20);
    expect(await inconsistent(shop.id)).toBe('0');
  });

  it('orders || transfer || set || add || disable on the same variants: everything finishes (no deadlock) and the totals stay consistent', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 30 }, { flavor: 'B', stock: 30 }], 3);
    const [a, b] = shop.variants;
    const jobs: Array<Promise<Rpc>> = [];
    for (let i = 0; i < 4; i += 1) {
      jobs.push(placeOrder(shop, [{ variantId: a!.id, quantity: 1 }, { variantId: b!.id, quantity: 1 }], { warehouse: wh[0]! }));
      jobs.push(placeOrder(shop, [{ variantId: b!.id, quantity: 1 }], { warehouse: wh[1]! }));
      jobs.push(transfer(owner.client, a!.id, wh[0]!, wh[1]!, 2));
      jobs.push(transfer(owner.client, b!.id, wh[1]!, wh[2]!, 1));
      jobs.push(setStock(owner.client, a!.id, { [wh[2]!]: 3 + i }));
      jobs.push(addStock(owner.client, b!.id, wh[0]!, 1));
      jobs.push(setActive(owner.client, wh[2]!, i % 2 === 1));
    }
    const res = await Promise.all(jobs);
    for (const r of res) expect(msg(r) ?? 'ok', JSON.stringify(res.map(msg))).toMatch(/^(ok|insufficient_stock|last_active_warehouse)$/);
    expect(await inconsistent(shop.id)).toBe('0');
    expect(await negatives(shop.id)).toBe('0');
  });

  it('orders || cancellations || stock writes: finish, consistent, every cancelled order restored once', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 20 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[1]!, 10))).toBeNull();
    const ids: string[] = [];
    for (let i = 0; i < 4; i += 1) ids.push(orderId(await placeOrder(shop, [{ variantId: v, quantity: 2 }], { warehouse: wh[i % 2]! })));
    const jobs: Array<Promise<Rpc>> = [];
    for (const id of ids) {
      jobs.push(setStatus(owner.client, id, 'cancelled'));
      jobs.push(setStatus(owner.client, id, 'cancelled'));
    }
    for (let i = 0; i < 4; i += 1) {
      jobs.push(placeOrder(shop, [{ variantId: v, quantity: 1 }], { warehouse: wh[i % 2]! }));
      jobs.push(addStock(owner.client, v, wh[(i + 1) % 2]!, 1));
    }
    const res = await Promise.all(jobs);
    for (const r of res) expect(msg(r) ?? 'ok', JSON.stringify(res.map(msg))).toMatch(/^(ok|insufficient_stock)$/);
    expect(await inconsistent(shop.id)).toBe('0');
    expect(await negatives(shop.id)).toBe('0');
    for (const id of ids) expect((await movementsOf(id)).filter((m) => m.reason === 'cancel_restore')).toHaveLength(1);
    // The numbers add up: 20 + 4 added - 4 new orders = 20, all four cancelled orders are back.
    expect(await stockOf(v)).toBe(20 + 4 - res.slice(8).filter((_, i) => i % 2 === 0 && !_.error).length);
  });

  it('switching the option off || orders: whatever wins, the shop ends consistent', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 40 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[1]!, 20))).toBeNull();
    const jobs: Array<Promise<Rpc>> = [];
    for (let i = 0; i < 6; i += 1) {
      jobs.push(placeOrder(shop, [{ variantId: v, quantity: 1 }], { warehouse: wh[i % 2]! }));
      jobs.push(toggle(owner.client, shop.id, i % 2 === 1));
    }
    const res = await Promise.all(jobs);
    // An order either takes from its warehouse or - when the option was switched off first - from the single number (the
    // argument is ignored then); a switch either goes through or is refused because of an open order of a warehouse.
    for (const r of res) expect(msg(r) ?? 'ok', JSON.stringify(res.map(msg))).toMatch(/^(ok|open_warehouse_orders|insufficient_stock)$/);
    const orders = res.filter((_, i) => i % 2 === 0).filter((r) => !r.error).length;
    expect(await negatives(shop.id)).toBe('0');
    if (await flag(shop.id)) {
      expect(await inconsistent(shop.id)).toBe('0');
    } else {
      expect(await quantities(v)).toEqual({});
    }
    expect(await stockOf(v)).toBe(40 - orders);
  });

  it('delete || set on a zero row (the race of part 1): the delete refuses, the units are not lost', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await setStock(owner.client, v, { [wh[1]!]: 0 }))).toBeNull(); // an EXISTING zero row at the second warehouse
    // Session A raises the row to 7 and keeps its transaction open for 3 s; meanwhile the warehouse is deleted.
    const held = psqlAsync(asOwner(owner.userId, `select public.admin_set_variant_warehouse_stock('${v}', '{"${wh[1]}": 7}'::jsonb); select pg_sleep(3);`));
    await sleep(1200);
    const deleted = await remove(owner.client, wh[1]!);
    expect((await held).code).toBe(0);
    expect(msg(deleted)).toBe('warehouse_has_stock');
    expect(await quantities(v)).toEqual({ [wh[0]!]: 5, [wh[1]!]: 7 });
    expect(await stockOf(v)).toBe(12);
    expect(await inconsistent(shop.id)).toBe('0');
    expect((await warehousesOf(shop.id)).map((w) => w.id)).toEqual(wh);
  });

  it('delete || a write of the stock row that leaves no journal line: the delete still refuses (the lock does not rely on the journal)', async () => {
    // admin_set_variant_warehouse_stock above is saved by an accident: its journal line (inventory_movements.warehouse_id) takes a
    // key-share lock on the warehouse row. A direct write has no such line: without the explicit lock on the stock rows the delete
    // reads the committed 0, passes, and the cascade then deletes the raised row (7 units gone, total <> sum).
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await setStock(owner.client, v, { [wh[1]!]: 0 }))).toBeNull();
    const held = psqlAsync(`begin;
      update public.variant_warehouse_stock set quantity = 7 where variant_id = '${v}' and warehouse_id = '${wh[1]}';
      select pg_sleep(3);
      commit;`);
    await sleep(1200);
    const deleted = await remove(owner.client, wh[1]!);
    expect((await held).code).toBe(0);
    expect(msg(deleted)).toBe('warehouse_has_stock');
    expect(await quantities(v)).toEqual({ [wh[0]!]: 5, [wh[1]!]: 7 });
    expect((await warehousesOf(shop.id)).map((w) => w.id)).toEqual(wh);
  });

  it('set || delete the other way round: the delete went first, the write is refused, the total still equals the sum', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await setStock(owner.client, v, { [wh[1]!]: 0 }))).toBeNull();
    const held = psqlAsync(asOwner(owner.userId, `select public.admin_delete_warehouse('${wh[1]}'); select pg_sleep(3);`));
    await sleep(1200);
    const written = await setStock(owner.client, v, { [wh[1]!]: 7 });
    expect((await held).code).toBe(0);
    expect(written.error, 'the write into a deleted warehouse is refused').not.toBeNull();
    expect((await warehousesOf(shop.id)).map((w) => w.id)).toEqual([wh[0]]);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 5 });
    expect(await stockOf(v)).toBe(5);
    expect(await inconsistent(shop.id)).toBe('0');
  });

  it('delete || checkout: the delete waits for the order and then refuses with warehouse_in_use', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 2 }], 2);
    const v = shop.variants[0]!.id;
    expect(msg(await transfer(owner.client, v, wh[0]!, wh[1]!, 2))).toBeNull();
    const held = psqlAsync(`begin;
      select public.create_order_v2('${shop.slug}', ${newTelegramUserId()}, '{}'::jsonb, '[{"variant_id":"${v}","quantity":2}]'::jsonb, '${randomUUID()}', 'h', 'pickup', null, '', 'RUB', null, '${wh[1]}');
      select pg_sleep(3);
      commit;`);
    await sleep(1200);
    const deleted = await remove(owner.client, wh[1]!);
    expect((await held).code).toBe(0);
    expect(msg(deleted)).toBe('warehouse_in_use');
    expect((await warehousesOf(shop.id)).map((w) => w.id)).toEqual(wh);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 0, [wh[1]!]: 0 });
  });
});

describe('rights and privacy', () => {
  it('buyers and strangers read no order; the owner of the shop reads the warehouse of an order; create_order_v2 is not callable by clients', async () => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 3 }], 2);
    const manager = (await createMember(shop.id, 'manager')).client;
    const id = orderId(await placeOrder(shop, [{ variantId: shop.variants[0]!.id, quantity: 1 }], { warehouse: wh[0]! }));
    for (const [who, db] of [['anon', anon()], ['signed-in non-member', plain], ['owner of another shop', ownerOther]] as Array<[string, Db]>) {
      const r = await db.from('orders').select('id, warehouse_id, warehouse_snapshot').eq('id', id);
      expect(r.error?.message ? r.error.message : JSON.stringify(r.data), who).toMatch(r.error ? DENIED : /^\[\]$/);
      expect((await db.from('orders').select('warehouse_snapshot').eq('shop_id', shop.id)).data ?? [], who).toEqual([]);
    }
    for (const db of [owner.client, manager]) {
      const r = await db.from('orders').select('id, warehouse_id, warehouse_snapshot').eq('id', id);
      expect(r.error).toBeNull();
      expect(r.data).toEqual([{ id, warehouse_id: wh[0], warehouse_snapshot: { name: 'Основной склад', address: null } }]);
    }
    // No client role writes the new columns.
    for (const [who, db] of [['anon', anon()], ['plain', plain], ['owner', owner.client], ['manager', manager]] as Array<[string, Db]>) {
      const errs = [
        (await db.from('orders').update({ warehouse_id: wh[1] } as never).eq('id', id)).error,
        (await db.from('orders').update({ warehouse_snapshot: { name: 'x' } } as never).eq('id', id)).error,
      ];
      for (const e of errs) expect(e?.message ?? 'no error', who).toMatch(DENIED);
    }
    expect(await orderRow(id)).toMatchObject({ warehouse_id: wh[0] });
    // The checkout RPC is for the service role only (the new 12-argument signature too).
    for (const [who, db] of [['anon', anon()], ['plain', plain], ['owner', owner.client]] as Array<[string, Db]>) {
      expect(msg(await call(db, 'create_order_v2', {
        p_shop_slug: shop.slug, p_customer_tg_id: newTelegramUserId(), p_customer_snapshot: {}, p_items: [{ variant_id: shop.variants[0]!.id, quantity: 1 }],
        p_idempotency_key: randomUUID(), p_request_hash: 'x', p_fulfillment_method: 'pickup', p_delivery_address: null, p_comment: '',
        p_expected_currency: 'RUB', p_expected_total_minor: null, p_warehouse_id: wh[0],
      })) ?? 'no error', who).toMatch(DENIED);
    }
    // The old 11-argument signature is gone.
    expect(await sql(`select count(*) from pg_proc where proname = 'create_order_v2' and pronamespace = 'public'::regnamespace;`)).toBe('1');
    expect(await sql(`select pronargs from pg_proc where proname = 'create_order_v2' and pronamespace = 'public'::regnamespace;`)).toBe('12');
  });
});

describe('deleting a shop with orders at its warehouses', () => {
  const fill = async (isDemoAtTheEnd: boolean) => {
    const { shop, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 6 }, { flavor: 'B', stock: 3 }], 2);
    expect(msg(await transfer(owner.client, shop.variants[0]!.id, wh[0]!, wh[1]!, 3))).toBeNull();
    const kept = orderId(await placeOrder(shop, [{ variantId: shop.variants[0]!.id, quantity: 2 }], { warehouse: wh[1]! }));
    const cancelled = orderId(await placeOrder(shop, [{ variantId: shop.variants[1]!.id, quantity: 1 }], { warehouse: wh[0]! }));
    expect(msg(await setStatus(owner.client, cancelled, 'cancelled'))).toBeNull();
    if (isDemoAtTheEnd) await sql(`update public.shops set is_demo = true where id = '${shop.id}';`);
    expect(Number(await sql(`select count(*) from public.orders where shop_id = '${shop.id}' and warehouse_id is not null;`))).toBe(2);
    return { shop, kept };
  };
  const gone = async (id: string) => {
    expect((await admin.from('shops').select('id').eq('id', id).maybeSingle()).data).toBeNull();
    expect(JSON.parse(await sql(`select private.shop_leftover_rows('${id}');`))).toEqual({});
    for (const t of ['orders', 'shop_warehouses', 'variant_warehouse_stock', 'inventory_movements']) {
      expect(await sql(`select count(*) from public.${t} where shop_id = '${id}';`), t).toBe('0');
    }
  };

  it('a DEMO shop: orders, warehouses and stock go together, shop_leftover_rows is empty', async () => {
    const { shop } = await fill(true);
    const res = await callAdminFunction('platform-admin', pa.client, { action: 'demo-delete', shopId: shop.id, confirmSlug: shop.slug });
    expect(res.status, res.text).toBe(200);
    expect(res.body!.deletion).toMatchObject({ status: 'deleted' });
    await gone(shop.id);
  });

  it('a LIVE shop (step-up with a fresh TOTP code): the same', async () => {
    const { shop } = await fill(false);
    const challenged = await callAdminFunction('platform-admin', pa.client, { action: 'shop-delete-challenge', shopId: shop.id });
    expect(challenged.status, challenged.text).toBe(200);
    await verifyTotp(pa.client, pa.factorId!, pa.totpSecret!);
    const res = await callAdminFunction('platform-admin', pa.client, { action: 'shop-delete', shopId: shop.id, confirmSlug: shop.slug });
    expect(res.status, res.text).toBe(200);
    expect(res.body!.deletion).toMatchObject({ status: 'deleted' });
    await gone(shop.id);
  });
});

describe('DEMO clone of a template with several warehouses', () => {
  type Snapshot = { flag: boolean; warehouses: Array<[string, string | null, string | null, number, boolean]>; stock: Record<string, Record<string, number>>; totals: Record<string, number> };
  /** The shop in a form that does not depend on any id: warehouses by sort order, stock by variant flavor and warehouse NAME. */
  async function snapshotOf(shopId: string): Promise<Snapshot> {
    const whs = await warehousesOf(shopId);
    const nameOf = new Map(whs.map((w) => [w.id, w.name]));
    const { data: vars } = await admin.from('product_variants').select('id, flavor, stock_quantity').eq('shop_id', shopId);
    const flavorOf = new Map(vars!.map((v) => [v.id, v.flavor!]));
    const { data: rows } = await admin.from('variant_warehouse_stock').select('variant_id, warehouse_id, quantity').eq('shop_id', shopId);
    const stock: Record<string, Record<string, number>> = {};
    for (const r of rows!) (stock[flavorOf.get(r.variant_id)!] ??= {})[nameOf.get(r.warehouse_id)!] = r.quantity;
    return {
      flag: await flag(shopId),
      warehouses: whs.map((w) => [w.name, w.address, w.description, w.sort_order, w.is_active]),
      stock,
      totals: Object.fromEntries(vars!.map((v) => [v.flavor!, v.stock_quantity])),
    };
  }
  const createDemo = async (templateId: string, slug: string) => {
    const res = await callAdminFunction('platform-admin', pa.client, { action: 'create-demo', templateId, slug, name: `Демо ${slug}` });
    expect(res.status, res.text).toBe(201);
    const id = (res.body as { shop: { id: string } }).shop.id;
    track('shop', id);
    return id;
  };

  it('copies the warehouses (new ids, same order, state and texts) and their stock; the template stays as it was', async () => {
    const { shop: tpl, owner, wh } = await shopWithWarehouses([{ flavor: 'A', stock: 5 }, { flavor: 'B', stock: 0 }, { flavor: 'C', stock: 2 }], 3, { isDemo: true });
    const [a, , c] = tpl.variants;
    expect(msg(await rename(owner.client, tpl.id, wh[1]!, 'Северный', 'ул. Северная, 1'))).toBeNull();
    expect(msg(await call(owner.client, 'admin_upsert_warehouse', { p_shop_id: tpl.id, p_warehouse_id: wh[2], p_name: 'Архив', p_address: null, p_description: '10–20' }))).toBeNull();
    expect(msg(await setStock(owner.client, a!.id, { [wh[1]!]: 2, [wh[2]!]: 4 }))).toBeNull(); // A: 5 | 2 | 4 (the third is switched off below)
    expect(msg(await setStock(owner.client, c!.id, { [wh[1]!]: 6 }))).toBeNull();
    expect(msg(await setActive(owner.client, wh[2]!, false))).toBeNull(); // A total = 7, C total = 8
    const before = await snapshotOf(tpl.id);
    expect(before.totals).toEqual({ A: 7, B: 0, C: 8 });
    const tplRows = JSON.stringify(await quantities(a!.id));

    const cloneId = await createDemo(tpl.id, `it-wh-${randomBytes(3).toString('hex')}`);
    const clone = await snapshotOf(cloneId);
    expect(clone).toEqual(before);
    expect(clone.flag).toBe(true);
    expect(await inconsistent(cloneId)).toBe('0');
    // Own ids: no warehouse of the template belongs to the clone and the other way round.
    const cloneWh = await warehousesOf(cloneId);
    expect(cloneWh.every((w) => !wh.includes(w.id) && w.shop_id === cloneId)).toBe(true);
    expect((await warehousesOf(tpl.id)).map((w) => w.id)).toEqual(wh);
    expect(await sql(`select count(*) from public.variant_warehouse_stock s join public.shop_warehouses w on w.id = s.warehouse_id
      where s.shop_id <> w.shop_id or (s.shop_id = '${cloneId}' and w.shop_id <> '${cloneId}');`)).toBe('0');
    // The template is untouched (same rows, same totals).
    expect(await snapshotOf(tpl.id)).toEqual(before);
    expect(JSON.stringify(await quantities(a!.id))).toBe(tplRows);
  });

  it('a template WITHOUT the option is cloned as before: no flag, no warehouses', async () => {
    const tpl = await createTestShop({ isDemo: true, variants: [{ flavor: 'A', stock: 4 }] });
    const cloneId = await createDemo(tpl.id, `it-wh0-${randomBytes(3).toString('hex')}`);
    expect(await snapshotOf(cloneId)).toEqual({ flag: false, warehouses: [], stock: {}, totals: { A: 4 } });
  });
});
