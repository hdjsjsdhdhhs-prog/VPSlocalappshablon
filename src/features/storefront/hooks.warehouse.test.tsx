import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicWarehouse } from '@/domain/warehouses';
import { StorefrontWarehouseContext, type StorefrontWarehouse } from './warehouses/warehouse-context';

const api = vi.hoisted(() => ({ fetchProductsPage: vi.fn(), fetchProduct: vi.fn() }));
vi.mock('./api', async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), ...api }));

const { useProduct, useProducts } = await import('./hooks');

const wh = (n: number): PublicWarehouse => ({ id: `w${n}`, shopId: 'shop-1', name: `Склад ${n}`, address: null, description: null, sortOrder: n, isActive: true });
const at = (n: number): StorefrontWarehouse => ({ warehouseId: `w${n}`, warehouse: wh(n), warehouses: [wh(1), wh(2)], canSwitch: true, select: () => {} });
const params = { categoryId: null, search: '' };

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let setWarehouse: (n: number | null) => void = () => {};
  function Wrapper({ children }: { children: ReactNode }) {
    const [n, set] = useState<number | null>(1);
    setWarehouse = set;
    return (
      <QueryClientProvider client={qc}>
        {n === null ? children : <StorefrontWarehouseContext.Provider value={at(n)}>{children}</StorefrontWarehouseContext.Provider>}
      </QueryClientProvider>
    );
  }
  return { Wrapper, qc, setWarehouse: (n: number | null) => act(() => setWarehouse(n)) };
}

/** A page whose only item is named after the warehouse it was asked for; the answer of w2 is slow, so «the old catalog stays on screen» would show. */
function answerByWarehouse() {
  api.fetchProductsPage.mockImplementation(async (_shop: string, _p: unknown, _page: number, warehouseId: string | null) => {
    if (warehouseId === 'w2') await new Promise((r) => setTimeout(r, 30));
    return { items: [{ id: `p-${warehouseId}` }], nextPage: null };
  });
  api.fetchProduct.mockImplementation(async (_shop: string, id: string, warehouseId: string | null) => {
    if (warehouseId === 'w2') await new Promise((r) => setTimeout(r, 30));
    return { id, name: `at ${warehouseId}` };
  });
}

beforeEach(() => {
  api.fetchProductsPage.mockReset();
  api.fetchProduct.mockReset();
});

describe('useProducts', () => {
  it('outside a provider the warehouse is null: the call is the old one plus a null', async () => {
    answerByWarehouse();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useProducts('shop-1', params), { wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.fetchProductsPage).toHaveBeenCalledExactlyOnceWith('shop-1', params, 0, null);
    expect(qc.getQueryCache().getAll().map((q) => q.queryKey)).toEqual([['shop', 'shop-1', 'products', params]]);
  });

  it('asks for the warehouse of the context, and a change of warehouse is a new load: the old catalog is not shown meanwhile', async () => {
    answerByWarehouse();
    const { Wrapper, setWarehouse } = setup();
    const { result } = renderHook(() => useProducts('shop-1', params), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data?.pages[0]?.items[0]).toEqual({ id: 'p-w1' }));
    expect(api.fetchProductsPage).toHaveBeenLastCalledWith('shop-1', params, 0, 'w1');

    setWarehouse(2);
    await waitFor(() => expect(api.fetchProductsPage).toHaveBeenLastCalledWith('shop-1', params, 0, 'w2'));
    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.data?.pages[0]?.items[0]).toEqual({ id: 'p-w2' }));
  });

  it('going back to the first warehouse uses its own entry of the cache', async () => {
    answerByWarehouse();
    const { Wrapper, setWarehouse, qc } = setup();
    const { result } = renderHook(() => useProducts('shop-1', params), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    setWarehouse(2);
    await waitFor(() => expect(result.current.data?.pages[0]?.items[0]).toEqual({ id: 'p-w2' }));
    setWarehouse(1);
    await waitFor(() => expect(result.current.data?.pages[0]?.items[0]).toEqual({ id: 'p-w1' }));
    expect(qc.getQueryCache().getAll()).toHaveLength(2);
  });
});

describe('useProduct', () => {
  it('outside a provider: the old key, the warehouse is null', async () => {
    answerByWarehouse();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useProduct('shop-1', 'p-1'), { wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.fetchProduct).toHaveBeenCalledExactlyOnceWith('shop-1', 'p-1', null);
    expect(qc.getQueryCache().getAll().map((q) => q.queryKey)).toEqual([['shop', 'shop-1', 'product', 'p-1']]);
  });

  it('a change of warehouse loads the product again for the new one, without the old answer', async () => {
    answerByWarehouse();
    const { Wrapper, setWarehouse } = setup();
    const { result } = renderHook(() => useProduct('shop-1', 'p-1'), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data).toEqual({ id: 'p-1', name: 'at w1' }));
    setWarehouse(2);
    await waitFor(() => expect(api.fetchProduct).toHaveBeenLastCalledWith('shop-1', 'p-1', 'w2'));
    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.data).toEqual({ id: 'p-1', name: 'at w2' }));
  });

  it('the option switched off (no provider value) asks with null again', async () => {
    answerByWarehouse();
    const { Wrapper, setWarehouse } = setup();
    const { result } = renderHook(() => useProduct('shop-1', 'p-1'), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    setWarehouse(null);
    await waitFor(() => expect(api.fetchProduct).toHaveBeenLastCalledWith('shop-1', 'p-1', null));
  });
});
