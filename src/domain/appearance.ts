import { isPresetId } from './theme-presets';

/**
 * `shops.settings.appearance`: the storefront variants of the builder (header, categories, catalog, title font) and the
 * preset the colours are measured against. Every key is optional and its absence means the default — the look the
 * storefront has today. Only what differs from the default is stored, so a shop that chose nothing has no `appearance` at all.
 * Colours, mode and radius stay in `shops.theme_config`.
 */

export const HEADER_STYLES = ['classic', 'centered', 'banner'] as const;
export const CATEGORY_STYLES = ['tiles', 'chips', 'icons'] as const;
export const CATALOG_STYLES = ['grid', 'list', 'large'] as const;
export const TITLE_FONTS = ['benzin', 'manrope', 'playfair', 'unbounded', 'oswald'] as const;

export type HeaderStyle = (typeof HEADER_STYLES)[number];
export type CategoryStyle = (typeof CATEGORY_STYLES)[number];
export type CatalogStyle = (typeof CATALOG_STYLES)[number];
export type TitleFont = (typeof TITLE_FONTS)[number];

export interface Appearance {
  header: HeaderStyle;
  categories: CategoryStyle;
  catalog: CatalogStyle;
  titleFont: TitleFont;
  /** The preset id the colours of «Своя» start from; `null` = worked out from the colours. */
  themeBase: string | null;
}

export const DEFAULT_APPEARANCE: Appearance = {
  header: 'classic',
  categories: 'tiles',
  catalog: 'grid',
  titleFont: 'benzin',
  themeBase: null,
};

/** A plain JSON object (not null, not an array). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(values: readonly T[], value: unknown, fallback: T): T {
  return typeof value === 'string' && (values as readonly string[]).includes(value) ? (value as T) : fallback;
}

/**
 * Reads the appearance of a stored `settings` value. Each key is read on its own: an unknown or wrongly typed value gives
 * the default of that key only and the others stay. Anything but an object (or no `appearance`) gives the defaults; extra keys are ignored.
 */
export function parseAppearance(settings: unknown): Appearance {
  const stored = isRecord(settings) ? settings.appearance : undefined;
  if (!isRecord(stored)) return { ...DEFAULT_APPEARANCE };
  return {
    header: oneOf(HEADER_STYLES, stored.header, DEFAULT_APPEARANCE.header),
    categories: oneOf(CATEGORY_STYLES, stored.categories, DEFAULT_APPEARANCE.categories),
    catalog: oneOf(CATALOG_STYLES, stored.catalog, DEFAULT_APPEARANCE.catalog),
    titleFont: oneOf(TITLE_FONTS, stored.titleFont, DEFAULT_APPEARANCE.titleFont),
    themeBase: isPresetId(stored.themeBase) ? stored.themeBase : null,
  };
}

/** What gets written: only the keys that differ from the default (`themeBase` only when set and known). */
export function appearanceToStored(appearance: Appearance): Record<string, string> {
  const out: Record<string, string> = {};
  if (appearance.header !== DEFAULT_APPEARANCE.header) out.header = appearance.header;
  if (appearance.categories !== DEFAULT_APPEARANCE.categories) out.categories = appearance.categories;
  if (appearance.catalog !== DEFAULT_APPEARANCE.catalog) out.catalog = appearance.catalog;
  if (appearance.titleFont !== DEFAULT_APPEARANCE.titleFont) out.titleFont = appearance.titleFont;
  if (appearance.themeBase !== null && isPresetId(appearance.themeBase)) out.themeBase = appearance.themeBase;
  return out;
}

/**
 * The `settings` value to write: the stored one with `appearance` replaced, every other key (`showFeatured`, `showInfo`,
 * `showCategories`, anything foreign) untouched. With nothing but defaults the `appearance` key is removed. The input is not changed.
 */
export function mergeAppearance(settings: unknown, appearance: Appearance): Record<string, unknown> {
  const rest: Record<string, unknown> = isRecord(settings) ? { ...settings } : {};
  delete rest.appearance;
  const stored = appearanceToStored(appearance);
  return Object.keys(stored).length === 0 ? rest : { ...rest, appearance: stored };
}
