import { describe, expect, it } from 'vitest';
import {
  ALL_WAREHOUSES,
  categoryCounts,
  DEFAULT_VIEW,
  describeBreakdown,
  describeEmptyView,
  isDefaultView,
  outOfStockVariantCount,
  parseProductsView,
  parseWarehouseFilter,
  productsViewToParams,
  productStock,
  resetView,
  selectProducts,
  warehouseBreakdown,
  withWarehouseStock,
  type CategoryFields,
  type ProductFields,
  type ProductsView,
  type StockByVariant,
} from './products-view';

type Variant = ProductFields['product_variants'][number] & { id: string };
type TestProduct = Omit<ProductFields, 'product_variants'> & { id: string; product_variants: Variant[] };

const variant = (id: string, over: Partial<Variant> = {}): Variant => ({ id, is_active: true, stock_quantity: 99, sku: null, flavor: null, color: null, ...over });
const product = (id: string, variants: Variant[], over: Partial<TestProduct> = {}): TestProduct => ({
  id,
  name: `Товар ${id}`,
  category_id: 'tea',
  created_at: '2026-01-01T00:00:00Z',
  base_price_minor: 1000,
  discount_price_minor: null,
  is_published: true,
  archived_at: null,
  product_variants: variants,
  ...over,
});
const category = (id: string, name: string, sort_order: number): CategoryFields => ({ id, name, sort_order });
const CATEGORIES = [category('tea', 'Чай', 10), category('ware', 'Посуда', 20)];

const wh = (id: string, name: string, isActive = true) => ({ id, name, isActive });
// «wa» and «wb» sell, «wc» is disabled (its stock lies there but is not sold).
const WAREHOUSES = [wh('wa', 'Основной склад'), wh('wb', 'Север'), wh('wc', 'Резерв', false)];

// The «total» column of the table (stock_quantity) is the sum over the ACTIVE warehouses: 99 here is only a marker that the
// substitution has not happened.
const BY_VARIANT: StockByVariant = new Map<string, Record<string, number>>([
  ['v1', { wa: 40, wb: 14, wc: 6 }], // everywhere
  ['v2', { wa: 5 }], // not at «wb» at all
  ['v3', {}], // nowhere
  ['v4', { wa: 3, wb: 0 }],
]);
const P1 = product('p1', [variant('v1')]);
const P2 = product('p2', [variant('v2')], { category_id: 'ware' });
const P3 = product('p3', [variant('v3')]);
const P4 = product('p4', [variant('v4', { flavor: 'А' }), variant('v5', { flavor: 'Б' }), variant('v6', { flavor: 'В', is_active: false })], { category_id: 'ware' });
const ALL = [P1, P2, P3, P4];
const view = (over: Partial<ProductsView> = {}): ProductsView => ({ ...DEFAULT_VIEW, ...over });
const ids = (list: ReadonlyArray<{ id: string }>) => list.map((p) => p.id);

describe('withWarehouseStock', () => {
  it('puts the stock of the chosen warehouse into every variant; no record means 0', () => {
    const out = withWarehouseStock(ALL, BY_VARIANT, 'wb');
    expect(out.map((p) => p.product_variants.map((v) => v.stock_quantity))).toEqual([[14], [0], [0], [0, 0, 0]]);
    expect(withWarehouseStock(ALL, BY_VARIANT, 'wa').map((p) => p.product_variants.map((v) => v.stock_quantity))).toEqual([[40], [5], [0], [3, 0, 0]]);
  });

  it('never changes the input: copies of the products and of the variants come back', () => {
    const before = JSON.stringify(ALL);
    const out = withWarehouseStock(ALL, BY_VARIANT, 'wa');
    expect(JSON.stringify(ALL)).toBe(before);
    expect(out[0]).not.toBe(P1);
    expect(out[0]!.product_variants[0]).not.toBe(P1.product_variants[0]);
    expect(P1.product_variants[0]!.stock_quantity).toBe(99);
  });

  it('keeps everything else, and whether a variant is active', () => {
    const [, , , p4] = withWarehouseStock(ALL, BY_VARIANT, 'wa');
    expect(p4).toMatchObject({ id: 'p4', name: 'Товар p4', category_id: 'ware' });
    expect(p4!.product_variants.map((v) => [v.id, v.is_active, v.flavor])).toEqual([
      ['v4', true, 'А'],
      ['v5', true, 'Б'],
      ['v6', false, 'В'],
    ]);
  });

  it('a disabled warehouse can be chosen: its stock shows (it lies there, though it is not sold)', () => {
    expect(withWarehouseStock([P1], BY_VARIANT, 'wc')[0]!.product_variants[0]!.stock_quantity).toBe(6);
  });

  it('a warehouse the list does not know shows zeros', () => {
    expect(productStock(withWarehouseStock([P1], BY_VARIANT, 'gone')[0]!)).toBe(0);
  });

  it('the stock of a product is the sum over the ACTIVE variants of that warehouse', () => {
    const [, , , p4] = withWarehouseStock(ALL, new Map<string, Record<string, number>>([['v4', { wa: 3 }], ['v5', { wa: 4 }], ['v6', { wa: 50 }]]), 'wa');
    expect(productStock(p4!)).toBe(7);
  });
});

