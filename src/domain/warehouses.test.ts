import { describe, expect, it } from 'vitest';
import {
  activeWarehouses,
  canAddWarehouse,
  parseOrderWarehouse,
  parseStockRows,
  parseWarehouseRows,
  resolveWarehouseChoice,
  shouldClearStoredChoice,
  STOCK_QUANTITY_MAX,
  WAREHOUSE_ADDRESS_MAX,
  WAREHOUSE_COLUMNS,
  WAREHOUSE_DESCRIPTION_MAX,
  WAREHOUSE_LIMIT,
  WAREHOUSE_NAME_MAX,
  warehouseStorageKey,
  warehouseSummary,
  type PublicWarehouse,
  type Warehouse,
} from './warehouses';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'w1',
  shop_id: 's1',
  name: 'Основной склад',
  address: 'ул. Тестовая, 1',
  description: 'Пн–Пт 10–19',
  sort_order: 0,
  is_active: true,
  ...over,
});

const wh = (id: string, over: Partial<Warehouse> = {}): Warehouse => ({
  id,
  shopId: 's1',
  name: `Склад ${id}`,
  address: null,
  description: null,
  sortOrder: 0,
  isActive: true,
  ...over,
});

describe('limits (repeat the SQL checks of 20261208090000_warehouses_core.sql)', () => {
  it('has the values the server enforces', () => {
    expect(WAREHOUSE_LIMIT).toBe(5);
    expect(WAREHOUSE_NAME_MAX).toBe(60);
    expect(WAREHOUSE_ADDRESS_MAX).toBe(200);
    expect(WAREHOUSE_DESCRIPTION_MAX).toBe(200);
    expect(STOCK_QUANTITY_MAX).toBe(1_000_000);
  });

  it('selects only the granted columns: no timestamps and no star', () => {
    expect(WAREHOUSE_COLUMNS.split(',').map((c) => c.trim())).toEqual([
      'id',
      'shop_id',
      'name',
      'address',
      'description',
      'sort_order',
      'is_active',
    ]);
  });
});

describe('parseWarehouseRows', () => {
  it('maps a row to the warehouse and ignores unknown keys', () => {
    expect(parseWarehouseRows([row({ created_at: 'x', extra: 1 })])).toEqual([
      {
        id: 'w1',
        shopId: 's1',
        name: 'Основной склад',
        address: 'ул. Тестовая, 1',
        description: 'Пн–Пт 10–19',
        sortOrder: 0,
        isActive: true,
      },
    ]);
  });

  it('sorts by sort_order and then by id', () => {
    const list = parseWarehouseRows([row({ id: 'b', sort_order: 1 }), row({ id: 'c', sort_order: 0 }), row({ id: 'a', sort_order: 1 })]);
    expect(list.map((w) => w.id)).toEqual(['c', 'a', 'b']);
  });

  it('turns empty, blank and missing address / description into null and trims the name', () => {
    const [w] = parseWarehouseRows([row({ name: '  Склад  ', address: '   ', description: undefined })]);
    expect(w).toMatchObject({ name: 'Склад', address: null, description: null });
    const [n] = parseWarehouseRows([row({ address: null, description: '' })]);
    expect(n).toMatchObject({ address: null, description: null });
  });

  it('drops a malformed row instead of failing the list', () => {
    const list = parseWarehouseRows([
      row({ id: 'ok' }),
      null,
      'text',
      42,
      [],
      {},
      row({ id: '' }),
      row({ id: 'no-name', name: '   ' }),
      row({ id: 'bad-active', is_active: 'yes' }),
      row({ id: 'bad-order', sort_order: '1' }),
      row({ id: 'no-shop', shop_id: undefined }),
    ]);
    expect(list.map((w) => w.id)).toEqual(['ok']);
  });

  it('keeps the first row of a repeated id', () => {
    const list = parseWarehouseRows([row({ id: 'w1', name: 'Первый' }), row({ id: 'w1', name: 'Второй' })]);
    expect(list).toHaveLength(1);
    expect(list[0]!.name).toBe('Первый');
  });

  it('gives an empty list for anything that is not an array', () => {
    for (const value of [null, undefined, {}, 'rows', 1, true]) expect(parseWarehouseRows(value)).toEqual([]);
  });

  it('accepts the answer of admin_upsert_warehouse wrapped into an array', () => {
    expect(parseWarehouseRows([row({ id: 'new', sort_order: 3 })])[0]).toMatchObject({ id: 'new', sortOrder: 3 });
  });
});

