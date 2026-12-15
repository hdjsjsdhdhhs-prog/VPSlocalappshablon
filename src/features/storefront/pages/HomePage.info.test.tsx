import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE } from '@/domain/appearance';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import { ThemeScope } from '@/features/theme/ThemeScope';
import type { Shop } from '../api';
import { ShopContext } from '../shop-context';
import { HomePage } from './HomePage';

vi.mock('../hooks', () => ({
  useProduct: () => ({ data: undefined, isError: false, error: null, refetch: async () => ({}) }),
  useCategories: () => ({ isPending: false, isError: false, data: [], refetch: vi.fn() }),
  useProducts: () => ({
    isPending: false,
    isError: false,
    isFetching: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    data: { pages: [{ items: [], nextPage: null }] },
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
  }),
}));

const LONG_ADDRESS = 'г. Екатеринбург, улица Академика Шварца, дом 14, корпус 2, офис 305, вход со двора';

const makeShop = (info: Partial<Shop['info']>, showInfo = true): Shop => ({
  id: 'shop-1',
  slug: 'demo',
  name: 'Демо-магазин',
  description: '',
  logoPath: null,
  coverPath: null,
  theme: DARK_PREMIUM_THEME,
  currency: 'RUB',
  mode: 'live',
  isDemo: false,
  ageRestriction: 0,
  fulfillment: { delivery: true, pickup: true, pickupInstructions: '' },
  info: { address: '', hours: '', delivery: '', payment: '', phone: '', telegram: '', telegramChannelUrl: '', telegramChannelLabel: '', ...info },
  settings: { showFeatured: true, showInfo, showCategories: false },
  appearance: DEFAULT_APPEARANCE,
  telegram: { botUsername: null, miniAppShortName: null },
  multiWarehouse: false,
});

function renderHome(shop: Shop) {
  return render(
    <ShopContext.Provider value={shop}>
      <ThemeScope theme={shop.theme}>
        <MemoryRouter initialEntries={['/s/demo/']}>
          <Routes>
            <Route path="/s/:slug" element={<HomePage />} />
          </Routes>
        </MemoryRouter>
      </ThemeScope>
    </ShopContext.Provider>,
  );
}

/** What a reader gets from the block: the labels and the values in DOM order — the same whatever the wrapper elements are. */
const termsAndValues = (container: HTMLElement) => [...container.querySelectorAll('dt, dd')].map((el) => `${el.tagName.toLowerCase()}:${el.textContent}`);

afterEach(cleanup);

describe('HomePage: the block «О магазине»', () => {
  const full = { address: LONG_ADDRESS, hours: 'Ежедневно 10–22', delivery: 'Курьер и самовывоз', payment: 'Картой и наличными', phone: '+7 900 000-00-00', telegram: '@demo_shop' };

  it('is a region named by its heading, with the heading «О магазине»', () => {
    renderHome(makeShop(full));
    const region = screen.getByRole('region', { name: 'О магазине' });
    expect(within(region).getByRole('heading', { level: 2, name: 'О магазине' })).toBeInTheDocument();
  });

  it('shows each label and its value, in the fixed order', () => {
    const { container } = renderHome(makeShop(full));
    expect(termsAndValues(container)).toEqual([
      'dt:Адрес',
      `dd:${LONG_ADDRESS}`,
      'dt:Часы работы',
      'dd:Ежедневно 10–22',
      'dt:Получение',
      'dd:Курьер и самовывоз',
      'dt:Оплата',
      'dd:Картой и наличными',
      'dt:Телефон',
      'dd:+7 900 000-00-00',
      'dt:Telegram',
      'dd:@demo_shop',
    ]);
  });

  it('skips a row whose value is empty: neither the label nor an icon is left', () => {
    const { container } = renderHome(makeShop({ ...full, hours: '', phone: '' }));
    expect(termsAndValues(container)).toEqual([
      'dt:Адрес',
      `dd:${LONG_ADDRESS}`,
      'dt:Получение',
      'dd:Курьер и самовывоз',
      'dt:Оплата',
      'dd:Картой и наличными',
      'dt:Telegram',
      'dd:@demo_shop',
    ]);
    expect(screen.queryByText('Часы работы')).not.toBeInTheDocument();
    expect(screen.queryByText('Телефон')).not.toBeInTheDocument();
    expect(container.querySelectorAll('section[aria-labelledby="info-title"] [aria-hidden="true"]')).toHaveLength(4);
  });

  it('the icon of each row is hidden from a screen reader and holds no text; the labels and values are not hidden', () => {
    const { container } = renderHome(makeShop(full));
    const hidden = container.querySelectorAll('section[aria-labelledby="info-title"] [aria-hidden="true"]');
    expect(hidden).toHaveLength(6);
    hidden.forEach((el) => {
      expect(el.querySelector('svg')).not.toBeNull();
      expect(el.textContent).toBe('');
      expect(el.querySelector('dt, dd')).toBeNull();
    });
    container.querySelectorAll('dt, dd').forEach((el) => expect(el.closest('[aria-hidden="true"]')).toBeNull());
  });

  it('is absent when the setting is off or when every value is empty', () => {
    renderHome(makeShop(full, false));
    expect(screen.queryByText('О магазине')).not.toBeInTheDocument();
    cleanup();
    renderHome(makeShop({}));
    expect(screen.queryByText('О магазине')).not.toBeInTheDocument();
  });
});
