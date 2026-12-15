import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE } from '@/domain/appearance';
import { queryKeys } from '@/domain/query-keys';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import type { PublicWarehouse } from '@/domain/warehouses';
import { _resetCartNotices, setCartFitting, setCartNotice, useCartNotice } from '@/features/cart/cart-notice';
import { cartStore } from '@/features/cart/cart-store';
import type { TelegramEnv } from '@/features/telegram/telegram';
import type { Shop } from '../api';
import { ShopContext } from '../shop-context';
import { StorefrontWarehouseContext, WAREHOUSE_OFF, type StorefrontWarehouse } from '../warehouses/warehouse-context';
import { CartPage } from './CartPage';

const tg: TelegramEnv = { inTelegram: true, rawInitData: 'init-data', startParam: null, platform: null };
vi.mock('@/features/telegram/telegram', () => ({ getTelegramEnv: () => tg, openTelegramUrl: () => false }));
vi.mock('@/lib/supabase', () => ({
  supabase: {},
  publicImageUrl: (path: string | null | undefined) => (path ? `https://cdn.test/${path}` : null),
  functionsUrl: (name: string) => `https://fn.test/${name}`,
}));
vi.mock('@/lib/env', () => ({ env: { supabaseAnonKey: 'anon-test-key' } }));

const SHOP_ID = 'shop-1';
const shop: Shop = {
  id: SHOP_ID,
  slug: 'demo',
  name: 'Демо',
  description: '',
  logoPath: null,
  coverPath: null,
  theme: DARK_PREMIUM_THEME,
  currency: 'RUB',
  mode: 'live',
  isDemo: false,
  ageRestriction: 0,
  fulfillment: { delivery: true, pickup: true, pickupInstructions: '' },
  info: { address: '', hours: '', delivery: '', payment: '', phone: '', telegram: '', telegramChannelUrl: '', telegramChannelLabel: '' },
  settings: { showFeatured: true, showInfo: false, showCategories: false },
  appearance: DEFAULT_APPEARANCE,
  telegram: { botUsername: null, miniAppShortName: null },
  multiWarehouse: false,
};

const wh = (n: number, address: string | null = null): PublicWarehouse => ({ id: `w${n}`, shopId: SHOP_ID, name: `Склад ${n}`, address, description: null, sortOrder: n, isActive: true });
const TWO = [wh(1), wh(2, 'ул. Заводская, 5')];
const ctx = (n: number, over: Partial<StorefrontWarehouse> = {}): StorefrontWarehouse => ({
  warehouseId: TWO[n - 1]!.id,
  warehouse: TWO[n - 1]!,
  warehouses: TWO,
  canSwitch: true,
  select: () => {},
  ...over,
});

const addLine = (id: string, quantity: number, price = 10_000) =>
  cartStore.add(SHOP_ID, { variantId: id, productId: `p-${id}`, name: `Товар ${id}`, variantLabel: '', unitPriceMinor: price, imagePath: null, maxQuantity: 99 }, quantity);

const fetchMock = vi.fn();
let client: QueryClient;

function page(warehouse?: StorefrontWarehouse, ui: ReactNode = <CartPage />) {
  const inner = <MemoryRouter>{ui}</MemoryRouter>;
  return (
    <QueryClientProvider client={client}>
      <ShopContext.Provider value={shop}>{warehouse ? <StorefrontWarehouseContext.Provider value={warehouse}>{inner}</StorefrontWarehouseContext.Provider> : inner}</ShopContext.Provider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  cartStore._resetCache();
  _resetCartNotices();
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ replayed: false, order: placedOrder() }) });
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(crypto, 'randomUUID').mockReturnValue('00000000-0000-4000-8000-000000000001');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const placedOrder = (extra: Record<string, unknown> = {}) => ({
  id: 'o1',
  shop_id: SHOP_ID,
  order_number: 17,
  status: 'new',
  currency: 'RUB',
  total_minor: 20_000,
  contact_name: null,
  contact_phone: null,
  comment: null,
  fulfillment_method: 'pickup',
  delivery_address: null,
  is_test: false,
  created_at: '2026-12-10T10:00:00Z',
  items: [],
  ...extra,
});

async function order(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTestId('fulfillment-pickup'));
  await user.click(screen.getByTestId('checkout-submit'));
}
const sentBody = () => (fetchMock.mock.calls[0]![1] as { body: string }).body;

