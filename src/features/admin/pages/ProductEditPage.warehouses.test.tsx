import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryKeys } from '@/domain/query-keys';
import type { Warehouse } from '@/domain/warehouses';
import { AdminShopContext } from '../admin-context';
import type * as Api from '../api';
import type { AdminProduct, AdminShop } from '../api';
import { SaveBar, SaveBarProvider } from '../save-bar';
import type * as WarehousesApi from '../warehouses-api';
import { WarehouseError } from '../warehouses-api';
import { ProductEditPage } from './ProductEditPage';

const variant = (id: string, flavor: string) => ({
  id,
  shop_id: 'shop',
  product_id: 'p1',
  flavor,
  color: null,
  sku: null,
  price_override_minor: null,
  stock_quantity: 5,
  stock_status: 'in_stock',
  is_active: true,
  sort_order: 0,
  seed_key: null,
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
});

const api = vi.hoisted(() => ({
  fetchAdminProduct: vi.fn(),
  fetchAdminCategories: vi.fn(),
  updateProduct: vi.fn(),
  createVariant: vi.fn(),
  updateVariant: vi.fn(),
  setVariantStock: vi.fn(),
}));
const whApi = vi.hoisted(() => ({
  fetchWarehouses: vi.fn(),
  fetchWarehouseStock: vi.fn(),
  setVariantWarehouseStock: vi.fn(),
}));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));
vi.mock('../warehouses-api', async (importOriginal) => ({ ...(await importOriginal<typeof WarehousesApi>()), ...whApi }));
vi.mock('../components/ProductImagesEditor', () => ({ ProductImagesEditor: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const BASE = '/admin/shops/noir-vapor';
const wh = (id: string, name: string, sortOrder: number): Warehouse => ({ id, shopId: 'shop', name, address: null, description: null, sortOrder, isActive: true });

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

function Shell() {
  return (
    <SaveBarProvider>
      <SaveBar />
      <div data-save-scope="">
        <Outlet />
      </div>
    </SaveBarProvider>
  );
}

function renderPage(shop: Partial<AdminShop>) {
  const router = createMemoryRouter([{ path: BASE, element: <Shell />, children: [{ path: 'products/:productId', element: <ProductEditPage /> }] }], {
    initialEntries: [`${BASE}/products/p1`],
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <AdminShopContext.Provider value={{ id: 'shop', slug: 'noir-vapor', currency: 'RUB', ...shop } as AdminShop}>
        <RouterProvider router={router} />
      </AdminShopContext.Provider>
    </QueryClientProvider>,
  );
  return { qc };
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(api).forEach((m) => m.mockReset());
  Object.values(whApi).forEach((m) => m.mockReset());
  const product = {
    id: 'p1',
    shop_id: 'shop',
    category_id: 'c',
    name: 'Noir Salt 30 мл',
    description: '',
    base_price_minor: 69000,
    discount_price_minor: null,
    is_published: true,
    is_featured: false,
    sort_order: 0,
    archived_at: null,
    seed_key: null,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    product_variants: [variant('a', 'Мята')],
    product_images: [],
  } as unknown as AdminProduct;
  api.fetchAdminProduct.mockResolvedValue(product);
  api.fetchAdminCategories.mockResolvedValue([]);
  whApi.fetchWarehouses.mockResolvedValue([wh('wa', 'Основной склад', 0), wh('wb', 'Склад на Заводской', 1)]);
  whApi.fetchWarehouseStock.mockResolvedValue([{ variant_id: 'a', warehouse_id: 'wa', quantity: 4 }]);
});

describe('ProductEditPage and the option «Несколько складов»', () => {
  it('option off (false, or no such column): the old single «Остаток» field, no request for warehouses', async () => {
    renderPage({ multi_warehouse: false } as Partial<AdminShop>);
    const row = (await screen.findAllByTestId('variant-row'))[0]!;
    expect(within(row).getByTestId('variant-stock')).toHaveValue('5');
    expect(screen.queryByTestId('stock-block')).not.toBeInTheDocument();
    expect(whApi.fetchWarehouses).not.toHaveBeenCalled();
    expect(whApi.fetchWarehouseStock).not.toHaveBeenCalled();
  });

  it('option off with no flag at all behaves the same', async () => {
    renderPage({});
    await screen.findAllByTestId('variant-row');
    expect(whApi.fetchWarehouses).not.toHaveBeenCalled();
    expect(screen.queryByTestId('stock-block')).not.toBeInTheDocument();
  });

  it('option on: the block «Остатки по складам» in place of the field; saving sends the warehouse, never the old number', async () => {
    const user = userEvent.setup();
    whApi.setVariantWarehouseStock.mockResolvedValue({ variantId: 'a', stockQuantity: 9 });
    renderPage({ multi_warehouse: true } as Partial<AdminShop>);
    const row = (await screen.findAllByTestId('variant-row'))[0]!;
    await within(row).findByTestId('stock-block');
    expect(within(row).queryByTestId('variant-stock')).not.toBeInTheDocument();
    expect(within(row).getByTestId('stock-total')).toHaveTextContent('Всего 4');
    const field = within(row).getByRole('textbox', { name: 'Остаток: Мята, Основной склад' });
    await user.clear(field);
    await user.type(field, '9');
    await user.click(within(row).getByTestId('variant-save'));
    await waitFor(() => expect(whApi.setVariantWarehouseStock).toHaveBeenCalledWith('a', { wa: 9 }));
    expect(api.setVariantStock).not.toHaveBeenCalled();
  });

  it('«multi_warehouse_disabled» from the server makes the page re-read the shop', async () => {
    const user = userEvent.setup();
    whApi.setVariantWarehouseStock.mockRejectedValue(new WarehouseError('multi_warehouse_disabled'));
    const { qc } = renderPage({ multi_warehouse: true } as Partial<AdminShop>);
    const spy = vi.spyOn(qc, 'invalidateQueries');
    const row = (await screen.findAllByTestId('variant-row'))[0]!;
    await within(row).findByTestId('stock-block');
    const field = within(row).getByRole('textbox', { name: 'Остаток: Мята, Основной склад' });
    await user.clear(field);
    await user.type(field, '9');
    await user.click(within(row).getByTestId('variant-save'));
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: queryKeys.adminShop('noir-vapor') }));
  });
});
