import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Warehouse } from '@/domain/warehouses';
import { AdminShopContext } from '../admin-context';
import type * as Api from '../api';
import type { AdminOrder, AdminShop } from '../api';
import type * as WarehousesApi from '../warehouses-api';
import { OrdersPage } from './OrdersPage';

const api = vi.hoisted(() => ({ fetchAdminOrders: vi.fn(), setOrderStatus: vi.fn() }));
const whApi = vi.hoisted(() => ({ fetchWarehouses: vi.fn() }));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));
vi.mock('../warehouses-api', async (importOriginal) => ({ ...(await importOriginal<typeof WarehousesApi>()), ...whApi }));

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

const PATH = '/admin/shops/demo/orders';
const shopOf = (multi: boolean | null) => ({ id: 'shop-a', slug: 'demo', currency: 'RUB', ...(multi === null ? {} : { multi_warehouse: multi }) }) as unknown as AdminShop;

interface Placed {
  id: string;
  name: string;
  address?: string | null;
}
const order = (number: number, status: string, warehouse: Placed | null): AdminOrder =>
  ({
    id: `o${number}`,
    order_number: number,
    status,
    is_test: false,
    currency: 'RUB',
    total_minor: 100_00,
    created_at: '2026-12-01T10:00:00Z',
    customer_snapshot: { first_name: 'Анна', username: null },
    contact_name: null,
    contact_phone: null,
    fulfillment_method: 'pickup',
    delivery_address: null,
    comment: null,
    warehouse_id: warehouse?.id ?? null,
    warehouse_snapshot: warehouse ? { id: warehouse.id, name: warehouse.name, address: warehouse.address ?? null } : null,
    order_items: [],
  }) as unknown as AdminOrder;

// «Север» was named «Старый север» when order 3 was placed: the card must keep what the snapshot says.
const ORDERS = [
  order(1, 'new', { id: 'wa', name: 'Основной склад', address: 'ул. Ленина, 1' }),
  order(2, 'new', null),
  order(3, 'confirmed', { id: 'wb', name: 'Старый север', address: 'ул. Северная, 9' }),
  order(4, 'cancelled', { id: 'wa', name: 'Основной склад', address: null }),
];
const wh = (id: string, name: string, sortOrder: number, isActive = true): Warehouse => ({ id, shopId: 'shop-a', name, address: null, description: null, sortOrder, isActive });
// The server order puts the disabled «Резерв» in the middle: the list must move it to the end.
const WAREHOUSES = [wh('wa', 'Основной склад', 0), wh('wc', 'Резерв', 1, false), wh('wb', 'Север', 2)];

/** What the server does with the conditions: status (the plates), the warehouse (an id, or `none`). */
function serve(shopId: string, status: string, warehouse?: string): AdminOrder[] {
  void shopId;
  return ORDERS.filter((o) => (status === 'all' ? true : status === 'active' ? ['new', 'confirmed', 'ready'].includes(o.status) : o.status === status)).filter((o) =>
    warehouse === undefined ? true : warehouse === 'none' ? o.warehouse_id === null : o.warehouse_id === warehouse,
  );
}

