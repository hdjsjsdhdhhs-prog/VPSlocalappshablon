// Several warehouses per shop (20261208090100), the buyer's side: the checkout Edge Function takes `warehouseId`, turns the
// SQL errors into answers, reports the STATUS of the chosen warehouse (never a number) when the stock is not enough, and a
// shop without the option behaves as before. Everything goes through the real Edge Function. LOCAL / CI STACK ONLY.
import { afterAll, describe, expect, it } from 'vitest';
import {
  admin,
  callFunction,
  checkoutBody,
  createOwner,
  createTestShop,
  initDataFor,
  newTelegramUserId,
  stockOf,
  type Db,
  type TestShop,
} from '../helpers';
import { cleanupSecurity } from './sec-helpers';

afterAll(cleanupSecurity);

type Reply = { status: number; body: Record<string, unknown> | null };
const errCode = (r: Reply) => (r.body?.error as { code?: string } | undefined)?.code;
const errDetails = (r: Reply) => (r.body?.error as { details?: unknown } | undefined)?.details;
const orderOf = (r: Reply) => r.body?.order as Record<string, unknown>;

const rpc = async (db: Db, fn: string, args: Record<string, unknown>) => {
  const r = (await db.rpc(fn as never, args as never)) as unknown as { data: unknown; error: { message: string } | null };
  expect(r.error?.message ?? null, fn).toBeNull();
  return r.data as Record<string, unknown>;
};

/** One request of a NEW buyer (the rate limits are per buyer). */
async function buy(shop: TestShop, lines: Array<{ variantId: string; quantity: number }>, extra: Record<string, unknown> = {}) {
  return callFunction('checkout', await initDataFor(newTelegramUserId()), checkoutBody(shop, lines, extra));
}

async function quantities(variantId: string): Promise<Record<string, number>> {
  const { data, error } = await admin.from('variant_warehouse_stock').select('warehouse_id, quantity').eq('variant_id', variantId);
  if (error) throw error;
  return Object.fromEntries(data.map((r) => [r.warehouse_id, r.quantity]));
}

/** A shop with the option ON and two warehouses: «Основной склад» (index 0, holds the seeded stock) and «Склад 2» / «Адрес 2». */
async function shopWithTwoWarehouses(stock: number, opts: { extraVariant?: number } = {}) {
  const variants = [{ flavor: 'A', stock }, ...(opts.extraVariant === undefined ? [] : [{ flavor: 'B', stock: opts.extraVariant }])];
  const shop = await createTestShop({ variants });
  const owner = await createOwner(shop.id);
  await rpc(owner.client, 'admin_set_multi_warehouse', { p_shop_id: shop.id, p_enabled: true });
  await rpc(owner.client, 'admin_upsert_warehouse', { p_shop_id: shop.id, p_warehouse_id: null, p_name: 'Склад 2', p_address: 'Адрес 2', p_description: null });
  const { data, error } = await admin.from('shop_warehouses').select('id, name').eq('shop_id', shop.id).order('sort_order').order('id');
  if (error) throw error;
  const wh = data.map((w) => w.id);
  expect(wh).toHaveLength(2);
  return { shop, owner, wh, v: shop.variants[0]!.id, w: shop.variants[1]?.id };
}
const setStock = (db: Db, variantId: string, q: Record<string, number>) => rpc(db, 'admin_set_variant_warehouse_stock', { p_variant_id: variantId, p_quantities: q });

