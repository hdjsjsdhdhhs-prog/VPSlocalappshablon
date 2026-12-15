import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Mock } from 'vitest';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import type { AdminShop } from '@/features/admin/api';
import { AdminShopLayout } from '@/features/admin/AdminShopLayout';
import { FulfillmentPage } from '@/features/admin/pages/FulfillmentPage';
import { SettingsPage } from '@/features/admin/pages/SettingsPage';
import { StorePage } from '@/features/admin/pages/StorePage';

/**
 * Shared by the tests of the three shop-settings pages: the real shell (tabs + save bar) around one page, with
 * `../api` mocked by the test file and a tiny "server" behind it that applies patches to a stored shop row.
 */

export function makeShop(patch: Partial<AdminShop> = {}): AdminShop {
  return {
    id: 'shop-id',
    slug: 'demo',
    name: 'Демо-магазин',
    description: 'Описание магазина',
    logo_path: null,
    cover_path: null,
    delivery_enabled: true,
    pickup_enabled: true,
    pickup_instructions: '',
    theme_config: { ...DARK_PREMIUM_THEME },
    info: { address: 'Москва', telegramChannelUrl: 'https://t.me/demo_channel', telegramChannelLabel: '' },
    settings: { showFeatured: true, showInfo: true, showCategories: true },
    mode: 'live',
    is_demo: false,
    ...patch,
  } as AdminShop;
}

/** The row the "server" holds; the layout re-reads it after every save, as in the app. */
export const server: { stored: AdminShop } = { stored: makeShop() };

export interface ApiMock {
  fetchAdminShop: Mock;
  updateShopSettings: Mock;
}

/** Resets the "server" to a shop and wires the mocked api to it: reads return the row, updates merge the patch into it. */
export function wireApi(api: ApiMock, patch: Partial<AdminShop> = {}): void {
  server.stored = makeShop(patch);
  api.fetchAdminShop.mockImplementation(async () => ({ ...server.stored }));
  api.updateShopSettings.mockImplementation(async (_id: string, changes: Record<string, unknown>) => {
    server.stored = { ...server.stored, ...changes } as AdminShop;
    return { ...server.stored };
  });
}

export type SettingsPageKey = 'settings' | 'store' | 'fulfillment';

export function renderAdminPage(page: SettingsPageKey) {
  const router = createMemoryRouter(
    [
      {
        path: '/admin/shops/:slug',
        element: <AdminShopLayout />,
        children: [
          { path: 'settings', element: <SettingsPage /> },
          { path: 'store', element: <StorePage /> },
          { path: 'fulfillment', element: <FulfillmentPage /> },
          { path: 'orders', element: <p>Страница заказов</p> },
        ],
      },
    ],
    { initialEntries: [`/admin/shops/demo/${page}`] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

export const barStatus = () => screen.getByTestId('save-bar-status');
export const barSave = () => screen.getByTestId('save-bar-save');

/** Clears a field and types a new value (an empty string just clears). */
export async function replaceText(input: HTMLElement, text: string): Promise<void> {
  await userEvent.clear(input);
  if (text) await userEvent.type(input, text);
}
