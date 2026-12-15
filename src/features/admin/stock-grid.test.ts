import { describe, expect, it } from 'vitest';
import type { WarehouseStockRow } from '@/domain/warehouses';
import {
  buildStockGrid,
  describeByWarehouses,
  diffStockEdits,
  parseQuantityInput,
  quantitiesAfterTransfer,
  quantityAfterAdd,
  validateAdd,
  validateTransfer,
  warehouseTotals,
} from './stock-grid';

const stock = (variant_id: string, warehouse_id: string, quantity: number): WarehouseStockRow => ({ variant_id, warehouse_id, quantity });

describe('parseQuantityInput', () => {
  it.each([
    ['0', 0],
    ['7', 7],
    ['1000000', 1_000_000],
    ['007', 7],
    ['0000', 0],
    ['  12  ', 12],
  ])('accepts %j', (text, value) => {
    expect(parseQuantityInput(text)).toEqual({ ok: true, value });
  });

  it.each([
    ['', 'Введите число.'],
    ['   ', 'Введите число.'],
  ])('refuses an empty field %j', (text, error) => {
    expect(parseQuantityInput(text)).toEqual({ ok: false, error });
  });

  it.each(['1e3', '-1', '-0', '1.5', '1,5', '+5', '١٢', '１２', '1 000', '12abc', 'abc', '0x10', '٣', '1_000', '∞', 'NaN'])('refuses %j', (text) => {
    expect(parseQuantityInput(text)).toEqual({ ok: false, error: 'Только целое число, без знаков и пробелов.' });
  });

  it('refuses a number above 1 000 000, however it is written', () => {
    expect(parseQuantityInput('1000001')).toEqual({ ok: false, error: 'Не больше 1 000 000.' });
    expect(parseQuantityInput('9'.repeat(30))).toEqual({ ok: false, error: 'Не больше 1 000 000.' });
    expect(parseQuantityInput('0001000001')).toEqual({ ok: false, error: 'Не больше 1 000 000.' });
  });
});

describe('buildStockGrid', () => {
  const variants = [{ id: 'v1' }, { id: 'v2' }];
  const warehouses = [
    { id: 'w1', isActive: true },
    { id: 'w2', isActive: true },
    { id: 'w3', isActive: false },
  ];

  it('builds one cell per variant and warehouse; no row means 0', () => {
    const grid = buildStockGrid({ variants, warehouses, rows: [stock('v1', 'w1', 40), stock('v1', 'w2', 14), stock('v2', 'w2', 3)] });
    expect(grid.rows.map((r) => r.cells.map((c) => c.quantity))).toEqual([
      [40, 14, 0],
      [0, 3, 0],
    ]);
    expect(grid.rows[0]!.cells.map((c) => [c.warehouseId, c.isActive])).toEqual([
      ['w1', true],
      ['w2', true],
      ['w3', false],
    ]);
  });

  it('the total of a variant is the sum over ACTIVE warehouses only, like the server', () => {
    const grid = buildStockGrid({ variants, warehouses, rows: [stock('v1', 'w1', 40), stock('v1', 'w2', 14), stock('v1', 'w3', 100), stock('v2', 'w3', 9)] });
    expect(grid.rows.map((r) => r.total)).toEqual([54, 0]);
    expect(grid.total).toBe(54);
  });

  it('the total of a warehouse counts everything lying there, a disabled warehouse included', () => {
    const grid = buildStockGrid({
      variants,
      warehouses,
      rows: [stock('v1', 'w1', 40), stock('v2', 'w1', 2), stock('v1', 'w3', 100), stock('v2', 'w3', 9)],
    });
    expect(grid.warehouseTotals).toEqual({ w1: 42, w2: 0, w3: 109 });
  });

  it('ignores rows of unknown variants and warehouses, and keeps the order it is given', () => {
    const grid = buildStockGrid({
      variants: [{ id: 'v2' }, { id: 'v1' }],
      warehouses: [{ id: 'w2', isActive: true }, { id: 'w1', isActive: true }],
      rows: [stock('v1', 'w1', 1), stock('ghost', 'w1', 500), stock('v1', 'ghost', 500)],
    });
    expect(grid.rows.map((r) => r.variantId)).toEqual(['v2', 'v1']);
    expect(grid.rows[1]!.cells.map((c) => c.warehouseId)).toEqual(['w2', 'w1']);
    expect(grid.rows[1]!.cells.map((c) => c.quantity)).toEqual([0, 1]);
    expect(grid.total).toBe(1);
    expect(grid.warehouseTotals).toEqual({ w2: 0, w1: 1 });
  });

  it('the last row wins for a repeated pair and bad numbers are made whole and within 0…1 000 000', () => {
    const grid = buildStockGrid({
      variants: [{ id: 'v1' }],
      warehouses: [{ id: 'w1', isActive: true }, { id: 'w2', isActive: true }],
      rows: [stock('v1', 'w1', 5), stock('v1', 'w1', 8), stock('v1', 'w2', -4)],
    });
    expect(grid.rows[0]!.cells.map((c) => c.quantity)).toEqual([8, 0]);
  });

  it('an empty shop gives an empty grid', () => {
    expect(buildStockGrid({ variants: [], warehouses: [], rows: [] })).toEqual({ rows: [], warehouseTotals: {}, total: 0 });
    const noWarehouses = buildStockGrid({ variants, warehouses: [], rows: [] });
    expect(noWarehouses.rows).toEqual([
      { variantId: 'v1', cells: [], total: 0 },
      { variantId: 'v2', cells: [], total: 0 },
    ]);
  });
});

