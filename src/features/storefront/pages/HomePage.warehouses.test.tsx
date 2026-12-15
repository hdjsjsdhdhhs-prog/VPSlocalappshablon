import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE } from '@/domain/appearance';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import type { PublicWarehouse } from '@/domain/warehouses';
import { ThemeScope } from '@/features/theme/ThemeScope';
import type { Shop } from '../api';
import { ShopContext } from '../shop-context';
import { StorefrontWarehouseContext, WAREHOUSE_OFF, type StorefrontWarehouse } from '../warehouses/warehouse-context';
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
  settings: { showFeatured: true, showInfo: false, showCategories: false },
  appearance: DEFAULT_APPEARANCE,
  telegram: { botUsername: null, miniAppShortName: null },
  multiWarehouse: false,
};

const wh = (n: number): PublicWarehouse => ({ id: `w${n}`, shopId: 'shop-1', name: `Склад ${n}`, address: null, description: null, sortOrder: n, isActive: true });
const TWO = [wh(1), wh(2)];

function renderHome(value?: StorefrontWarehouse) {
  const page = (
    <ShopContext.Provider value={{ ...shop, multiWarehouse: value !== undefined }}>
      <ThemeScope theme={shop.theme}>
        <MemoryRouter initialEntries={['/s/demo/']}>
          <Routes>
            <Route path="/s/:slug" element={<HomePage />} />
          </Routes>
        </MemoryRouter>
      </ThemeScope>
    </ShopContext.Provider>
  );
  return render(value ? <StorefrontWarehouseContext.Provider value={value}>{page}</StorefrontWarehouseContext.Provider> : page);
}

afterEach(cleanup);

describe('HomePage and the warehouse switcher', () => {
  it('without a warehouse context, with the option off and with one warehouse the markup is the same, byte for byte', () => {
    const none = renderHome().container.innerHTML;
    cleanup();
    const off = renderHome(WAREHOUSE_OFF).container.innerHTML;
    cleanup();
    const single = renderHome({ warehouseId: 'w1', warehouse: wh(1), warehouses: [wh(1)], canSwitch: false, select: () => {} }).container.innerHTML;
    expect(off).toBe(none);
    expect(single).toBe(none);
    expect(none).not.toContain('warehouse-switcher');
    expect(none).toContain('role="search"');
  });

  it('with two warehouses the button is the first thing of the search block, in the same padded wrapper, right above the search', () => {
    renderHome({ warehouseId: 'w2', warehouse: wh(2), warehouses: TWO, canSwitch: true, select: () => {} });
    const button = screen.getByTestId('warehouse-switcher');
    const search = screen.getByRole('search');
    const wrapper = search.parentElement!;
    expect(wrapper.className).toBe('px-4');
    expect(wrapper.firstElementChild).toBe(button.parentElement);
    expect(wrapper.lastElementChild).toBe(search);
    expect(button).toHaveAccessibleName('Склад: Склад 2. Сменить');
  });

  it('a choice made in the sheet reaches the context', async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    renderHome({ warehouseId: 'w2', warehouse: wh(2), warehouses: TWO, canSwitch: true, select });
    await user.click(screen.getByTestId('warehouse-switcher'));
    await user.click(await screen.findByRole('radio', { name: /Склад 1/ }));
    expect(select).toHaveBeenCalledExactlyOnceWith('w1');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
