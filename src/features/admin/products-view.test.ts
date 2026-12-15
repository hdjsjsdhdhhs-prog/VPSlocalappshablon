import { describe, expect, it } from 'vitest';
import {
  ALL_CATEGORIES,
  categoryCounts,
  DEFAULT_VIEW,
  describeEmptyView,
  effectivePrice,
  groupByCategory,
  isDefaultView,
  isOutOfStock,
  outOfStockVariantCount,
  parseCategoryFilter,
  parseProductsView,
  parseSortMode,
  parseStatusFilter,
  parseStockFilter,
  productsViewToParams,
  productStatus,
  productStock,
  resetView,
  selectProducts,
  SORT_MODES,
  STATUS_FILTERS,
  type CategoryFields,
  type ProductFields,
  type ProductsView,
} from './products-view';

type Variant = ProductFields['product_variants'][number];
type TestProduct = ProductFields & { id: string };

const variant = (over: Partial<Variant> = {}): Variant => ({ is_active: true, stock_quantity: 5, sku: null, flavor: null, color: null, ...over });
const product = (id: string, over: Partial<ProductFields> = {}): TestProduct => ({
  id,
  name: `Товар ${id}`,
  category_id: 'tea',
  created_at: '2026-01-01T00:00:00Z',
  base_price_minor: 1000,
  discount_price_minor: null,
  is_published: true,
  archived_at: null,
  product_variants: [variant()],
  ...over,
});
const category = (id: string, name: string, sort_order: number): CategoryFields => ({ id, name, sort_order });

// Not in the order of sort_order on purpose: tea 20, coffee 10, ware 30 (ware has no products in the main set).
const CATEGORIES = [category('tea', 'Чай', 20), category('coffee', 'Кофе', 10), category('ware', 'Посуда', 30)];
const ids = (list: ReadonlyArray<{ id: string }>) => list.map((p) => p.id);
const view = (over: Partial<ProductsView> = {}): ProductsView => ({ ...DEFAULT_VIEW, ...over });

describe('values of one product', () => {
  it('productStock sums the stock of the ACTIVE variants; no variants → 0', () => {
    expect(productStock({ product_variants: [variant({ stock_quantity: 3 }), variant({ stock_quantity: 4 })] })).toBe(7);
    expect(productStock({ product_variants: [variant({ stock_quantity: 3 }), variant({ stock_quantity: 40, is_active: false })] })).toBe(3);
    expect(productStock({ product_variants: [] })).toBe(0);
  });

  it('outOfStockVariantCount counts the active variants with a stock of exactly 0', () => {
    const p = { product_variants: [variant({ stock_quantity: 0 }), variant({ stock_quantity: 0 }), variant({ stock_quantity: 2 })] };
    expect(outOfStockVariantCount(p)).toBe(2);
    expect(isOutOfStock(p)).toBe(true);
    expect(isOutOfStock({ product_variants: [variant({ stock_quantity: 1 })] })).toBe(false);
  });

  it('an inactive variant with a stock of 0 is neither «out of stock» nor a stock', () => {
    const p = { product_variants: [variant({ stock_quantity: 0, is_active: false }), variant({ stock_quantity: 2 })] };
    expect(outOfStockVariantCount(p)).toBe(0);
    expect(isOutOfStock(p)).toBe(false);
    expect(productStock(p)).toBe(2);
  });

  it('a product without variants is not «out of stock»', () => {
    expect(outOfStockVariantCount({ product_variants: [] })).toBe(0);
    expect(isOutOfStock({ product_variants: [] })).toBe(false);
  });

  it('effectivePrice is the discount price when there is one (even 0), else the base price', () => {
    expect(effectivePrice({ base_price_minor: 1000, discount_price_minor: 800 })).toBe(800);
    expect(effectivePrice({ base_price_minor: 1000, discount_price_minor: null })).toBe(1000);
    expect(effectivePrice({ base_price_minor: 1000, discount_price_minor: 0 })).toBe(0);
  });

  it('productStatus: the archive outranks the publication', () => {
    expect(productStatus({ archived_at: null, is_published: true })).toBe('published');
    expect(productStatus({ archived_at: null, is_published: false })).toBe('hidden');
    expect(productStatus({ archived_at: '2026-02-01T00:00:00Z', is_published: true })).toBe('archived');
    expect(productStatus({ archived_at: '2026-02-01T00:00:00Z', is_published: false })).toBe('archived');
  });
});

