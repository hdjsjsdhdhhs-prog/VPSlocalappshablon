import { createContext, useContext } from 'react';
import type { PublicWarehouse } from '@/domain/warehouses';

/**
 * What the storefront knows about the buyer's warehouse. The same hook serves the home page now and the catalog, the cart and
 * the checkout later, so the shape stays as it is.
 */
export interface StorefrontWarehouse {
  /** The warehouse the buyer shops at: the chosen one, or the only active one. null — the option is off, or there is no active warehouse. */
  warehouseId: string | null;
  warehouse: PublicWarehouse | null;
  /** The active warehouses, in the order of the server. */
  warehouses: PublicWarehouse[];
  /** Two or more active warehouses: the buyer may change the choice. */
  canSwitch: boolean;
  /** Takes an id of an active warehouse (anything else is ignored), remembers it and applies it at once. */
  select: (id: string) => void;
}

/** Outside a provider (or with the option off) everything is as it was before warehouses: no warehouse, nothing to switch. */
export const WAREHOUSE_OFF: StorefrontWarehouse = {
  warehouseId: null,
  warehouse: null,
  warehouses: [],
  canSwitch: false,
  select: () => {},
};

export const StorefrontWarehouseContext = createContext<StorefrontWarehouse>(WAREHOUSE_OFF);

export function useStorefrontWarehouse(): StorefrontWarehouse {
  return useContext(StorefrontWarehouseContext);
}
