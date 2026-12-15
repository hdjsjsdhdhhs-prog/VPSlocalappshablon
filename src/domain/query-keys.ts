/**
 * TanStack Query keys. Every tenant-scoped key starts with the shop scope so data of one shop is
 * never reused for another one.
 */
export const queryKeys = {
  shop: (slug: string) => ['shop', slug] as const,
  categories: (shopId: string) => ['shop', shopId, 'categories'] as const,
  // `warehouseId` (the warehouse the buyer shops at) is an extra last element only when it is set: without it the key is the
  // old one, and a catalog of one warehouse is never shown for another.
  products: (shopId: string, params: { categoryId: string | null; search: string }, warehouseId?: string | null) =>
    (warehouseId ? ['shop', shopId, 'products', params, warehouseId] : ['shop', shopId, 'products', params]) as readonly unknown[],
  product: (shopId: string, productId: string, warehouseId?: string | null) =>
    (warehouseId ? ['shop', shopId, 'product', productId, warehouseId] : ['shop', shopId, 'product', productId]) as readonly unknown[],
  myOrders: (shopId: string, telegramUserId: number | null) =>
    ['shop', shopId, 'my-orders', telegramUserId] as const,
  // The active warehouses a buyer chooses from (storefront).
  warehouses: (shopId: string) => ['shop', shopId, 'warehouses'] as const,

  adminSession: () => ['admin', 'session'] as const,
  adminShops: (userId: string) => ['admin', userId, 'shops'] as const,
  adminIsPlatformAdmin: (userId: string) => ['admin', userId, 'is-platform-admin'] as const,
  adminAssurance: (accessToken: string) => ['admin', 'assurance', accessToken] as const,
  adminMfaFactors: (userId: string) => ['admin', userId, 'mfa-factors'] as const,
  platformDemoDelete: (shopId: string) => ['admin', 'platform', 'demo-delete', shopId] as const,
  platformShops: (userId: string) => ['admin', userId, 'platform-shops'] as const,
  adminNotifications: (shopId: string) => ['admin', 'shop', shopId, 'notifications'] as const,
  adminBot: (shopId: string) => ['admin', 'shop', shopId, 'bot'] as const,
  adminBroadcast: (shopId: string) => ['admin', 'shop', shopId, 'broadcast'] as const,
  platformShopDelete: (shopId: string) => ['admin', 'platform', 'shop-delete', shopId] as const,
  adminShop: (slug: string) => ['admin', 'shop-by-slug', slug] as const,
  adminCategories: (shopId: string) => ['admin', 'shop', shopId, 'categories'] as const,
  adminProducts: (shopId: string) => ['admin', 'shop', shopId, 'products'] as const,
  adminProduct: (shopId: string, productId: string) => ['admin', 'shop', shopId, 'product', productId] as const,
  // `warehouse` (the filter «Склад», an id or 'none') is a fourth element only when a filter is set: without it the key is the old one,
  // and the invalidations by the prefix ['admin','shop',id,'orders'] reach both.
  adminOrders: (shopId: string, status: string, warehouse?: string) =>
    (warehouse === undefined ? ['admin', 'shop', shopId, 'orders', status] : ['admin', 'shop', shopId, 'orders', status, warehouse]) as readonly string[],
  // The hub: counts and the newest orders; under the shop prefix, so every invalidation of the shop refreshes them.
  adminHubCounts: (shopId: string) => ['admin', 'shop', shopId, 'hub-counts'] as const,
  adminRecentOrders: (shopId: string) => ['admin', 'shop', shopId, 'recent-orders'] as const,
  // The counter next to «Заказы» in the shell: under the shop prefix, so every invalidation of the shop refreshes it.
  adminNewOrdersCount: (shopId: string) => ['admin', 'shop', shopId, 'new-orders-count'] as const,
  // Warehouses of the shop (all, disabled ones too) and the exact stock by variant and warehouse: under the shop prefix.
  adminWarehouses: (shopId: string) => ['admin', 'shop', shopId, 'warehouses'] as const,
  adminWarehouseStock: (shopId: string) => ['admin', 'shop', shopId, 'warehouse-stock'] as const,
} as const;

/** True when the key belongs to the given shop scope (used to verify isolation in tests). */
export function keyBelongsToShop(key: readonly unknown[], shopIdOrSlug: string): boolean {
  return (key[0] === 'shop' || (key[0] === 'admin' && key[1] === 'shop')) &&
    (key[1] === shopIdOrSlug || key[2] === shopIdOrSlug);
}
