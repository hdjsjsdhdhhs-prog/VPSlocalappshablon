import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicWarehouse } from '@/domain/warehouses';
import { cartStore } from '@/features/cart/cart-store';
import { cartWarehouseStorageKey, readCartWarehouse, writeCartWarehouse } from '@/features/cart/cart-warehouse';
import { WarehouseGate } from './WarehouseGate';

const api = vi.hoisted(() => ({ fetchPublicWarehouses: vi.fn(), fetchWarehouseStatuses: vi.fn() }));
vi.mock('./api', () => api);

const wh = (id: string, name: string, sortOrder: number): PublicWarehouse => ({ id, shopId: 'shop-1', name, address: null, description: null, sortOrder, isActive: true });
const TWO = [wh('wa', 'Основной склад', 0), wh('wb', 'Склад на Заводской', 1)];

function renderGate(multi: boolean) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <WarehouseGate shop={{ id: 'shop-1', slug: 'demo', multiWarehouse: multi }}>
          <p data-testid="page" />
        </WarehouseGate>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  cartStore._resetCache();
  api.fetchPublicWarehouses.mockReset().mockResolvedValue(TWO);
  api.fetchWarehouseStatuses.mockReset().mockResolvedValue({ v1: 'in_stock' });
  cartStore.add('shop-1', { variantId: 'v1', productId: 'p1', name: 'Товар', variantLabel: '', unitPriceMinor: 100, imagePath: null, maxQuantity: 9 }, 1);
});
afterEach(() => vi.restoreAllMocks());

describe('WarehouseGate and the cart of the shop', () => {
  it('a shop WITHOUT the option has no synchronisation at all: nothing read or written about the cart warehouse, no request', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');
    writeCartWarehouse('shop-1', 'wz');
    getItem.mockClear();
    setItem.mockClear();
    renderGate(false);
    expect(screen.getByTestId('page')).toBeInTheDocument();
    expect(getItem.mock.calls.filter(([k]) => String(k).startsWith('tma-cart-warehouse'))).toEqual([]);
    expect(setItem.mock.calls.filter(([k]) => String(k).startsWith('tma-cart-warehouse'))).toEqual([]);
    expect(removeItem.mock.calls.filter(([k]) => String(k).startsWith('tma-cart-warehouse'))).toEqual([]);
    expect(api.fetchWarehouseStatuses).not.toHaveBeenCalled();
    expect(localStorage.getItem(cartWarehouseStorageKey('shop-1'))).toBe('wz');
  });

  it('a shop with the option: the cart gathered before gets bound to the warehouse of the buyer (one warehouse, no request)', async () => {
    api.fetchPublicWarehouses.mockResolvedValue([TWO[0]!]);
    renderGate(true);
    await screen.findByTestId('page');
    await waitFor(() => expect(readCartWarehouse('shop-1')).toBe('wa'));
    expect(api.fetchWarehouseStatuses).not.toHaveBeenCalled();
  });

  it('a shop with the option and a cart bound to ANOTHER warehouse: the cart is checked against the chosen one', async () => {
    localStorage.setItem('tma-warehouse:demo', 'wb');
    writeCartWarehouse('shop-1', 'wa');
    renderGate(true);
    await screen.findByTestId('page');
    await waitFor(() => expect(readCartWarehouse('shop-1')).toBe('wb'));
    expect(api.fetchWarehouseStatuses).toHaveBeenCalledExactlyOnceWith('wb', ['v1']);
  });

  it('while the choice screen stands instead of the page, nothing is synchronised', async () => {
    renderGate(true);
    await screen.findByTestId('warehouse-choice');
    expect(api.fetchWarehouseStatuses).not.toHaveBeenCalled();
    expect(readCartWarehouse('shop-1')).toBeNull();
  });
});
