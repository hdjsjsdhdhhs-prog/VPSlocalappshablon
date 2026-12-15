import { isStockStatus, type StockStatus } from '@/domain/stock';
import { parseAppearance, type Appearance } from '@/domain/appearance';
import { parseShopSettings, shopInformationSchema, type shopSettingsSchema } from '@/domain/tenant-config';
import { parseTheme, type ShopTheme } from '@/domain/theme';
import { supabase } from '@/lib/supabase';

/**
 * Storefront data access (anon key + RLS). Owners signed into the admin get preview access to
 * unpublished shops through the same queries (member RLS policies), never through extra code.
 */

export interface Shop {
  id: string;
  slug: string;
  name: string;
  description: string;
  logoPath: string | null;
  coverPath: string | null;
  theme: ShopTheme;
  currency: string;
  mode: 'preview' | 'live';
  isDemo: boolean;
  ageRestriction: number;
  /** Which ways of receiving an order the shop offers; create_order re-checks the same columns. */
  fulfillment: { delivery: boolean; pickup: boolean; pickupInstructions: string };
  info: ReturnType<typeof shopInformationSchema.parse>;
  settings: ReturnType<typeof shopSettingsSchema.parse>;
  /** Builder variants from `settings.appearance` (header, title font, …); missing or unknown values are the defaults. */
  appearance: Appearance;
  telegram: { botUsername: string | null; miniAppShortName: string | null };
  /** shops.multi_warehouse: the stock is kept per warehouse and the buyer chooses one (src/features/storefront/warehouses). False = the storefront as it always was. */
  multiWarehouse: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  imagePath: string | null;
}

/**
 * A sellable flavor/color row. It has no price: every variant sells at the product price (basePriceMinor).
 * Availability is a status only — the storefront never requests the exact stock (20261102090100).
 */
export interface Variant {
  id: string;
  flavor: string | null;
  color: string | null;
  stock_status: StockStatus;
  is_active: boolean;
  sort_order: number;
}

export interface ProductImage {
  id: string;
  storage_path: string;
  is_primary: boolean;
  sort_order: number;
  alt_text: string;
}

export interface ProductSummary {
  id: string;
  name: string;
  /** List price. */
  basePriceMinor: number;
  /** Optional discount price (lower than the list price); null / absent: no discount. See domain/pricing.ts. */
  discountPriceMinor?: number | null;
  categoryId: string;
  variants: Variant[];
  images: ProductImage[];
}

export interface ProductDetail extends ProductSummary {
  description: string;
  categoryName: string;
  categorySlug: string;
}

export const PAGE_SIZE = 20;

const SHOP_COLUMNS =
  'id, slug, name, description, logo_path, cover_path, theme_config, currency, mode, status, is_demo, age_restriction, delivery_enabled, pickup_enabled, pickup_instructions, info, settings, telegram, multi_warehouse';

const VARIANT_COLUMNS = 'id, flavor, color, stock_status, is_active, sort_order';

/**
 * `warehouseId` set: every variant also carries its stock status AT that warehouse (`wstock`, filtered to the one warehouse inside
 * the embedding, so the variants themselves never disappear). Without it the string is the one the storefront always sent.
 */
function productColumns(warehouseId: string | null): string {
  const variants = warehouseId ? `${VARIANT_COLUMNS}, wstock:variant_warehouse_stock(warehouse_id, stock_status)` : VARIANT_COLUMNS;
  return (
    'id, name, base_price_minor, discount_price_minor, category_id, description, ' +
    'categories!inner(name, slug, is_active, archived_at), ' +
    `product_variants(${variants}), ` +
    'product_images(id, storage_path, is_primary, sort_order, alt_text)'
  );
}

/**
 * Listing columns: an extra inner-joined alias of the variants is used only as an "in stock" filter
 * (see fetchProductsPage), so `product_variants` above still returns every active variant for prices.
 * With a warehouse the alias also embeds the stock of that warehouse (inner: a variant with no row there is not in stock).
 */
function listColumns(warehouseId: string | null): string {
  const filter = warehouseId ? 'id, variant_warehouse_stock!inner(stock_status)' : 'id';
  return `${productColumns(warehouseId)}, in_stock:product_variants!inner(${filter})`;
}

export class NotFoundError extends Error {}

export async function fetchShopBySlug(slug: string): Promise<Shop> {
  const { data, error } = await supabase.from('shops').select(SHOP_COLUMNS).eq('slug', slug).maybeSingle();
  if (error) throw error;
  if (!data || data.status !== 'active') throw new NotFoundError(slug);
  const info = shopInformationSchema.safeParse(data.info);
  const tg = (data.telegram ?? {}) as Partial<Shop['telegram']>;
  return {
    id: data.id,
    slug: data.slug,
    name: data.name,
    description: data.description,
    logoPath: data.logo_path,
    coverPath: data.cover_path,
    theme: parseTheme(data.theme_config),
    currency: data.currency,
    mode: data.mode === 'live' ? 'live' : 'preview',
    isDemo: data.is_demo,
    ageRestriction: data.age_restriction,
    fulfillment: { delivery: data.delivery_enabled, pickup: data.pickup_enabled, pickupInstructions: data.pickup_instructions },
    info: info.success ? info.data : shopInformationSchema.parse({}),
    settings: parseShopSettings(data.settings),
    appearance: parseAppearance(data.settings),
    telegram: { botUsername: tg.botUsername ?? null, miniAppShortName: tg.miniAppShortName ?? null },
    multiWarehouse: data.multi_warehouse === true,
  };
}

