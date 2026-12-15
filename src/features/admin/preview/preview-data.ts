import { parseShopSettings } from '@/domain/tenant-config';
import type { Category, ProductDetail, Shop, Variant } from '@/features/storefront/api';
import type { PreviewState } from './parse-preview-message';

/**
 * What the live preview shows besides the saved shop texts: a fixed set of neutral categories and products without photos
 * (no tenant names, nothing from the real shop). Rubles, every product in stock.
 */

export const PREVIEW_SHOP_ID = 'builder-preview';
export const PREVIEW_SLUG = 'preview';
export const PREVIEW_CURRENCY = 'RUB';

export const PREVIEW_CATEGORIES: Category[] = [
  { id: 'preview-cat-tea', name: 'Чай', slug: 'tea', imagePath: null },
  { id: 'preview-cat-coffee', name: 'Кофе', slug: 'coffee', imagePath: null },
  { id: 'preview-cat-ware', name: 'Посуда', slug: 'ware', imagePath: null },
];

function inStock(id: string): Variant[] {
  return [{ id: `${id}-v1`, flavor: 'Классический', color: null, stock_status: 'in_stock', is_active: true, sort_order: 0 }];
}

function product(id: string, name: string, category: Category, basePriceMinor: number, discountPriceMinor: number | null = null): ProductDetail {
  return {
    id,
    name,
    description: '',
    basePriceMinor,
    discountPriceMinor,
    categoryId: category.id,
    categoryName: category.name,
    categorySlug: category.slug,
    variants: inStock(id),
    images: [],
  };
}

const [TEA, COFFEE, WARE] = PREVIEW_CATEGORIES as [Category, Category, Category];

/** Six products: a plain one, one with a discount (old price struck), a 60+ character name, a five-digit price, two plain ones. */
export const PREVIEW_PRODUCTS: ProductDetail[] = [
  product('preview-p1', 'Чай зелёный, 100 г', TEA, 45_000),
  product('preview-p2', 'Кофе в зёрнах, 250 г', COFFEE, 69_000, 52_000),
  product('preview-p3', 'Набор для заваривания: заварочный чайник, две чашки и деревянная подставка', WARE, 289_000),
  product('preview-p4', 'Кофемашина рожковая', COFFEE, 1_850_000),
  product('preview-p5', 'Чай чёрный, 100 г', TEA, 38_000),
  product('preview-p6', 'Чашка керамическая', WARE, 54_000),
];

/** The shop object the storefront components read: the saved texts and the unsaved theme and variants on top of fixed values. */
export function previewShop({ theme, appearance, shop }: PreviewState): Shop {
  return {
    id: PREVIEW_SHOP_ID,
    slug: PREVIEW_SLUG,
    name: shop.name,
    description: shop.description,
    logoPath: shop.logoPath,
    coverPath: shop.coverPath,
    theme,
    currency: PREVIEW_CURRENCY,
    mode: 'live',
    isDemo: false,
    ageRestriction: 0,
    fulfillment: { delivery: true, pickup: true, pickupInstructions: '' },
    info: shop.info,
    settings: parseShopSettings(shop.settings),
    appearance: { ...appearance, themeBase: null },
    telegram: { botUsername: null, miniAppShortName: null },
    // The preview is never behind the warehouse gate: it shows the shop as the buyer sees it before choosing one.
    multiWarehouse: false,
  };
}
