/**
 * The warehouse a cart was gathered at, kept BESIDE the cart (`tma-cart:v1:<shopId>` is untouched, so an older build still reads its
 * cart). The value is the warehouse id. It exists only with the option on and only for a non-empty cart (CartWarehouseSync keeps it so).
 * The Telegram WebView sometimes forbids the storage: every call is guarded, and a refusal is not an error.
 */
export const cartWarehouseStorageKey = (shopId: string): string => `tma-cart-warehouse:v1:${shopId}`;

/** The stored id, or null when nothing (usable) is stored or the storage is not available. */
export function readCartWarehouse(shopId: string): string | null {
  try {
    const value = window.localStorage.getItem(cartWarehouseStorageKey(shopId));
    return typeof value === 'string' && value !== '' ? value : null;
  } catch {
    return null;
  }
}

/** True when the value reached the storage. */
export function writeCartWarehouse(shopId: string, warehouseId: string): boolean {
  try {
    window.localStorage.setItem(cartWarehouseStorageKey(shopId), warehouseId);
    return true;
  } catch {
    return false;
  }
}

export function eraseCartWarehouse(shopId: string): void {
  try {
    window.localStorage.removeItem(cartWarehouseStorageKey(shopId));
  } catch {
    // nothing to erase where nothing can be stored
  }
}