describe('warehouseTotals', () => {
  it('sums everything that lies at a warehouse over all variants', () => {
    const totals = warehouseTotals([stock('v1', 'w1', 100), stock('v2', 'w1', 28), stock('v1', 'w2', 54)]);
    expect(totals.get('w1')).toBe(128);
    expect(totals.get('w2')).toBe(54);
    expect(totals.size).toBe(2);
  });

  it('a warehouse without rows is absent, so a screen reads it as 0', () => {
    const totals = warehouseTotals([stock('v1', 'w1', 5)]);
    expect(totals.get('w3')).toBeUndefined();
    expect(totals.get('w3') ?? 0).toBe(0);
    expect(warehouseTotals([]).size).toBe(0);
  });

  it('a disabled warehouse counts too, and a row of an unknown warehouse is only an entry nobody looks up', () => {
    const totals = warehouseTotals([stock('v1', 'disabled', 9), stock('v2', 'ghost', 500)]);
    expect(totals.get('disabled')).toBe(9);
    // The screen shows its own warehouses only: the ghost never appears among them.
    const shown = ['disabled'].map((id) => totals.get(id) ?? 0);
    expect(shown).toEqual([9]);
  });

  it('makes bad numbers whole and keeps them within 0…1 000 000, like the grid', () => {
    expect(warehouseTotals([stock('v1', 'w1', 5.9), stock('v2', 'w1', -4), stock('v3', 'w1', 2_000_000)]).get('w1')).toBe(1_000_005);
  });
});