export async function fetchCategories(shopId: string): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name, slug, image_path')
    .eq('shop_id', shopId)
    .eq('is_active', true)
    .is('archived_at', null)
    .order('sort_order')
    .order('name');
  if (error) throw error;
  return data.map((c) => ({ id: c.id, name: c.name, slug: c.slug, imagePath: c.image_path }));
}

interface ProductRow {
  id: string;
  name: string;
  description: string;
  base_price_minor: number;
  discount_price_minor: number | null;
  category_id: string;
  categories: { name: string; slug: string; is_active: boolean; archived_at: string | null };
  product_variants: Array<Variant & { wstock?: Array<{ warehouse_id: string; stock_status: unknown }> | null }>;
  product_images: ProductImage[];
}

/**
 * The variant as the storefront knows it, with the status of the buyer's warehouse instead of the total one. No row for the
 * warehouse means nothing there (the table is sparse), and so does a status that is not one of the three. `wstock` stays inside.
 */
function atWarehouse(v: ProductRow['product_variants'][number], warehouseId: string): Variant {
  const status = v.wstock?.find((s) => s.warehouse_id === warehouseId)?.stock_status;
  return {
    id: v.id,
    flavor: v.flavor,
    color: v.color,
    stock_status: isStockStatus(status) ? status : 'out_of_stock',
    is_active: v.is_active,
    sort_order: v.sort_order,
  };
}

function toDetail(row: ProductRow, warehouseId: string | null = null): ProductDetail {
  const variants = row.product_variants.filter((v) => v.is_active).sort((a, b) => a.sort_order - b.sort_order);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    basePriceMinor: row.base_price_minor,
    discountPriceMinor: row.discount_price_minor ?? null,
    categoryId: row.category_id,
    categoryName: row.categories.name,
    categorySlug: row.categories.slug,
    variants: warehouseId ? variants.map((v) => atWarehouse(v, warehouseId)) : variants,
    images: [...row.product_images].sort(
      (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
    ),
  };
}

/** Escapes LIKE wildcards so user input is matched literally. */
export function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (m) => `\\${m}`);
}

export function normalizeSearch(input: string): string {
  return input.trim().replace(/\s+/g, ' ').slice(0, 60);
}

function publicProductsQuery(shopId: string, columns: string) {
  return supabase
    .from('products')
    .select(columns)
    .eq('shop_id', shopId)
    .eq('is_published', true)
    .is('archived_at', null)
    .eq('categories.is_active', true)
    .is('categories.archived_at', null);
}

export async function fetchProductsPage(
  shopId: string,
  params: { categoryId: string | null; search: string },
  page: number,
  warehouseId: string | null = null,
): Promise<{ items: ProductDetail[]; nextPage: number | null }> {
  // Storefront listing shows only products with at least one active variant in stock. Filtering on
  // the server keeps pagination correct (no half-empty pages after client-side filtering).
  // At a warehouse «in stock» means in stock THERE: the same filters, one level deeper, on the stock row of that warehouse.
  let q = publicProductsQuery(shopId, listColumns(warehouseId));
  q = warehouseId
    ? q
        .eq('in_stock.is_active', true)
        .eq('in_stock.variant_warehouse_stock.warehouse_id', warehouseId)
        .neq('in_stock.variant_warehouse_stock.stock_status', 'out_of_stock')
        .eq('product_variants.wstock.warehouse_id', warehouseId)
    : q.neq('in_stock.stock_status', 'out_of_stock').eq('in_stock.is_active', true);
  if (params.categoryId) q = q.eq('category_id', params.categoryId);
  const search = normalizeSearch(params.search);
  if (search) q = q.ilike('name', `%${escapeLike(search)}%`);
  const from = page * PAGE_SIZE;
  const { data, error } = await q
    .order('sort_order')
    .order('created_at')
    .order('id')
    .range(from, from + PAGE_SIZE - 1)
    .overrideTypes<ProductRow[], { merge: false }>();
  if (error) throw error;
  return { items: data.map((row) => toDetail(row, warehouseId)), nextPage: data.length === PAGE_SIZE ? page + 1 : null };
}

export async function fetchProduct(shopId: string, productId: string, warehouseId: string | null = null): Promise<ProductDetail> {
  let q = publicProductsQuery(shopId, productColumns(warehouseId)).eq('id', productId);
  if (warehouseId) q = q.eq('product_variants.wstock.warehouse_id', warehouseId);
  const { data, error } = await q.maybeSingle().overrideTypes<ProductRow | null, { merge: false }>();
  if (error) throw error;
  if (!data) throw new NotFoundError(productId);
  return toDetail(data, warehouseId);
}
