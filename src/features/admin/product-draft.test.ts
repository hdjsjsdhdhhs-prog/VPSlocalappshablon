import { describe, expect, it } from 'vitest';
import { areRowsPristine, newVariantRow, rowTitle, validateVariantRows, type VariantRowState } from './product-draft';

const row = (key: string, over: Partial<VariantRowState> = {}): VariantRowState => ({ ...newVariantRow(key), ...over });

describe('validateVariantRows', () => {
  it('the untouched single row is valid and becomes the main variant without flavor, color, SKU and stock', () => {
    const r = validateVariantRows([row('a')]);
    expect(r.ok).toBe(true);
    expect(r.drafts).toEqual([{ key: 'a', flavor: null, color: null, sku: null, isActive: true, stock: 0 }]);
  });

  it('trims the text, turns empty into null and the stock into a number', () => {
    const r = validateVariantRows([row('a', { flavor: '  Мята ', color: ' ', sku: ' MT-1 ', stock: ' 012 ', isActive: false })]);
    expect(r.ok).toBe(true);
    expect(r.drafts[0]).toEqual({ key: 'a', flavor: 'Мята', color: null, sku: 'MT-1', isActive: false, stock: 12 });
  });

  it.each(['-1', '1.5', 'abc', '', '99999999'])('the stock "%s" is refused in Russian, on the stock field', (stock) => {
    const r = validateVariantRows([row('a', { stock })]);
    expect(r.ok).toBe(false);
    expect(r.errors.a).toEqual({ field: 'stock', message: 'Остаток: целое число от 0' });
  });

  it('too long flavor, color and SKU are refused with their own texts', () => {
    expect(validateVariantRows([row('a', { flavor: 'x'.repeat(61) })]).errors.a).toEqual({ field: 'flavor', message: 'Не длиннее 60 символов' });
    expect(validateVariantRows([row('a', { color: 'x'.repeat(61) })]).errors.a).toEqual({ field: 'color', message: 'Не длиннее 60 символов' });
    expect(validateVariantRows([row('a', { sku: 'x'.repeat(65) })]).errors.a).toEqual({ field: 'sku', message: 'SKU не длиннее 64 символов' });
  });

  it('the same flavor and color twice: the LATER row is marked, case and spaces do not matter', () => {
    const r = validateVariantRows([row('a', { flavor: 'Мята', color: 'Красный' }), row('b', { flavor: ' мята ', color: 'красный' }), row('c', { flavor: 'Мята' })]);
    expect(r.ok).toBe(false);
    expect(Object.keys(r.errors)).toEqual(['b']);
    expect(r.errors.b).toEqual({ field: 'flavor', message: 'Такое сочетание вкус/цвет уже есть' });
  });

  it('two rows without flavor and color are the same combination', () => {
    const r = validateVariantRows([row('a'), row('b')]);
    expect(r.errors.b?.message).toBe('Такое сочетание вкус/цвет уже есть');
  });

  it('rows that are wrong in another way are not reported as duplicates of each other', () => {
    const r = validateVariantRows([row('a', { stock: 'x' }), row('b', { stock: 'y', flavor: 'Мята' })]);
    expect(Object.values(r.errors).map((e) => e.field)).toEqual(['stock', 'stock']);
  });

  it('the same SKU twice: the later row is marked', () => {
    const r = validateVariantRows([row('a', { flavor: 'А', sku: 'K-1' }), row('b', { flavor: 'Б', sku: 'K-1' })]);
    expect(r.errors).toEqual({ b: { field: 'sku', message: 'Такой SKU уже есть в этом товаре' } });
  });
});

describe('rowTitle / areRowsPristine', () => {
  it('names a card after its flavor and color, the first empty one «Основной вариант», a later empty one by number', () => {
    expect(rowTitle(row('a', { flavor: 'Мята', color: 'Красный' }), 0)).toBe('Мята · Красный');
    expect(rowTitle(row('a'), 0)).toBe('Основной вариант');
    expect(rowTitle(row('a'), 2)).toBe('Вариант 3');
  });

  it('only the single untouched row is pristine', () => {
    expect(areRowsPristine([row('a')])).toBe(true);
    expect(areRowsPristine([row('a', { stock: '1' })])).toBe(false);
    expect(areRowsPristine([row('a', { isActive: false })])).toBe(false);
    expect(areRowsPristine([row('a'), row('b')])).toBe(false);
  });
});
