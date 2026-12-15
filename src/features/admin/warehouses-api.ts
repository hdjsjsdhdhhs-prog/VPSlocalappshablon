import {
  parseStockRows,
  parseWarehouseRows,
  WAREHOUSE_COLUMNS,
  type Warehouse,
  type WarehouseStockRow,
} from '@/domain/warehouses';
import { supabase } from '@/lib/supabase';
import { normalizeWarehouseDraft, type WarehouseDraft } from './warehouses-form';

/**
 * Warehouses in the admin: reads and the `admin_*warehouse*` functions of 20261208090000_warehouses_core.sql. Every function
 * checks membership itself (is_shop_member); nothing here decides who may do what.
 */

/**
 * A refused call. `code` is the server's reason (warehouse_name_taken, warehouse_limit, last_active_warehouse, warehouse_in_use,
 * warehouse_has_stock, open_warehouse_orders, insufficient_stock, …) — or the raw message of a network failure, which
 * `describeWarehouseError` answers with its generic text. `details` carries numbers such as { count: 2 } or { available: 7 }.
 */
export class WarehouseError extends Error {
  readonly code: string;
  readonly details: Record<string, number>;
  constructor(code: string, details: Record<string, number> = {}) {
    super(code);
    this.name = 'WarehouseError';
    this.code = code;
    this.details = details;
  }
}

/** The `detail` of a P0001 error is a JSON object of numbers; anything else is dropped. */
export function parseWarehouseErrorDetails(raw: string | null | undefined): Record<string, number> {
  try {
    const value = raw ? (JSON.parse(raw) as unknown) : null;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1])));
  } catch {
    return {};
  }
}

type RpcResult = { data: unknown; error: { message: string; details?: string | null } | null };

function rpcData(res: RpcResult): unknown {
  if (res.error) throw new WarehouseError(res.error.message, parseWarehouseErrorDetails(res.error.details));
  return res.data;
}

const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

// ---- reads ---------------------------------------------------------------------------------------------------------------------

/** All warehouses of the shop, disabled ones too (the member policy). Only the granted columns: no timestamps. */
export async function fetchWarehouses(shopId: string): Promise<Warehouse[]> {
  const res = await supabase
    .from('shop_warehouses')
    .select(WAREHOUSE_COLUMNS)
    .eq('shop_id', shopId)
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true });
  if (res.error) throw new Error(res.error.message);
  return parseWarehouseRows(res.data);
}

/** Exact stock by variant and warehouse (no row = 0). Refused unless the caller is a member. */
export async function fetchWarehouseStock(shopId: string): Promise<WarehouseStockRow[]> {
  return parseStockRows(rpcData(await supabase.rpc('admin_variant_warehouse_stock', { p_shop_id: shopId })));
}

// ---- the option and the warehouses -----------------------------------------------------------------------------------------

export interface MultiWarehouseResult {
  shopId: string;
  multiWarehouse: boolean;
  /** False when the shop was already in the requested state. */
  changed: boolean;
}

/** Throws WarehouseError `open_warehouse_orders` ({ count }) when switching off with open orders at a warehouse. */
export async function setMultiWarehouse(shopId: string, enabled: boolean): Promise<MultiWarehouseResult> {
  const data = asObject(rpcData(await supabase.rpc('admin_set_multi_warehouse', { p_shop_id: shopId, p_enabled: enabled })));
  return {
    shopId,
    multiWarehouse: typeof data.multi_warehouse === 'boolean' ? data.multi_warehouse : enabled,
    changed: data.changed !== false,
  };
}

/** `id` null creates a warehouse, otherwise changes it. The draft is trimmed; an empty address / hours is sent as empty. */
export async function upsertWarehouse(shopId: string, id: string | null, draft: WarehouseDraft): Promise<Warehouse> {
  const { name, address, description } = normalizeWarehouseDraft(draft);
  const data = rpcData(
    await supabase.rpc('admin_upsert_warehouse', {
      p_shop_id: shopId,
      // The generated type forbids null here, the function accepts it (null = create).
      p_warehouse_id: id as string,
      p_name: name,
      p_address: address ?? '',
      p_description: description ?? '',
    }),
  );
  const saved = parseWarehouseRows([data])[0];
  if (!saved) throw new Error('Пустой ответ сервера');
  return saved;
}

export async function setWarehouseActive(warehouseId: string, active: boolean): Promise<void> {
  rpcData(await supabase.rpc('admin_set_warehouse_active', { p_warehouse_id: warehouseId, p_active: active }));
}

export async function deleteWarehouse(warehouseId: string): Promise<void> {
  rpcData(await supabase.rpc('admin_delete_warehouse', { p_warehouse_id: warehouseId }));
}

/** `ids` must be ALL warehouses of the shop in the new order (the server refuses anything else: invalid_order). */
export async function reorderWarehouses(shopId: string, ids: readonly string[]): Promise<void> {
  rpcData(await supabase.rpc('admin_reorder_warehouses', { p_shop_id: shopId, p_warehouse_ids: [...ids] }));
}

// ---- stock by warehouse ------------------------------------------------------------------------------------------------------

export interface VariantStockSaved {
  variantId: string;
  /** The total the shop sells now (the sum over the active warehouses). */
  stockQuantity: number;
}

const savedTotal = (variantId: string, data: unknown): VariantStockSaved => {
  const total = asObject(data).stock_quantity;
  return { variantId, stockQuantity: typeof total === 'number' ? total : 0 };
};

/** `quantities`: { warehouseId → 0…1 000 000 }; warehouses that are not listed are not touched; all or nothing. */
export async function setVariantWarehouseStock(variantId: string, quantities: Readonly<Record<string, number>>): Promise<VariantStockSaved> {
  return savedTotal(
    variantId,
    rpcData(await supabase.rpc('admin_set_variant_warehouse_stock', { p_variant_id: variantId, p_quantities: { ...quantities } })),
  );
}

export async function addVariantWarehouseStock(variantId: string, warehouseId: string, delta: number): Promise<VariantStockSaved> {
  return savedTotal(
    variantId,
    rpcData(await supabase.rpc('admin_add_variant_warehouse_stock', { p_variant_id: variantId, p_warehouse_id: warehouseId, p_delta: delta })),
  );
}

export async function transferVariantStock(variantId: string, from: string, to: string, quantity: number): Promise<VariantStockSaved> {
  return savedTotal(
    variantId,
    rpcData(await supabase.rpc('admin_transfer_variant_stock', { p_variant_id: variantId, p_from: from, p_to: to, p_quantity: quantity })),
  );
}