describe('CartPage: the checkout at a warehouse', () => {
  it('the request carries the warehouse id (last in the body)', async () => {
    addLine('v1', 2);
    const user = userEvent.setup();
    render(page(ctx(2)));
    await order(user);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(sentBody()) as Record<string, unknown>;
    expect(body.warehouseId).toBe('w2');
    expect(Object.keys(body).at(-1)).toBe('warehouseId');
  });

  it('WITHOUT a warehouse (no provider / option off) the body is, byte for byte, the one of before warehouses', async () => {
    addLine('v1', 2);
    addLine('v2', 1);
    const user = userEvent.setup();
    render(page());
    await order(user);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(sentBody()).toBe(
      '{"shopSlug":"demo","currency":"RUB","idempotencyKey":"00000000-0000-4000-8000-000000000001","expectedTotalMinor":30000,"items":[{"variantId":"v1","quantity":2},{"variantId":"v2","quantity":1}],"fulfillment":{"method":"pickup"},"comment":""}',
    );
    expect(sentBody()).not.toContain('warehouseId');
  });

  it('the option off (WAREHOUSE_OFF) is the same as no provider: the same body and the same markup', async () => {
    addLine('v1', 1);
    const bare = render(page());
    const bareHtml = bare.container.innerHTML;
    bare.unmount();
    const off = render(page(WAREHOUSE_OFF));
    expect(off.container.innerHTML).toBe(bareHtml);
    expect(screen.queryByTestId('warehouse-switcher')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cart-warehouse')).not.toBeInTheDocument();
    expect(screen.queryByTestId('cart-notice')).not.toBeInTheDocument();
  });

  it('nothing is stored for a shop without a warehouse: no cart-warehouse key, no warehouse key', async () => {
    addLine('v1', 1);
    render(page());
    expect(Object.keys(localStorage).filter((k) => k.includes('warehouse'))).toEqual([]);
  });

  it('the button is disabled while the cart is being fitted (its label is the same) and enabled again after', async () => {
    addLine('v1', 1);
    render(page(ctx(2)));
    const submit = screen.getByTestId('checkout-submit');
    expect(submit).toBeEnabled();
    const label = submit.textContent;
    act(() => setCartFitting(SHOP_ID, true));
    expect(screen.getByTestId('checkout-submit')).toBeDisabled();
    expect(screen.getByTestId('checkout-submit').textContent).toBe(label);
    act(() => setCartFitting(SHOP_ID, false));
    expect(screen.getByTestId('checkout-submit')).toBeEnabled();
  });
});

describe('CartPage: the warehouse row', () => {
  it('two or more warehouses: the same switcher button as on the home page, above the lines', () => {
    addLine('v1', 1);
    render(page(ctx(2)));
    const button = screen.getByTestId('warehouse-switcher');
    expect(button).toHaveAccessibleName('Склад: Склад 2. Сменить');
    const list = screen.getByRole('list', { name: 'Товары в корзине' });
    expect(button.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId('cart-warehouse')).not.toBeInTheDocument();
  });

  it('one warehouse: a static line «Склад: <название>», not interactive, one line with truncate', () => {
    addLine('v1', 1);
    render(page(ctx(1, { canSwitch: false, warehouses: [TWO[0]!] })));
    const row = screen.getByTestId('cart-warehouse');
    expect(row).toHaveTextContent('Склад: Склад 1');
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
    expect(row.querySelector('.truncate')).not.toBeNull();
    expect(screen.queryByTestId('warehouse-switcher')).not.toBeInTheDocument();
  });

  it('the switcher of the cart works like the one of the home page: with lines in the cart the window «Сменить склад?» opens', async () => {
    addLine('v1', 1);
    const select = vi.fn();
    const user = userEvent.setup();
    render(page(ctx(2, { select })));
    await user.click(screen.getByTestId('warehouse-switcher'));
    await user.click(await screen.findByRole('radio', { name: /Склад 1/ }));
    expect(await screen.findByRole('dialog', { name: 'Сменить склад?' })).toBeInTheDocument();
    expect(select).not.toHaveBeenCalled();
  });
});

describe('CartPage: the notice about the fitting', () => {
  it('a status notice with «Понятно» (44 px), which removes it', async () => {
    addLine('v1', 1);
    const user = userEvent.setup();
    render(page(ctx(2)));
    expect(screen.queryByTestId('cart-notice')).not.toBeInTheDocument();
    act(() => setCartNotice(SHOP_ID, 'На складе «Склад 2» нет части товаров: убрано позиций — 1. Проверьте корзину.'));
    const notice = screen.getByTestId('cart-notice');
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveTextContent('На складе «Склад 2» нет части товаров: убрано позиций — 1. Проверьте корзину.');
    const ok = within(notice).getByRole('button', { name: 'Понятно' });
    expect(ok.className).toContain('h-11');
    await user.click(ok);
    expect(screen.queryByTestId('cart-notice')).not.toBeInTheDocument();
  });

  it('the notice is shown on an EMPTY cart too (the fitting may have removed everything)', () => {
    render(page(ctx(2)));
    act(() => setCartNotice(SHOP_ID, 'На складе «Склад 2» нет этих товаров — корзина пуста.'));
    expect(screen.getByTestId('cart-notice')).toHaveTextContent('нет этих товаров — корзина пуста');
    expect(screen.getByText('Корзина пуста')).toBeInTheDocument();
  });

  it('«Очистить» removes the cart and the notice', async () => {
    addLine('v1', 1);
    const user = userEvent.setup();
    render(page(ctx(2)));
    act(() => setCartNotice(SHOP_ID, 'что-то'));
    await user.click(screen.getByRole('button', { name: /Очистить/ }));
    expect(screen.queryByTestId('cart-notice')).not.toBeInTheDocument();
    expect(cartStore.getLines(SHOP_ID)).toEqual([]);
  });

  it('a successful order removes the notice', async () => {
    addLine('v1', 1);
    const user = userEvent.setup();
    render(page(ctx(2)));
    act(() => setCartNotice(SHOP_ID, 'что-то'));
    await order(user);
    await screen.findByText('Заказ №17 отправлен');
    // The screen after the order shows no notice; the point is that it is gone from the store, not just hidden.
    expect(renderHook(() => useCartNotice(SHOP_ID)).result.current).toBeNull();
  });
});

describe('CartPage: a refusal because of the warehouse', () => {
  const refuse = (code: string) => fetchMock.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: { code, details: null } }) });

  it('warehouse_unavailable: the text, a new idempotency key, both caches reloaded', async () => {
    addLine('v1', 1);
    refuse('warehouse_unavailable');
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const user = userEvent.setup();
    render(page(ctx(2)));
    await order(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Склад больше недоступен. Выберите другой.');
    expect(sessionStorage.getItem(`tma-checkout-key:${SHOP_ID}`)).toBeNull();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.warehouses(SHOP_ID) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.shop('demo') });
  });

  it('warehouse_required: «Выберите склад.» and the same reload', async () => {
    addLine('v1', 1);
    refuse('warehouse_required');
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const user = userEvent.setup();
    render(page(ctx(2)));
    await order(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Выберите склад.');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.warehouses(SHOP_ID) });
  });

  it('another refusal does NOT reload the warehouses', async () => {
    addLine('v1', 1);
    refuse('shop_unavailable');
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const user = userEvent.setup();
    render(page(ctx(2)));
    await order(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Магазин временно не принимает заказы.');
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: queryKeys.warehouses(SHOP_ID) });
  });

  it('insufficient_stock still goes the old way: the cart is reconciled by the statuses of the warehouse', async () => {
    addLine('v1', 1);
    addLine('v2', 5);
    fetchMock.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: { code: 'insufficient_stock', details: [{ variant_id: 'v1', stock_status: 'out_of_stock' }, { variant_id: 'v2', stock_status: 'low_stock' }] } }),
    });
    const user = userEvent.setup();
    render(page(ctx(2)));
    await order(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('Столько нет в наличии');
    expect(cartStore.getLines(SHOP_ID).map((l) => [l.variantId, l.quantity])).toEqual([['v2', 2]]);
  });
});