describe('a shop WITH the option: which warehouse', () => {
  it('no warehouse → 409 warehouse_required; a foreign, a non-existent or a disabled one → 409 warehouse_unavailable; nothing is sold', async () => {
    const { shop, owner, wh, v } = await shopWithTwoWarehouses(5);
    const other = await shopWithTwoWarehouses(5);
    const line = [{ variantId: v, quantity: 1 }];

    const none = await buy(shop, line);
    expect([none.status, errCode(none)]).toEqual([409, 'warehouse_required']);
    const explicitNull = await buy(shop, line, { warehouseId: null });
    expect([explicitNull.status, errCode(explicitNull)]).toEqual([409, 'warehouse_required']);

    for (const [label, id] of [['foreign', other.wh[0]!], ['non-existent', '0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f']] as const) {
      const res = await buy(shop, line, { warehouseId: id });
      expect([res.status, errCode(res)], label).toEqual([409, 'warehouse_unavailable']);
    }

    await rpc(owner.client, 'admin_set_warehouse_active', { p_warehouse_id: wh[1]!, p_active: false });
    const disabled = await buy(shop, line, { warehouseId: wh[1]! });
    expect([disabled.status, errCode(disabled)]).toEqual([409, 'warehouse_unavailable']);

    expect(await stockOf(v)).toBe(5);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 5 });
    const notUuid = await buy(shop, line, { warehouseId: 'not-a-uuid' });
    expect([notUuid.status, errCode(notUuid)]).toEqual([400, 'invalid_body']);
  });

  it('a successful order: 201, the order names the warehouse (name and address), only THAT warehouse loses units', async () => {
    const { shop, owner, wh, v } = await shopWithTwoWarehouses(5);
    await setStock(owner.client, v, { [wh[1]!]: 3 });
    const res = await buy(shop, [{ variantId: v, quantity: 2 }], { warehouseId: wh[1]! });
    expect(res.status).toBe(201);
    expect(res.body!.replayed).toBe(false);
    expect(orderOf(res)).toMatchObject({ warehouse_id: wh[1], warehouse: { name: 'Склад 2', address: 'Адрес 2' } });
    expect(await quantities(v)).toEqual({ [wh[0]!]: 5, [wh[1]!]: 1 });
    expect(await stockOf(v)).toBe(6);
    // The other warehouse sells as well.
    const first = await buy(shop, [{ variantId: v, quantity: 5 }], { warehouseId: wh[0]! });
    expect(first.status).toBe(201);
    expect(orderOf(first)).toMatchObject({ warehouse_id: wh[0], warehouse: { name: 'Основной склад' } });
    expect(await quantities(v)).toEqual({ [wh[0]!]: 0, [wh[1]!]: 1 });
  });

  it('not enough at the CHOSEN warehouse: insufficient_stock with that warehouse’s status, never a number; the stock of the other warehouse does not count', async () => {
    const { shop, owner, wh, v } = await shopWithTwoWarehouses(5);
    const refused = async (quantity: number, warehouseId: string) => {
      const res = await buy(shop, [{ variantId: v, quantity }], { warehouseId });
      expect([res.status, errCode(res)]).toEqual([409, 'insufficient_stock']);
      expect(JSON.stringify(res.body)).not.toMatch(/available|stock_quantity|"quantity"|requested|remaining/);
      return errDetails(res);
    };
    // 5 at the main warehouse, nothing (no row at all) at the second: the total is 5 and "in_stock", the second warehouse is out.
    expect(await refused(1, wh[1]!)).toEqual([{ variant_id: v, stock_status: 'out_of_stock' }]);
    // A zero row and rows of 2 and 3 give the three statuses of the WAREHOUSE (the total would say in_stock every time).
    await setStock(owner.client, v, { [wh[1]!]: 0 });
    expect(await refused(1, wh[1]!)).toEqual([{ variant_id: v, stock_status: 'out_of_stock' }]);
    await setStock(owner.client, v, { [wh[1]!]: 2 });
    expect(await refused(3, wh[1]!)).toEqual([{ variant_id: v, stock_status: 'low_stock' }]);
    await setStock(owner.client, v, { [wh[1]!]: 3 });
    expect(await refused(4, wh[1]!)).toEqual([{ variant_id: v, stock_status: 'in_stock' }]);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 5, [wh[1]!]: 3 });
    expect(await stockOf(v)).toBe(8);
  });

  it('two variants, one refused: only the refused one is reported, with the status of the warehouse', async () => {
    const { shop, owner, wh, v, w } = await shopWithTwoWarehouses(5, { extraVariant: 5 });
    await setStock(owner.client, v, { [wh[1]!]: 4 });
    await setStock(owner.client, w!, { [wh[1]!]: 1 });
    const res = await buy(shop, [{ variantId: v, quantity: 2 }, { variantId: w!, quantity: 2 }], { warehouseId: wh[1]! });
    expect([res.status, errCode(res)]).toEqual([409, 'insufficient_stock']);
    expect(errDetails(res)).toEqual([{ variant_id: w, stock_status: 'low_stock' }]);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 5, [wh[1]!]: 4 }); // the whole order failed: nothing was deducted
  });

  it('a repeat with the same key and the same warehouse is a replay (200); the same key with another warehouse, or without one, is idempotency_conflict (422)', async () => {
    const { shop, owner, wh, v } = await shopWithTwoWarehouses(5);
    await setStock(owner.client, v, { [wh[1]!]: 3 });
    const init = await initDataFor(newTelegramUserId());
    const body = checkoutBody(shop, [{ variantId: v, quantity: 1 }], { warehouseId: wh[1]! });
    const first = await callFunction('checkout', init, body);
    expect(first.status).toBe(201);
    const again = await callFunction('checkout', init, body);
    expect(again.status).toBe(200);
    expect(again.body!.replayed).toBe(true);
    expect(orderOf(again)).toMatchObject({ id: orderOf(first).id, warehouse_id: wh[1] });
    // The warehouse is part of the request.
    const other = await callFunction('checkout', init, { ...body, warehouseId: wh[0]! });
    expect([other.status, errCode(other)]).toEqual([422, 'idempotency_conflict']);
    const without = await callFunction('checkout', init, { ...body, warehouseId: undefined });
    expect([without.status, errCode(without)]).toEqual([422, 'idempotency_conflict']);
    expect(await quantities(v)).toEqual({ [wh[0]!]: 5, [wh[1]!]: 2 }); // one unit, once
  });

  it('a warehouse disabled AFTER the order does not break a repeat of that order (the replay is answered first)', async () => {
    const { shop, owner, wh, v } = await shopWithTwoWarehouses(5);
    await setStock(owner.client, v, { [wh[1]!]: 3 });
    const init = await initDataFor(newTelegramUserId());
    const body = checkoutBody(shop, [{ variantId: v, quantity: 1 }], { warehouseId: wh[1]! });
    expect((await callFunction('checkout', init, body)).status).toBe(201);
    await rpc(owner.client, 'admin_set_warehouse_active', { p_warehouse_id: wh[1]!, p_active: false });
    const again = await callFunction('checkout', init, body);
    expect([again.status, again.body!.replayed]).toEqual([200, true]);
  });
});