describe('activeWarehouses / canAddWarehouse / warehouseSummary', () => {
  const list = [wh('a'), wh('b', { isActive: false }), wh('c')];

  it('keeps only active warehouses, in order', () => {
    expect(activeWarehouses(list).map((w) => w.id)).toEqual(['a', 'c']);
  });

  it('counts disabled warehouses toward the limit of five', () => {
    const four = [wh('a'), wh('b'), wh('c'), wh('d', { isActive: false })];
    expect(canAddWarehouse(four)).toBe(true);
    expect(canAddWarehouse([...four, wh('e', { isActive: false })])).toBe(false);
    expect(canAddWarehouse([])).toBe(true);
  });

  it('summarizes total / active / disabled', () => {
    expect(warehouseSummary(list)).toEqual({ total: 3, active: 2, disabled: 1 });
    expect(warehouseSummary([])).toEqual({ total: 0, active: 0, disabled: 0 });
  });
});

describe('parseStockRows', () => {
  it('keeps good rows, drops bad ones and clamps the quantity to a whole number in 0…1 000 000', () => {
    const rows = parseStockRows([
      { variant_id: 'v1', warehouse_id: 'w1', quantity: 5 },
      { variant_id: 'v1', warehouse_id: 'w2', quantity: 5.9 },
      { variant_id: 'v2', warehouse_id: 'w1', quantity: -3 },
      { variant_id: 'v2', warehouse_id: 'w2', quantity: 2_000_000 },
      { variant_id: 'v3', warehouse_id: 'w1', quantity: '5' },
      { variant_id: '', warehouse_id: 'w1', quantity: 1 },
      { warehouse_id: 'w1', quantity: 1 },
      null,
    ]);
    expect(rows).toEqual([
      { variant_id: 'v1', warehouse_id: 'w1', quantity: 5 },
      { variant_id: 'v1', warehouse_id: 'w2', quantity: 5 },
      { variant_id: 'v2', warehouse_id: 'w1', quantity: 0 },
      { variant_id: 'v2', warehouse_id: 'w2', quantity: 1_000_000 },
    ]);
  });

  it('gives an empty list for anything that is not an array', () => {
    expect(parseStockRows(null)).toEqual([]);
    expect(parseStockRows({})).toEqual([]);
  });
});

describe('parseOrderWarehouse (the snapshot, never the live warehouse)', () => {
  it('reads name and address from orders.warehouse_snapshot', () => {
    expect(parseOrderWarehouse({ warehouse_snapshot: { name: ' Склад на Ленина ', address: 'Ленина, 5' } })).toEqual({
      name: 'Склад на Ленина',
      address: 'Ленина, 5',
    });
  });

  it('reads the `warehouse` key of order_to_json too, and prefers the snapshot', () => {
    expect(parseOrderWarehouse({ warehouse: { name: 'Из ответа', address: null } })).toEqual({ name: 'Из ответа', address: null });
    expect(
      parseOrderWarehouse({ warehouse_snapshot: { name: 'Снимок', address: null }, warehouse: { name: 'Живое название', address: null } }),
    ).toEqual({ name: 'Снимок', address: null });
  });

  it('turns a blank or non-string address into null', () => {
    expect(parseOrderWarehouse({ warehouse_snapshot: { name: 'А', address: '  ' } })?.address).toBeNull();
    expect(parseOrderWarehouse({ warehouse_snapshot: { name: 'А', address: 5 } })?.address).toBeNull();
    expect(parseOrderWarehouse({ warehouse_snapshot: { name: 'А' } })?.address).toBeNull();
  });

  it('is null for an order without a warehouse and for garbage', () => {
    for (const value of [
      null,
      undefined,
      'order',
      7,
      [],
      {},
      { warehouse_snapshot: null },
      { warehouse_snapshot: 'text' },
      { warehouse_snapshot: [] },
      { warehouse_snapshot: {} },
      { warehouse_snapshot: { name: '   ' } },
      { warehouse_snapshot: { name: 5 } },
      { warehouse_snapshot: null, warehouse: null },
    ]) {
      expect(parseOrderWarehouse(value)).toBeNull();
    }
  });

  it('falls back to `warehouse` when the snapshot is unusable', () => {
    expect(parseOrderWarehouse({ warehouse_snapshot: 'junk', warehouse: { name: 'Запасной', address: 'ул. 1' } })).toEqual({
      name: 'Запасной',
      address: 'ул. 1',
    });
  });
});

describe('warehouseStorageKey', () => {
  it('is per shop slug', () => {
    expect(warehouseStorageKey('demo')).toBe('tma-warehouse:demo');
    expect(warehouseStorageKey('demo')).not.toBe(warehouseStorageKey('other'));
  });
});

