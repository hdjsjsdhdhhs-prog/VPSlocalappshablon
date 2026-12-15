import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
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

const PATH = '/admin/shops/demo/orders';
const original = Element.prototype.scrollIntoView;
const scrollIntoView = vi.fn();

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
});

interface Contacts {
  phone?: string | null;
  username?: string | null;
  name?: string | null;
}
const order = (number: number, status: string, contacts: Contacts = {}): AdminOrder =>
  ({
    id: `o${number}`,
    order_number: number,
    status,
    is_test: false,
    currency: 'RUB',
    total_minor: 100_00,
    created_at: '2026-12-01T10:00:00Z',
    customer_snapshot: { first_name: contacts.name === undefined ? 'Анна' : contacts.name, username: contacts.username ?? null },
    contact_name: null,
    contact_phone: contacts.phone ?? null,
    fulfillment_method: 'pickup',
    delivery_address: null,
    comment: null,
    warehouse_id: null,
    warehouse_snapshot: null,
    order_items: [],
  }) as unknown as AdminOrder;

const wh = (id: string, name: string): Warehouse => ({ id, shopId: 'shop-a', name, address: null, description: null, sortOrder: 0, isActive: true });

function renderOrders(url = PATH, multi = false) {
  const router = createMemoryRouter([{ path: PATH, element: <OrdersPage /> }], { initialEntries: [url] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminShopContext.Provider value={{ id: 'shop-a', slug: 'demo', currency: 'RUB', multi_warehouse: multi } as unknown as AdminShop}>
        <RouterProvider router={router} />
      </AdminShopContext.Provider>
    </QueryClientProvider>,
  );
  return router;
}

const card = (n: number) => screen.getAllByTestId('admin-order').find((li) => li.textContent?.includes(`№${n}`))!;
const labels = (el: HTMLElement) => within(el).getAllByRole('button').map((b) => b.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = scrollIntoView;
  api.fetchAdminOrders.mockReset().mockResolvedValue([]);
  api.setOrderStatus.mockReset().mockResolvedValue(undefined);
  whApi.fetchWarehouses.mockReset().mockResolvedValue([wh('wa', 'Основной склад')]);
});

afterEach(() => {
  Element.prototype.scrollIntoView = original;
});

describe('OrdersPage on a phone: the plates of the status', () => {
  it('every plate is 44 px high below 1024 (and keeps its text, role and order)', async () => {
    api.fetchAdminOrders.mockResolvedValue([order(1, 'new')]);
    renderOrders();
    await screen.findAllByTestId('admin-order');
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['В работе', 'Новые', 'Подтверждённые', 'Готовы', 'Завершённые', 'Отменённые', 'Все']);
    for (const tab of tabs) {
      expect(tab.className).toContain('max-lg:h-11');
      expect(tab.className).toContain('max-lg:px-4');
    }
    expect(screen.getAllByRole('tab', { selected: true })).toHaveLength(1);
  });

  it('the chosen plate is scrolled into view when the screen opens by a link', async () => {
    renderOrders(`${PATH}?status=cancelled`);
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole('tab', { name: 'Отменённые' }));
    expect(scrollIntoView).toHaveBeenLastCalledWith({ inline: 'nearest', block: 'nearest' });
  });

  it('and again after a change of the status: the new chosen plate', async () => {
    const user = userEvent.setup();
    renderOrders();
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole('tab', { name: 'В работе' }));
    await user.click(screen.getByRole('tab', { name: 'Все' }));
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(2));
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole('tab', { name: 'Все' }));
  });

  it('a browser without the method does not break the screen', async () => {
    Element.prototype.scrollIntoView = undefined as unknown as typeof Element.prototype.scrollIntoView;
    renderOrders(`${PATH}?status=all`);
    expect(await screen.findByRole('tab', { name: 'Все', selected: true })).toBeInTheDocument();
  });
});

