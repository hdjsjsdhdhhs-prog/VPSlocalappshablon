import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE } from '@/domain/appearance';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import type { PublicWarehouse } from '@/domain/warehouses';
import { ThemeScope } from '@/features/theme/ThemeScope';
import type { Shop } from '../api';
import { ShopContext } from '../shop-context';
import { StorefrontWarehouseContext, type StorefrontWarehouse } from '../warehouses/warehouse-context';
import { HomePage } from './HomePage';

vi.mock('../hooks', () => ({
  useProduct: () => ({ data: undefined, isError: false, error: null, refetch: async () => ({}) }),
  useCategories: () => ({ isPending: false, isError: false, data: [{ id: 'c-tea', name: 'Чай', slug: 'tea', imagePath: null }], refetch: vi.fn() }),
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

const shop: Shop = {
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
  info: { address: '', hours: '', delivery: '', payment: '', phone: '', telegram: '', telegramChannelUrl: '', telegramChannelLabel: '' },
  settings: { showFeatured: true, showInfo: false, showCategories: true },
  appearance: DEFAULT_APPEARANCE,
  telegram: { botUsername: null, miniAppShortName: null },
  multiWarehouse: true,
};

const wh = (n: number, name = `Склад ${n}`): PublicWarehouse => ({ id: `w${n}`, shopId: 'shop-1', name, address: null, description: null, sortOrder: n, isActive: true });

function renderHome(url: string, value?: StorefrontWarehouse) {
  const page = (
    <ShopContext.Provider value={shop}>
      <ThemeScope theme={shop.theme}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/s/:slug" element={<HomePage />} />
          </Routes>
        </MemoryRouter>
      </ThemeScope>
    </ShopContext.Provider>
  );
  return render(value ? <StorefrontWarehouseContext.Provider value={value}>{page}</StorefrontWarehouseContext.Provider> : page);
}
const at = (name?: string, canSwitch = true): StorefrontWarehouse => ({ warehouseId: 'w2', warehouse: wh(2, name), warehouses: [wh(1), wh(2, name)], canSwitch, select: () => {} });

afterEach(cleanup);

describe('HomePage: an empty catalog at a warehouse', () => {
  it('no category: the description names the warehouse; the title and the absence of a button stay', () => {
    renderHome('/s/demo/', at('Склад на Заводской'));
    expect(screen.getByText('Сейчас нет товаров в наличии')).toBeInTheDocument();
    expect(screen.getByText('На складе «Склад на Заводской» пока ничего нет. Выберите другой склад.')).toBeInTheDocument();
    expect(screen.queryByText('Загляните позже.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать все товары' })).not.toBeInTheDocument();
  });

  it('a category: «нет таких товаров», the title and the button «Показать все товары» are the old ones', () => {
    renderHome('/s/demo/?category=tea', at('Склад на Заводской'));
    expect(screen.getByText('В категории «Чай» сейчас нет товаров в наличии')).toBeInTheDocument();
    expect(screen.getByText('На складе «Склад на Заводской» пока нет таких товаров. Выберите другой склад.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Показать все товары' })).toBeInTheDocument();
  });

  it('a long name is cut to 60 characters with «…»', () => {
    renderHome('/s/demo/', at('щ'.repeat(60)));
    expect(screen.getByText(`На складе «${'щ'.repeat(60)}» пока ничего нет. Выберите другой склад.`)).toBeInTheDocument();
    cleanup();
    renderHome('/s/demo/', at('щ'.repeat(61)));
    expect(screen.getByText(`На складе «${'щ'.repeat(60)}…» пока ничего нет. Выберите другой склад.`)).toBeInTheDocument();
  });

  it.each([['no provider', undefined], ['one warehouse (canSwitch false)', at('Склад 2', false)]])('%s: the old description', (_name, value) => {
    renderHome('/s/demo/', value);
    expect(screen.getByText('Загляните позже.')).toBeInTheDocument();
    expect(screen.queryByText(/На складе/)).not.toBeInTheDocument();
    cleanup();
    renderHome('/s/demo/?category=tea', value);
    expect(screen.getByText('Загляните позже или выберите другую категорию.')).toBeInTheDocument();
  });
});
