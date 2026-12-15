/**
 * What the «Заказы» screen knows about warehouses: the filter «Склад» and its address parameter, the warehouse of an order (from
 * the snapshot taken when it was placed) and the text of the cancel window. Pure functions (no React, no router, no network), in the
 * manner of products-view.ts, so the screen only wires them to the UI and the rules are covered by unit tests.
 */
import { parseOrderWarehouse, type OrderWarehouse, type Warehouse } from '@/domain/warehouses';

/** `'all'` — every order, `'none'` — the orders placed without a warehouse, else the id of a warehouse. */
export type OrderWarehouseFilter = string;
export const ALL_ORDER_WAREHOUSES = 'all';
export const ORDERS_WITHOUT_WAREHOUSE = 'none';

/**
 * Reads the filter from the address. Only a list of warehouses can vouch for an id, so without one (the option is off, or the
 * warehouses are not known yet) the answer is always «all»: the parameter is then neither shown nor sent to the server. An id that
 * is not in the list (a stale link) is «all» too; `none` needs the list only to know the option is on.
 */
export function parseOrderWarehouseFilter(raw: string | null | undefined, warehouses?: ReadonlyArray<Pick<Warehouse, 'id'>>): OrderWarehouseFilter {
  if (!raw || !warehouses) return ALL_ORDER_WAREHOUSES;
  if (raw === ORDERS_WITHOUT_WAREHOUSE) return ORDERS_WITHOUT_WAREHOUSE;
  return warehouses.some((w) => w.id === raw) ? raw : ALL_ORDER_WAREHOUSES;
}

/** What goes to `fetchAdminOrders` as its third argument: nothing for «all» (the request stays as it always was), else the filter. */
export function orderWarehouseFilterArg(filter: OrderWarehouseFilter): string | undefined {
  return filter === ALL_ORDER_WAREHOUSES ? undefined : filter;
}

/** The warehouse of an order for its card: name and address from the snapshot, or null (no warehouse / no usable snapshot). */
export function orderWarehouseLines(order: unknown): OrderWarehouse | null {
  return parseOrderWarehouse(order);
}

/** The text under the title of the cancel window; the warehouse is named only when the order has one (from its snapshot). */
export function cancelDescription(order: unknown): string {
  const warehouse = parseOrderWarehouse(order);
  return warehouse ? `Товары вернутся на склад «${warehouse.name}». Действие нельзя отменить.` : 'Товары вернутся на склад. Действие нельзя отменить.';
}

export interface OrdersParamsPatch {
  /** Written as given (the plates always write it, as they always did). */
  status?: string;
  /**
   * `undefined` — leave the `warehouse` of the address exactly as it is (the raw text, even when it is not known yet);
   * `null` or `'all'` — remove it; anything else — write it.
   */
  warehouse?: string | null;
}

/**
 * The address after a change: a copy of the current parameters with the patch applied. Parameters this screen does not own (and the
 * ones it does but the patch does not touch) stay, so a change of the status can never wipe the warehouse, or the other way round.
 */
export function ordersParams(current: URLSearchParams, patch: OrdersParamsPatch): URLSearchParams {
  const next = new URLSearchParams(current);
  if (patch.status !== undefined) next.set('status', patch.status);
  if (patch.warehouse !== undefined) {
    if (patch.warehouse === null || patch.warehouse === ALL_ORDER_WAREHOUSES || patch.warehouse === '') next.delete('warehouse');
    else next.set('warehouse', patch.warehouse);
  }
  return next;
}