describe('resolveWarehouseChoice', () => {
  const two: PublicWarehouse[] = [wh('a'), wh('b')];

  it('off: the option is off, whatever the list and the stored value are', () => {
    expect(resolveWarehouseChoice({ enabled: false, warehouses: two, stored: 'a' })).toEqual({ kind: 'off' });
  });

  it('off: the option is on but no warehouse is active (or the list is empty)', () => {
    expect(resolveWarehouseChoice({ enabled: true, warehouses: [], stored: null })).toEqual({ kind: 'off' });
    expect(resolveWarehouseChoice({ enabled: true, warehouses: [wh('a', { isActive: false })], stored: 'a' })).toEqual({ kind: 'off' });
  });

  it('single: exactly one active warehouse needs no choice, and a stored value does not matter', () => {
    expect(resolveWarehouseChoice({ enabled: true, warehouses: [wh('a')], stored: null })).toEqual({ kind: 'single', warehouseId: 'a' });
    expect(resolveWarehouseChoice({ enabled: true, warehouses: [wh('a')], stored: 'junk' })).toEqual({ kind: 'single', warehouseId: 'a' });
  });

  it('single: disabled warehouses are not counted', () => {
    expect(resolveWarehouseChoice({ enabled: true, warehouses: [wh('a', { isActive: false }), wh('b')], stored: 'a' })).toEqual({
      kind: 'single',
      warehouseId: 'b',
    });
  });

  it('choose: two or more active and nothing stored', () => {
    expect(resolveWarehouseChoice({ enabled: true, warehouses: two, stored: null })).toEqual({ kind: 'choose' });
    expect(resolveWarehouseChoice({ enabled: true, warehouses: two, stored: undefined })).toEqual({ kind: 'choose' });
    expect(resolveWarehouseChoice({ enabled: true, warehouses: two, stored: '' })).toEqual({ kind: 'choose' });
  });

  it('choose: the stored warehouse is unknown or was disabled', () => {
    expect(resolveWarehouseChoice({ enabled: true, warehouses: two, stored: 'deleted' })).toEqual({ kind: 'choose' });
    expect(resolveWarehouseChoice({ enabled: true, warehouses: [wh('a'), wh('b'), wh('c', { isActive: false })], stored: 'c' })).toEqual({
      kind: 'choose',
    });
  });

  it('choose: garbage in the storage', () => {
    for (const stored of [42, true, {}, [], ['a'], { id: 'a' }, 'a ', ' a', 'A']) {
      expect(resolveWarehouseChoice({ enabled: true, warehouses: two, stored })).toEqual({ kind: 'choose' });
    }
  });

  it('chosen: the stored warehouse is an active one', () => {
    expect(resolveWarehouseChoice({ enabled: true, warehouses: two, stored: 'b' })).toEqual({ kind: 'chosen', warehouseId: 'b' });
  });
});

describe('shouldClearStoredChoice', () => {
  const two: PublicWarehouse[] = [wh('a'), wh('b')];

  it('keeps a valid stored choice', () => {
    expect(shouldClearStoredChoice({ enabled: true, warehouses: two, stored: 'a' })).toBe(false);
  });

  it('erases a stored id that is unknown, disabled, empty or not a string', () => {
    expect(shouldClearStoredChoice({ enabled: true, warehouses: two, stored: 'gone' })).toBe(true);
    expect(shouldClearStoredChoice({ enabled: true, warehouses: [wh('a'), wh('b'), wh('c', { isActive: false })], stored: 'c' })).toBe(true);
    expect(shouldClearStoredChoice({ enabled: true, warehouses: two, stored: '' })).toBe(true);
    expect(shouldClearStoredChoice({ enabled: true, warehouses: two, stored: 42 })).toBe(true);
    expect(shouldClearStoredChoice({ enabled: true, warehouses: two, stored: {} })).toBe(true);
  });

  it('erases a stale id when there is only one active warehouse', () => {
    expect(shouldClearStoredChoice({ enabled: true, warehouses: [wh('a')], stored: 'gone' })).toBe(true);
  });

  it('has nothing to erase when nothing is stored', () => {
    expect(shouldClearStoredChoice({ enabled: true, warehouses: two, stored: null })).toBe(false);
    expect(shouldClearStoredChoice({ enabled: true, warehouses: two, stored: undefined })).toBe(false);
  });

  it('never erases without authoritative data: option off, or no active warehouse (a failed load looks like an empty list)', () => {
    expect(shouldClearStoredChoice({ enabled: false, warehouses: two, stored: 'gone' })).toBe(false);
    expect(shouldClearStoredChoice({ enabled: true, warehouses: [], stored: 'a' })).toBe(false);
    expect(shouldClearStoredChoice({ enabled: true, warehouses: [wh('a', { isActive: false })], stored: 'a' })).toBe(false);
  });
});
