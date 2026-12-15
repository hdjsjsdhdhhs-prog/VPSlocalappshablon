import { describe, expect, it } from 'vitest';
import {
  ALL_ORDER_WAREHOUSES,
  cancelDescription,
  ordersParams,
  orderWarehouseFilterArg,
  orderWarehouseLines,
  parseOrderWarehouseFilter,
} from './orders-view';

const WAREHOUSES = [{ id: 'wa' }, { id: 'wb' }];

describe('parseOrderWarehouseFilter', () => {
  it('a known id stays; «none» means the orders without a warehouse', () => {
    expect(parseOrderWarehouseFilter('wb', WAREHOUSES)).toBe('wb');
    expect(parseOrderWarehouseFilter('none', WAREHOUSES)).toBe('none');
  });

  it('nothing, an empty value or «all» is «all»', () => {
    expect(parseOrderWarehouseFilter(null, WAREHOUSES)).toBe('all');
    expect(parseOrderWarehouseFilter(undefined, WAREHOUSES)).toBe('all');
    expect(parseOrderWarehouseFilter('', WAREHOUSES)).toBe('all');
    expect(parseOrderWarehouseFilter('all', WAREHOUSES)).toBe('all');
  });

  it('an unknown id (a stale link) is «all»', () => {
    expect(parseOrderWarehouseFilter('gone', WAREHOUSES)).toBe('all');
    expect(parseOrderWarehouseFilter('gone', [])).toBe('all');
  });

  it('without a list of warehouses (the option is off, or they are not known yet) everything is «all», «none» included', () => {
    expect(parseOrderWarehouseFilter('wb')).toBe('all');
    expect(parseOrderWarehouseFilter('none')).toBe('all');
  });
});

describe('orderWarehouseFilterArg', () => {
  it('«all» sends nothing, anything else goes to the server as it is', () => {
    expect(orderWarehouseFilterArg(ALL_ORDER_WAREHOUSES)).toBeUndefined();
    expect(orderWarehouseFilterArg('wb')).toBe('wb');
    expect(orderWarehouseFilterArg('none')).toBe('none');
  });
});

describe('orderWarehouseLines and cancelDescription: the warehouse comes from the snapshot of the order', () => {
  const order = (snapshot: unknown) => ({ id: 'o1', warehouse_id: 'wa', warehouse_snapshot: snapshot });

  it('name and address of the snapshot', () => {
    expect(orderWarehouseLines(order({ id: 'wa', name: 'Основной склад', address: 'ул. Ленина, 1' }))).toEqual({ name: 'Основной склад', address: 'ул. Ленина, 1' });
  });

  it('a snapshot with no address gives no address', () => {
    expect(orderWarehouseLines(order({ name: 'Основной склад', address: null }))).toEqual({ name: 'Основной склад', address: null });
    expect(orderWarehouseLines(order({ name: 'Основной склад' }))).toEqual({ name: 'Основной склад', address: null });
    expect(orderWarehouseLines(order({ name: 'Основной склад', address: '   ' }))).toEqual({ name: 'Основной склад', address: null });
  });

  it('no warehouse: null for a missing, empty, broken or nameless snapshot', () => {
    for (const snapshot of [null, undefined, [], {}, 'склад', 5, { name: '   ' }, { name: 7 }, { address: 'ул. Ленина, 1' }]) {
      expect(orderWarehouseLines(order(snapshot)), JSON.stringify(snapshot)).toBeNull();
    }
    expect(orderWarehouseLines(null)).toBeNull();
    expect(orderWarehouseLines(undefined)).toBeNull();
    expect(orderWarehouseLines({ id: 'o1' })).toBeNull();
  });

  it('the old name stays in the snapshot when the warehouse is renamed afterwards: the order is not rewritten', () => {
    // The live warehouse is now «Склад на Заводской»; the order was placed when it was «Старый склад».
    const placed = { id: 'o1', warehouse_id: 'wb', warehouse_snapshot: { id: 'wb', name: 'Старый склад', address: 'ул. Заводская, 14' } };
    expect(orderWarehouseLines(placed)?.name).toBe('Старый склад');
    expect(cancelDescription(placed)).toBe('Товары вернутся на склад «Старый склад». Действие нельзя отменить.');
  });

  it('the cancel text names the warehouse of the order, and keeps the old text for an order without one', () => {
    expect(cancelDescription(order({ name: 'Основной склад', address: null }))).toBe('Товары вернутся на склад «Основной склад». Действие нельзя отменить.');
    expect(cancelDescription(order(null))).toBe('Товары вернутся на склад. Действие нельзя отменить.');
    expect(cancelDescription(null)).toBe('Товары вернутся на склад. Действие нельзя отменить.');
  });
});

describe('ordersParams', () => {
  const params = (q: string) => new URLSearchParams(q);

  it('the status is written; the warehouse and other keys stay', () => {
    expect(ordersParams(params('warehouse=wb&utm=1'), { status: 'confirmed' }).toString()).toBe('warehouse=wb&utm=1&status=confirmed');
    expect(ordersParams(params('status=active&warehouse=wb'), { status: 'new' }).toString()).toBe('status=new&warehouse=wb');
  });

  it('the status is always written, even the default one (the plates always did)', () => {
    expect(ordersParams(params(''), { status: 'active' }).toString()).toBe('status=active');
  });

  it('a warehouse is written; «all» and null remove it; the status stays', () => {
    expect(ordersParams(params('status=new'), { warehouse: 'wb' }).toString()).toBe('status=new&warehouse=wb');
    expect(ordersParams(params('status=new&warehouse=wb'), { warehouse: 'none' }).toString()).toBe('status=new&warehouse=none');
    expect(ordersParams(params('status=new&warehouse=wb'), { warehouse: 'all' }).toString()).toBe('status=new');
    expect(ordersParams(params('status=new&warehouse=wb'), { warehouse: null }).toString()).toBe('status=new');
    expect(ordersParams(params('warehouse=wb'), { warehouse: '' }).toString()).toBe('');
  });

  it('a warehouse that is not in the patch stays exactly as it was, even when it is not known yet', () => {
    expect(ordersParams(params('warehouse=who-knows&status=ready'), { status: 'all' }).get('warehouse')).toBe('who-knows');
    expect(ordersParams(params('warehouse=who-knows'), {}).toString()).toBe('warehouse=who-knows');
  });

  it('never changes the parameters it was given', () => {
    const current = params('status=new&warehouse=wb');
    ordersParams(current, { status: 'all', warehouse: null });
    expect(current.toString()).toBe('status=new&warehouse=wb');
  });

  it('a patch of both writes both', () => {
    expect(ordersParams(params(''), { status: 'cancelled', warehouse: 'wa' }).toString()).toBe('status=cancelled&warehouse=wa');
  });
});