function renderOrders(url = PATH, multi: boolean | null = true) {
  const router = createMemoryRouter([{ path: PATH, element: <OrdersPage /> }], { initialEntries: [url] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminShopContext.Provider value={shopOf(multi)}>
        <RouterProvider router={router} />
      </AdminShopContext.Provider>
    </QueryClientProvider>,
  );
  return router;
}

const search = (router: ReturnType<typeof renderOrders>) => router.state.location.search;
const numbers = () => screen.queryAllByTestId('admin-order').map((li) => /№(\d+)/.exec(li.textContent ?? '')?.[1]);
const card = (n: number) => screen.getAllByTestId('admin-order').find((li) => li.textContent?.includes(`№${n}`))!;
const lastArgs = () => api.fetchAdminOrders.mock.lastCall as unknown[];
async function pick(user: ReturnType<typeof userEvent.setup>, option: string) {
  await user.click(screen.getByRole('combobox', { name: 'Склад' }));
  await user.click(await screen.findByRole('option', { name: option }));
}
const ready = async (url = PATH) => {
  const router = renderOrders(url);
  await screen.findByRole('combobox', { name: 'Склад' });
  await screen.findAllByTestId('admin-order');
  return router;
};

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchAdminOrders.mockReset().mockImplementation(async (...args: [string, string, string?]) => serve(...args));
  api.setOrderStatus.mockReset().mockResolvedValue(undefined);
  whApi.fetchWarehouses.mockReset().mockResolvedValue(WAREHOUSES);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('OrdersPage with the option off', () => {
  it('asks for no warehouses, has no «Склад» field, and the request is the old one: shop and status, no third argument', async () => {
    renderOrders(PATH, false);
    await screen.findAllByTestId('admin-order');
    expect(whApi.fetchWarehouses).not.toHaveBeenCalled();
    expect(screen.queryByRole('combobox', { name: 'Склад' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('orders-warehouse-field')).not.toBeInTheDocument();
    expect(lastArgs().slice(0, 2)).toEqual(['shop-a', 'active']);
    expect(lastArgs()[2]).toBeUndefined();
  });

  it('the same with no flag at all', async () => {
    renderOrders(PATH, null);
    await screen.findAllByTestId('admin-order');
    expect(whApi.fetchWarehouses).not.toHaveBeenCalled();
    expect(screen.queryByTestId('orders-warehouse-field')).not.toBeInTheDocument();
  });

  it('an order without a warehouse has no «Склад:» line; a closed order that had one still shows it (from its snapshot)', async () => {
    renderOrders(`${PATH}?status=all`, false);
    await screen.findAllByTestId('admin-order');
    expect(within(card(2)).queryByTestId('admin-order-warehouse')).not.toBeInTheDocument();
    expect(within(card(4)).getByTestId('admin-order-warehouse')).toHaveTextContent('Склад: Основной склад');
  });

  it('a `warehouse` in the address means nothing: it is not sent, and the next change of the status drops it', async () => {
    const user = userEvent.setup();
    const router = renderOrders(`${PATH}?warehouse=wb`, false);
    await screen.findAllByTestId('admin-order');
    expect(lastArgs()[2]).toBeUndefined();
    expect(numbers()).toEqual(['1', '2', '3']);
    await user.click(screen.getByRole('tab', { name: 'Новые' }));
    expect(search(router)).toBe('?status=new');
    expect(lastArgs()[2]).toBeUndefined();
  });

  it('the plates are the ones it always had, in the same order', async () => {
    renderOrders(PATH, false);
    await screen.findAllByTestId('admin-order');
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['В работе', 'Новые', 'Подтверждённые', 'Готовы', 'Завершённые', 'Отменённые', 'Все']);
  });

  it('the cancel window says the old text for an order without a warehouse', async () => {
    const user = userEvent.setup();
    renderOrders(PATH, false);
    await screen.findAllByTestId('admin-order');
    await user.click(within(card(2)).getByRole('button', { name: 'Отменить' }));
    expect(await screen.findByText('Товары вернутся на склад. Действие нельзя отменить.')).toBeInTheDocument();
  });
});

describe('OrdersPage, the filter «Склад»', () => {
  it('a labelled field under the plates: «Все склады» by default, nothing sent to the server about the warehouse', async () => {
    await ready();
    const field = screen.getByRole('combobox', { name: 'Склад' });
    expect(field).toHaveTextContent('Все склады');
    expect(whApi.fetchWarehouses).toHaveBeenCalledTimes(1);
    expect(lastArgs()[2]).toBeUndefined();
    const tabs = screen.getByRole('tablist');
    expect(tabs.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(numbers()).toEqual(['1', '2', '3']);
  });

  it('the options: «Все склады», the active warehouses in order, the disabled one with «· отключён», «Без склада» last', async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(screen.getByRole('combobox', { name: 'Склад' }));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Все склады', 'Основной склад', 'Север', 'Резерв · отключён', 'Без склада']);
  });

  it('choosing a warehouse writes the address and asks the server for that warehouse only', async () => {
    const user = userEvent.setup();
    const router = await ready();
    await pick(user, 'Север');
    expect(search(router)).toBe('?warehouse=wb');
    await waitFor(() => expect(lastArgs()).toEqual(['shop-a', 'active', 'wb']));
    await waitFor(() => expect(numbers()).toEqual(['3']));
    expect(screen.getByRole('combobox', { name: 'Склад' })).toHaveTextContent('Север');
  });

  it('«Без склада» asks for the orders placed without a warehouse; «Все склады» takes the parameter away', async () => {
    const user = userEvent.setup();
    const router = await ready();
    await pick(user, 'Без склада');
    expect(search(router)).toBe('?warehouse=none');
    await waitFor(() => expect(lastArgs()).toEqual(['shop-a', 'active', 'none']));
    await waitFor(() => expect(numbers()).toEqual(['2']));
    expect(within(card(2)).queryByTestId('admin-order-warehouse')).not.toBeInTheDocument();
    await pick(user, 'Все склады');
    expect(search(router)).toBe('');
    await waitFor(() => expect(lastArgs()[2]).toBeUndefined());
  });

  it('an unknown id in the address is «Все склады»: nothing is sent', async () => {
    renderOrders(`${PATH}?warehouse=gone`);
    await screen.findByRole('combobox', { name: 'Склад' });
    await screen.findAllByTestId('admin-order');
    expect(screen.getByRole('combobox', { name: 'Склад' })).toHaveTextContent('Все склады');
    expect(lastArgs()[2]).toBeUndefined();
  });

  it('a disabled warehouse can be chosen and is named with «· отключён» in the field', async () => {
    renderOrders(`${PATH}?warehouse=wc`);
    expect(await screen.findByRole('combobox', { name: 'Склад' })).toHaveTextContent('Резерв · отключён');
  });

  it('a change of the status keeps the warehouse (and the other way round)', async () => {
    const user = userEvent.setup();
    const router = await ready(`${PATH}?warehouse=wa`);
    expect(lastArgs()).toEqual(['shop-a', 'active', 'wa']);
    await user.click(screen.getByRole('tab', { name: 'Новые' }));
    expect(search(router)).toBe('?warehouse=wa&status=new');
    await waitFor(() => expect(lastArgs()).toEqual(['shop-a', 'new', 'wa']));
    await user.click(screen.getByRole('tab', { name: 'Все' }));
    expect(new URLSearchParams(search(router)).get('warehouse')).toBe('wa');
    expect(new URLSearchParams(search(router)).get('status')).toBe('all');
  });

  it('while the warehouses load the parameter is not lost on a change of the status and is not sent; the field is a skeleton', async () => {
    whApi.fetchWarehouses.mockReset().mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    const router = renderOrders(`${PATH}?warehouse=wb`);
    await screen.findAllByTestId('admin-order');
    expect(screen.getByTestId('orders-warehouse-loading')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Склад' })).not.toBeInTheDocument();
    expect(lastArgs()[2]).toBeUndefined();
    await user.click(screen.getByRole('tab', { name: 'Новые' }));
    expect(new URLSearchParams(search(router)).get('warehouse')).toBe('wb');
    expect(lastArgs()[2]).toBeUndefined();
  });

  it('when the warehouses fail: «Склады не загрузились.» and «Повторить»; the orders are all shown, the parameter is kept; retry brings the field', async () => {
    whApi.fetchWarehouses.mockReset().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(WAREHOUSES);
    const user = userEvent.setup();
    const router = renderOrders(`${PATH}?warehouse=wb`);
    const error = await screen.findByTestId('orders-warehouse-error');
    expect(within(error).getByText('Склады не загрузились.')).toBeInTheDocument();
    await screen.findAllByTestId('admin-order');
    expect(lastArgs()[2]).toBeUndefined();
    expect(numbers()).toEqual(['1', '2', '3']);
    expect(search(router)).toBe('?warehouse=wb');
    await user.click(within(error).getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByRole('combobox', { name: 'Склад' })).toHaveTextContent('Север');
    await waitFor(() => expect(lastArgs()[2]).toBe('wb'));
  });
});

describe('OrdersPage, the warehouse of an order', () => {
  it('the card says «Склад:» and the name from the SNAPSHOT (the warehouse was renamed since), the address under it with its full text in the title', async () => {
    await ready();
    const line = within(card(3)).getByTestId('admin-order-warehouse');
    expect(line).toHaveTextContent('Склад: Старый север');
    expect(within(line).queryByText('Север')).not.toBeInTheDocument();
    const address = within(card(3)).getByTestId('admin-order-warehouse-address');
    expect(address).toHaveTextContent('ул. Северная, 9');
    expect(address).toHaveAttribute('title', 'ул. Северная, 9');
    expect(line.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('an order without an address has just the name; an order without a warehouse has no line at all', async () => {
    await ready(`${PATH}?status=all`);
    expect(within(card(4)).getByTestId('admin-order-warehouse')).toHaveTextContent('Склад: Основной склад');
    expect(within(card(4)).queryByTestId('admin-order-warehouse-address')).not.toBeInTheDocument();
    expect(within(card(2)).queryByTestId('admin-order-warehouse')).not.toBeInTheDocument();
  });

  it('the cancel window names the warehouse of the order (from the snapshot); an order without one gets the old text', async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(within(card(3)).getByRole('button', { name: 'Отменить' }));
    expect(await screen.findByText('Товары вернутся на склад «Старый север». Действие нельзя отменить.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Назад' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(within(card(2)).getByRole('button', { name: 'Отменить' }));
    expect(await screen.findByText('Товары вернутся на склад. Действие нельзя отменить.')).toBeInTheDocument();
  });

  it('cancelling still changes the status of that order', async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(within(card(3)).getByRole('button', { name: 'Отменить' }));
    await user.click(await screen.findByRole('button', { name: 'Отменить заказ' }));
    await waitFor(() => expect(api.setOrderStatus).toHaveBeenCalledWith('o3', 'cancelled'));
  });
});

describe('OrdersPage, an empty result', () => {
  it('with a warehouse chosen: «Заказов нет» and «Показать все склады», which drops only the warehouse', async () => {
    const user = userEvent.setup();
    const router = renderOrders(`${PATH}?status=cancelled&warehouse=wb`);
    await screen.findByText('Заказов нет');
    expect(search(router)).toBe('?status=cancelled&warehouse=wb');
    await user.click(screen.getByRole('button', { name: 'Показать все склады' }));
    expect(search(router)).toBe('?status=cancelled');
    await waitFor(() => expect(lastArgs()).toEqual(['shop-a', 'cancelled', undefined]));
    expect(await screen.findAllByTestId('admin-order')).toHaveLength(1);
  });

  it('«Без склада» with nothing in it has the button too', async () => {
    renderOrders(`${PATH}?status=cancelled&warehouse=none`);
    await screen.findByText('Заказов нет');
    expect(screen.getByRole('button', { name: 'Показать все склады' })).toBeInTheDocument();
  });

  it('without a warehouse filter the empty state is the old one: no button', async () => {
    api.fetchAdminOrders.mockReset().mockResolvedValue([]);
    renderOrders(PATH);
    await screen.findByText('Заказов нет');
    expect(screen.queryByRole('button', { name: 'Показать все склады' })).not.toBeInTheDocument();
  });

  it('with the option off there is no button either', async () => {
    api.fetchAdminOrders.mockReset().mockResolvedValue([]);
    renderOrders(`${PATH}?warehouse=wb`, false);
    await screen.findByText('Заказов нет');
    expect(screen.queryByRole('button', { name: 'Показать все склады' })).not.toBeInTheDocument();
  });
});

describe('OrdersPage, the refresh every 30 seconds', () => {
  it('asks again with the same status and warehouse', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderOrders(`${PATH}?warehouse=wb`);
    await screen.findByRole('combobox', { name: 'Склад' });
    await waitFor(() => expect(lastArgs()).toEqual(['shop-a', 'active', 'wb']));
    const before = api.fetchAdminOrders.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_500);
    });
    expect(api.fetchAdminOrders.mock.calls.length).toBeGreaterThan(before);
    expect(lastArgs()).toEqual(['shop-a', 'active', 'wb']);
  });
});
