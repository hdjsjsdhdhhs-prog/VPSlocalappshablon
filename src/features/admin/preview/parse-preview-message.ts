import { isRecord, parseAppearance } from '@/domain/appearance';
import { parseShopSettings, shopInformationSchema } from '@/domain/tenant-config';
import { parseTheme, type ShopTheme } from '@/domain/theme';
import type { DesignAppearance } from '../design-form';

/**
 * The two messages between the builder («Оформление») and the live preview document (`/builder-preview`, an `iframe` of the
 * same origin). The builder sends `STATE` (the unsaved theme, the four variants and the saved shop texts) and the preview
 * answers `READY` once it listens. Whatever comes in is untrusted: `parsePreviewMessage` never throws and never trusts a field.
 */
export const PREVIEW_STATE_TYPE = 'builder-preview:state';
export const PREVIEW_READY_TYPE = 'builder-preview:ready';

/** Longest accepted texts; a longer (or not a string) value is dropped and the field takes its default. */
export const PREVIEW_LIMITS = { name: 120, description: 600, path: 300 } as const;

export type PreviewInfo = ReturnType<typeof shopInformationSchema.parse>;

/** The saved texts and pictures of the shop (the storefront header reads these). */
export interface PreviewShop {
  name: string;
  description: string;
  logoPath: string | null;
  coverPath: string | null;
  info: PreviewInfo;
  /** The two saved switches the storefront home reads: the category block and the «О магазине» block. */
  settings: PreviewSettings;
}

export interface PreviewSettings {
  showCategories: boolean;
  showInfo: boolean;
}

/** What the preview draws: the theme and the variants of the form, not yet saved. */
export interface PreviewState {
  theme: ShopTheme;
  appearance: DesignAppearance;
  shop: PreviewShop;
}

export interface PreviewStateMessage extends PreviewState {
  type: typeof PREVIEW_STATE_TYPE;
}

const PATH_RE = /^[A-Za-z0-9._/-]+$/;

function text(value: unknown, max: number): string {
  return typeof value === 'string' && value.length <= max ? value : '';
}

/** A storage path (`<folder>/<file>`): plain characters only, no leading slash, no `..`; anything else is «no picture». */
function storagePath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > PREVIEW_LIMITS.path) return null;
  if (!PATH_RE.test(value) || value.startsWith('/') || value.split('/').includes('..')) return null;
  return value;
}

/** Each known key on its own, through the schema of that key (type and length); the rest of the object is ignored. */
function parseInfo(value: unknown): PreviewInfo {
  const stored = isRecord(value) ? value : {};
  const info: PreviewInfo = shopInformationSchema.parse({});
  for (const key of Object.keys(info) as Array<keyof PreviewInfo>) {
    const one = shopInformationSchema.shape[key].safeParse(stored[key]);
    if (one.success && stored[key] !== undefined) info[key] = one.data;
  }
  return info;
}

/** The saved switches, as the storefront reads them (`parseShopSettings`): only the two known keys; not a boolean = on (the default). */
function parseSettings(value: unknown): PreviewSettings {
  const stored = parseShopSettings(value);
  return { showCategories: stored.showCategories, showInfo: stored.showInfo };
}

/**
 * Reads a message that came in. `null` = not ours (wrong `type`, not an object): ignored. Otherwise a complete state:
 * a broken theme is the platform default (as on the storefront), an unknown variant is the default of its key, a text that is
 * not a string or is too long is empty, a bad path is `null`, a switch that is not a boolean is on.
 */
export function parsePreviewMessage(data: unknown): PreviewState | null {
  if (!isRecord(data) || data.type !== PREVIEW_STATE_TYPE) return null;
  const parsed = parseAppearance({ appearance: data.appearance });
  const shop = isRecord(data.shop) ? data.shop : {};
  return {
    theme: parseTheme(data.theme),
    appearance: { header: parsed.header, categories: parsed.categories, catalog: parsed.catalog, titleFont: parsed.titleFont },
    shop: {
      name: text(shop.name, PREVIEW_LIMITS.name),
      description: text(shop.description, PREVIEW_LIMITS.description),
      logoPath: storagePath(shop.logoPath),
      coverPath: storagePath(shop.coverPath),
      info: parseInfo(shop.info),
      settings: parseSettings(shop.settings),
    },
  };
}

/**
 * The message the builder sends: plain data (structured-clone safe), nothing but what the preview reads. `settings` is the SAVED
 * `shops.settings` (the switches are not edited on this page), read through `parseShopSettings`.
 */
export function buildPreviewMessage(
  theme: ShopTheme,
  appearance: DesignAppearance,
  shop: { name: string; description: string; logoPath: string | null; coverPath: string | null; info: unknown; settings: unknown },
): PreviewStateMessage {
  return {
    type: PREVIEW_STATE_TYPE,
    theme,
    appearance,
    shop: {
      name: shop.name,
      description: shop.description,
      logoPath: shop.logoPath,
      coverPath: shop.coverPath,
      info: parseInfo(shop.info),
      settings: parseSettings(shop.settings),
    },
  };
}
