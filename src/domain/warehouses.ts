import { z } from 'zod';

/**
 * Several warehouses per shop (design/03-warehouses.md): types, tolerant parsing of server rows, limits and the buyer's
 * choice of a warehouse. Pure functions: no React, no network, no storage (the storage is passed in and out by value).
 * The server is the source of truth; the limits below repeat its checks (20261208090000_warehouses_core.sql) only to
 * save a round trip and to write the message next to the field.
 */

/** At most this many warehouses per shop, disabled ones included (admin_upsert_warehouse). */
export const WAREHOUSE_LIMIT = 5;
/** Lengths are counted in characters (char_length in SQL): name 1…60 after btrim, address and hours ≤ 200. */
export const WAREHOUSE_NAME_MAX = 60;
export const WAREHOUSE_ADDRESS_MAX = 200;
export const WAREHOUSE_DESCRIPTION_MAX = 200;
/** variant_warehouse_stock.quantity between 0 and 1 000 000. */
export const STOCK_QUANTITY_MAX = 1_000_000;

/**
 * The only columns of shop_warehouses a client may select (the grant lists exactly these; created_at / updated_at are not
 * granted, so a `*` or an extra column would be refused). One list for members and buyers: the ROWS differ by policy.
 */
export const WAREHOUSE_COLUMNS = 'id, shop_id, name, address, description, sort_order, is_active';

export interface Warehouse {
  id: string;
  shopId: string;
  name: string;
  address: string | null;
  /** «Часы и как найти». */
  description: string | null;
  sortOrder: number;
  isActive: boolean;
}

/** What the storefront receives: the same public columns (a buyer sees only the active warehouses of a live shop). */
export type PublicWarehouse = Warehouse;

const text = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

const warehouseRowSchema = z.object({
  id: z.string().min(1),
  shop_id: z.string().min(1),
  name: z.string().refine((v) => v.trim() !== ''),
  address: z.string().nullish(),
  description: z.string().nullish(),
  sort_order: z.number(),
  is_active: z.boolean(),
});

const byOrder = (a: Warehouse, b: Warehouse) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Rows of shop_warehouses (or the answer of admin_upsert_warehouse) → warehouses sorted by (sort_order, id). Tolerant: unknown
 * keys are ignored, a malformed row (no id, no name, wrong types) is dropped instead of failing the whole list, a repeated id keeps
 * its first row, anything that is not an array gives an empty list.
 */
export function parseWarehouseRows(rows: unknown): Warehouse[] {
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  const result: Warehouse[] = [];
  for (const row of rows) {
    const parsed = warehouseRowSchema.safeParse(row);
    if (!parsed.success || seen.has(parsed.data.id)) continue;
    seen.add(parsed.data.id);
    result.push({
      id: parsed.data.id,
      shopId: parsed.data.shop_id,
      name: parsed.data.name.trim(),
      address: text(parsed.data.address),
      description: text(parsed.data.description),
      sortOrder: parsed.data.sort_order,
      isActive: parsed.data.is_active,
    });
  }
  return result.sort(byOrder);
}

export const activeWarehouses = <T extends Pick<Warehouse, 'isActive'>>(list: readonly T[]): T[] => list.filter((w) => w.isActive);

/** The limit counts ALL warehouses, disabled ones too. */
export const canAddWarehouse = (list: readonly Warehouse[]): boolean => list.length < WAREHOUSE_LIMIT;

export function warehouseSummary(list: readonly Warehouse[]): { total: number; active: number; disabled: number } {
  const active = activeWarehouses(list).length;
  return { total: list.length, active, disabled: list.length - active };
}

// ---- exact stock rows of admin_variant_warehouse_stock -----------------------------------------------------------

/** A row of admin_variant_warehouse_stock: no row for a pair means 0. */
export interface WarehouseStockRow {
  variant_id: string;
  warehouse_id: string;
  quantity: number;
}

const stockRowSchema = z.object({ variant_id: z.string().min(1), warehouse_id: z.string().min(1), quantity: z.number() });

