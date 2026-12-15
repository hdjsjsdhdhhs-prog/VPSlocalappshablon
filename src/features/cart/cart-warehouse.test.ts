import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cartStorageKey } from './cart-store';
import { cartWarehouseStorageKey, eraseCartWarehouse, readCartWarehouse, writeCartWarehouse } from './cart-warehouse';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('cart-warehouse', () => {
  it('its own key, beside the cart key (which stays what it was)', () => {
    expect(cartWarehouseStorageKey('shop-1')).toBe('tma-cart-warehouse:v1:shop-1');
    expect(cartWarehouseStorageKey('shop-1')).not.toBe(cartStorageKey('shop-1'));
    expect(cartStorageKey('shop-1')).toBe('tma-cart:v1:shop-1');
  });

  it('writes, reads and erases the id per shop', () => {
    expect(readCartWarehouse('s1')).toBeNull();
    expect(writeCartWarehouse('s1', 'w1')).toBe(true);
    expect(writeCartWarehouse('s2', 'w9')).toBe(true);
    expect(readCartWarehouse('s1')).toBe('w1');
    expect(readCartWarehouse('s2')).toBe('w9');
    eraseCartWarehouse('s1');
    expect(readCartWarehouse('s1')).toBeNull();
    expect(readCartWarehouse('s2')).toBe('w9');
  });

  it('an empty string in the storage is nothing', () => {
    localStorage.setItem(cartWarehouseStorageKey('s1'), '');
    expect(readCartWarehouse('s1')).toBeNull();
  });

  it('a storage that refuses does not break anything: read → null, write → false, erase → nothing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(readCartWarehouse('s1')).toBeNull();
    expect(writeCartWarehouse('s1', 'w1')).toBe(false);
    expect(() => eraseCartWarehouse('s1')).not.toThrow();
  });
});