describe('OrdersPage on a phone: contacts', () => {
  it('a phone and a @username are links with the old href, target and rel; below 1024 buttons of 44 px with an icon that is hidden from readers', async () => {
    api.fetchAdminOrders.mockResolvedValue([order(1, 'new', { phone: '+7 900 123-45-67', username: 'anna_demo' })]);
    renderOrders();
    await screen.findAllByTestId('admin-order');
    const phone = within(card(1)).getByRole('link', { name: '+7 900 123-45-67' });
    expect(phone).toHaveAttribute('href', 'tel:+7 900 123-45-67');
    expect(phone).not.toHaveAttribute('target');
    const telegram = within(card(1)).getByRole('link', { name: '@anna_demo' });
    expect(telegram).toHaveAttribute('href', 'https://t.me/anna_demo');
    expect(telegram).toHaveAttribute('target', '_blank');
    expect(telegram).toHaveAttribute('rel', 'noreferrer');
    for (const link of [phone, telegram]) {
      expect(link.className).toContain('max-lg:h-11');
      expect(link.className).toContain('max-lg:inline-flex');
      expect(link.className).toContain('underline');
      expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      expect(link).toHaveAttribute('title', link.textContent);
    }
  });

  it('the name comes first and the text of the line is the old one: «name · phone · @username»', async () => {
    api.fetchAdminOrders.mockResolvedValue([order(1, 'new', { phone: '+7 900 123-45-67', username: 'anna_demo' })]);
    renderOrders();
    await screen.findAllByTestId('admin-order');
    const line = within(card(1)).getByTestId('admin-order-contact');
    expect(line.firstElementChild).toHaveTextContent('Анна');
    expect(line.textContent).toBe('Анна · +7 900 123-45-67 · @anna_demo');
  });

  it('only a @username, or only a phone: one link and one separator, nothing empty', async () => {
    api.fetchAdminOrders.mockResolvedValue([order(1, 'new', { username: 'anna_demo' }), order(2, 'new', { phone: '+7 911 000-11-22' })]);
    renderOrders();
    await screen.findAllByTestId('admin-order');
    expect(within(card(1)).getAllByRole('link')).toHaveLength(1);
    expect(within(card(1)).getByTestId('admin-order-contact').textContent).toBe('Анна · @anna_demo');
    expect(within(card(2)).getAllByRole('link')).toHaveLength(1);
    expect(within(card(2)).getByTestId('admin-order-contact').textContent).toBe('Анна · +7 911 000-11-22');
  });

  it('a buyer with no contacts and no name is just «Покупатель»: no links, no separator, no extra element', async () => {
    api.fetchAdminOrders.mockResolvedValue([order(1, 'new', { name: null })]);
    renderOrders();
    await screen.findAllByTestId('admin-order');
    const line = within(card(1)).getByTestId('admin-order-contact');
    expect(line.textContent).toBe('Покупатель');
    expect(line.children).toHaveLength(1);
    expect(within(card(1)).queryAllByRole('link')).toHaveLength(0);
  });

  it('a long @username keeps its full text in the title (the label is cut with «…» below 1024)', async () => {
    const long = 'very_long_telegram_username_0032';
    api.fetchAdminOrders.mockResolvedValue([order(1, 'new', { username: long })]);
    renderOrders();
    await screen.findAllByTestId('admin-order');
    const link = within(card(1)).getByRole('link', { name: `@${long}` });
    expect(link).toHaveAttribute('title', `@${long}`);
    expect(link.querySelector('span')?.className).toContain('max-lg:truncate');
    expect(link.className).toContain('max-lg:max-w-full');
  });
});