describe('texts and parsers', () => {
  it('the names of the status filters and sort modes are exactly as in the spec', () => {
    expect(STATUS_FILTERS.map((f) => [f.value, f.label])).toEqual([
      ['active', 'Все'],
      ['published', 'Опубликованные'],
      ['hidden', 'Скрытые'],
      ['archived', 'Архив'],
    ]);
    expect(SORT_MODES.map((m) => [m.value, m.label])).toEqual([
      ['order', 'По порядку'],
      ['new', 'Новые сначала'],
      ['name', 'По названию'],
      ['price_asc', 'Дешевле сначала'],
      ['price_desc', 'Дороже сначала'],
      ['stock_asc', 'Мало на складе'],
      ['category', 'По категориям'],
    ]);
  });

  it('every known value parses to itself, anything else to the default', () => {
    for (const f of STATUS_FILTERS) expect(parseStatusFilter(f.value)).toBe(f.value);
    for (const m of SORT_MODES) expect(parseSortMode(m.value)).toBe(m.value);
    for (const raw of ['', 'all', 'ACTIVE', 'x', null, undefined]) expect(parseStatusFilter(raw)).toBe('active');
    for (const raw of ['', 'new ', 'NAME', 'x', null, undefined]) expect(parseSortMode(raw)).toBe('order');
    expect(parseStockFilter('out')).toBe('out');
    for (const raw of ['', 'all', 'OUT', 'in', null, undefined]) expect(parseStockFilter(raw)).toBe('all');
  });

  it('parseCategoryFilter keeps a known id; an unknown, empty or missing one becomes «all»', () => {
    expect(parseCategoryFilter('coffee', CATEGORIES)).toBe('coffee');
    for (const raw of ['gone', '', null, undefined, 'COFFEE']) expect(parseCategoryFilter(raw, CATEGORIES)).toBe(ALL_CATEGORIES);
    expect(parseCategoryFilter('coffee', [])).toBe(ALL_CATEGORIES);
  });
});

describe('selectProducts — filters', () => {
  const products = [
    product('p1', { name: 'Улун' }),
    product('p2', { name: 'Эспрессо', category_id: 'coffee', is_published: false }),
    product('p3', { name: 'Старый чай', archived_at: '2026-02-01T00:00:00Z' }),
    product('p4', { name: 'Кружка', category_id: 'ware', product_variants: [variant({ stock_quantity: 0 }), variant({ stock_quantity: 3 })] }),
    product('p5', { name: 'Без вариантов', product_variants: [] }),
  ];

  it('the default view is every product except the archived, in the order of the input', () => {
    expect(ids(selectProducts(products, CATEGORIES))).toEqual(['p1', 'p2', 'p4', 'p5']);
    expect(ids(selectProducts(products, CATEGORIES, DEFAULT_VIEW))).toEqual(['p1', 'p2', 'p4', 'p5']);
  });

  it('status filters: published, hidden, archived', () => {
    expect(ids(selectProducts(products, CATEGORIES, { status: 'published' }))).toEqual(['p1', 'p4', 'p5']);
    expect(ids(selectProducts(products, CATEGORIES, { status: 'hidden' }))).toEqual(['p2']);
    expect(ids(selectProducts(products, CATEGORIES, { status: 'archived' }))).toEqual(['p3']);
  });

  it('stock=out: only the products with an active variant at 0; no variants and archived ones do not get in', () => {
    expect(ids(selectProducts(products, CATEGORIES, { stock: 'out' }))).toEqual(['p4']);
    const archivedOut = product('p6', { archived_at: '2026-02-01T00:00:00Z', product_variants: [variant({ stock_quantity: 0 })] });
    const all = [...products, archivedOut];
    // The default status hides the archive, also under «нет в наличии».
    expect(ids(selectProducts(all, CATEGORIES, { stock: 'out' }))).toEqual(['p4']);
    // …and the archive filter finds it there on purpose.
    expect(ids(selectProducts(all, CATEGORIES, { stock: 'out', status: 'archived' }))).toEqual(['p6']);
  });

  it('a variant that is inactive at 0 does not put a product into «out of stock»', () => {
    const p = product('q1', { product_variants: [variant({ stock_quantity: 0, is_active: false }), variant({ stock_quantity: 2 })] });
    expect(selectProducts([p], CATEGORIES, { stock: 'out' })).toEqual([]);
  });

  it('the category filter takes the id; a product of an unknown category is shown only under «all»', () => {
    const orphan = product('o1', { category_id: 'deleted' });
    const all = [...products, orphan];
    expect(ids(selectProducts(all, CATEGORIES, { category: 'tea' }))).toEqual(['p1', 'p5']);
    expect(ids(selectProducts(all, CATEGORIES, { category: 'coffee' }))).toEqual(['p2']);
    expect(ids(selectProducts(all, CATEGORIES))).toContain('o1');
    for (const c of CATEGORIES) expect(ids(selectProducts(all, CATEGORIES, { category: c.id }))).not.toContain('o1');
  });

  it('the filters combine: category + status + stock + search', () => {
    expect(ids(selectProducts(products, CATEGORIES, { category: 'ware', stock: 'out' }))).toEqual(['p4']);
    expect(ids(selectProducts(products, CATEGORIES, { category: 'tea', stock: 'out' }))).toEqual([]);
    expect(ids(selectProducts(products, CATEGORIES, { category: 'tea', status: 'archived', query: 'чай' }))).toEqual(['p3']);
    expect(ids(selectProducts(products, CATEGORIES, { status: 'published', query: 'круж' }))).toEqual(['p4']);
    expect(ids(selectProducts(products, CATEGORIES, { status: 'hidden', query: 'круж' }))).toEqual([]);
  });

  it('never modifies the input and always returns a new array', () => {
    const before = JSON.stringify(products);
    const sources = [selectProducts(products, CATEGORIES), selectProducts(products, CATEGORIES, { sort: 'name' }), selectProducts(products, CATEGORIES, { sort: 'category' })];
    for (const s of sources) expect(s).not.toBe(products);
    expect(JSON.stringify(products)).toBe(before);
    const empty: TestProduct[] = [];
    expect(selectProducts(empty, CATEGORIES)).not.toBe(empty);
  });
});