describe('the list by warehouse reads the substituted stock', () => {
  const at = (warehouse: string) => withWarehouseStock(ALL, BY_VARIANT, warehouse);

  it('«Только нет в наличии» follows the warehouse: «wb» is empty for p2, p3 and p4 (all its active variants), not for p1', () => {
    expect(ids(selectProducts(at('wb'), CATEGORIES, view({ stock: 'out' })))).toEqual(['p2', 'p3', 'p4']);
    expect(ids(selectProducts(at('wa'), CATEGORIES, view({ stock: 'out' })))).toEqual(['p3', 'p4']);
    // The total (the input as it is): nothing is out of stock.
    expect(ids(selectProducts(ALL, CATEGORIES, view({ stock: 'out' })))).toEqual([]);
  });

  it('the sort «Мало на складе» goes by the warehouse', () => {
    expect(ids(selectProducts(at('wa'), CATEGORIES, view({ sort: 'stock_asc' })))).toEqual(['p3', 'p4', 'p2', 'p1']);
    expect(ids(selectProducts(at('wb'), CATEGORIES, view({ sort: 'stock_asc' })))).toEqual(['p2', 'p3', 'p4', 'p1']);
  });

  it('the counters of the categories follow the warehouse (the number on a chip is what a click shows)', () => {
    expect(categoryCounts(at('wb'), CATEGORIES, view({ stock: 'out' }))).toEqual({ all: 3, byCategory: { tea: 1, ware: 2 } });
    expect(categoryCounts(at('wa'), CATEGORIES, view({ stock: 'out' }))).toEqual({ all: 2, byCategory: { tea: 1, ware: 1 } });
  });

  it('the number of variants that are out counts per warehouse', () => {
    const [, , , p4] = at('wa');
    expect(outOfStockVariantCount(p4!)).toBe(1); // «Б» is empty at «wa»; the inactive «В» is not counted
  });
});

describe('warehouseBreakdown', () => {
  const items = (p: Parameters<typeof warehouseBreakdown>[0]) => warehouseBreakdown(p, WAREHOUSES, BY_VARIANT).items;

  it('lists the ACTIVE warehouses in the given order and not the disabled one', () => {
    expect(items(P1)).toEqual([
      { warehouseId: 'wa', name: 'Основной склад', quantity: 40 },
      { warehouseId: 'wb', name: 'Север', quantity: 14 },
    ]);
  });

  it('a missing record is 0; a product that is nowhere has zeros', () => {
    expect(items(P2).map((i) => i.quantity)).toEqual([5, 0]);
    expect(items(P3).map((i) => i.quantity)).toEqual([0, 0]);
  });

  it('sums the ACTIVE variants only', () => {
    const by: StockByVariant = new Map<string, Record<string, number>>([['v4', { wa: 3, wb: 1 }], ['v5', { wa: 4, wb: 2 }], ['v6', { wa: 50, wb: 60 }]]);
    expect(warehouseBreakdown(P4, WAREHOUSES, by).items.map((i) => i.quantity)).toEqual([7, 3]);
  });

  it('a product without variants has no breakdown', () => {
    expect(warehouseBreakdown({ product_variants: [] }, WAREHOUSES, BY_VARIANT)).toEqual({ items: [] });
  });

  it('keeps the order of the warehouses it is given', () => {
    const swapped = [WAREHOUSES[1]!, WAREHOUSES[0]!];
    expect(warehouseBreakdown(P1, swapped, BY_VARIANT).items.map((i) => i.name)).toEqual(['Север', 'Основной склад']);
  });
});

