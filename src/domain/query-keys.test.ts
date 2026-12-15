import { describe, expect, it } from 'vitest';
import { keyBelongsToShop, queryKeys } from './query-keys';

describe('query keys', () => {
  it('scopes every tenant key by shop id/slug', () => {
    const a = 'shop-a';
    const keys = [
      queryKeys.shop(a),
      queryKeys.categories(a),
      queryKeys.products(a, { categoryId: null, search: '' }),
      queryKeys.product(a, 'p1'),
      queryKeys.myOrders(a, 1),
      queryKeys.adminCategories(a),
      queryKeys.adminProducts(a),
      queryKeys.adminOrders(a, 'all'),
      queryKeys.adminHubCounts(a),
      queryKeys.adminRecentOrders(a),
      queryKeys.adminBot(a),
      queryKeys.adminNotifications(a),
      queryKeys.adminBroadcast(a),
      queryKeys.warehouses(a),
      queryKeys.adminWarehouses(a),
      queryKeys.adminWarehouseStock(a),
    ];
    for (const k of keys) {
      expect(keyBelongsToShop(k, a)).toBe(true);
      expect(keyBelongsToShop(k, 'shop-b')).toBe(false);
    }
  });

  it('produces different keys for different shops and filters', () => {
    expect(queryKeys.products('a', { categoryId: null, search: '' })).not.toEqual(queryKeys.products('b', { categoryId: null, search: '' }));
    expect(queryKeys.products('a', { categoryId: 'c', search: '' })).not.toEqual(queryKeys.products('a', { categoryId: null, search: '' }));
    expect(queryKeys.myOrders('a', 1)).not.toEqual(queryKeys.myOrders('a', 2));
  });

  it('the orders key: without a warehouse filter it is the old key, with one it has a fourth element; both stay under the orders prefix', () => {
    expect(queryKeys.adminOrders('a', 'all')).toEqual(['admin', 'shop', 'a', 'orders', 'all']);
    expect(queryKeys.adminOrders('a', 'all', undefined)).toEqual(['admin', 'shop', 'a', 'orders', 'all']);
    expect(queryKeys.adminOrders('a', 'all', 'w1')).toEqual(['admin', 'shop', 'a', 'orders', 'all', 'w1']);
    expect(queryKeys.adminOrders('a', 'all', 'none')).toEqual(['admin', 'shop', 'a', 'orders', 'all', 'none']);
    expect(queryKeys.adminOrders('a', 'all', 'w1')).not.toEqual(queryKeys.adminOrders('a', 'all', 'w2'));
    expect(queryKeys.adminOrders('a', 'all', 'w1')).not.toEqual(queryKeys.adminOrders('a', 'all'));
    for (const key of [queryKeys.adminOrders('a', 'new'), queryKeys.adminOrders('a', 'new', 'w1')]) {
      expect(key.slice(0, 4)).toEqual(['admin', 'shop', 'a', 'orders']);
      expect(keyBelongsToShop(key, 'a')).toBe(true);
      expect(keyBelongsToShop(key, 'b')).toBe(false);
    }
  });

  it('keeps the warehouse keys apart: per shop, and admin vs storefront vs stock', () => {
    expect(queryKeys.warehouses('a')).not.toEqual(queryKeys.warehouses('b'));
    expect(queryKeys.adminWarehouses('a')).not.toEqual(queryKeys.adminWarehouses('b'));
    expect(queryKeys.adminWarehouseStock('a')).not.toEqual(queryKeys.adminWarehouseStock('b'));
    expect(queryKeys.adminWarehouses('a')).not.toEqual(queryKeys.warehouses('a'));
    expect(queryKeys.adminWarehouses('a')).not.toEqual(queryKeys.adminWarehouseStock('a'));
    expect(queryKeys.warehouses('a')).toEqual(['shop', 'a', 'warehouses']);
    // Invalidating «everything of this shop in the admin» reaches both admin keys.
    for (const key of [queryKeys.adminWarehouses('a'), queryKeys.adminWarehouseStock('a')]) {
      expect(key.slice(0, 3)).toEqual(['admin', 'shop', 'a']);
    }
  });
});