describe('selectProducts — sorting', () => {
  it('«order» leaves the order of the input', () => {
    const list = [product('b'), product('a'), product('c')];
    expect(ids(selectProducts(list, CATEGORIES, { sort: 'order' }))).toEqual(['b', 'a', 'c']);
  });

  it('«new»: by created_at, the newest first; equal dates keep the input order', () => {
    const list = [
      product('old', { created_at: '2026-01-01T00:00:00Z' }),
      product('tie1', { created_at: '2026-03-01T00:00:00Z' }),
      product('newest', { created_at: '2026-04-01T00:00:00Z' }),
      product('tie2', { created_at: '2026-03-01T00:00:00Z' }),
    ];
    expect(ids(selectProducts(list, CATEGORIES, { sort: 'new' }))).toEqual(['newest', 'tie1', 'tie2', 'old']);
  });

  it('«name»: Russian alphabet, case does not matter, equal names keep the input order', () => {
    const list = [product('1', { name: 'Яблоко' }), product('2', { name: 'арбуз' }), product('3', { name: 'Арбуз' }), product('4', { name: 'Банан' })];
    expect(ids(selectProducts(list, CATEGORIES, { sort: 'name' }))).toEqual(['2', '3', '4', '1']);
    expect(ids(selectProducts([list[2]!, list[1]!], CATEGORIES, { sort: 'name' }))).toEqual(['3', '2']);
  });

  it('«price_asc» and «price_desc» go by the discount price; equal prices keep the input order in both', () => {
    const list = [
      product('full', { base_price_minor: 1000 }),
      product('sale', { base_price_minor: 5000, discount_price_minor: 700 }),
      product('same', { base_price_minor: 1000 }),
      product('top', { base_price_minor: 9000 }),
    ];
    expect(ids(selectProducts(list, CATEGORIES, { sort: 'price_asc' }))).toEqual(['sale', 'full', 'same', 'top']);
    expect(ids(selectProducts(list, CATEGORIES, { sort: 'price_desc' }))).toEqual(['top', 'full', 'same', 'sale']);
  });

  it('«stock_asc»: the least stock first (active variants only); equal stock keeps the input order', () => {
    const list = [
      product('many', { product_variants: [variant({ stock_quantity: 50 })] }),
      product('two-a', { product_variants: [variant({ stock_quantity: 2 })] }),
      product('none', { product_variants: [] }),
      product('two-b', { product_variants: [variant({ stock_quantity: 2 }), variant({ stock_quantity: 900, is_active: false })] }),
    ];
    expect(ids(selectProducts(list, CATEGORIES, { sort: 'stock_asc' }))).toEqual(['none', 'two-a', 'two-b', 'many']);
  });

  it('«category»: by the category sort_order (coffee 10, tea 20, ware 30), inside it the input order, an unknown category last', () => {
    const list = [
      product('t1', { category_id: 'tea' }),
      product('x1', { category_id: 'gone' }),
      product('w1', { category_id: 'ware' }),
      product('c1', { category_id: 'coffee' }),
      product('t2', { category_id: 'tea' }),
      product('x2', { category_id: 'gone-too' }),
      product('c2', { category_id: 'coffee' }),
    ];
    expect(ids(selectProducts(list, CATEGORIES, { sort: 'category' }))).toEqual(['c1', 'c2', 't1', 't2', 'w1', 'x1', 'x2']);
  });

  it('«category»: categories with the same sort_order go by name, then by the input order', () => {
    const cats = [category('z', 'Яблоки', 5), category('a', 'Арбузы', 5), category('b', 'Арбузы', 5)];
    const list = [product('pz', { category_id: 'z' }), product('pb', { category_id: 'b' }), product('pa', { category_id: 'a' })];
    expect(ids(selectProducts(list, cats, { sort: 'category' }))).toEqual(['pa', 'pb', 'pz']);
  });

  it('every sort works together with the filters (the sort is applied to what is left)', () => {
    const list = [
      product('1', { base_price_minor: 300 }),
      product('2', { base_price_minor: 100, is_published: false }),
      product('3', { base_price_minor: 200, archived_at: '2026-01-02T00:00:00Z' }),
      product('4', { base_price_minor: 50 }),
    ];
    expect(ids(selectProducts(list, CATEGORIES, { sort: 'price_asc' }))).toEqual(['4', '2', '1']);
    expect(ids(selectProducts(list, CATEGORIES, { sort: 'price_asc', status: 'published' }))).toEqual(['4', '1']);
  });
});