describe('describeBreakdown', () => {
  const item = (n: number, quantity: number, name = `Склад ${n}`) => ({ warehouseId: `w${n}`, name, quantity });

  it('«по складам: 40 · 14 · 0» for up to three warehouses, with the full text for the title', () => {
    expect(describeBreakdown([item(1, 40, 'Основной склад'), item(2, 14, 'Север'), item(3, 0, 'Юг')])).toEqual({
      text: 'по складам: 40 · 14 · 0',
      full: 'Основной склад: 40, Север: 14, Юг: 0',
    });
    expect(describeBreakdown([item(1, 3), item(2, 0)]).text).toBe('по складам: 3 · 0');
  });

  it('more than three: the first three and «ещё N» for the hidden ones; the full text names all', () => {
    const five = [item(1, 40), item(2, 14), item(3, 0), item(4, 7), item(5, 9)];
    const d = describeBreakdown(five);
    expect(d.text).toBe('по складам: 40 · 14 · 0 · ещё\u00a02');
    expect(d.full).toBe('Склад 1: 40, Склад 2: 14, Склад 3: 0, Склад 4: 7, Склад 5: 9');
    expect(describeBreakdown([...five.slice(0, 4)]).text).toBe('по складам: 40 · 14 · 0 · ещё\u00a01');
  });

  it('one warehouse or none: nothing to compare, empty text', () => {
    expect(describeBreakdown([item(1, 5)])).toEqual({ text: '', full: '' });
    expect(describeBreakdown([])).toEqual({ text: '', full: '' });
  });

  it('«ещё» and its number are held together by a no-break space, so the number is never left alone on the next line (0049)', () => {
    const five = Array.from({ length: 5 }, (_, n) => item(n + 1, n));
    const { text, full } = describeBreakdown(five);
    expect(text.endsWith('ещё\u00a02')).toBe(true);
    expect(text).not.toContain('ещё 2'); // an ordinary space would let the line break between them
    expect(text.match(/\u00a0/g)).toHaveLength(1);
    // The full text for the title and the accessible name is not touched.
    expect(full).toBe('Склад 1: 0, Склад 2: 1, Склад 3: 2, Склад 4: 3, Склад 5: 4');
    expect(full).not.toContain('\u00a0');
  });

  it('the names come from the data (a name with digits or punctuation stays as it is)', () => {
    expect(describeBreakdown([item(1, 1, 'Склад №2 (центр)'), item(2, 2, 'ул. Мира, 7')]).full).toBe('Склад №2 (центр): 1, ул. Мира, 7: 2');
  });
});

describe('the warehouse in the view and in the address', () => {
  it('parseWarehouseFilter: a known id stays, an unknown one or no list means «all»', () => {
    expect(parseWarehouseFilter('wb', WAREHOUSES)).toBe('wb');
    expect(parseWarehouseFilter('wc', WAREHOUSES)).toBe('wc'); // a disabled warehouse is known
    expect(parseWarehouseFilter('gone', WAREHOUSES)).toBe(ALL_WAREHOUSES);
    expect(parseWarehouseFilter('wb', [])).toBe(ALL_WAREHOUSES);
    expect(parseWarehouseFilter('wb')).toBe(ALL_WAREHOUSES);
    expect(parseWarehouseFilter(null, WAREHOUSES)).toBe(ALL_WAREHOUSES);
    expect(parseWarehouseFilter('', WAREHOUSES)).toBe(ALL_WAREHOUSES);
  });

  it('the default view is «all warehouses»', () => {
    expect(DEFAULT_VIEW.warehouse).toBe('all');
    expect(resetView().warehouse).toBe('all');
    expect(isDefaultView(view())).toBe(true);
  });

  it('a chosen warehouse is not the default view; «Сбросить» (resetView) puts it back', () => {
    expect(isDefaultView(view({ warehouse: 'wb' }))).toBe(false);
    expect(isDefaultView({ warehouse: 'wb' })).toBe(false);
    expect(describeEmptyView(view({ warehouse: 'wb' }), 8)).toEqual({ title: 'Ничего не найдено', resettable: true });
    expect(isDefaultView(resetView())).toBe(true);
  });

  it('the address: `warehouse` after `category` and before `status`; the default is not written', () => {
    expect(productsViewToParams(view({ warehouse: 'wb' })).toString()).toBe('warehouse=wb');
    expect(productsViewToParams(view({ sort: 'name', stock: 'out', status: 'hidden', warehouse: 'wb', category: 'tea', query: 'a' })).toString()).toBe(
      'q=a&category=tea&warehouse=wb&status=hidden&stock=out&sort=name',
    );
    expect(productsViewToParams(view()).toString()).toBe('');
  });

  it('round trip with the list of warehouses', () => {
    for (const v of [view({ warehouse: 'wb' }), view({ warehouse: 'wc', stock: 'out' }), view({ warehouse: 'wa', category: 'ware', sort: 'stock_asc' })]) {
      expect(parseProductsView(productsViewToParams(v), CATEGORIES, WAREHOUSES), JSON.stringify(v)).toEqual(v);
    }
  });

  it('an unknown id becomes «all»', () => {
    expect(parseProductsView(new URLSearchParams('warehouse=gone'), CATEGORIES, WAREHOUSES).warehouse).toBe('all');
  });

  it('the old call without the third argument works as before: the warehouse is always «all»', () => {
    expect(parseProductsView(new URLSearchParams('warehouse=wb&sort=name'), CATEGORIES)).toEqual(view({ sort: 'name' }));
    expect(parseProductsView(new URLSearchParams(), CATEGORIES)).toEqual(DEFAULT_VIEW);
  });
});