/** Tolerant like parseWarehouseRows: a bad row is dropped; a quantity is clamped to a whole number in 0…1 000 000. */
export function parseStockRows(rows: unknown): WarehouseStockRow[] {
  if (!Array.isArray(rows)) return [];
  const result: WarehouseStockRow[] = [];
  for (const row of rows) {
    const parsed = stockRowSchema.safeParse(row);
    if (!parsed.success) continue;
    const { variant_id, warehouse_id, quantity } = parsed.data;
    result.push({ variant_id, warehouse_id, quantity: Math.min(STOCK_QUANTITY_MAX, Math.max(0, Math.trunc(quantity))) });
  }
  return result;
}

// ---- the warehouse of an order -----------------------------------------------------------------------------------

export interface OrderWarehouse {
  name: string;
  address: string | null;
}

/**
 * The warehouse an order was placed at, from the SNAPSHOT taken at that moment (orders.warehouse_snapshot, or the same object as
 * public.order_to_json reports it under `warehouse`), never from the live warehouse: a renamed or deleted warehouse does not
 * rewrite the history of an order. null for an order without a warehouse, or when the snapshot is missing / not an object / nameless.
 */
export function parseOrderWarehouse(order: unknown): OrderWarehouse | null {
  if (!order || typeof order !== 'object') return null;
  const { warehouse_snapshot: snapshot, warehouse } = order as { warehouse_snapshot?: unknown; warehouse?: unknown };
  for (const candidate of [snapshot, warehouse]) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) continue;
    const { name, address } = candidate as { name?: unknown; address?: unknown };
    const cleanName = typeof name === 'string' ? text(name) : null;
    if (cleanName) return { name: cleanName, address: typeof address === 'string' ? text(address) : null };
  }
  return null;
}

// ---- the buyer's choice of a warehouse (storefront) ----------------------------------------------------------------

/** localStorage key of the chosen warehouse of one shop; the value is the warehouse id. */
export const warehouseStorageKey = (slug: string): string => `tma-warehouse:${slug}`;

export type WarehouseChoice =
  /** The option is off (or no warehouse is active): nothing changes in the storefront. */
  | { kind: 'off' }
  /** Exactly one active warehouse: no choice to make; its id goes to the checkout. */
  | { kind: 'single'; warehouseId: string }
  /** Two or more active warehouses and no valid stored choice: the buyer must choose before the catalog. */
  | { kind: 'choose' }
  /** A stored choice that is still an active warehouse. */
  | { kind: 'chosen'; warehouseId: string };

export interface WarehouseChoiceInput {
  /** shops.multi_warehouse. */
  enabled: boolean;
  /** The warehouses the storefront received (disabled ones, if any, are ignored). */
  warehouses: readonly PublicWarehouse[];
  /** The raw value of the storage key: anything (a string id, garbage, null, undefined). */
  stored: unknown;
}

const storedId = (stored: unknown): string | null => (typeof stored === 'string' && stored !== '' ? stored : null);

export function resolveWarehouseChoice({ enabled, warehouses, stored }: WarehouseChoiceInput): WarehouseChoice {
  const active = activeWarehouses(warehouses);
  if (!enabled || active.length === 0) return { kind: 'off' };
  if (active.length === 1) return { kind: 'single', warehouseId: active[0]!.id };
  const id = storedId(stored);
  if (id !== null && active.some((w) => w.id === id)) return { kind: 'chosen', warehouseId: id };
  return { kind: 'choose' };
}

/**
 * True when the stored value should be erased: something is stored, the data is authoritative (the option is on and at least
 * one warehouse is active) and the value is not an active warehouse. With the option off, or before / without the list
 * (a failed load looks like an empty list), nothing is erased: a good choice must survive a hiccup.
 */
export function shouldClearStoredChoice({ enabled, warehouses, stored }: WarehouseChoiceInput): boolean {
  if (stored === null || stored === undefined) return false;
  const active = activeWarehouses(warehouses);
  if (!enabled || active.length === 0) return false;
  const id = storedId(stored);
  return id === null || !active.some((w) => w.id === id);
}
