/**
 * What the «Товары» list shows: status of a product, stock, filters by category / status / stock, sort, search, counters
 * and the state in the address. Pure functions (no React, no router, no network), in the manner of platform-shops-view.ts,
 * so the screen only wires them to the UI and the rules are covered by unit tests.
 */
import type { Warehouse } from '@/domain/warehouses';
import type { AdminCategory, AdminProduct, AdminVariant } from './api';
import { matchesShopSearch } from './shop-search';

/** The only fields of a variant this module reads (a full AdminVariant satisfies it). */
type VariantFields = Pick<AdminVariant, 'is_active' | 'stock_quantity' | 'sku' | 'flavor' | 'color'>;

/** The only fields of a product this module reads (a full AdminProduct satisfies it). */
export type ProductFields = Pick<
  AdminProduct,
  'name' | 'category_id' | 'created_at' | 'base_price_minor' | 'discount_price_minor' | 'is_published' | 'archived_at'
> & { product_variants: readonly VariantFields[] };

/** The only fields of a category this module reads (a full AdminCategory satisfies it). */
export type CategoryFields = Pick<AdminCategory, 'id' | 'name' | 'sort_order'>;

// ── Values of one product ────────────────────────────────────────────────────────────────────────────────────────────

/** Stock of a product: the sum over its ACTIVE variants (as the table counts it); no variants → 0. */
export function productStock(p: Pick<ProductFields, 'product_variants'>): number {
  return p.product_variants.filter((v) => v.is_active).reduce((n, v) => n + v.stock_quantity, 0);
}

/** How many ACTIVE variants of the product have a stock of exactly 0. An inactive variant is not counted. */
export function outOfStockVariantCount(p: Pick<ProductFields, 'product_variants'>): number {
  return p.product_variants.filter((v) => v.is_active && v.stock_quantity === 0).length;
}

/** «Нет в наличии»: at least one active variant has no stock. A product without variants is not out of stock. */
export function isOutOfStock(p: Pick<ProductFields, 'product_variants'>): boolean {
  return outOfStockVariantCount(p) > 0;
}

/** The price a buyer pays, in minor units: the discount price when there is one. */
export function effectivePrice(p: Pick<ProductFields, 'base_price_minor' | 'discount_price_minor'>): number {
  return p.discount_price_minor ?? p.base_price_minor;
}

export type ProductStatus = 'archived' | 'published' | 'hidden';

/** Status of a product; the archive outranks the publication. */
export function productStatus(p: Pick<ProductFields, 'archived_at' | 'is_published'>): ProductStatus {
  if (p.archived_at !== null) return 'archived';
  return p.is_published ? 'published' : 'hidden';
}

// ── The view: filters, sort, search ──────────────────────────────────────────────────────────────────────────────────

/** `active` («Все») is everything except the archive: what the list shows with the «Архив» switch off. */
export const STATUS_FILTERS = [
  { value: 'active', label: 'Все' },
  { value: 'published', label: 'Опубликованные' },
  { value: 'hidden', label: 'Скрытые' },
  { value: 'archived', label: 'Архив' },
] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number]['value'];
export const DEFAULT_STATUS_FILTER: StatusFilter = 'active';

export type StockFilter = 'all' | 'out';
export const DEFAULT_STOCK_FILTER: StockFilter = 'all';

/** A category id, or 'all'. */
export type CategoryFilter = string;
export const ALL_CATEGORIES = 'all';

/** A warehouse id, or 'all' («Все склады»: the total of the variants, as the table keeps it). */
export type WarehouseFilter = string;
export const ALL_WAREHOUSES = 'all';

export const SORT_MODES = [
  { value: 'order', label: 'По порядку' },
  { value: 'new', label: 'Новые сначала' },
  { value: 'name', label: 'По названию' },
  { value: 'price_asc', label: 'Дешевле сначала' },
  { value: 'price_desc', label: 'Дороже сначала' },
  { value: 'stock_asc', label: 'Мало на складе' },
  { value: 'category', label: 'По категориям' },
] as const;
export type SortMode = (typeof SORT_MODES)[number]['value'];
/** 'order' keeps the order of the input (the server's: sort_order, created_at) untouched. */
export const DEFAULT_SORT_MODE: SortMode = 'order';

/** Reads a status filter from an address parameter; anything unknown falls back to the default. */
export function parseStatusFilter(raw: string | null | undefined): StatusFilter {
  return STATUS_FILTERS.find((f) => f.value === raw)?.value ?? DEFAULT_STATUS_FILTER;
}

