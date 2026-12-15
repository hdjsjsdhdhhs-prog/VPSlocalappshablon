import { describe, expect, it } from 'vitest';
import { areRowsPristine, newVariantRow, validateVariantRows, warehouseFieldTexts, type VariantRowState } from './product-draft';

const row = (key: string, over: Partial<VariantRowState> = {}): VariantRowState => ({ ...newVariantRow(key), ...over });
const WH = [{ id: 'wa' }, { id: 'wb' }, { id: 'wc' }];

describe('validateVariantRows in a shop with warehouses', () => {
  it('keeps only the warehouses with a number above 0; an empty field and «0» are the same zero', () => {
    const r = validateVariantRows([row('a', { warehouseStock: { wa: '14', wb: '', wc: '0' } })], { warehouses: WH });
    expect(r.ok).toBe(true);
    expect(r.stockErrors).toEqual({});
    expect(r.drafts).toEqual([{ key: 'a', flavor: null, color: null, sku: null, isActive: true, stock: 0, warehouseStock: { wa: 14 } }]);
  });

  it('an untouched row gives an empty set (nothing to write) but still the warehouse mode, so the old stock is never used', () => {
    const r = validateVariantRows([row('a')], { warehouses: WH });
    expect(r.ok).toBe(true);
    expect(r.drafts[0]).toMatchObject({ stock: 0, warehouseStock: {} });
  });

  it('the single «Остаток» field is not checked at all in this mode', () => {
    const r = validateVariantRows([row('a', { stock: 'abc' })], { warehouses: WH });
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual({});
    expect(r.drafts[0]).toMatchObject({ stock: 0 });
  });

  it('a wrong number is an error of its own warehouse, in Russian; the row is not ok and the other warehouses are still read', () => {
    const r = validateVariantRows([row('a', { warehouseStock: { wa: 'abc', wb: '5', wc: '-1' } })], { warehouses: WH });
    expect(r.ok).toBe(false);
    expect(r.errors).toEqual({});
    expect(Object.keys(r.stockErrors.a ?? {}).sort()).toEqual(['wa', 'wc']);
    expect(r.stockErrors.a?.wa).toBe('Только целое число, без знаков и пробелов.');
    expect(r.drafts[0]).toMatchObject({ warehouseStock: {} });
  });

  it('more than 1 000 000 is refused', () => {
    const r = validateVariantRows([row('a', { warehouseStock: { wb: '1000001' } })], { warehouses: WH });
    expect(r.ok).toBe(false);
    expect(r.stockErrors.a?.wb).toBe('Не больше 1 000 000.');
  });

  it('only the row with the wrong number has stock errors; the flavor/color rules still work next to them', () => {
    const r = validateVariantRows(
      [row('a', { flavor: 'Мята', warehouseStock: { wa: '3' } }), row('b', { flavor: 'Мята', warehouseStock: { wa: 'x' } })],
      { warehouses: WH },
    );
    expect(r.ok).toBe(false);
    expect(Object.keys(r.stockErrors)).toEqual(['b']);
    expect(r.errors.b).toEqual({ field: 'flavor', message: 'Такое сочетание вкус/цвет уже есть' });
  });

  it('a number typed for a warehouse that is gone is ignored (only the known warehouses are read)', () => {
    const r = validateVariantRows([row('a', { warehouseStock: { gone: '9', wa: '2' } })], { warehouses: WH });
    expect(r.drafts[0]).toMatchObject({ warehouseStock: { wa: 2 } });
  });

  it('without the option nothing changes: the single stock is checked and no warehouse key appears', () => {
    const r = validateVariantRows([row('a', { stock: '7' })]);
    expect(r.ok).toBe(true);
    expect(r.drafts[0]).toEqual({ key: 'a', flavor: null, color: null, sku: null, isActive: true, stock: 7 });
    expect('warehouseStock' in r.drafts[0]!).toBe(false);
    expect(r.stockErrors).toEqual({});
    expect(validateVariantRows([row('a', { stock: 'abc' })]).errors.a).toEqual({ field: 'stock', message: 'Остаток: целое число от 0' });
  });
});

describe('warehouseFieldTexts', () => {
  it('an empty or blank field is «0», a typed one is kept as typed, a missing key is «0»', () => {
    expect(warehouseFieldTexts(WH, { warehouseStock: { wa: ' ', wb: '12' } })).toEqual({ wa: '0', wb: '12', wc: '0' });
    expect(warehouseFieldTexts(WH, {})).toEqual({ wa: '0', wb: '0', wc: '0' });
  });
});

describe('areRowsPristine with warehouse fields', () => {
  it('empty and «0» fields do not make the form dirty', () => {
    expect(areRowsPristine([row('a')])).toBe(true);
    expect(areRowsPristine([row('a', { warehouseStock: { wa: '', wb: '0' } })])).toBe(true);
  });

  it('a number in any warehouse field makes it dirty', () => {
    expect(areRowsPristine([row('a', { warehouseStock: { wa: '', wb: '3' } })])).toBe(false);
  });

  it('a second row is dirty as before', () => {
    expect(areRowsPristine([row('a'), row('b')])).toBe(false);
  });
});
