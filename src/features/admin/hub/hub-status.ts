import { parseAppearance } from '@/domain/appearance';
import { plural } from '@/domain/plural';
import { parseTheme, type ShopTheme } from '@/domain/theme';
import { isCustomTheme, radiusStyle, resolveBasePreset } from '@/domain/theme-presets';
import { warehouseSummary, type Warehouse } from '@/domain/warehouses';
import type { AdminShop } from '../api';
import { AdminApiError, type BotView, type BroadcastView, type NotificationSettings } from '../functions-api';
import { asRecord } from '../form-utils';
import { warehouseTileStatus } from '../warehouses-form';

/**
 * Statuses of the hub tiles and of the rows of the «Ещё» sheet: pure functions (no React, no network). The texts are
 * the table of design spec §4.2, word for word. Colour never stands alone: every status is also a text.
 */
export type StatusTone = 'ok' | 'warn' | 'error' | 'neutral';

export interface Status {
  tone: StatusTone;
  text: string;
  /** A second, quieter line next to the chip («В работе: 2»). */
  secondary?: string;
}

/** What a tile or a sheet row can show: still loading, the request failed (a neutral «—»), or a status. */
export type SectionStatusState = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; status: Status };

export const FORBIDDEN_STATUS: Status = { tone: 'neutral', text: 'Только для владельца' };

// ---- orders, products, categories -----------------------------------------------------------

/**
 * `active` is the number the «orders?status=active» filter shows (new + confirmed + ready), so the link and the number agree.
 */
export function ordersStatus({ newOrders, active }: { newOrders: number; active: number }): Status {
  return {
    tone: newOrders > 0 ? 'warn' : 'neutral',
    text: newOrders > 0 ? `${newOrders} новых` : 'Новых нет',
    secondary: `В работе: ${active}`,
  };
}

export function productsStatus({ products, outOfStockVariants }: { products: number; outOfStockVariants: number }): Status {
  if (products === 0) return { tone: 'warn', text: 'Добавьте первый товар' };
  const count = `${products} ${plural(products, 'товар', 'товара', 'товаров')}`;
  if (outOfStockVariants > 0) return { tone: 'warn', text: `${count} · ${outOfStockVariants} нет в наличии` };
  return { tone: 'neutral', text: count };
}

export function categoriesStatus(count: number): Status {
  if (count === 0) return { tone: 'warn', text: 'Добавьте категорию' };
  return { tone: 'neutral', text: `${count} ${plural(count, 'категория', 'категории', 'категорий')}` };
}

// ---- design ---------------------------------------------------------------------------------

/**
 * Name of the ready-made theme the colours are those of; `null` for a «Своя» theme (the colours differ from the preset they
 * started from — the stored `themeBase`, else the one they match, else the default of the mode).
 */
export function themePresetName(theme: ShopTheme, themeBase?: string | null): string | null {
  const base = resolveBasePreset(theme, themeBase);
  return isCustomTheme(theme, base) ? null : base.label;
}

const searchable = (s: string) => s.toLowerCase().replaceAll('ё', 'е');

/** The name already says the mode («Тёмное золото» is dark): it holds the root of the mode word, the word without its ending «ая». */
function namesMode(name: string, modeWord: string): boolean {
  return searchable(name).includes(searchable(modeWord.slice(0, -2)));
}

export function designStatus(shop: Pick<AdminShop, 'theme_config' | 'settings'>): Status {
  const theme = parseTheme(shop.theme_config);
  const mode = theme.mode === 'dark' ? 'Тёмная' : 'Светлая';
  const shape = radiusStyle(theme.radius) === 'sharp' ? 'Прямой' : 'Скруглённый';
  const name = themePresetName(theme, parseAppearance(shop.settings).themeBase) ?? 'Своя';
  return { tone: 'neutral', text: [...(namesMode(name, mode) ? [] : [mode]), name, shape].join(' · ') };
}

// ---- fulfillment ----------------------------------------------------------------------------

export function fulfillmentStatus(shop: Pick<AdminShop, 'delivery_enabled' | 'pickup_enabled'>): Status {
  if (shop.delivery_enabled && shop.pickup_enabled) return { tone: 'ok', text: 'Доставка и самовывоз' };
  if (shop.pickup_enabled) return { tone: 'ok', text: 'Только самовывоз' };
  if (shop.delivery_enabled) return { tone: 'ok', text: 'Только доставка' };
  return { tone: 'error', text: 'Способы не включены' };
}

/**
 * The «Склады и получение» tile. Option off: exactly the old status of the fulfillment methods (no request was made). Option on: the
 * same status while no method is on (that warning matters more), otherwise the number of ACTIVE warehouses; while they load the
 * tile shows a skeleton, a failed request a neutral «—».
 */
export function fulfillmentSectionState(
  shop: Pick<AdminShop, 'delivery_enabled' | 'pickup_enabled'> & { multi_warehouse?: boolean | null },
  warehouses: { isPending: boolean; isError: boolean; error: unknown; data: Warehouse[] | undefined },
): SectionStatusState {
  const methods = fulfillmentStatus(shop);
  if (shop.multi_warehouse !== true || methods.tone === 'error') return { kind: 'ready', status: methods };
  return sectionState(warehouses, (list) => {
    const { total, active } = warehouseSummary(list);
    return warehouseTileStatus({ multi: true, total, active });
  });
}

// ---- store and contacts ---------------------------------------------------------------------

export const STORE_FIELDS_TOTAL = 7;

const filled = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';