describe('OrdersPage on a phone: the actions of a card', () => {
  it('every action is 44 px high below 1024; the order and the kinds are the old ones (the main one first, «Отменить» quiet)', async () => {
    api.fetchAdminOrders.mockResolvedValue([order(1, 'new'), order(2, 'confirmed'), order(3, 'ready')]);
    renderOrders();
    await screen.findAllByTestId('admin-order');
    expect(labels(card(1))).toEqual(['Подтвердить', 'Отменить']);
    expect(labels(card(2))).toEqual(['Готов к выдаче', 'Отменить']);
    expect(labels(card(3))).toEqual(['Завершить', 'Отменить']);
    for (const n of [1, 2, 3]) {
      const [main, cancel] = within(card(n)).getAllByRole('button');
      expect(main).toHaveAttribute('data-variant', 'default');
      expect(cancel).toHaveAttribute('data-variant', 'outline');
      expect(main!.className).toContain('max-lg:h-11');
      expect(cancel!.className).toContain('max-lg:h-11');
    }
  });

  it('on a phone the actions share the row equally on the whole width (a grid of equal columns), «Итого» is its own line', async () => {
    api.fetchAdminOrders.mockResolvedValue([order(1, 'new')]);
    renderOrders();
    await screen.findAllByTestId('admin-order');
    const row = within(card(1)).getByTestId('admin-order-actions');
    for (const part of ['max-sm:grid', 'max-sm:w-full', 'max-sm:auto-cols-fr', 'max-sm:grid-flow-col', 'max-sm:gap-3']) expect(row.className).toContain(part);
    expect(within(card(1)).getByTestId('admin-order-total').className).toContain('max-sm:basis-full');
  });

  it('a closed order has no row of actions at all (not an empty one)', async () => {
    api.fetchAdminOrders.mockResolvedValue([order(1, 'completed'), order(2, 'cancelled')]);
    renderOrders(`${PATH}?status=all`);
    await screen.findAllByTestId('admin-order');
    for (const n of [1, 2]) {
      expect(within(card(n)).queryByTestId('admin-order-actions')).not.toBeInTheDocument();
      expect(within(card(n)).queryAllByRole('button')).toHaveLength(0);
      expect(within(card(n)).getByTestId('admin-order-total')).toBeInTheDocument();
    }
  });

  it('the date goes under the title on a phone and to the right from 640', async () => {
    api.fetchAdminOrders.mockResolvedValue([order(1, 'new')]);
    renderOrders();
    await screen.findAllByTestId('admin-order');
    const date = within(card(1)).getByTestId('admin-order-date');
    expect(date.className).toContain('max-sm:basis-full');
    expect(date.className).toContain('sm:ml-auto');
  });
});

describe('OrdersPage on a phone: loading and an empty list', () => {
  it('while the orders load: a status area «Загрузка заказов» with three cards, not the old spinner', async () => {
    api.fetchAdminOrders.mockReturnValue(new Promise(() => {}));
    renderOrders();
    const loading = await screen.findByRole('status', { name: 'Загрузка заказов' });
    expect(loading.children).toHaveLength(3);
    expect(screen.queryByText('Загрузка…')).not.toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(7);
  });

  it.each([['active'], ['new']])('an empty «%s» says where new orders will appear', async (status) => {
    renderOrders(`${PATH}?status=${status}`);
    expect(await screen.findByText('Заказов нет')).toBeInTheDocument();
    expect(screen.getByText('Новые заказы появятся здесь.')).toBeInTheDocument();
  });

  it.each([['confirmed'], ['ready'], ['completed'], ['cancelled'], ['all']])('an empty «%s» is just «Заказов нет»', async (status) => {
    renderOrders(`${PATH}?status=${status}`);
    expect(await screen.findByText('Заказов нет')).toBeInTheDocument();
    expect(screen.queryByText('Новые заказы появятся здесь.')).not.toBeInTheDocument();
  });

  it('with a warehouse chosen the empty list has no hint, only the button that drops the warehouse', async () => {
    renderOrders(`${PATH}?status=new&warehouse=wa`, true);
    expect(await screen.findByRole('button', { name: 'Показать все склады' })).toBeInTheDocument();
    expect(screen.getByText('Заказов нет')).toBeInTheDocument();
    expect(screen.queryByText('Новые заказы появятся здесь.')).not.toBeInTheDocument();
  });

  it('a failed list is still the old error with «Повторить»', async () => {
    api.fetchAdminOrders.mockRejectedValue(new Error('boom'));
    renderOrders();
    expect(await screen.findByText('Не удалось загрузить данные')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });
});
