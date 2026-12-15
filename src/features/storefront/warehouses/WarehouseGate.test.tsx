import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { queryKeys } from '@/domain/query-keys';
import type { PublicWarehouse } from '@/domain/warehouses';
import { WarehouseGate } from './WarehouseGate';
import { useStorefrontWarehouse } from './warehouse-context';

const api = vi.hoisted(() => ({ fetchPublicWarehouses: vi.fn() }));
vi.mock('./api', () => api);

const KEY = 'tma-warehouse:demo';
const wh = (id: string, name: string, sortOrder: number, isActive = true, extra: Partial<PublicWarehouse> = {}): PublicWarehouse => ({
  id,
  shopId: 'shop-1',
  name,
  address: null,
  description: null,
  sortOrder,
  isActive,
  ...extra,
});
const TWO = [wh('wa', 'Основной склад', 0, true, { address: 'ул. Ленина, 1' }), wh('wb', 'Склад на Заводской', 1)];

function Probe() {
  const w = useStorefrontWarehouse();
  const { pathname } = useLocation();
  return (
    <p data-testid="probe">
      {JSON.stringify({ id: w.warehouseId, name: w.warehouse?.name ?? null, can: w.canSwitch, n: w.warehouses.length })}|{pathname}
    </p>
  );
}