/**
 * Seven signs of a filled-in shop: logo, cover, description and four contacts. `info` is read leniently (unknown keys
 * and wrong types just do not count), as `storeFormFromShop` does.
 */
export function storeCompleteness(shop: Pick<AdminShop, 'logo_path' | 'cover_path' | 'description' | 'info'>): { filled: number; total: number } {
  const info = asRecord(shop.info);
  const signs = [shop.logo_path, shop.cover_path, shop.description, info.address, info.hours, info.phone, info.telegram];
  return { filled: signs.filter(filled).length, total: STORE_FIELDS_TOTAL };
}

export function storeStatus(shop: Pick<AdminShop, 'logo_path' | 'cover_path' | 'description' | 'info'>): Status {
  const { filled: n, total } = storeCompleteness(shop);
  // Non-breaking spaces inside «N из M»: the number never stays alone on a second line of a narrow chip.
  return { tone: n === total ? 'ok' : 'neutral', text: `Заполнено ${n}\u00A0из\u00A0${total}` };
}

// ---- bot, notifications, broadcast (owner only) ---------------------------------------------

export function isBotConnected(view: BotView): boolean {
  const c = view.settings.connection;
  return !!c && c.status === 'connected';
}

export function botStatus(view: BotView): Status {
  const c = view.settings.connection;
  if (!c) return { tone: 'warn', text: 'Не подключён' };
  if (c.status === 'error') return { tone: 'error', text: 'Ошибка подключения' };
  return { tone: 'ok', text: `Подключён @${c.bot_username}` };
}

/** Same order of cases as the badge of the notifications page. */
export function notificationsStatus(s: NotificationSettings): Status {
  if (!s.configured) return { tone: 'warn', text: 'Не подключены' };
  if (!s.enabled) return { tone: 'neutral', text: 'Выключены' };
  if (s.status === 'ok') return { tone: 'ok', text: 'Подключены' };
  if (s.status === 'error') return { tone: 'error', text: 'Ошибка' };
  return { tone: 'warn', text: 'Не проверены' };
}

export function areNotificationsReady(s: NotificationSettings): boolean {
  return s.configured && s.enabled && s.status === 'ok';
}

const BROADCAST_DATE = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });

export function broadcastStatus(view: BroadcastView): Status {
  const all = [view.overview.active, ...view.overview.history].filter((b): b is NonNullable<typeof b> => !!b);
  if (all.length === 0) return { tone: 'neutral', text: 'Ещё не отправляли' };
  const last = all.reduce((a, b) => (Date.parse(b.created_at) > Date.parse(a.created_at) ? b : a));
  const n = last.total;
  return {
    tone: 'neutral',
    text: `Последняя: ${BROADCAST_DATE.format(new Date(last.created_at))} · ${n} ${plural(n, 'получатель', 'получателя', 'получателей')}`,
  };
}

// ---- request state → what the tile shows ----------------------------------------------------

export const isForbidden = (error: unknown): boolean => error instanceof AdminApiError && error.code === 'forbidden';

/**
 * A query's state as a tile state. A `forbidden` answer is a status of its own (the manager has no access, which is not a
 * failure); any other error is a neutral «—»; the tile stays a link in every case.
 */
export function sectionState<T>(
  q: { isPending: boolean; isError: boolean; error: unknown; data: T | undefined },
  toStatus: (data: T) => Status,
): SectionStatusState {
  if (q.isError) return isForbidden(q.error) ? { kind: 'ready', status: FORBIDDEN_STATUS } : { kind: 'error' };
  if (q.isPending || q.data === undefined) return { kind: 'loading' };
  return { kind: 'ready', status: toStatus(q.data) };
}

// ---- «Начало работы» ------------------------------------------------------------------------

/** Contacts step is done from this many filled signs of 7 (a decision of the manager: it does not demand all of them). */
export const CONTACTS_STEP_THRESHOLD = 4;

/**
 * What each step knows. `undefined` = not known (still loading, failed, or the manager has no access): such a step is not in
 * the card at all, so the card never shows a step that then disappears.
 */
export interface GettingStartedInput {
  hasProducts: boolean | undefined;
  botConnected: boolean | undefined;
  notificationsReady: boolean | undefined;
  /** From the shop itself, always known. */
  storeFilled: number;
}

export interface GettingStartedStep {
  key: 'product' | 'bot' | 'notifications' | 'contacts';
  label: string;
  /** For «Осталось: …» on a phone. */
  short: string;
  /** Route under the shop. */
  to: string;
  done: boolean;
}

export interface GettingStarted {
  done: number;
  total: number;
  steps: GettingStartedStep[];
}

export function buildGettingStarted(input: GettingStartedInput): GettingStarted {
  const steps: GettingStartedStep[] = [];
  if (input.hasProducts !== undefined) steps.push({ key: 'product', label: 'Добавить первый товар', short: 'товар', to: 'products', done: input.hasProducts });
  if (input.botConnected !== undefined) steps.push({ key: 'bot', label: 'Подключить бота', short: 'бот', to: 'bot', done: input.botConnected });
  if (input.notificationsReady !== undefined)
    steps.push({ key: 'notifications', label: 'Подключить уведомления', short: 'уведомления', to: 'notifications', done: input.notificationsReady });
  steps.push({ key: 'contacts', label: 'Заполнить контакты', short: 'контакты', to: 'store', done: input.storeFilled >= CONTACTS_STEP_THRESHOLD });
  return { done: steps.filter((s) => s.done).length, total: steps.length, steps };
}

/** The card is shown only while something is left to do. */
export const isGettingStartedVisible = (g: GettingStarted): boolean => g.total > 0 && g.done < g.total;
