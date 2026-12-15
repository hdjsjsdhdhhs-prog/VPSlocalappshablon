import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ErrorState } from '@/components/state-views';
import { queryKeys } from '@/domain/query-keys';
import { activeWarehouses, resolveWarehouseChoice, shouldClearStoredChoice } from '@/domain/warehouses';
import { CartWarehouseSync } from '@/features/cart/CartWarehouseSync';
import type { Shop } from '../api';
import { fetchPublicWarehouses } from './api';
import { FullScreen } from './FullScreen';
import { eraseStoredWarehouse, readStoredWarehouse, writeStoredWarehouse } from './stored-warehouse';
import { StorefrontWarehouseContext, WAREHOUSE_OFF, type StorefrontWarehouse } from './warehouse-context';
import { WarehouseChoiceScreen, WarehouseChoiceSkeleton } from './WarehouseChoiceScreen';

type GateShop = Pick<Shop, 'id' | 'slug' | 'multiWarehouse'>;

function ActiveGate({ shop, children }: { shop: GateShop; children: ReactNode }) {
  const query = useQuery({ queryKey: queryKeys.warehouses(shop.id), queryFn: () => fetchPublicWarehouses(shop.id), staleTime: 60_000 });
  // Read once per shop (the layout gives every shop a fresh subtree). When the storage refuses, the choice lives in this state only.
  const [stored, setStored] = useState<string | null>(() => readStoredWarehouse(shop.slug));
  const data = query.data;
  const active = useMemo(() => activeWarehouses(data ?? []), [data]);
  const choice = useMemo(() => resolveWarehouseChoice({ enabled: true, warehouses: data ?? [], stored }), [data, stored]);

  // A stored value that is no longer an active warehouse (deleted, disabled, garbage) is erased from the storage, and the buyer is
  // asked again (the choice above already says `choose` for such a value, so the page does not wait for the erasing).
  const clear = shouldClearStoredChoice({ enabled: true, warehouses: data ?? [], stored });
  useEffect(() => {
    if (clear) eraseStoredWarehouse(shop.slug);
  }, [clear, shop.slug]);

  const select = useCallback(
    (id: string) => {
      if (!active.some((w) => w.id === id)) return;
      writeStoredWarehouse(shop.slug, id);
      setStored(id);
    },
    [active, shop.slug],
  );

  const value = useMemo<StorefrontWarehouse>(() => {
    if (choice.kind === 'off' || choice.kind === 'choose') return WAREHOUSE_OFF;
    const warehouse = active.find((w) => w.id === choice.warehouseId) ?? null;
    return { warehouseId: choice.warehouseId, warehouse, warehouses: active, canSwitch: choice.kind === 'chosen', select };
  }, [choice, active, select]);

  // Without a list there is nothing to decide on yet. A failed refresh does not matter while an older list is at hand.
  if (!data) {
    if (query.isError) {
      return (
        <FullScreen className="justify-center">
          <ErrorState title="Не удалось загрузить склады" onRetry={() => void query.refetch()} retryClassName="h-11" />
        </FullScreen>
      );
    }
    return <WarehouseChoiceSkeleton />;
  }
  if (choice.kind === 'choose') return <WarehouseChoiceScreen warehouses={active} onContinue={select} />;
  return (
    <StorefrontWarehouseContext.Provider value={value}>
      <CartWarehouseSync shopId={shop.id} />
      {children}
    </StorefrontWarehouseContext.Provider>
  );
}

/**
 * Stands in front of every page of the storefront (the bottom nav included), because a link to a product or to the cart must
 * know the warehouse as well as the home page does. A shop without the option is passed through untouched: no request for the
 * warehouses and no read of the storage (the hooks of the active gate are not even created).
 */
export function WarehouseGate({ shop, children }: { shop: GateShop; children: ReactNode }) {
  if (!shop.multiWarehouse) return <>{children}</>;
  return <ActiveGate shop={shop}>{children}</ActiveGate>;
}
