import { describe, expect, it } from 'vitest';
import type { WarehouseStockRow } from '@/domain/warehouses';
import { liveTotal, orderForStock, savedActiveTotal, stockByVariant, stockFieldValues, transferDefaults, transferSources } from './stock-grid';

const row = (variant_id: string, warehouse_id: string, quantity: number): WarehouseStockRow => ({ variant_id, warehouse_id, quantity });
const W = (id: string, isActive = true) => ({ id, isActive });

describe('orderForStock', () => {
  it('puts disabled warehouses last and keeps the order inside each group', () => {
    expect(orderForStock([W('a'), W('b', false), W('c'), W('d', false), W('e')]).map((w) => w.id)).toEqual(['a', 'c', 'e', 'b', 'd']);
  });

  it('does not change the given array', () => {
    const list = [W('a', false), W('b')];
    orderForStock(list);
    expect(list.map((w) => w.id)).toEqual(['a', 'b']);
  });
});

describe('stockByVariant', () => {
  it('groups rows by variant; a missing pair is simply absent', () => {
    const map = stockByVariant([row('v1', 'a', 4), row('v1', 'b', 0), row('v2', 'a', 9)]);
    expect(map.get('v1')).toEqual({ a: 4, b: 0 });
    expect(map.get('v2')).toEqual({ a: 9 });
    expect(map.get('v3')).toBeUndefined();
  });

  it('keeps the last row of a repeated pair and clamps nonsense to a whole number from 0', () => {
    const map = stockByVariant([row('v1', 'a', 4), row('v1', 'a', 7), row('v1', 'b', -3), row('v1', 'c', 2.9)]);
    expect(map.get('v1')).toEqual({ a: 7, b: 0, c: 2 });
  });
});

describe('stockFieldValues', () => {
  it('shows the saved number as text, 0 for a warehouse without a row', () => {
    expect(stockFieldValues([W('a'), W('b')], { a: 12 })).toEqual({ a: '12', b: '0' });
  });

  it('shows what was typed in a touched field and the saved number in the others', () => {
    expect(stockFieldValues([W('a'), W('b')], { a: 12, b: 3 }, { a: '1x' })).toEqual({ a: '1x', b: '3' });
  });

  it('an empty typed text is kept as typed (the person cleared the field)', () => {
    expect(stockFieldValues([W('a')], { a: 5 }, { a: '' })).toEqual({ a: '' });
  });
});

describe('savedActiveTotal', () => {
  it('sums only the active warehouses', () => {
    expect(savedActiveTotal([W('a'), W('b'), W('c', false)], { a: 40, b: 14, c: 6 })).toBe(54);
  });

  it('is 0 without rows', () => {
    expect(savedActiveTotal([W('a')], {})).toBe(0);
  });
});

describe('liveTotal', () => {
  const list = [W('a'), W('b'), W('c', false)];

  it('sums the typed numbers of the active warehouses and ignores a disabled one', () => {
    expect(liveTotal({ a: '10', b: '5', c: '99' }, list, 1)).toBe(15);
  });

  it('shows the saved total while any field is not a valid number', () => {
    expect(liveTotal({ a: '10', b: '', c: '0' }, list, 54)).toBe(54);
    expect(liveTotal({ a: '10', b: '5', c: '-1' }, list, 54)).toBe(54);
    expect(liveTotal({ a: '1.5', b: '5', c: '0' }, list, 54)).toBe(54);
  });

  it('counts a missing field as 0', () => {
    expect(liveTotal({ a: '3' }, list, 99)).toBe(3);
  });
});

describe('transferSources / transferDefaults', () => {
  const list = [W('a'), W('b'), W('c', false)];

  it('offers only warehouses with stock', () => {
    expect(transferSources(list, { a: 0, b: 3, c: 1 }).map((w) => w.id)).toEqual(['b', 'c']);
    expect(transferSources(list, {})).toEqual([]);
  });

  it('starts from the warehouse with the most stock and goes to the first active other one', () => {
    expect(transferDefaults(list, { a: 3, b: 40, c: 0 })).toEqual({ from: 'b', to: 'a' });
  });

  it('takes the first one on a tie', () => {
    expect(transferDefaults(list, { a: 5, b: 5 })).toEqual({ from: 'a', to: 'b' });
  });

  it('goes to a disabled warehouse only when no other active one exists', () => {
    expect(transferDefaults([W('a'), W('c', false)], { a: 2 })).toEqual({ from: 'a', to: 'c' });
    expect(transferDefaults([W('a', false), W('b'), W('c')], { a: 7 })).toEqual({ from: 'a', to: 'b' });
  });

  it('has no choice while nothing lies anywhere', () => {
    expect(transferDefaults(list, {})).toEqual({ from: null, to: null });
  });

  it('has no target with a single warehouse', () => {
    expect(transferDefaults([W('a')], { a: 4 })).toEqual({ from: 'a', to: null });
  });
});