describe('selectProducts — search', () => {
  const list = [
    product('p1', { name: 'Зелёный чай', product_variants: [variant({ sku: 'GT-100', flavor: 'Жасмин', color: 'Зелёный' })] }),
    product('p2', { name: 'Эспрессо', category_id: 'coffee', product_variants: [variant({ sku: 'ESP-1', flavor: 'Классика' })] }),
    product('p3', { name: 'Кружка', category_id: 'ware', product_variants: [variant({ sku: 'MUG-7', color: 'Красная' })] }),
  ];
  const found = (query: string) => ids(selectProducts(list, CATEGORIES, { query }));

  it('an empty or blank query does not filter', () => {
    expect(found('')).toEqual(['p1', 'p2', 'p3']);
    expect(found('   ')).toEqual(['p1', 'p2', 'p3']);
  });

  it('looks in the name, the category name, sku, flavor and color of the variants', () => {
    expect(found('кружка')).toEqual(['p3']);
    expect(found('кофе')).toEqual(['p2']); // the name of the category
    expect(found('mug')).toEqual(['p3']); // sku
    expect(found('жасмин')).toEqual(['p1']); // flavor
    expect(found('красная')).toEqual(['p3']); // color
    expect(found('нету')).toEqual([]);
  });

  it('ignores case and the difference between «ё» and «е», on both sides', () => {
    expect(found('ЗЕЛЕНЫЙ')).toEqual(['p1']);
    expect(found('зелёный')).toEqual(['p1']);
    expect(found('gt-100')).toEqual(['p1']);
    expect(found('Esp')).toEqual(['p2']);
  });

  it('trims the query; every word must be found, each in any field', () => {
    expect(found('  чай  ')).toEqual(['p1']);
    expect(found('чай gt')).toEqual(['p1']); // name + sku
    expect(found('чай жасмин')).toEqual(['p1']); // name + flavor
    expect(found('кофе классика')).toEqual(['p2']); // category + flavor
    expect(found('чай espresso')).toEqual([]); // one word of two is not found anywhere
    expect(found('кружка   mug')).toEqual(['p3']); // several spaces between the words
  });

  it('a product without variants is found by the name and the category only', () => {
    const bare = [product('b1', { name: 'Пустой', product_variants: [] })];
    expect(ids(selectProducts(bare, CATEGORIES, { query: 'пустой чай' }))).toEqual(['b1']);
    expect(ids(selectProducts(bare, CATEGORIES, { query: 'sku' }))).toEqual([]);
  });
});

