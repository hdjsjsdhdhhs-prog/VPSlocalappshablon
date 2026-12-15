import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchProduct, fetchProductsPage, PAGE_SIZE } from './api';

type Call = unknown[];
const state = vi.hoisted(() => ({ calls: [] as unknown[][], result: null as unknown }));

vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'neq', 'is', 'ilike', 'order', 'range', 'maybeSingle']) {
    chain[method] = (...args: unknown[]) => {
      state.calls.push([method, ...args]);
      return chain;
    };
  }
  chain.overrideTypes = () => Promise.resolve({ data: state.result, error: null });
  return {
    supabase: {
      from: (table: string) => {
        state.calls.push(['from', table]);
        return chain;
      },
    },
  };
});

// What the storefront sent BEFORE warehouses (copied from the code as it was, not computed from it): without a warehouse nothing may differ.
const VARIANTS_BEFORE = 'id, flavor, color, stock_status, is_active, sort_order';
const PRODUCT_BEFORE =
  'id, name, base_price_minor, discount_price_minor, category_id, description, ' +
  'categories!inner(name, slug, is_active, archived_at), ' +
  `product_variants(${VARIANTS_BEFORE}), ` +
  'product_images(id, storage_path, is_primary, sort_order, alt_text)';
const LIST_BEFORE = `${PRODUCT_BEFORE}, in_stock:product_variants!inner(id)`;
const COMMON_FILTERS: Call[] = [
  ['eq', 'shop_id', 'shop-1'],
  ['eq', 'is_published', true],
  ['is', 'archived_at', null],
  ['eq', 'categories.is_active', true],
  ['is', 'categories.archived_at', null],
];
const LIST_BEFORE_CALLS: Call[] = [
  ['from', 'products'],
  ['select', LIST_BEFORE],
  ...COMMON_FILTERS,
  ['neq', 'in_stock.stock_status', 'out_of_stock'],
  ['eq', 'in_stock.is_active', true],
  ['order', 'sort_order'],
  ['order', 'created_at'],
  ['order', 'id'],
  ['range', 0, PAGE_SIZE - 1],
];
const PRODUCT_BEFORE_CALLS: Call[] = [['from', 'products'], ['select', PRODUCT_BEFORE], ...COMMON_FILTERS, ['eq', 'id', 'p-1'], ['maybeSingle']];

const W = 'wh-2';
const variantRow = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  flavor: id,
  color: null,
  stock_status: 'in_stock',
  is_active: true,
  sort_order: 0,
  ...extra,
});
const productRow = (variants: unknown[]) => ({
  id: 'p-1',
  name: 'Чай',
  description: '',
  base_price_minor: 1000,
  discount_price_minor: 800,
  category_id: 'c-1',
  categories: { name: 'Чай', slug: 'tea', is_active: true, archived_at: null },
  product_variants: variants,
  product_images: [
    { id: 'i-2', storage_path: 'b', is_primary: false, sort_order: 1, alt_text: '' },
    { id: 'i-1', storage_path: 'a', is_primary: true, sort_order: 0, alt_text: '' },
  ],
});

beforeEach(() => {
  state.calls.length = 0;
  state.result = [];
});

describe('the list without a warehouse is the old query to the byte', () => {
  it('no argument, null and undefined give the same select and filters as before warehouses', async () => {
    const params = { categoryId: null, search: '' };
    await fetchProductsPage('shop-1', params, 0);
    expect(state.calls).toEqual(LIST_BEFORE_CALLS);
    state.calls.length = 0;
    await fetchProductsPage('shop-1', params, 0, null);
    expect(state.calls).toEqual(LIST_BEFORE_CALLS);
    state.calls.length = 0;
    await fetchProductsPage('shop-1', params, 0, undefined);
    expect(state.calls).toEqual(LIST_BEFORE_CALLS);
  });

  it('a category, a search and a page 2 add the same filters at the same places as before', async () => {
    await fetchProductsPage('shop-1', { categoryId: 'c-1', search: '50%_x' }, 2);
    expect(state.calls).toEqual([
      ...LIST_BEFORE_CALLS.slice(0, 9),
      ['eq', 'category_id', 'c-1'],
      ['ilike', 'name', '%50\\%\\_x%'],
      ...LIST_BEFORE_CALLS.slice(9, 12),
      ['range', 2 * PAGE_SIZE, 3 * PAGE_SIZE - 1],
    ]);
  });

  it('does not touch the stock table of warehouses and returns the variants as they come', async () => {
    state.result = [productRow([variantRow('v1', { stock_status: 'low_stock' })])];
    const { items } = await fetchProductsPage('shop-1', { categoryId: null, search: '' }, 0);
    expect(JSON.stringify(state.calls)).not.toContain('variant_warehouse_stock');
    expect(JSON.stringify(state.calls)).not.toContain('wstock');
    expect(items[0]!.variants).toEqual([variantRow('v1', { stock_status: 'low_stock' })]);
  });
});

