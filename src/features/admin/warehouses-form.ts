import { plural } from '@/domain/plural';
import {
  activeWarehouses,
  WAREHOUSE_ADDRESS_MAX,
  WAREHOUSE_DESCRIPTION_MAX,
  WAREHOUSE_NAME_MAX,
  type Warehouse,
} from '@/domain/warehouses';
import type { Status } from './hub/hub-status';

/**
 * Rules and texts of the «Склады» block (design/03-warehouses.md §3, §7): pure functions, no React, no network. The server is
 * the source of truth; these rules only save a round trip and put the message next to the field.
 */

// ---- the form of one warehouse -------------------------------------------------------------------------------------

export interface WarehouseDraft {
  name: string;
  address: string;
  /** «Часы и как найти». */
  description: string;
}

export type WarehouseDraftField = keyof WarehouseDraft;
export type WarehouseDraftErrors = Partial<Record<WarehouseDraftField, string>>;

/** What is sent to the server: trimmed, an empty address / hours becomes null (the server does the same). */
export interface NormalizedWarehouseDraft {
  name: string;
  address: string | null;
  description: string | null;
}

/** Characters as PostgreSQL's char_length counts them (code points), not UTF-16 units: an emoji is one. */
export const charCount = (value: string): number => Array.from(value).length;

export function normalizeWarehouseDraft(draft: WarehouseDraft): NormalizedWarehouseDraft {
  return {
    name: draft.name.trim(),
    address: draft.address.trim() || null,
    description: draft.description.trim() || null,
  };
}