/** Only `out` filters; anything else is «all». */
export function parseStockFilter(raw: string | null | undefined): StockFilter {
  return raw === 'out' ? 'out' : DEFAULT_STOCK_FILTER;
}

/** An id of a known category, else 'all': a stale link must never leave the user on an empty list. */
export function parseCategoryFilter(raw: string | null | undefined, categories: ReadonlyArray<Pick<CategoryFields, 'id'>>): CategoryFilter {
  return raw && categories.some((c) => c.id === raw) ? raw : ALL_CATEGORIES;
}

/**
 * An id of a known warehouse, else 'all'. Without a list of warehouses (the option is off, or they are not known yet) nothing is
 * known: always 'all'. Whoever writes the address while the list is unknown keeps the raw parameter itself (see ProductsPage).
 */
export function parseWarehouseFilter(raw: string | null | undefined, warehouses?: ReadonlyArray<Pick<Warehouse, 'id'>>): WarehouseFilter {
  return raw && warehouses?.some((w) => w.id === raw) ? raw : ALL_WAREHOUSES;
}

/** Reads a sort mode from an address parameter; anything unknown falls back to the default. */
export function parseSortMode(raw: string | null | undefined): SortMode {
  return SORT_MODES.find((m) => m.value === raw)?.value ?? DEFAULT_SORT_MODE;
}

export interface ProductsView {
  /** Free-text search; the words are separated by spaces and ALL of them must be found. */
  query: string;
  status: StatusFilter;
  stock: StockFilter;
  category: CategoryFilter;
  /** Whose stock the list shows: 'all' — the total, else the stock of this one warehouse. */
  warehouse: WarehouseFilter;
  sort: SortMode;
}

export const DEFAULT_VIEW: Readonly<ProductsView> = {
  query: '',
  status: DEFAULT_STATUS_FILTER,
  stock: DEFAULT_STOCK_FILTER,
  category: ALL_CATEGORIES,
  warehouse: ALL_WAREHOUSES,
  sort: DEFAULT_SORT_MODE,
};

/** A copy of the default view («Сбросить»). */
export function resetView(): ProductsView {
  return { ...DEFAULT_VIEW };
}

/** The view with every missing field filled in and the query trimmed. */
function normalizeView(view: Partial<ProductsView>): ProductsView {
  return {
    query: (view.query ?? DEFAULT_VIEW.query).trim(),
    status: view.status ?? DEFAULT_VIEW.status,
    stock: view.stock ?? DEFAULT_VIEW.stock,
    category: view.category ?? DEFAULT_VIEW.category,
    warehouse: view.warehouse ?? DEFAULT_VIEW.warehouse,
    sort: view.sort ?? DEFAULT_VIEW.sort,
  };
}

/** True when nothing is filtered, searched or sorted: the address is clean. */
export function isDefaultView(view: Partial<ProductsView>): boolean {
  const v = normalizeView(view);
  return (Object.keys(DEFAULT_VIEW) as Array<keyof ProductsView>).every((k) => v[k] === DEFAULT_VIEW[k]);
}

// ── Search ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** «ё» is written as «е»: both sides are folded before the comparison (case is handled by matchesShopSearch). */
const fold = (s: string) => s.toLowerCase().replaceAll('ё', 'е');

/** The product matches when EVERY word of the query is found in at least one of the fields. */
function matchesQuery(query: string, p: ProductFields, categoryName: string | undefined): boolean {
  const words = query.split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const fields = [p.name, categoryName, ...p.product_variants.flatMap((v) => [v.sku, v.flavor, v.color])].map((f) => (f == null ? f : fold(f)));
  return words.every((w) => matchesShopSearch(fold(w), ...fields));
}

// ── Select ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Position of every category in the list «by sort_order, then by name»; the input order settles the rest. */
function categoryRanks(categories: readonly CategoryFields[]): Map<string, number> {
  const ordered = categories
    .map((c, index) => ({ c, index }))
    .sort((a, b) => a.c.sort_order - b.c.sort_order || a.c.name.localeCompare(b.c.name, 'ru', { sensitivity: 'accent' }) || a.index - b.index);
  return new Map(ordered.map(({ c }, rank) => [c.id, rank]));
}

/** Search, status and stock — everything but the category and the sort. */
function passesCommonFilters(p: ProductFields, view: ProductsView, categoryNames: Map<string, string>): boolean {
  if (!matchesQuery(view.query, p, categoryNames.get(p.category_id))) return false;
  const status = productStatus(p);
  if (view.status === 'active' ? status === 'archived' : status !== view.status) return false;
  return view.stock === 'all' || isOutOfStock(p);
}

