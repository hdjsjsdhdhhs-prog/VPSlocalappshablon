import { warehouseStorageKey } from '@/domain/warehouses';

/**
 * The buyer's chosen warehouse, kept in localStorage under `tma-warehouse:<slug>` (the value is the warehouse id).
 * The Telegram WebView sometimes forbids the storage (or throws on a full one): every call is guarded, and a refusal is
 * not an error — the choice then lives in the memory of the page and the buyer is asked again the next time.
 */

/** The stored id, or null when nothing is stored or the storage is not available. */
export function readStoredWarehouse(slug: string): string | null {
  try {
    return window.localStorage.getItem(warehouseStorageKey(slug));
  } catch {
    return null;
  }
}

/** True when the value reached the storage. */
export function writeStoredWarehouse(slug: string, warehouseId: string): boolean {
  try {
    window.localStorage.setItem(warehouseStorageKey(slug), warehouseId);
    return true;
  } catch {
    return false;
  }
}

export function eraseStoredWarehouse(slug: string): void {
  try {
    window.localStorage.removeItem(warehouseStorageKey(slug));
  } catch {
    // nothing to erase where nothing can be stored
  }
}
