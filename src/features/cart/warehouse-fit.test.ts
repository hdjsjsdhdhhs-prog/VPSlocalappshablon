import { describe, expect, it } from 'vitest';
import { LOW_STOCK_MAX } from '@/domain/stock';
import type { CartLine } from './cart-store';
import { describeFit, describeFitFailure, fitCartToWarehouse, type FitReport } from './warehouse-fit';

const line = (id: string, quantity: number, extra: Partial<CartLine> = {}): CartLine => ({
  variantId: id,
  productId: `p-${id}`,
  name: `Товар ${id}`,
  variantLabel: '',
  unitPriceMinor: 10_000,
  originalUnitPriceMinor: null,
  imagePath: null,
  quantity,
  maxQuantity: 99,
  ...extra,
});

describe('fitCartToWarehouse', () => {
  it('in_stock stays exactly as it is (never «one less»: that belongs to a refusal of the server)', () => {
    const lines = [line('a', 5)];
    const { lines: next, report } = fitCartToWarehouse(lines, { a: 'in_stock' });
    expect(next).toEqual(lines);
    expect(report).toEqual({ removed: [], reduced: [] });
  });

  it('out_of_stock removes the line', () => {
    const { lines, report } = fitCartToWarehouse([line('a', 1), line('b', 2)], { a: 'out_of_stock', b: 'in_stock' });
    expect(lines.map((l) => l.variantId)).toEqual(['b']);
    expect(report.removed.map((l) => l.variantId)).toEqual(['a']);
    expect(report.reduced).toEqual([]);
  });

  it('NO ENTRY means out of stock: the stock table is sparse, a missing row is a zero', () => {
    const { lines, report } = fitCartToWarehouse([line('a', 1), line('b', 1)], { b: 'in_stock' });
    expect(lines.map((l) => l.variantId)).toEqual(['b']);
    expect(report.removed.map((l) => l.variantId)).toEqual(['a']);
  });

  it('a variant id that looks like an object key (prototype names) is not found by accident', () => {
    const { lines } = fitCartToWarehouse([line('constructor', 1), line('toString', 1)], {});
    expect(lines).toEqual([]);
  });

  it('low_stock cuts the quantity to LOW_STOCK_MAX and reports the line as reduced (as it was)', () => {
    const before = line('a', 7);
    const { lines, report } = fitCartToWarehouse([before], { a: 'low_stock' });
    expect(lines).toEqual([{ ...before, quantity: LOW_STOCK_MAX }]);
    expect(report.reduced).toEqual([before]);
    expect(report.removed).toEqual([]);
  });

  it.each([1, LOW_STOCK_MAX])('low_stock with a quantity of %i (already within the limit) is not «reduced»', (quantity) => {
    const before = line('a', quantity);
    const { lines, report } = fitCartToWarehouse([before], { a: 'low_stock' });
    expect(lines).toEqual([before]);
    expect(report).toEqual({ removed: [], reduced: [] });
  });

  it('order, prices and every other field of the kept lines stay as they were', () => {
    const a = line('a', 4, { unitPriceMinor: 1, originalUnitPriceMinor: 2, imagePath: 'x/y.webp', variantLabel: 'Мята', maxQuantity: 9 });
    const b = line('b', 3);
    const c = line('c', 9, { unitPriceMinor: 555 });
    const { lines } = fitCartToWarehouse([a, b, c], { a: 'in_stock', b: 'out_of_stock', c: 'low_stock' });
    expect(lines).toEqual([a, { ...c, quantity: LOW_STOCK_MAX }]);
  });

  it('removed and reduced together; the input array is not changed', () => {
    const input = [line('a', 1), line('b', 5), line('c', 2)];
    const copy = structuredClone(input);
    const { lines, report } = fitCartToWarehouse(input, { a: 'out_of_stock', b: 'low_stock', c: 'in_stock' });
    expect(input).toEqual(copy);
    expect(lines.map((l) => [l.variantId, l.quantity])).toEqual([
      ['b', LOW_STOCK_MAX],
      ['c', 2],
    ]);
    expect(report.removed).toHaveLength(1);
    expect(report.reduced).toHaveLength(1);
  });

  it('an empty cart gives an empty result', () => {
    expect(fitCartToWarehouse([], { a: 'in_stock' })).toEqual({ lines: [], report: { removed: [], reduced: [] } });
  });
});

describe('describeFit', () => {
  const some = (n: number) => Array.from({ length: n }, (_, i) => line(`x${i}`, 1));
  const report = (removed: number, reduced: number): FitReport => ({ removed: some(removed), reduced: some(reduced) });

  it('removed and reduced', () => {
    expect(describeFit(report(2, 1), 'Склад на Заводской', false)).toBe(
      'На складе «Склад на Заводской» нет части товаров: убрано позиций — 2, уменьшено — 1. Проверьте корзину.',
    );
  });

  it('only removed', () => {
    expect(describeFit(report(3, 0), 'Склад на Заводской', false)).toBe('На складе «Склад на Заводской» нет части товаров: убрано позиций — 3. Проверьте корзину.');
  });

  it('only reduced', () => {
    expect(describeFit(report(0, 2), 'Склад на Заводской', false)).toBe('На складе «Склад на Заводской» товаров меньше: уменьшено позиций — 2. Проверьте корзину.');
  });

  it('the cart is empty after the fitting', () => {
    expect(describeFit(report(2, 0), 'Склад на Заводской', true)).toBe('На складе «Склад на Заводской» нет этих товаров — корзина пуста.');
  });

  it('nothing changed: no notice at all', () => {
    expect(describeFit(report(0, 0), 'Склад на Заводской', false)).toBeNull();
    expect(describeFit(report(0, 0), 'Склад на Заводской', true)).toBeNull();
  });

  it('a long name is cut to 60 characters with «…» (like the empty-catalog text)', () => {
    const text = describeFit(report(1, 0), 'ж'.repeat(200), false)!;
    expect(text).toContain(`«${'ж'.repeat(60)}…»`);
    expect(text).not.toContain('ж'.repeat(61));
  });

  it('the failure notice', () => {
    expect(describeFitFailure('Склад на Заводской')).toBe('Не удалось проверить наличие на складе «Склад на Заводской». Магазин проверит корзину при оформлении.');
    expect(describeFitFailure('я'.repeat(100))).toContain(`«${'я'.repeat(60)}…»`);
  });
});