const categoryNamesOf = (categories: readonly CategoryFields[]) => new Map(categories.map((c) => [c.id, c.name]));

/**
 * Filtered and sorted copy of the list; the input is never modified. Every sort is stable: equal items keep the order
 * they had in the input. With sort `category` the products go by the category's sort_order (then its name), a product of
 * an unknown category goes last.
 */
export function selectProducts<P extends ProductFields>(
  products: readonly P[],
  categories: readonly CategoryFields[],
  view: Partial<ProductsView> = {},
): P[] {
  const v = normalizeView(view);
  const names = categoryNamesOf(categories);
  const matched = products
    .map((product, index) => ({ product, index }))
    .filter(({ product }) => passesCommonFilters(product, v, names) && (v.category === ALL_CATEGORIES || product.category_id === v.category));

  const byKey = (key: (p: P) => number) => matched.sort((a, b) => key(a.product) - key(b.product) || a.index - b.index);
  switch (v.sort) {
    case 'new':
      // An unreadable date counts as the oldest.
      byKey((p) => -(Date.parse(p.created_at) || 0));
      break;
    case 'name':
      matched.sort((a, b) => a.product.name.localeCompare(b.product.name, 'ru', { sensitivity: 'accent' }) || a.index - b.index);
      break;
    case 'price_asc':
      byKey(effectivePrice);
      break;
    case 'price_desc':
      byKey((p) => -effectivePrice(p));
      break;
    case 'stock_asc':
      byKey(productStock);
      break;
    case 'category': {
      const ranks = categoryRanks(categories);
      byKey((p) => ranks.get(p.category_id) ?? categories.length);
      break;
    }
    case 'order':
      break;
  }
  return matched.map(({ product }) => product);
}

export interface ProductGroup<P, C> {
  /** null — the products whose category is not in the list. */
  category: C | null;
  products: P[];
}

/**
 * Groups of the «По категориям» screen: in the order of the categories (sort_order, then name), the products of a group in
 * the order of the input, empty groups left out, the products of an unknown category in the last group (`category: null`).
 * For a list sorted by `category` the order of the groups is the order of the flat list.
 */
export function groupByCategory<P extends Pick<ProductFields, 'category_id'>, C extends CategoryFields>(
  selected: readonly P[],
  categories: readonly C[],
): Array<ProductGroup<P, C>> {
  const ranks = categoryRanks(categories);
  const groups = new Map<number, ProductGroup<P, C>>();
  for (const product of selected) {
    const rank = ranks.get(product.category_id) ?? categories.length;
    let group = groups.get(rank);
    if (!group) {
      group = { category: rank < categories.length ? (categories.find((c) => c.id === product.category_id) ?? null) : null, products: [] };
      groups.set(rank, group);
    }
    group.products.push(product);
  }
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([, group]) => group);
}

export interface CategoryCounts {
  all: number;
  byCategory: Record<string, number>;
}

/**
 * How many products the list shows per category under the CURRENT search, status and stock — the category itself and the
 * sort are not applied, so the number on a chip is what the click opens. Every category is present, empty ones with 0;
 * the products of an unknown category count only in `all`.
 */
export function categoryCounts(products: readonly ProductFields[], categories: readonly CategoryFields[], view: Partial<ProductsView> = {}): CategoryCounts {
  const v = normalizeView(view);
  const names = categoryNamesOf(categories);
  const byCategory: Record<string, number> = Object.fromEntries(categories.map((c) => [c.id, 0]));
  let all = 0;
  for (const p of products) {
    if (!passesCommonFilters(p, v, names)) continue;
    all += 1;
    if (p.category_id in byCategory) byCategory[p.category_id] = (byCategory[p.category_id] ?? 0) + 1;
  }
  return { all, byCategory };
}

// ── Stock by warehouse ──────────────────────────────────────────────────────────────────────────────────────────────

/** A variant with its id: what the stock of a warehouse is looked up by. */
type WarehouseVariantFields = VariantFields & { id: string };
type WarehouseProductFields = Omit<ProductFields, 'product_variants'> & { product_variants: readonly WarehouseVariantFields[] };

/** Stock by variant: { variantId → { warehouseId → quantity } }; a missing key is 0 (what `useWarehouseStock` hands over). */
export type StockByVariant = ReadonlyMap<string, Readonly<Record<string, number>>>;

/**
 * Copies of the products whose variants hold the stock of ONE warehouse in `stock_quantity` (no record = 0; whether a variant is
 * active is left alone). Everything else the list knows — «Нет в наличии», the filter, the sort «Мало на складе», the counters — reads
 * `stock_quantity`, so it follows the chosen warehouse without changes. The input is never modified.
 */