describe('the list at a warehouse', () => {
  it('embeds the stock of the warehouse into the in-stock alias and filters on it; the variants keep their own embedding of the one warehouse', async () => {
    await fetchProductsPage('shop-1', { categoryId: null, search: '' }, 0, W);
    expect(state.calls).toEqual([
      ['from', 'products'],
      [
        'select',
        'id, name, base_price_minor, discount_price_minor, category_id, description, ' +
          'categories!inner(name, slug, is_active, archived_at), ' +
          `product_variants(${VARIANTS_BEFORE}, wstock:variant_warehouse_stock(warehouse_id, stock_status)), ` +
          'product_images(id, storage_path, is_primary, sort_order, alt_text), ' +
          'in_stock:product_variants!inner(id, variant_warehouse_stock!inner(stock_status))',
      ],
      ...COMMON_FILTERS,
      ['eq', 'in_stock.is_active', true],
      ['eq', 'in_stock.variant_warehouse_stock.warehouse_id', W],
      ['neq', 'in_stock.variant_warehouse_stock.stock_status', 'out_of_stock'],
      ['eq', 'product_variants.wstock.warehouse_id', W],
      ['order', 'sort_order'],
      ['order', 'created_at'],
      ['order', 'id'],
      ['range', 0, PAGE_SIZE - 1],
    ]);
  });

  it('no longer filters on the TOTAL status of the variants', async () => {
    await fetchProductsPage('shop-1', { categoryId: null, search: '' }, 0, W);
    expect(state.calls).not.toContainEqual(['neq', 'in_stock.stock_status', 'out_of_stock']);
  });

  it('a category and a search are added as before', async () => {
    await fetchProductsPage('shop-1', { categoryId: 'c-1', search: ' чай ' }, 1, W);
    expect(state.calls).toContainEqual(['eq', 'category_id', 'c-1']);
    expect(state.calls).toContainEqual(['ilike', 'name', '%чай%']);
    expect(state.calls).toContainEqual(['range', PAGE_SIZE, 2 * PAGE_SIZE - 1]);
  });

  it('a full page still means «there is a next one», a short page means «last»', async () => {
    state.result = Array.from({ length: PAGE_SIZE }, () => productRow([variantRow('v1')]));
    expect((await fetchProductsPage('shop-1', { categoryId: null, search: '' }, 0, W)).nextPage).toBe(1);
    state.result = [productRow([variantRow('v1')])];
    expect((await fetchProductsPage('shop-1', { categoryId: null, search: '' }, 0, W)).nextPage).toBeNull();
  });
});

describe('the product at a warehouse', () => {
  it('without a warehouse: the old query', async () => {
    state.result = productRow([variantRow('v1')]);
    await fetchProduct('shop-1', 'p-1');
    expect(state.calls).toEqual(PRODUCT_BEFORE_CALLS);
    state.calls.length = 0;
    await fetchProduct('shop-1', 'p-1', null);
    expect(state.calls).toEqual(PRODUCT_BEFORE_CALLS);
  });

  it('with a warehouse: the embedding of its stock and the filter inside it', async () => {
    state.result = productRow([variantRow('v1')]);
    await fetchProduct('shop-1', 'p-1', W);
    expect(state.calls).toEqual([
      ['from', 'products'],
      [
        'select',
        PRODUCT_BEFORE.replace(`product_variants(${VARIANTS_BEFORE})`, `product_variants(${VARIANTS_BEFORE}, wstock:variant_warehouse_stock(warehouse_id, stock_status))`),
      ],
      ...COMMON_FILTERS,
      ['eq', 'id', 'p-1'],
      ['eq', 'product_variants.wstock.warehouse_id', W],
      ['maybeSingle'],
    ]);
  });

  it('an unknown product is still NotFound', async () => {
    state.result = null;
    await expect(fetchProduct('shop-1', 'p-1', W)).rejects.toThrow('p-1');
  });
});