describe('a shop WITHOUT the option: nothing changes', () => {
  it('any warehouseId (or none) is ignored: 201, no warehouse keys in the order, the units come off the variant', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 5 }] });
    const v = shop.variants[0]!.id;
    const withId = await buy(shop, [{ variantId: v, quantity: 1 }], { warehouseId: '0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f' });
    expect(withId.status).toBe(201);
    const without = await buy(shop, [{ variantId: v, quantity: 1 }]);
    expect(without.status).toBe(201);
    for (const res of [withId, without]) {
      const order = orderOf(res);
      expect(Object.keys(order).filter((k) => k.startsWith('warehouse'))).toEqual([]);
    }
    expect(await stockOf(v)).toBe(3);
    const { data } = await admin.from('orders').select('warehouse_id, warehouse_snapshot').eq('shop_id', shop.id);
    expect(data).toEqual([
      { warehouse_id: null, warehouse_snapshot: null },
      { warehouse_id: null, warehouse_snapshot: null },
    ]);
  });

  it('insufficient_stock takes the status of the variant, also when a warehouse id is sent', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'Two', stock: 2 }, { flavor: 'Zero', stock: 0 }] });
    const [two, zero] = shop.variants;
    for (const extra of [{}, { warehouseId: '0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f' }, { warehouseId: null }]) {
      const low = await buy(shop, [{ variantId: two!.id, quantity: 3 }], extra);
      expect([low.status, errCode(low)], JSON.stringify(extra)).toEqual([409, 'insufficient_stock']);
      expect(errDetails(low)).toEqual([{ variant_id: two!.id, stock_status: 'low_stock' }]);
      const none = await buy(shop, [{ variantId: zero!.id, quantity: 1 }], extra);
      expect(errDetails(none)).toEqual([{ variant_id: zero!.id, stock_status: 'out_of_stock' }]);
      expect(JSON.stringify(low.body)).not.toMatch(/available|stock_quantity|requested|remaining/);
    }
  });

  it('the request hash does not depend on a missing / null warehouse: the same key repeated that way is a replay, not a conflict', async () => {
    const shop = await createTestShop({ variants: [{ flavor: 'A', stock: 5 }] });
    const init = await initDataFor(newTelegramUserId());
    const body = checkoutBody(shop, [{ variantId: shop.variants[0]!.id, quantity: 1 }]);
    expect((await callFunction('checkout', init, body)).status).toBe(201);
    for (const variant of [body, { ...body, warehouseId: null }]) {
      const again = await callFunction('checkout', init, variant);
      expect([again.status, again.body!.replayed]).toEqual([200, true]);
    }
    expect(await stockOf(shop.variants[0]!.id)).toBe(4);
  });
});
