import { isStockStatus, type StockStatus } from '@/domain/stock';
import { parseWarehouseRows, WAREHOUSE_COLUMNS, type PublicWarehouse } from '@/domain/warehouses';
import { supabase } from '@/lib/supabase';

/**
 * The warehouses a buyer may choose from: the ACTIVE warehouses of the shop. Only the public columns are asked for (the grant
 * has no timestamps). The policy already hides a shop whose option is off, and the filter on `is_active` keeps a signed-in
 * member of the shop (who also reads the disabled ones) from seeing them as a buyer.
 */
export async function fetchPublicWarehouses(shopId: string): Promise<PublicWarehouse[]> {
  const res = await supabase
    .from('shop_warehouses')
    .select(WAREHOUSE_COLUMNS)
    .eq('shop_id', shopId)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true });
  if (res.error) throw new Error(res.error.message);
  return parseWarehouseRows(res.data);
}

/**
 * The stock STATUS of the given variants at one warehouse (the cart is fitted to it when the buyer moves to another warehouse). Only
 * the two columns the grant gives a buyer are asked for — never a quantity. The table is sparse: a variant with no row is NOT in the
 * answer (the caller reads that as «нет в наличии»), and so are the variants of an unpublished product, an inactive variant, a disabled
 * warehouse and a warehouse of another shop (the policy hides those rows). A value that is not one of the three statuses is dropped
 * as well. No ids: no request.
 */
export async function fetchWarehouseStatuses(warehouseId: string, variantIds: readonly string[]): Promise<Record<string, StockStatus>> {
  if (variantIds.length === 0) return {};
  const res = await supabase
    .from('variant_warehouse_stock')
    .select('variant_id, stock_status')
    .eq('warehouse_id', warehouseId)
    .in('variant_id', [...variantIds]);
  if (res.error) throw new Error(res.error.message);
  const statuses: Record<string, StockStatus> = {};
  for (const row of res.data ?? []) {
    if (typeof row.variant_id === 'string' && isStockStatus(row.stock_status)) statuses[row.variant_id] = row.stock_status;
  }
  return statuses;
}
