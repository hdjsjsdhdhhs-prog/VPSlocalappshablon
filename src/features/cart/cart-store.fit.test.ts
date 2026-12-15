import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOW_STOCK_MAX } from '@/domain/stock';
import { cartStorageKey, cartStore, type CartLine } from './cart-store';

const SHOP = 'shop-fit';
const base = (id: string, quantity: number): CartLine => ({
  variantId: id,
  productId: `p-${id}`,
  name: `Товар ${id}`,
  variantLabel: '',
  unitPriceMinor: 10_000,
  imagePath: null,
  quantity,
  maxQuantity: 99,
});

beforeEach(() => {
  localStorage.clear();
  cartStore._resetCache();
});
afterEach(() => vi.restoreAllMocks());

describe('cartStore.fitToWarehouse', () => {
  it('removes what is out of stock, cuts what is scarce, keeps the rest and the order; writes the cart', () => {
    for (const [id, q] of [['a', 1], ['b', 6], ['c', 2], ['d', 3]] as const) cartStore.add(SHOP, base(id, q), q);
    const report = cartStore.fitToWarehouse(SHOP, { b: 'low_stock', c: 'in_stock', d: 'in_stock' }, ['a', 'b', 'c', 'd']);
    expect(report.removed.map((l) => l.variantId)).toEqual(['a']);
    expect(report.reduced.map((l) => l.variantId)).toEqual(['b']);
    expect(cartStore.getLines(SHOP).map((l) => [l.variantId, l.quantity])).toEqual([
      ['b', LOW_STOCK_MAX],
      ['c', 2],
      ['d', 3],
    ]);
    expect(JSON.parse(localStorage.getItem(cartStorageKey(SHOP))!)).toHaveLength(3);
  });

  it('a line added while the answer was on its way (not among the checked ones) is left alone', () => {
    cartStore.add(SHOP, base('a', 1), 1);
    cartStore.add(SHOP, base('late', 4), 4);
    const report = cartStore.fitToWarehouse(SHOP, {}, ['a']);
    expect(report.removed.map((l) => l.variantId)).toEqual(['a']);
    expect(cartStore.getLines(SHOP).map((l) => [l.variantId, l.quantity])).toEqual([['late', 4]]);
  });

  it('works on the lines the cart has NOW: a line removed meanwhile is not brought back', () => {
    cartStore.add(SHOP, base('a', 2), 2);
    cartStore.add(SHOP, base('b', 2), 2);
    cartStore.remove(SHOP, 'a');
    cartStore.fitToWarehouse(SHOP, { a: 'in_stock', b: 'in_stock' }, ['a', 'b']);
    expect(cartStore.getLines(SHOP).map((l) => l.variantId)).toEqual(['b']);
  });

  it('nothing changed: nothing is written and nobody is notified', () => {
    cartStore.add(SHOP, base('a', 2), 2);
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const listener = vi.fn();
    const off = cartStore.subscribe(SHOP, listener);
    const report = cartStore.fitToWarehouse(SHOP, { a: 'in_stock' }, ['a']);
    off();
    expect(report).toEqual({ removed: [], reduced: [] });
    expect(setItem).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  });

  it('every line removed: the cart is empty and its key is gone', () => {
    cartStore.add(SHOP, base('a', 1), 1);
    cartStore.fitToWarehouse(SHOP, {}, ['a']);
    expect(cartStore.getLines(SHOP)).toEqual([]);
    expect(localStorage.getItem(cartStorageKey(SHOP))).toBeNull();
  });
});
