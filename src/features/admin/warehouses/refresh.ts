import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/domain/query-keys';

/**
 * Re-read what a warehouse action changed.
 * - `list`: the warehouses and the stock lying at each (a new name, a new order);
 * - `all`: the whole admin scope of the shop and the storefront as well — the total of every variant changes when a warehouse is
 *   switched on or off, deleted, or the option itself is switched (products, the hub, the stock chips).
 * Only the queries that are on screen are fetched again; the rest are just marked stale.
 */
export async function refreshWarehouses(qc: QueryClient, shopId: string, scope: 'list' | 'all'): Promise<void> {
  if (scope === 'all') {
    await qc.invalidateQueries({ queryKey: ['admin', 'shop', shopId] });
    void qc.invalidateQueries({ queryKey: ['shop', shopId] });
    return;
  }
  await Promise.all([
    qc.invalidateQueries({ queryKey: queryKeys.adminWarehouses(shopId) }),
    qc.invalidateQueries({ queryKey: queryKeys.adminWarehouseStock(shopId) }),
  ]);
}