describe('groupByCategory', () => {
  const list = [
    product('t1', { category_id: 'tea' }),
    product('x1', { category_id: 'gone' }),
    product('c1', { category_id: 'coffee' }),
    product('t2', { category_id: 'tea' }),
  ];

  it('groups in the order of the categories, empty groups left out, an unknown category last with `category: null`', () => {
    const groups = groupByCategory(list, CATEGORIES);
    expect(groups.map((g) => [g.category?.id ?? null, ids(g.products)])).toEqual([
      ['coffee', ['c1']],
      ['tea', ['t1', 't2']],
      [null, ['x1']],
    ]);
  });

  it('no products → no groups; no unknown ones → no `null` group', () => {
    expect(groupByCategory([], CATEGORIES)).toEqual([]);
    expect(groupByCategory([list[0]!], CATEGORIES).map((g) => g.category?.id)).toEqual(['tea']);
  });

  it('agrees with the sort «category»: the groups, put one after another, are the flat list', () => {
    const flat = selectProducts(list, CATEGORIES, { sort: 'category' });
    const grouped = groupByCategory(flat, CATEGORIES).flatMap((g) => ids(g.products));
    expect(grouped).toEqual(ids(flat));
    // …and also from an unsorted input of the same products.
    expect(groupByCategory(list, CATEGORIES).flatMap((g) => ids(g.products))).toEqual(ids(flat));
  });
});

describe('categoryCounts', () => {
  const list = [
    product('p1', { name: 'Улун', category_id: 'tea' }),
    product('p2', { name: 'Эспрессо', category_id: 'coffee', is_published: false, product_variants: [variant({ stock_quantity: 0 })] }),
    product('p3', { name: 'Старый чай', category_id: 'tea', archived_at: '2026-02-01T00:00:00Z' }),
    product('p4', { name: 'Латте', category_id: 'coffee', product_variants: [variant({ stock_quantity: 0, sku: 'LAT' })] }),
    product('p5', { name: 'Сирота', category_id: 'deleted' }),
  ];
  const views: Array<Partial<ProductsView>> = [
    {},
    { status: 'hidden' },
    { status: 'archived' },
    { stock: 'out' },
    { stock: 'out', status: 'published' },
    { query: 'чай' },
    { query: 'lat' },
    { query: 'нету' },
    { sort: 'price_desc' },
    { category: 'coffee', stock: 'out' }, // the category itself must not change the numbers
  ];

  it('every chip equals what the list shows after the click, under the current search, status and stock', () => {
    for (const v of views) {
      const counts = categoryCounts(list, CATEGORIES, v);
      for (const c of CATEGORIES) {
        expect(counts.byCategory[c.id], `${JSON.stringify(v)} / ${c.id}`).toBe(selectProducts(list, CATEGORIES, { ...v, category: c.id }).length);
      }
      expect(counts.all, JSON.stringify(v)).toBe(selectProducts(list, CATEGORIES, { ...v, category: ALL_CATEGORIES }).length);
    }
  });

  it('every category is present, those without products with 0', () => {
    expect(categoryCounts(list, CATEGORIES)).toEqual({ all: 4, byCategory: { tea: 1, coffee: 2, ware: 0 } });
    expect(categoryCounts([], CATEGORIES)).toEqual({ all: 0, byCategory: { tea: 0, coffee: 0, ware: 0 } });
  });

  it('the products of an unknown category are counted in «all» only', () => {
    const counts = categoryCounts(list, CATEGORIES);
    expect(counts.all).toBe(Object.values(counts.byCategory).reduce((a, b) => a + b, 0) + 1);
  });

  it('does not depend on the sort or on the category of the view', () => {
    expect(categoryCounts(list, CATEGORIES, { sort: 'name', category: 'tea' })).toEqual(categoryCounts(list, CATEGORIES));
  });
});

