import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { queryKeys } from '@/domain/query-keys';
import type { Warehouse } from '@/domain/warehouses';
import { orderForStock, stockByVariant } from '../../stock-grid';
import { fetchWarehouses, fetchWarehouseStock } from '../../warehouses-api';

const STALE_MS = 30_000;

/** What the editor knows about warehouses and stock. `off`: the shop has one stock number per variant and asks nothing. */
export type WarehouseStockState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | {
      status: 'ready';
      /** Active warehouses first, disabled ones last. */
      warehouses: Warehouse[];
      /** Saved quantities: variant → warehouse → number (a missing key is 0). */
      byVariant: ReadonlyMap<string, Readonly<Record<string, number>>>;
    };

/**
 * One pair of requests for the whole editor (not one per variant), only while `enabled`. The keys are the ones of the
 * «Несколько складов» card and the hub, so the cache is shared. Data that is already there stays on screen when a re-read fails.
 */
export function useWarehouseStock(shopId: string, enabled: boolean): WarehouseStockState {
  const warehouses = useQuery({
    queryKey: queryKeys.adminWarehouses(shopId),
    queryFn: () => fetchWarehouses(shopId),
    enabled,
    staleTime: STALE_MS,
  });
  const stock = useQuery({
    queryKey: queryKeys.adminWarehouseStock(shopId),
    queryFn: () => fetchWarehouseStock(shopId),
    enabled,
    staleTime: STALE_MS,
  });
  const warehouseData = warehouses.data;
  const stockData = stock.data;
  const ordered = useMemo(() => (warehouseData ? orderForStock(warehouseData) : null), [warehouseData]);
  const byVariant = useMemo(() => (stockData ? stockByVariant(stockData) : null), [stockData]);

  if (!enabled) return { status: 'off' };
  if (ordered && byVariant) return { status: 'ready', warehouses: ordered, byVariant };
  if (warehouses.isError || stock.isError) {
    return {
      status: 'error',
      retry: () => {
        if (warehouses.isError) void warehouses.refetch();
        if (stock.isError) void stock.refetch();
      },
    };
  }
  return { status: 'loading' };
}
