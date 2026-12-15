import { useEffect, useRef } from 'react';
import { fetchWarehouseStatuses } from '@/features/storefront/warehouses/api';
import { useStorefrontWarehouse } from '@/features/storefront/warehouses/warehouse-context';
import { dismissCartNotice, setCartFitting, setCartNotice } from './cart-notice';
import { cartStore } from './cart-store';
import { eraseCartWarehouse, readCartWarehouse, writeCartWarehouse } from './cart-warehouse';
import { describeFit, describeFitFailure } from './warehouse-fit';
import { useCart } from './useCart';

/**
 * The one rule that keeps a cart and its warehouse together. Mounted inside the warehouse provider of a shop WITH the option (never
 * for a shop without it), draws nothing, and on every change of the warehouse or of the cart does exactly this:
 *  - no warehouse (option off, none active): nothing — the binding stays as it was;
 *  - the cart is empty: the binding is erased;
 *  - the binding is this warehouse: nothing;
 *  - no binding: this warehouse is written, without a request (the cart was gathered here, or before the option was turned on; the
 *    server checks at the checkout);
 *  - the binding is ANOTHER warehouse: the cart is fitted to this one (the stock statuses of its variants are read; what is not there
 *    goes, what is scarce is cut to LOW_STOCK_MAX), the binding is moved, the buyer gets a notice.
 * The answer of a request for a warehouse the buyer has already left is dropped, and a request for the very warehouse that is
 * already being asked about is not started twice (React StrictMode runs the effect twice).
 */
export function CartWarehouseSync({ shopId }: { shopId: string }) {
  const { warehouseId, warehouse } = useStorefrontWarehouse();
  const { lines } = useCart(shopId);
  const warehouseName = warehouse?.name ?? '';
  // The request in flight: the warehouse it is for and a number, so that only the newest one may apply its answer.
  const inflight = useRef<{ warehouseId: string; run: number } | null>(null);
  const runs = useRef(0);

  useEffect(() => {
    // The buyer has moved on (to a third warehouse, or back): the answer of the earlier request is no longer wanted.
    if (inflight.current && inflight.current.warehouseId !== warehouseId) {
      inflight.current = null;
      setCartFitting(shopId, false);
    }
    if (!warehouseId) return;
    if (lines.length === 0) {
      eraseCartWarehouse(shopId);
      return;
    }
    const bound = readCartWarehouse(shopId);
    if (bound === warehouseId) return;
    if (bound === null) {
      writeCartWarehouse(shopId, warehouseId);
      return;
    }
    if (inflight.current?.warehouseId === warehouseId) return;

    const run = ++runs.current;
    inflight.current = { warehouseId, run };
    const variantIds = lines.map((l) => l.variantId);
    setCartFitting(shopId, true);

    const isCurrent = () => inflight.current?.run === run;
    fetchWarehouseStatuses(warehouseId, variantIds).then(
      (statuses) => {
        if (!isCurrent()) return;
        const report = cartStore.fitToWarehouse(shopId, statuses, variantIds);
        const empty = cartStore.getLines(shopId).length === 0;
        if (empty) eraseCartWarehouse(shopId);
        else writeCartWarehouse(shopId, warehouseId);
        const notice = describeFit(report, warehouseName, empty);
        if (notice) setCartNotice(shopId, notice);
        else dismissCartNotice(shopId);
        inflight.current = null;
        setCartFitting(shopId, false);
      },
      () => {
        if (!isCurrent()) return;
        // The cart is left as it is; the binding moves anyway (otherwise the next change would ask again), the server checks at the checkout.
        writeCartWarehouse(shopId, warehouseId);
        setCartNotice(shopId, describeFitFailure(warehouseName));
        inflight.current = null;
        setCartFitting(shopId, false);
      },
    );
  }, [warehouseId, warehouseName, lines, shopId]);

  return null;
}