describe('the address', () => {
  const FULL: ProductsView = { query: 'чай', category: 'coffee', warehouse: 'all', status: 'hidden', stock: 'out', sort: 'price_desc' };

  it('the default view is a clean address', () => {
    expect(productsViewToParams(DEFAULT_VIEW).toString()).toBe('');
    expect(productsViewToParams({}).toString()).toBe('');
  });

  it('writes only what differs from the default, in a fixed order: q, category, status, stock, sort', () => {
    expect(productsViewToParams(FULL).toString()).toBe(new URLSearchParams([['q', 'чай'], ['category', 'coffee'], ['status', 'hidden'], ['stock', 'out'], ['sort', 'price_desc']]).toString());
    expect([...productsViewToParams(FULL).keys()]).toEqual(['q', 'category', 'status', 'stock', 'sort']);
    expect(productsViewToParams({ sort: 'name', query: 'a' }).toString()).toBe('q=a&sort=name');
    expect(productsViewToParams({ stock: 'out' }).toString()).toBe('stock=out');
    // A query of spaces is no query.
    expect(productsViewToParams({ query: '   ' }).toString()).toBe('');
  });

  it('round trip: parse(toParams(view)) is the view', () => {
    const cases: ProductsView[] = [
      DEFAULT_VIEW,
      FULL,
      view({ query: 'зелёный чай' }),
      view({ query: 'a&b=c d' }),
      view({ category: 'tea' }),
      view({ status: 'archived', stock: 'out' }),
      view({ sort: 'category' }),
      ...SORT_MODES.map((m) => view({ sort: m.value })),
      ...STATUS_FILTERS.map((f) => view({ status: f.value })),
    ];
    for (const v of cases) expect(parseProductsView(productsViewToParams(v), CATEGORIES), JSON.stringify(v)).toEqual(v);
  });

  it('an empty address is the default view; unknown keys are ignored', () => {
    expect(parseProductsView(new URLSearchParams(), CATEGORIES)).toEqual(DEFAULT_VIEW);
    expect(parseProductsView(new URLSearchParams('utm=1&page=3&foo=bar'), CATEGORIES)).toEqual(DEFAULT_VIEW);
  });

  it('a repeated key: the first value wins', () => {
    const parsed = parseProductsView(new URLSearchParams('sort=name&sort=price_asc&q=один&q=два&status=hidden&status=archived'), CATEGORIES);
    expect(parsed).toEqual(view({ sort: 'name', query: 'один', status: 'hidden' }));
  });

  it('unknown values fall back to the default; a category that is not in the list becomes «all»', () => {
    const parsed = parseProductsView(new URLSearchParams('category=deleted&status=weird&stock=maybe&sort=random'), CATEGORIES);
    expect(parsed).toEqual(DEFAULT_VIEW);
    expect(parseProductsView(new URLSearchParams('category=tea'), []).category).toBe(ALL_CATEGORIES);
  });

  it('the query read from the address is trimmed', () => {
    expect(parseProductsView(new URLSearchParams('q=%20%20чай%20'), CATEGORIES).query).toBe('чай');
  });
});

describe('the empty state and the reset', () => {
  it('no products in the shop at all: «Товаров пока нет», nothing to reset', () => {
    expect(describeEmptyView(DEFAULT_VIEW, 0)).toEqual({ title: 'Товаров пока нет', resettable: false });
    // Even with a filter on: with no products there is nothing to find or to reset.
    expect(describeEmptyView(view({ query: 'чай', stock: 'out' }), 0)).toEqual({ title: 'Товаров пока нет', resettable: false });
  });

  it('filters or search found nothing: «Ничего не найдено», the view can be reset', () => {
    expect(describeEmptyView(view({ query: 'нету' }), 12)).toEqual({ title: 'Ничего не найдено', resettable: true });
    expect(describeEmptyView(view({ stock: 'out' }), 3)).toEqual({ title: 'Ничего не найдено', resettable: true });
    expect(describeEmptyView({ category: 'tea' }, 3)).toEqual({ title: 'Ничего не найдено', resettable: true });
  });

  it('the default view that shows nothing (everything is archived) has nothing to reset', () => {
    expect(describeEmptyView(DEFAULT_VIEW, 4)).toEqual({ title: 'Ничего не найдено', resettable: false });
  });

  it('resetView returns a copy of the default view; isDefaultView knows it', () => {
    const reset = resetView();
    expect(reset).toEqual(DEFAULT_VIEW);
    expect(reset).not.toBe(DEFAULT_VIEW);
    reset.query = 'changed';
    expect(DEFAULT_VIEW.query).toBe('');
    expect(isDefaultView(DEFAULT_VIEW)).toBe(true);
    expect(isDefaultView({})).toBe(true);
    expect(isDefaultView({ query: '   ' })).toBe(true);
    for (const v of [{ query: 'a' }, { status: 'hidden' }, { stock: 'out' }, { category: 'tea' }, { sort: 'name' }] satisfies Array<Partial<ProductsView>>) {
      expect(isDefaultView(v), JSON.stringify(v)).toBe(false);
    }
  });
});
