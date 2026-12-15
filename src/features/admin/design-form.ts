import { isRecord, mergeAppearance, parseAppearance, type Appearance } from '@/domain/appearance';
import { parseTheme, themeSchema, type ShopTheme } from '@/domain/theme';
import { isCustomTheme, resolveBasePreset } from '@/domain/theme-presets';
import type { AdminShop } from './api';
import { isFormDirty } from './form-utils';

/** The storefront variants the screen lets the owner choose (header, title font, categories, catalog). */
export type DesignAppearance = Pick<Appearance, 'header' | 'categories' | 'catalog' | 'titleFont'>;

/**
 * «Оформление»: everything behind its save bar. The theme is `shops.theme_config`; `themeBase` is the preset the colours of
 * a «Своя» theme are measured against (`shops.settings.appearance.themeBase`). `null` = not chosen: the base is worked out
 * from the colours (`resolveBasePreset`). `appearance` holds the four storefront variants (`shops.settings.appearance`).
 */
export interface DesignFormState {
  theme: ShopTheme;
  themeBase: string | null;
  appearance: DesignAppearance;
}

type DesignShop = Pick<AdminShop, 'theme_config' | 'settings'>;

/** The four variant keys of an appearance, in a fixed order. */
function variantsOf(a: DesignAppearance): DesignAppearance {
  return { header: a.header, categories: a.categories, catalog: a.catalog, titleFont: a.titleFont };
}

/** The form as the stored row shows it; a broken stored theme falls back to the platform default, as on the storefront. */
export function designFormFromShop(shop: DesignShop): DesignFormState {
  const stored = parseAppearance(shop.settings);
  return { theme: parseTheme(shop.theme_config), themeBase: stored.themeBase, appearance: variantsOf(stored) };
}

/**
 * The base that would be stored for this form: the base preset when the theme is «Своя», `null` for a ready-made theme.
 * Only this value takes part in «dirty» and in the patch — so a colour changed and then changed back leaves the page clean
 * even though the screen remembered the base meanwhile.
 */
export function effectiveThemeBase(form: DesignFormState): string | null {
  const base = resolveBasePreset(form.theme, form.themeBase);
  return isCustomTheme(form.theme, base) ? base.id : null;
}

export function isDesignFormDirty(form: DesignFormState, saved: DesignFormState): boolean {
  return isFormDirty(
    { theme: form.theme, themeBase: effectiveThemeBase(form), appearance: variantsOf(form.appearance) },
    { theme: saved.theme, themeBase: effectiveThemeBase(saved), appearance: variantsOf(saved.appearance) },
  );
}

/** The keys of `settings.appearance` this form knows; anything else in the stored object is somebody else's and stays. */
const KNOWN_APPEARANCE_KEYS: readonly string[] = ['header', 'categories', 'catalog', 'titleFont', 'themeBase'];

/** The keys of the stored `settings.appearance` that this form does not know (kept on every write). */
function foreignAppearanceKeys(settings: unknown): Record<string, unknown> {
  const stored = isRecord(settings) ? settings.appearance : undefined;
  if (!isRecord(stored)) return {};
  return Object.fromEntries(Object.entries(stored).filter(([key]) => !KNOWN_APPEARANCE_KEYS.includes(key)));
}

/**
 * The patch for `updateShopSettings`: the theme, and `settings` only when what `settings.appearance` says (the four variants or
 * `themeBase`) has to change. `settings` is built on the last known `shop.settings`, so every other key (`showCategories`,
 * `showInfo`, foreign ones, foreign `appearance` keys) stays; only the keys that differ from the defaults are written, and with
 * nothing but defaults `appearance` disappears (`mergeAppearance`). A shop that chose nothing new gets no `settings` at all.
 */
export function buildDesignPatch(
  form: DesignFormState,
  shop: Pick<AdminShop, 'settings'>,
): { theme_config: ShopTheme; settings?: Record<string, unknown> } {
  const theme = themeSchema.safeParse(form.theme);
  if (!theme.success) throw new Error('Проверьте цвета темы (#RRGGBB)');
  const themeBase = effectiveThemeBase({ ...form, theme: theme.data });
  const current = parseAppearance(shop.settings);
  // Only ids from the domain lists reach the row: an unknown value becomes the default of its key.
  const chosen = parseAppearance({ appearance: form.appearance });
  const next: Appearance = { ...current, ...variantsOf(chosen), themeBase };
  if (!isFormDirty(next, current)) return { theme_config: theme.data };
  const merged = mergeAppearance(shop.settings, next);
  const foreign = foreignAppearanceKeys(shop.settings);
  if (Object.keys(foreign).length === 0) return { theme_config: theme.data, settings: merged };
  const stored = isRecord(merged.appearance) ? merged.appearance : {};
  return { theme_config: theme.data, settings: { ...merged, appearance: { ...foreign, ...stored } } };
}