describe('the status of a variant at a warehouse', () => {
  const at = (rows: unknown, extra: Record<string, unknown> = {}) => variantRow('v1', { stock_status: 'in_stock', wstock: rows, ...extra });
  const statusOf = async (rows: unknown) => {
    state.result = productRow([at(rows)]);
    return (await fetchProduct('shop-1', 'p-1', W)).variants[0]!.stock_status;
  };

  it('is the status of THIS warehouse, not the total one', async () => {
    expect(await statusOf([{ warehouse_id: W, stock_status: 'low_stock' }])).toBe('low_stock');
    expect(await statusOf([{ warehouse_id: W, stock_status: 'in_stock' }])).toBe('in_stock');
    expect(await statusOf([{ warehouse_id: W, stock_status: 'out_of_stock' }])).toBe('out_of_stock');
  });

  it('a row of another warehouse is not this one', async () => {
    expect(await statusOf([{ warehouse_id: 'wh-1', stock_status: 'in_stock' }])).toBe('out_of_stock');
  });

  it('no row, an empty list, null or a missing field mean «нет в наличии» (the table is sparse), whatever the total says', async () => {
    expect(await statusOf([])).toBe('out_of_stock');
    expect(await statusOf(null)).toBe('out_of_stock');
    state.result = productRow([variantRow('v1', { stock_status: 'in_stock' })]);
    expect((await fetchProduct('shop-1', 'p-1', W)).variants[0]!.stock_status).toBe('out_of_stock');
  });

  it.each([['full'], [''], [null], [3], [undefined]])('a value that is not a status (%s) means «нет в наличии»', async (value) => {
    expect(await statusOf([{ warehouse_id: W, stock_status: value }])).toBe('out_of_stock');
  });

  it('the helper field wstock does not reach the result; the shape of Variant is the old one', async () => {
    state.result = productRow([at([{ warehouse_id: W, stock_status: 'low_stock' }])]);
    const v = (await fetchProduct('shop-1', 'p-1', W)).variants[0]!;
    expect(v).toEqual({ id: 'v1', flavor: 'v1', color: null, stock_status: 'low_stock', is_active: true, sort_order: 0 });
    expect('wstock' in v).toBe(false);
  });

  it('inactive variants stay out and the order stays by sort_order; price, discount and images do not change', async () => {
    state.result = productRow([
      at([{ warehouse_id: W, stock_status: 'in_stock' }], { id: 'late', sort_order: 5 }),
      at([{ warehouse_id: W, stock_status: 'in_stock' }], { id: 'off', is_active: false, sort_order: 1 }),
      at([{ warehouse_id: W, stock_status: 'low_stock' }], { id: 'early', sort_order: 2 }),
    ]);
    const p = await fetchProduct('shop-1', 'p-1', W);
    expect(p.variants.map((v) => v.id)).toEqual(['early', 'late']);
    expect(p.basePriceMinor).toBe(1000);
    expect(p.discountPriceMinor).toBe(800);
    expect(p.images.map((i) => i.id)).toEqual(['i-1', 'i-2']);
  });

  it('the list maps every product the same way', async () => {
    state.result = [productRow([at([{ warehouse_id: W, stock_status: 'low_stock' }])]), productRow([at([])])];
    const { items } = await fetchProductsPage('shop-1', { categoryId: null, search: '' }, 0, W);
    expect(items.map((i) => i.variants[0]!.stock_status)).toEqual(['low_stock', 'out_of_stock']);
  });
});