export function withWarehouseStock<P extends WarehouseProductFields>(products: readonly P[], byVariant: StockByVariant, warehouseId: string): P[] {
  return products.map((p) => ({
    ...p,
    product_variants: p.product_variants.map((v) => ({ ...v, stock_quantity: byVariant.get(v.id)?.[warehouseId] ?? 0 })),
  }));
}

export interface BreakdownItem {
  warehouseId: string;
  name: string;
  quantity: number;
}

/**
 * What a product holds at each ACTIVE warehouse, in the order the warehouses are given: the sum over its ACTIVE variants (a
 * disabled warehouse is not sold and is not in the total, so it is not listed). A product without variants has no breakdown.
 */
export function warehouseBreakdown(
  product: Pick<WarehouseProductFields, 'product_variants'>,
  warehouses: ReadonlyArray<Pick<Warehouse, 'id' | 'name' | 'isActive'>>,
  byVariant: StockByVariant,
): { items: BreakdownItem[] } {
  if (product.product_variants.length === 0) return { items: [] };
  const active = product.product_variants.filter((v) => v.is_active);
  return {
    items: warehouses
      .filter((w) => w.isActive)
      .map((w) => ({ warehouseId: w.id, name: w.name, quantity: active.reduce((sum, v) => sum + (byVariant.get(v.id)?.[w.id] ?? 0), 0) })),
  };
}

/** How many numbers of a breakdown are written out; the rest is «ещё N». */
export const BREAKDOWN_VISIBLE = 3;

/**
 * The line under the stock: `text` — «по складам: 40 · 14 · 0» (up to three numbers, then « · ещё N» with a no-break space before N), `full` — every warehouse
 * with its name, for the title and the accessible name: «Основной склад: 40, Север: 14, …». Both are empty while there is
 * nothing to compare (one active warehouse or none).
 */
export function describeBreakdown(items: readonly BreakdownItem[]): { text: string; full: string } {
  if (items.length <= 1) return { text: '', full: '' };
  const shown = items.slice(0, BREAKDOWN_VISIBLE).map((i) => i.quantity);
  const hidden = items.length - shown.length;
  return {
    // A no-break space after «ещё»: the number must not be left alone on the next line.
    text: `по складам: ${shown.join(' · ')}${hidden > 0 ? ` · ещё\u00a0${hidden}` : ''}`,
    full: items.map((i) => `${i.name}: ${i.quantity}`).join(', '),
  };
}

// ── The address ──────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Reads the view from the address; the first value of a repeated key wins, unknown keys and values are ignored. `warehouses` is the
 * list of the shop's warehouses when it is known: without it `warehouse` is always «all».
 */
export function parseProductsView(
  params: URLSearchParams,
  categories: ReadonlyArray<Pick<CategoryFields, 'id'>>,
  warehouses?: ReadonlyArray<Pick<Warehouse, 'id'>>,
): ProductsView {
  return {
    query: (params.get('q') ?? '').trim(),
    category: parseCategoryFilter(params.get('category'), categories),
    warehouse: parseWarehouseFilter(params.get('warehouse'), warehouses),
    status: parseStatusFilter(params.get('status')),
    stock: parseStockFilter(params.get('stock')),
    sort: parseSortMode(params.get('sort')),
  };
}

/** The view as address parameters: defaults are not written, the keys always go in the same order. */
export function productsViewToParams(view: Partial<ProductsView>): URLSearchParams {
  const v = normalizeView(view);
  const params = new URLSearchParams();
  if (v.query !== DEFAULT_VIEW.query) params.set('q', v.query);
  if (v.category !== DEFAULT_VIEW.category) params.set('category', v.category);
  if (v.warehouse !== DEFAULT_VIEW.warehouse) params.set('warehouse', v.warehouse);
  if (v.status !== DEFAULT_VIEW.status) params.set('status', v.status);
  if (v.stock !== DEFAULT_VIEW.stock) params.set('stock', v.stock);
  if (v.sort !== DEFAULT_VIEW.sort) params.set('sort', v.sort);
  return params;
}

// ── The empty state ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The text of an empty list. No products in the shop at all: nothing to reset. Otherwise the filters or the search found
 * nothing, and the view can be reset — unless it already is the default one (everything left is in the archive): then a
 * «Сбросить» would change nothing and is not offered.
 */
export function describeEmptyView(view: Partial<ProductsView>, totalInShop: number): { title: string; resettable: boolean } {
  if (totalInShop === 0) return { title: 'Товаров пока нет', resettable: false };
  return { title: 'Ничего не найдено', resettable: !isDefaultView(view) };
}
