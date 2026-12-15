import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE } from '@/domain/appearance';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import type * as CheckoutApi from '@/features/cart/checkout-api';
import type { OrderDto } from '@/features/cart/checkout-api';
import type { TelegramEnv } from '@/features/telegram/telegram';
import type { Shop } from '../api';
import { ShopContext } from '../shop-context';
import { ProfilePage } from './ProfilePage';

const tg: TelegramEnv = { inTelegram: true, rawInitData: 'user=%7B%22id%22%3A42%7D&hash=abc', startParam: null, platform: 'android' };
vi.mock('@/features/telegram/telegram', () => ({ getTelegramEnv: () => tg, openTelegramUrl: () => false }));

const api = vi.hoisted(() => ({ fetchMyOrders: vi.fn() }));
vi.mock('@/features/cart/checkout-api', async (importOriginal) => ({ ...(await importOriginal<typeof CheckoutApi>()), fetchMyOrders: api.fetchMyOrders }));
vi.mock('@/lib/supabase', () => ({
  supabase: {},
  publicImageUrl: (path: string | null | undefined) => path ?? null,
  functionsUrl: (name: string) => `https://fn.test/${name}`,
}));
vi.mock('../hooks', () => ({ useProducts: () => ({ isPending: false, isError: false, data: { pages: [] } }) }));

const shop: Shop = {
  id: 'shop-1',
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

const order = (n: number, extra: Partial<OrderDto> = {}): OrderDto => ({
  id: `o${n}`,
  shop_id: 'shop-1',
  order_number: n,
  status: 'new',
  currency: 'RUB',
  total_minor: 10_000,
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

function renderProfile(orders: OrderDto[]) {
  api.fetchMyOrders.mockResolvedValue({ user: { id: 42, first_name: 'Аня', username: null }, orders });
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ShopContext.Provider value={shop}>
        <MemoryRouter>
          <ProfilePage />
        </MemoryRouter>
      </ShopContext.Provider>
    </QueryClientProvider>,
  );
}

beforeEach(() => api.fetchMyOrders.mockReset());

describe('ProfilePage: the warehouse of an order', () => {
  it('an order placed at a warehouse shows «Склад: <название> · <адрес>» under the way of receiving', async () => {
    renderProfile([order(7, { warehouse_id: 'w2', warehouse: { name: 'Склад на Заводской', address: 'ул. Заводская, 5' } })]);
    const card = (await screen.findAllByTestId('my-order'))[0]!;
    const line = within(card).getByTestId('order-warehouse');
    expect(line).toHaveTextContent('Склад: Склад на Заводской · ул. Заводская, 5');
    expect(line).toHaveAttribute('title', 'Склад: Склад на Заводской · ул. Заводская, 5');
    expect(line.className).toContain('line-clamp-2');
    expect(line.className).toContain('text-[13px]');
    expect(line.className).toContain('text-muted-foreground');
    const meta = within(card).getByText(/Самовывоз/);
    expect(meta.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('without an address only the name', async () => {
    renderProfile([order(8, { warehouse_id: 'w1', warehouse: { name: 'Основной', address: null } })]);
    expect(await screen.findByTestId('order-warehouse')).toHaveTextContent(/^Склад: Основной$/);
  });

  it('an order without a warehouse: no line, the card as it was; the other order of the list keeps its own', async () => {
    renderProfile([order(9), order(10, { warehouse_id: 'w1', warehouse: { name: 'Основной', address: null } })]);
    const cards = await screen.findAllByTestId('my-order');
    expect(within(cards[0]!).queryByTestId('order-warehouse')).not.toBeInTheDocument();
    expect(within(cards[1]!).getByTestId('order-warehouse')).toBeInTheDocument();
  });

  it('the markup of an order without a warehouse has nothing of it (no empty line, no stray attributes)', async () => {
    renderProfile([order(11, { warehouse_id: null, warehouse: null })]);
    const card = (await screen.findAllByTestId('my-order'))[0]!;
    expect(card.innerHTML).not.toContain('order-warehouse');
    expect(card.innerHTML).not.toContain('Склад');
  });
});