/** Errors by field, or null when the draft can be sent. Lengths are checked after trimming, like the server does. */
export function validateWarehouseDraft(draft: WarehouseDraft): WarehouseDraftErrors | null {
  const { name, address, description } = normalizeWarehouseDraft(draft);
  const errors: WarehouseDraftErrors = {};
  if (!name) errors.name = 'Введите название.';
  else if (charCount(name) > WAREHOUSE_NAME_MAX) errors.name = `Не больше ${WAREHOUSE_NAME_MAX} символов.`;
  if (address && charCount(address) > WAREHOUSE_ADDRESS_MAX) errors.address = `Не больше ${WAREHOUSE_ADDRESS_MAX} символов.`;
  if (description && charCount(description) > WAREHOUSE_DESCRIPTION_MAX) {
    errors.description = `Не больше ${WAREHOUSE_DESCRIPTION_MAX} символов.`;
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

export interface CounterState {
  length: number;
  max: number;
  /** Shown from 80 % of the limit (and while it is exceeded). */
  visible: boolean;
  over: boolean;
  text: string;
}

/** The character counter under a field: visible when the value takes more than 80 % of the limit. */
export function counterState(value: string, max: number): CounterState {
  const length = charCount(value);
  return { length, max, visible: length > max * 0.8, over: length > max, text: `${length} / ${max}` };
}

// ---- messages of the server ----------------------------------------------------------------------------------------

const NOT_FOUND = 'Не найдено. Обновите страницу.';
/** Shown under the last active warehouse, whose «Отключить» does nothing, and as the answer of the server in a race. */
export const LAST_ACTIVE_HINT = 'Нужен хотя бы один активный склад.';
export const WAREHOUSE_ERROR_FALLBACK = 'Не удалось выполнить действие. Попробуйте ещё раз.';

/** «1 открытый заказ», «2 открытых заказа», «5 открытых заказов» (11 and 21 follow the usual Russian rules). */
function openOrdersText(count: number): string {
  const noun = plural(count, 'открытый заказ', 'открытых заказа', 'открытых заказов');
  return `Есть ${count} ${noun} со склада. Завершите или отмените ${count === 1 ? 'его' : 'их'}.`;
}

const finiteCount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : null;

/**
 * Human text for an error code the warehouse functions raise (`details` is the parsed `detail` of the error: `count` of
 * open_warehouse_orders, `available` of insufficient_stock). An unknown code or a network failure gives the generic text.
 */
export function describeWarehouseError(code: string, details: Readonly<Record<string, unknown>> = {}): string {
  switch (code) {
    case 'warehouse_name_taken':
      return 'Склад с таким названием уже есть.';
    case 'warehouse_limit':
      return 'Больше пяти складов нельзя.';
    case 'last_active_warehouse':
      return LAST_ACTIVE_HINT;
    case 'warehouse_in_use':
      return 'Есть заказы с этого склада. Отключите его вместо удаления.';
    case 'warehouse_has_stock':
      return 'На складе есть остаток. Перенесите его на другой склад или отключите склад.';
    case 'open_warehouse_orders': {
      const count = finiteCount(details.count);
      return count === null || count === 0 ? 'Есть открытые заказы со склада. Завершите или отмените их.' : openOrdersText(count);
    }
    case 'invalid_name':
      return `Введите название склада, не больше ${WAREHOUSE_NAME_MAX} символов.`;
    case 'invalid_address':
      return `Адрес — не больше ${WAREHOUSE_ADDRESS_MAX} символов.`;
    case 'invalid_description':
      return `Часы и как найти — не больше ${WAREHOUSE_DESCRIPTION_MAX} символов.`;
    case 'multi_warehouse_disabled':
      return 'Несколько складов выключены.';
    case 'use_warehouses':
      return 'При нескольких складах остатки меняются по складам.';
    case 'invalid_transfer':
      return 'Выберите два разных склада и укажите, сколько перенести.';
    case 'insufficient_stock': {
      const available = finiteCount(details.available);
      return available === null ? 'На складе не хватает остатка.' : `На складе только ${available} шт.`;
    }
    case 'invalid_quantity':
      return 'Количество — целое число от 0 до 1 000 000.';
    case 'invalid_order':
      return 'Список складов изменился. Обновите страницу.';
    case 'warehouse_not_found':
    case 'variant_not_found':
    case 'shop_not_found':
      return NOT_FOUND;
    default:
      return WAREHOUSE_ERROR_FALLBACK;
  }
}

// ---- what a warehouse row may do -----------------------------------------------------------------------------------

export const DELETE_HINT = 'Склад с остатком или заказами удалить нельзя — отключите его.';

export interface WarehouseActionContext {
  /** Sum of the stock lying at this warehouse over all variants (disabled warehouses count); null while unknown. */
  totalQuantity: number | null;
  /** Whether any order was placed at it. Only the server knows for sure: undefined means «not known», never «no». */
  hasOrders?: boolean;
  /** No other active warehouse is left. Taken from `list` when not given. */
  isLastActive?: boolean;
  /** All warehouses of the shop. */
  list: readonly Warehouse[];
}

export interface WarehouseActions {
  canDisable: boolean;
  canEnable: boolean;
  canDelete: boolean;
  /** The sentence shown instead of the «Удалить склад» button; null when deleting is possible. */
  deleteHint: string | null;
}

/**
 * Buttons of a warehouse. Deleting is offered only for a DISABLED warehouse with no stock (and no known orders); the server
 * checks orders itself, so an unknown order state does not forbid the button, it just is not promised by the hint.
 */
export function warehouseActions(warehouse: Warehouse, context: WarehouseActionContext): WarehouseActions {
  const lastActive = context.isLastActive ?? (warehouse.isActive && activeWarehouses(context.list).length <= 1);
  const canDelete = !warehouse.isActive && context.totalQuantity === 0 && context.hasOrders !== true;
  return {
    canDisable: warehouse.isActive && !lastActive,
    canEnable: !warehouse.isActive,
    canDelete,
    deleteHint: canDelete ? null : DELETE_HINT,
  };
}

/** New order of ids after moving `id` one step; the first cannot go up and the last cannot go down (the order is unchanged). */
export function moveWarehouse(ids: readonly string[], id: string, direction: 'up' | 'down'): string[] {
  const next = [...ids];
  const from = next.indexOf(id);
  const to = direction === 'up' ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

// ---- the switch and its windows (design/03 §3) -----------------------------------------------------------------------

export interface WarehousesDialogText {
  title: string;
  description: string;
  confirm: string;
  cancel: string;
}

/** The name the first switching on gives to the warehouse it creates. */
export const DEFAULT_WAREHOUSE_NAME = 'Основной склад';

/**
 * The window before switching on. The whole stock goes to the FIRST ACTIVE warehouse: «Основной склад» when the shop has no
 * warehouse yet (the server creates it), the name of that warehouse when switching on again.
 */
export function enableWarehousesDialog(firstActiveName?: string | null): WarehousesDialogText {
  const name = firstActiveName?.trim() || DEFAULT_WAREHOUSE_NAME;
  return {
    title: 'Включить несколько складов?',
    description: `Сейчас весь остаток будет записан на склад «${name}». Потом его можно перенести на другие склады. Покупатель при входе выберет склад.`,
    confirm: 'Включить',
    cancel: 'Отмена',
  };
}

export const ENABLE_WAREHOUSES_DIALOG: WarehousesDialogText = enableWarehousesDialog();

export const DISABLE_WAREHOUSES_DIALOG: WarehousesDialogText = {
  title: 'Выключить несколько складов?',
  description:
    'Остатки всех складов сложатся в одно число по каждому товару. Распределение по складам не сохранится. Покупатели перестанут выбирать склад.',
  confirm: 'Выключить',
  cancel: 'Отмена',
};

// ---- the hub tile --------------------------------------------------------------------------------------------------------

/**
 * Status of the «Склады и получение» tile. Off: the old text of the tile; on: the number of ACTIVE warehouses (disabled ones do
 * not count); no data or a failed request: «—».
 */
export function warehouseTileStatus({
  multi,
  active,
}: {
  multi: boolean | null | undefined;
  total?: number | null;
  active?: number | null;
}): Status {
  if (multi === false) return { tone: 'neutral', text: 'Доставка и самовывоз' };
  const count = finiteCount(active);
  if (multi !== true || count === null) return { tone: 'neutral', text: '—' };
  return { tone: 'neutral', text: `${count} ${plural(count, 'склад', 'склада', 'складов')}` };
}