function renderGate({ multi = true, path = '/s/demo/cart', client }: { multi?: boolean; path?: string; client?: QueryClient } = {}) {
  const queryClient = client ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const shop = { id: 'shop-1', slug: 'demo', multiWarehouse: multi };
  const router = createMemoryRouter(
    [
      {
        path: '/s/:slug',
        element: (
          <WarehouseGate shop={shop}>
            <Outlet />
            <nav data-testid="bottom-nav" />
          </WarehouseGate>
        ),
        children: [{ path: '*', element: <Probe /> }],
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, queryClient };
}

/** The calls that concern the warehouse of the shop (the router keeps a key of its own in the storage as well). */
const ours = (spy: MockInstance<(key: string, ...rest: never[]) => unknown>) => spy.mock.calls.filter(([key]) => String(key).startsWith('tma-warehouse'));
const probe = () => JSON.parse(screen.getByTestId('probe').textContent!.split('|')[0]!) as { id: string | null; name: string | null; can: boolean; n: number };
const pathOf = () => screen.getByTestId('probe').textContent!.split('|')[1];

let getItem: MockInstance<Storage['getItem']>;
let setItem: MockInstance<Storage['setItem']>;
let removeItem: MockInstance<Storage['removeItem']>;

beforeEach(() => {
  localStorage.clear();
  api.fetchPublicWarehouses.mockReset().mockResolvedValue(TWO);
  getItem = vi.spyOn(Storage.prototype, 'getItem');
  setItem = vi.spyOn(Storage.prototype, 'setItem');
  removeItem = vi.spyOn(Storage.prototype, 'removeItem');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('WarehouseGate with the option off', () => {
  it('shows the page at once and touches neither the network nor the storage', () => {
    renderGate({ multi: false });
    expect(screen.getByTestId('probe')).toBeInTheDocument();
    expect(screen.getByTestId('bottom-nav')).toBeInTheDocument();
    expect(api.fetchPublicWarehouses).not.toHaveBeenCalled();
    expect(ours(getItem)).toEqual([]);
    expect(ours(setItem)).toEqual([]);
    expect(ours(removeItem)).toEqual([]);
    expect(probe()).toEqual({ id: null, name: null, can: false, n: 0 });
  });

  it('a value left in the storage is not read, validated or erased', () => {
    localStorage.setItem(KEY, 'gone');
    getItem.mockClear();
    setItem.mockClear();
    renderGate({ multi: false });
    expect(ours(getItem)).toEqual([]);
    expect(ours(removeItem)).toEqual([]);
    expect(localStorage.getItem(KEY)).toBe('gone');
  });
});

describe('WarehouseGate with the option on', () => {
  it('while the warehouses load: a skeleton «Загрузка складов», no page and no bottom nav', async () => {
    api.fetchPublicWarehouses.mockReturnValue(new Promise(() => {}));
    renderGate();
    expect(await screen.findByRole('status', { name: 'Загрузка складов' })).toBeInTheDocument();
    expect(screen.queryByTestId('probe')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bottom-nav')).not.toBeInTheDocument();
  });

  it('a failed load with no data: «Не удалось загрузить склады» and «Повторить», which asks again; no page meanwhile', async () => {
    api.fetchPublicWarehouses.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(TWO);
    const user = userEvent.setup();
    renderGate();
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Не удалось загрузить склады')).toBeInTheDocument();
    expect(within(alert).getByRole('button', { name: /Повторить/ }).className).toContain('h-11');
    expect(screen.queryByTestId('probe')).not.toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: /Повторить/ }));
    expect(await screen.findByTestId('warehouse-choice')).toBeInTheDocument();
    expect(api.fetchPublicWarehouses).toHaveBeenCalledTimes(2);
  });

  it('a failed refresh while an older list is at hand changes nothing: the shop works on it', async () => {
    localStorage.setItem(KEY, 'wb');
    const { queryClient } = renderGate();
    expect(await screen.findByTestId('probe')).toBeInTheDocument();
    api.fetchPublicWarehouses.mockRejectedValue(new Error('offline'));
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: queryKeys.warehouses('shop-1') });
    });
    expect(screen.getByTestId('probe')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(probe().id).toBe('wb');
  });

  it.each([
    ['no warehouses at all', []],
    ['only disabled warehouses', [wh('wa', 'Основной склад', 0, false), wh('wb', 'Склад', 1, false)]],
  ])('%s: the page as it is without the option, no choice, no switcher', async (_label, list) => {
    api.fetchPublicWarehouses.mockResolvedValue(list);
    renderGate();
    expect(await screen.findByTestId('probe')).toBeInTheDocument();
    expect(screen.queryByTestId('warehouse-choice')).not.toBeInTheDocument();
    expect(probe()).toEqual({ id: null, name: null, can: false, n: 0 });
  });

  it('one active warehouse (a disabled one beside it does not count): no choice, no switching, its id is in the context', async () => {
    api.fetchPublicWarehouses.mockResolvedValue([wh('wa', 'Основной склад', 0), wh('wb', 'Склад', 1, false)]);
    renderGate();
    expect(await screen.findByTestId('probe')).toBeInTheDocument();
    expect(screen.queryByTestId('warehouse-choice')).not.toBeInTheDocument();
    expect(probe()).toEqual({ id: 'wa', name: 'Основной склад', can: false, n: 1 });
    expect(setItem).not.toHaveBeenCalledWith(KEY, expect.anything());
  });

  it('two active warehouses and no choice: the choice screen INSTEAD of the page (a cart link included), no bottom nav', async () => {
    renderGate({ path: '/s/demo/cart' });
    expect(await screen.findByTestId('warehouse-choice')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Выберите склад' })).toBeInTheDocument();
    expect(screen.queryByTestId('probe')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bottom-nav')).not.toBeInTheDocument();
  });

  it('«Продолжить» saves the choice and shows the SAME page at the SAME address, now with the bottom nav', async () => {
    const user = userEvent.setup();
    const { router } = renderGate({ path: '/s/demo/product/p1' });
    await screen.findByTestId('warehouse-choice');
    await user.click(screen.getByRole('radio', { name: /Склад на Заводской/ }));
    await user.click(screen.getByRole('button', { name: 'Продолжить' }));
    expect(await screen.findByTestId('probe')).toBeInTheDocument();
    expect(localStorage.getItem(KEY)).toBe('wb');
    expect(pathOf()).toBe('/s/demo/product/p1');
    expect(router.state.location.pathname).toBe('/s/demo/product/p1');
    expect(probe()).toEqual({ id: 'wb', name: 'Склад на Заводской', can: true, n: 2 });
    expect(screen.getByTestId('bottom-nav')).toBeInTheDocument();
    expect(screen.queryByTestId('warehouse-choice')).not.toBeInTheDocument();
  });

  it('the first warehouse is chosen in advance: «Продолжить» at once saves it', async () => {
    const user = userEvent.setup();
    renderGate();
    await screen.findByTestId('warehouse-choice');
    await user.click(screen.getByRole('button', { name: 'Продолжить' }));
    await screen.findByTestId('probe');
    expect(localStorage.getItem(KEY)).toBe('wa');
  });

  it('a valid stored choice: the page at once, with that warehouse and the right to switch', async () => {
    localStorage.setItem(KEY, 'wb');
    renderGate();
    expect(await screen.findByTestId('probe')).toBeInTheDocument();
    expect(screen.queryByTestId('warehouse-choice')).not.toBeInTheDocument();
    expect(probe()).toEqual({ id: 'wb', name: 'Склад на Заводской', can: true, n: 2 });
    expect(ours(removeItem)).toEqual([]);
  });

  it.each([
    ['a warehouse that is gone', 'ghost'],
    ['garbage', '{"x":1}'],
    ['a disabled warehouse', 'wc'],
  ])('%s in the storage: the key is erased and the choice is asked for again', async (_label, stored) => {
    api.fetchPublicWarehouses.mockResolvedValue([...TWO, wh('wc', 'Склад в центре', 2, false)]);
    localStorage.setItem(KEY, stored);
    renderGate();
    expect(await screen.findByTestId('warehouse-choice')).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
    expect(removeItem).toHaveBeenCalledWith(KEY);
    expect(screen.queryByTestId('probe')).not.toBeInTheDocument();
  });

  it('an invalid value is erased with one active warehouse as well (it stays the only one)', async () => {
    api.fetchPublicWarehouses.mockResolvedValue([wh('wa', 'Основной склад', 0)]);
    localStorage.setItem(KEY, 'ghost');
    renderGate();
    expect(await screen.findByTestId('probe')).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
    expect(probe().id).toBe('wa');
  });

  it('a stored value survives while the list has not arrived or failed (a hiccup must not cost the choice)', async () => {
    localStorage.setItem(KEY, 'wb');
    api.fetchPublicWarehouses.mockRejectedValue(new Error('offline'));
    renderGate();
    await screen.findByRole('alert');
    expect(localStorage.getItem(KEY)).toBe('wb');
    expect(ours(removeItem)).toEqual([]);
  });

  it('a storage that refuses (read, write): no error, the choice lives in the page, the page works', async () => {
    getItem.mockImplementation(() => {
      throw new Error('denied');
    });
    setItem.mockImplementation(() => {
      throw new Error('denied');
    });
    removeItem.mockImplementation(() => {
      throw new Error('denied');
    });
    const user = userEvent.setup();
    renderGate();
    await screen.findByTestId('warehouse-choice');
    await user.click(screen.getByRole('radio', { name: /Склад на Заводской/ }));
    await user.click(screen.getByRole('button', { name: 'Продолжить' }));
    expect(await screen.findByTestId('probe')).toBeInTheDocument();
    expect(probe().id).toBe('wb');
  });

  it('select() takes only an id of an active warehouse', async () => {
    function Chooser() {
      const w = useStorefrontWarehouse();
      return (
        <>
          <button onClick={() => w.select('ghost')}>ghost</button>
          <button onClick={() => w.select('wa')}>wa</button>
        </>
      );
    }
    localStorage.setItem(KEY, 'wb');
    const router = createMemoryRouter(
      [{ path: '*', element: <WarehouseGate shop={{ id: 'shop-1', slug: 'demo', multiWarehouse: true }}><Chooser /><Probe /></WarehouseGate> }],
      { initialEntries: ['/s/demo'] },
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    await screen.findByTestId('probe');
    await user.click(screen.getByRole('button', { name: 'ghost' }));
    expect(probe().id).toBe('wb');
    expect(localStorage.getItem(KEY)).toBe('wb');
    await user.click(screen.getByRole('button', { name: 'wa' }));
    expect(probe().id).toBe('wa');
    expect(localStorage.getItem(KEY)).toBe('wa');
  });

  it('asks for the active warehouses of this shop once (the list is cached)', async () => {
    renderGate();
    await screen.findByTestId('warehouse-choice');
    expect(api.fetchPublicWarehouses).toHaveBeenCalledTimes(1);
    expect(api.fetchPublicWarehouses).toHaveBeenCalledWith('shop-1');
  });
});