describe('CartPage: the screen after the order', () => {
  const BEFORE = 'Сумма 200 ₽. Магазин свяжется с вами для подтверждения, оплата и получение согласуются отдельно.';
  const text = () => screen.getByText(/Магазин свяжется с вами/).textContent!.replace(/\s+/g, ' ');

  it('an order with a warehouse ends with «Склад: <название>, <адрес>.»', async () => {
    addLine('v1', 1);
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ replayed: false, order: placedOrder({ warehouse_id: 'w2', warehouse: { name: 'Склад 2', address: 'ул. Заводская, 5' } }) }) });
    const user = userEvent.setup();
    render(page(ctx(2)));
    await order(user);
    await screen.findByText('Заказ №17 отправлен');
    expect(text()).toBe(`${BEFORE} Склад: Склад 2, ул. Заводская, 5.`);
  });

  it('a warehouse without an address: «Склад: <название>.»', async () => {
    addLine('v1', 1);
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ replayed: false, order: placedOrder({ warehouse_id: 'w1', warehouse: { name: 'Склад 1', address: null } }) }) });
    const user = userEvent.setup();
    render(page(ctx(1)));
    await order(user);
    await screen.findByText('Заказ №17 отправлен');
    expect(text()).toBe(`${BEFORE} Склад: Склад 1.`);
  });

  it('the title is the level-one heading of the page, and the only one', async () => {
    addLine('v1', 1);
    const user = userEvent.setup();
    render(page(ctx(2)));
    await order(user);
    const title = await screen.findByRole('heading', { level: 1, name: 'Заказ №17 отправлен' });
    expect(title).toHaveClass('font-semibold');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('an order without a warehouse: the old text, word for word', async () => {
    addLine('v1', 1);
    const user = userEvent.setup();
    render(page());
    await order(user);
    await screen.findByText('Заказ №17 отправлен');
    expect(text()).toBe(BEFORE);
  });
});