describe('diffStockEdits', () => {
  const original = { w1: 40, w2: 14 };

  it('returns only the warehouses whose number changed', () => {
    expect(diffStockEdits(original, { w1: '40', w2: '20' })).toEqual({ ok: true, changes: { w2: 20 } });
  });

  it('nothing changed: an empty batch (nothing to send)', () => {
    expect(diffStockEdits(original, { w1: '40', w2: '14' })).toEqual({ ok: true, changes: {} });
    expect(diffStockEdits(original, { w1: '040', w2: ' 14 ' })).toEqual({ ok: true, changes: {} });
    expect(diffStockEdits(original, {})).toEqual({ ok: true, changes: {} });
  });

  it('a warehouse without a stored number is 0: 0 is no change, anything else is', () => {
    expect(diffStockEdits(original, { w3: '0' })).toEqual({ ok: true, changes: {} });
    expect(diffStockEdits(original, { w3: '5' })).toEqual({ ok: true, changes: { w3: 5 } });
    expect(diffStockEdits({}, { w1: '0', w2: '1' })).toEqual({ ok: true, changes: { w2: 1 } });
  });

  it('setting a number back to 0 is a change', () => {
    expect(diffStockEdits(original, { w1: '0' })).toEqual({ ok: true, changes: { w1: 0 } });
  });

  it('a warehouse that is not edited is not touched', () => {
    expect(diffStockEdits(original, { w1: '41' })).toEqual({ ok: true, changes: { w1: 41 } });
  });

  it('accepts numbers as well as text', () => {
    expect(diffStockEdits(original, { w1: 41, w2: 14 })).toEqual({ ok: true, changes: { w1: 41 } });
  });

  it.each(['', '  ', '1.5', '-1', '1e3', '+2', 'x', '1000001'])('an invalid value %j builds no batch and names the field', (bad) => {
    const result = diffStockEdits(original, { w1: '41', w2: bad });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors)).toEqual(['w2']);
      expect(result.errors.w2).toBeTruthy();
    }
  });

  it('an invalid number is refused too: fraction, negative, above the maximum, NaN', () => {
    for (const bad of [1.5, -1, 1_000_001, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(diffStockEdits(original, { w1: bad }).ok).toBe(false);
    }
    expect(diffStockEdits(original, { w1: 1_000_000 })).toEqual({ ok: true, changes: { w1: 1_000_000 } });
  });

  it('every wrong field is reported, and the good ones are not in the errors', () => {
    const result = diffStockEdits(original, { w1: '', w2: '5', w3: '-1' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(['w1', 'w3']);
  });
});

describe('validateAdd / quantityAfterAdd', () => {
  it('accepts 1…1 000 000 when the result stays within 1 000 000', () => {
    expect(validateAdd({ current: 0, delta: '1' })).toBeNull();
    expect(validateAdd({ current: 0, delta: 1_000_000 })).toBeNull();
    expect(validateAdd({ current: 999_999, delta: '1' })).toBeNull();
    expect(quantityAfterAdd({ current: 10, delta: '5' })).toBe(15);
  });

  it('refuses a zero, an empty field and nonsense', () => {
    expect(validateAdd({ current: 5, delta: '0' })).toBe('Введите число от 1.');
    expect(validateAdd({ current: 5, delta: 0 })).toBe('Введите число от 1.');
    expect(validateAdd({ current: 5, delta: '' })).toBe('Введите число.');
    expect(validateAdd({ current: 5, delta: '-3' })).not.toBeNull();
    expect(validateAdd({ current: 5, delta: '2.5' })).not.toBeNull();
    expect(validateAdd({ current: 5, delta: 2.5 })).not.toBeNull();
  });

  it('refuses a result above 1 000 000 and an addition above 1 000 000', () => {
    expect(validateAdd({ current: 1_000_000, delta: '1' })).toBe('Итог не может быть больше 1 000 000.');
    expect(validateAdd({ current: 999_999, delta: '2' })).toBe('Итог не может быть больше 1 000 000.');
    expect(validateAdd({ current: 0, delta: '1000001' })).toBe('Не больше 1 000 000.');
  });

  it('has no «итог после» while the input is invalid', () => {
    expect(quantityAfterAdd({ current: 5, delta: '' })).toBeNull();
    expect(quantityAfterAdd({ current: 5, delta: '0' })).toBeNull();
    expect(quantityAfterAdd({ current: 1_000_000, delta: '1' })).toBeNull();
  });
});

describe('validateTransfer / quantitiesAfterTransfer', () => {
  const ok = { from: 'w1', to: 'w2', available: 10, quantity: '4' };

  it('accepts 1 ≤ quantity ≤ available between two different warehouses', () => {
    expect(validateTransfer(ok)).toBeNull();
    expect(validateTransfer({ ...ok, quantity: '1' })).toBeNull();
    expect(validateTransfer({ ...ok, quantity: '10' })).toBeNull();
    expect(validateTransfer({ ...ok, quantity: 10 })).toBeNull();
  });

  it('needs both warehouses and they must differ', () => {
    expect(validateTransfer({ ...ok, from: null })).toBe('Выберите склад, откуда переносить.');
    expect(validateTransfer({ ...ok, to: null })).toBe('Выберите склад, куда переносить.');
    expect(validateTransfer({ ...ok, from: '', to: 'w2' })).toBe('Выберите склад, откуда переносить.');
    expect(validateTransfer({ ...ok, to: 'w1' })).toBe('Выберите два разных склада.');
  });

  it('refuses a quantity below 1, above what is there, or not a number', () => {
    expect(validateTransfer({ ...ok, quantity: '0' })).toBe('Введите число от 1.');
    expect(validateTransfer({ ...ok, quantity: '11' })).toBe('На складе только 10 шт.');
    expect(validateTransfer({ ...ok, quantity: '' })).toBe('Введите число.');
    expect(validateTransfer({ ...ok, quantity: '-1' })).not.toBeNull();
    expect(validateTransfer({ ...ok, quantity: '1.5' })).not.toBeNull();
    expect(validateTransfer({ ...ok, quantity: 2.5 })).not.toBeNull();
  });

  it('with nothing at the source nothing can be moved', () => {
    expect(validateTransfer({ ...ok, available: 0, quantity: '1' })).toBe('На складе только 0 шт.');
  });

  it('keeps the target within 1 000 000 when its current number is given', () => {
    expect(validateTransfer({ ...ok, targetCurrent: 999_996 })).toBeNull();
    expect(validateTransfer({ ...ok, targetCurrent: 999_997 })).toBe('Итог на складе не может быть больше 1 000 000.');
  });

  it('shows both numbers after the move, and nothing while the input is wrong', () => {
    expect(quantitiesAfterTransfer({ ...ok, targetCurrent: 3 })).toEqual({ from: 6, to: 7 });
    expect(quantitiesAfterTransfer({ ...ok, quantity: '11', targetCurrent: 3 })).toBeNull();
    expect(quantitiesAfterTransfer({ ...ok, to: 'w1', targetCurrent: 3 })).toBeNull();
  });
});

describe('describeByWarehouses', () => {
  it('lists the numbers in the order of the warehouses', () => {
    expect(describeByWarehouses([40, 14, 0])).toBe('по складам: 40 · 14 · 0');
    expect(describeByWarehouses([5])).toBe('по складам: 5');
    expect(describeByWarehouses([5, 0])).toBe('по складам: 5 · 0');
  });

  it('shows at most three and counts the rest', () => {
    expect(describeByWarehouses([1, 2, 3, 4])).toBe('по складам: 1 · 2 · 3 · ещё 1');
    expect(describeByWarehouses([1, 2, 3, 4, 5])).toBe('по складам: 1 · 2 · 3 · ещё 2');
    expect(describeByWarehouses([1, 2, 3, 4, 5], 2)).toBe('по складам: 1 · 2 · ещё 3');
  });

  it('says nothing without warehouses', () => {
    expect(describeByWarehouses([])).toBe('');
  });
});
