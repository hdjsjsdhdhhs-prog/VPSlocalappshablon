import type { z, ZodType } from 'zod';
import { DEFAULT_TELEGRAM_CHANNEL_LABEL, normalizeTelegramChannelUrl, TELEGRAM_CHANNEL_LABEL_MAX, telegramChannelLabel } from '@/domain/telegram-link';
import { parseShopSettings, shopInformationSchema, type shopSettingsSchema } from '@/domain/tenant-config';
import type { AdminShop } from './api';
import { asRecord, isFormDirty } from './form-utils';

/**
 * «Магазин и контакты»: name, description, the information fields, the Telegram channel and the two block switches.
 * Logo and cover upload at once, outside the save bar.
 */
export interface StoreFormState {
  name: string;
  description: string;
  info: ReturnType<typeof shopInformationSchema.parse>;
  /** All known flags (including `showFeatured`, which has no switch any more) so that the form shows the stored value. */
  settings: ReturnType<typeof shopSettingsSchema.parse>;
  /** An empty stored label means "default text", so the form shows (and lets the owner edit) the actual button text. */
  channelLabel: string;
}

type ShopRow = Pick<AdminShop, 'name' | 'description' | 'info' | 'settings'>;

const INFO_KEYS = Object.keys(shopInformationSchema.shape);

function pickKeys(stored: unknown, keys: readonly string[]): Record<string, unknown> {
  const record = asRecord(stored);
  return Object.fromEntries(keys.filter((k) => k in record).map((k) => [k, record[k]]));
}

/**
 * Reads the KNOWN keys of a stored JSON column. The schemas are strict, so a row with an extra key (UX-5 adds
 * `settings.appearance`) would fail to parse as a whole and blank the form; only the keys the form owns are read.
 */
function readKnown<S extends ZodType>(schema: S, stored: unknown, keys: readonly string[]): z.output<S> {
  const parsed = schema.safeParse(pickKeys(stored, keys));
  return parsed.success ? parsed.data : schema.parse({});
}

export function storeFormFromShop(shop: ShopRow): StoreFormState {
  const info = readKnown(shopInformationSchema, shop.info, INFO_KEYS);
  return {
    name: shop.name,
    description: shop.description,
    info,
    settings: parseShopSettings(shop.settings),
    channelLabel: telegramChannelLabel(info.telegramChannelLabel),
  };
}

export function isStoreFormDirty(form: StoreFormState, saved: StoreFormState): boolean {
  return isFormDirty(form, saved);
}

/** What `updateShopSettings` takes: the columns of this page only. */
export interface StorePatch {
  name: string;
  description: string;
  info: Record<string, string>;
  settings: Record<string, boolean>;
}

/**
 * The patch of this page. `info` and `settings` are jsonb columns and a write replaces the whole value, so the patch
 * is built on the LAST KNOWN stored object: keys the form does not own (`settings.showFeatured`, a future
 * `settings.appearance`, anything else) stay exactly as stored. Only the keys of this form are overwritten.
 * Validation and messages are the page's own.
 */
export function buildStorePatch(form: StoreFormState, shop: Pick<AdminShop, 'info' | 'settings'>): StorePatch {
  if (!form.name.trim()) throw new Error('Название обязательно');
  const channelUrl = form.info.telegramChannelUrl;
  const url = channelUrl.trim() ? normalizeTelegramChannelUrl(channelUrl) : '';
  if (url === null) throw new Error('Ссылка на канал: укажите https://t.me/<канал> или https://t.me/+<приглашение>');
  const label = form.channelLabel.trim().slice(0, TELEGRAM_CHANNEL_LABEL_MAX);
  return {
    name: form.name.trim(),
    description: form.description,
    // The API type is narrower than the column (it accepts any JSON object); the stored object may hold other keys.
    info: {
      ...asRecord(shop.info),
      ...form.info,
      telegramChannelUrl: url,
      // Default text is stored as '' so a future change of the platform default reaches untouched shops.
      telegramChannelLabel: label === DEFAULT_TELEGRAM_CHANNEL_LABEL ? '' : label,
    } as Record<string, string>,
    settings: {
      ...asRecord(shop.settings),
      showCategories: form.settings.showCategories,
      showInfo: form.settings.showInfo,
    } as Record<string, boolean>,
  };
}
