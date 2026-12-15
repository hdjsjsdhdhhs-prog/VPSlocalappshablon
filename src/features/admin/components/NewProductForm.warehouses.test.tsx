import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Warehouse } from '@/domain/warehouses';
import { AdminShopContext } from '../admin-context';
import type * as Api from '../api';
import type { AdminCategory, AdminShop } from '../api';
import { SaveBar, SaveBarProvider } from '../save-bar';
import type * as WarehousesApi from '../warehouses-api';
import { WarehouseError } from '../warehouses-api';
import { NewProductForm } from './NewProductForm';

const api = vi.hoisted(() => ({
  fetchAdminCategories: vi.fn(),
  insertProduct: vi.fn(),
  fetchProductVariantRefs: vi.fn(),
  insertVariantsBatch: vi.fn(),
  setVariantStock: vi.fn(),
  addProductImage: vi.fn(),
}));
const whApi = vi.hoisted(() => ({ fetchWarehouses: vi.fn(), fetchWarehouseStock: vi.fn(), setVariantWarehouseStock: vi.fn() }));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));
vi.mock('../warehouses-api', async (importOriginal) => ({ ...(await importOriginal<typeof WarehousesApi>()), ...whApi }));
vi.mock('../media', () => ({ ImageValidationError: class extends Error {}, prepareImage: vi.fn(), uploadShopImage: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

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

const BASE = '/admin/shops/noir-vapor';
const wh = (id: string, name: string, sortOrder: number, isActive = true): Warehouse => ({ id, shopId: 'shop', name, address: null, description: null, sortOrder, isActive });
// The server order puts the disabled «Склад в центре» in the middle: the form must move it to the end.
const WAREHOUSES = [wh('wa', 'Основной склад', 0), wh('wc', 'Склад в центре', 1, false), wh('wb', 'Склад на Заводской', 2)];
const category = (id: string, name: string) => ({ id, name, slug: id, sort_order: 1, is_active: true, archived_at: null, image_path: null }) as unknown as AdminCategory;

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

function renderForm(shop: Partial<AdminShop> = { multi_warehouse: true } as Partial<AdminShop>) {
  const router = createMemoryRouter(
    [
      {
        path: BASE,
        element: <Shell />,
        children: [
          { path: 'products', element: <div data-testid="list" /> },
          { path: 'products/new', element: <NewProductForm /> },
          { path: 'products/:productId', element: <div data-testid="card" /> },
        ],
      },
    ],
    { initialEntries: [`${BASE}/products/new`] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminShopContext.Provider value={{ id: 'shop', slug: 'noir-vapor', currency: 'RUB', ...shop } as AdminShop}>
        <RouterProvider router={router} />
      </AdminShopContext.Provider>
    </QueryClientProvider>,
  );
  return router;
}

const rowN = (n: number) => screen.getAllByTestId('draft-variant')[n]!;
const fieldOf = (rowIndex: number, warehouseName: string) => within(rowN(rowIndex)).getByRole('textbox', { name: new RegExp(`^Остаток: .*, ${warehouseName}$`) });
const barSave = () => screen.getByTestId('save-bar-save');

async function fillMain(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Название'), 'Клубничный йогурт');
  await user.click(screen.getByRole('combobox', { name: 'Категория' }));
  await user.click(await screen.findByRole('option', { name: 'Жидкости' }));
  await user.type(screen.getByTestId('product-price-input'), '890');
}

/** The server accepts everything: the product `p9`, one variant per row, the stock. */
function serverAccepts() {
  api.insertProduct.mockResolvedValue({ id: 'p9' });
  api.fetchProductVariantRefs.mockResolvedValue([]);
  api.insertVariantsBatch.mockImplementation(async (_s: string, _p: string, rows: Array<{ flavor: string | null; color: string | null }>) =>
    rows.map((r, i) => ({ id: `v${i}`, flavor: r.flavor, color: r.color })),
  );
  whApi.setVariantWarehouseStock.mockResolvedValue({ variantId: 'v0', stockQuantity: 0 });
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(api).forEach((m) => m.mockReset());
  Object.values(whApi).forEach((m) => m.mockReset());
  api.fetchAdminCategories.mockResolvedValue([category('c', 'Жидкости')]);
  whApi.fetchWarehouses.mockResolvedValue(WAREHOUSES);
  whApi.fetchWarehouseStock.mockResolvedValue([]);
});

describe('NewProductForm with the option off', () => {
  it('asks for no warehouses and no stock, keeps the single «Остаток» field and the old description', async () => {
    renderForm({});
    await screen.findByLabelText('Название');
    expect(whApi.fetchWarehouses).not.toHaveBeenCalled();
    expect(whApi.fetchWarehouseStock).not.toHaveBeenCalled();
    expect(screen.queryByTestId('stock-block')).not.toBeInTheDocument();
    expect(within(rowN(0)).getByLabelText('Остаток')).toHaveValue('0');
    expect(screen.getByText('Каждое сочетание вкуса и цвета — отдельная позиция со своим остатком. Цена у всех вариантов одна — цена товара.')).toBeInTheDocument();
  });

  it('the price labels carry the currency sign of the shop, not its code: «Цена, ₽», «Цена со скидкой, ₽»', async () => {
    renderForm({});
    expect(await screen.findByLabelText('Цена, ₽')).toBe(screen.getByTestId('product-price-input'));
    expect(screen.getByLabelText(/^Цена со скидкой, ₽/)).toBe(screen.getByTestId('product-discount-input'));
    expect(screen.queryByLabelText(/RUB/)).not.toBeInTheDocument();
  });

  it('the flag set to false behaves the same', async () => {
    renderForm({ multi_warehouse: false } as Partial<AdminShop>);
    await screen.findByLabelText('Название');
    expect(whApi.fetchWarehouses).not.toHaveBeenCalled();
    expect(screen.queryByTestId('stock-block')).not.toBeInTheDocument();
  });

  it('creating writes the single number through setVariantStock and never touches the warehouses', async () => {
    const user = userEvent.setup();
    serverAccepts();
    api.setVariantStock.mockResolvedValue(undefined);
    const router = renderForm({});
    await fillMain(user);
    await user.clear(within(rowN(0)).getByLabelText('Остаток'));
    await user.type(within(rowN(0)).getByLabelText('Остаток'), '12');
    await user.click(barSave());
    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
    expect(api.setVariantStock).toHaveBeenCalledWith('v0', 12);
    expect(whApi.setVariantWarehouseStock).not.toHaveBeenCalled();
  });
});

describe('NewProductForm with warehouses: the block', () => {
  it('shows the block «Остатки по складам» in place of the field, the active warehouses first and the disabled one last as «не продаётся»', async () => {
    renderForm();
    await screen.findByTestId('stock-block');
    expect(whApi.fetchWarehouses).toHaveBeenCalledTimes(1);
    expect(within(rowN(0)).queryByLabelText('Остаток')).not.toBeInTheDocument();
    expect(screen.getByText('Остатки ведутся по складам. «Всего» — то, что продаётся: отключённые склады не считаются.')).toBeInTheDocument();
    const cells = within(rowN(0)).getAllByTestId('stock-cell');
    expect(cells.map((c) => c.querySelector('[title]')?.getAttribute('title'))).toEqual(['Основной склад', 'Склад на Заводской', 'Склад в центре']);
    expect(cells[2]).toHaveTextContent('не продаётся');
    for (const input of within(rowN(0)).getAllByTestId('stock-field')) expect(input).toHaveValue('0');
    expect(within(rowN(0)).getByTestId('stock-total')).toHaveTextContent('Всего 0');
    // The row has the fields named after the variant and the warehouse.
    expect(within(rowN(0)).getByRole('textbox', { name: 'Остаток: Основной вариант, Основной склад' })).toBeInTheDocument();
  });

  it('«Всего» follows the fields while typing and leaves the disabled warehouse out; an emptied field counts as 0', async () => {
    const user = userEvent.setup();
    renderForm();
    await screen.findByTestId('stock-block');
    await user.clear(fieldOf(0, 'Основной склад'));
    await user.type(fieldOf(0, 'Основной склад'), '14');
    await user.clear(fieldOf(0, 'Склад на Заводской'));
    await user.type(fieldOf(0, 'Склад на Заводской'), '10');
    await user.clear(fieldOf(0, 'Склад в центре'));
    await user.type(fieldOf(0, 'Склад в центре'), '6');
    expect(within(rowN(0)).getByTestId('stock-total')).toHaveTextContent('Всего 24');
    await user.clear(fieldOf(0, 'Склад на Заводской'));
    expect(within(rowN(0)).getByTestId('stock-total')).toHaveTextContent('Всего 14');
  });

  it('«Добавить вариант» brings a row with the same block, empty', async () => {
    const user = userEvent.setup();
    renderForm();
    await screen.findByTestId('stock-block');
    await user.click(screen.getByRole('button', { name: 'Добавить вариант' }));
    expect(screen.getAllByTestId('draft-variant')).toHaveLength(2);
    expect(within(rowN(1)).getAllByTestId('stock-field')).toHaveLength(3);
    expect(within(rowN(1)).getByTestId('stock-total')).toHaveTextContent('Всего 0');
  });

  it('only numbers other than «0» make the form dirty', async () => {
    const user = userEvent.setup();
    renderForm();
    await screen.findByTestId('stock-block');
    expect(barSave()).toBeDisabled();
    await user.clear(fieldOf(0, 'Основной склад'));
    expect(barSave()).toBeDisabled(); // empty = 0
    await user.type(fieldOf(0, 'Основной склад'), '0');
    expect(barSave()).toBeDisabled();
    await user.type(fieldOf(0, 'Основной склад'), '3');
    expect(barSave()).toBeEnabled();
  });
});

describe('NewProductForm with warehouses: creating', () => {
  it('writes the stock by warehouse for the rows that have any, only the warehouses above 0, and never the old single number', async () => {
    const user = userEvent.setup();
    serverAccepts();
    const router = renderForm();
    await screen.findByTestId('stock-block');
    await fillMain(user);
    await user.type(within(rowN(0)).getByLabelText('Вкус'), 'Клубника');
    await user.clear(fieldOf(0, 'Основной склад'));
    await user.type(fieldOf(0, 'Основной склад'), '14');
    await user.clear(fieldOf(0, 'Склад на Заводской')); // emptied = 0
    await user.clear(fieldOf(0, 'Склад в центре'));
    await user.type(fieldOf(0, 'Склад в центре'), '6'); // a disabled warehouse keeps its number too
    await user.click(screen.getByRole('button', { name: 'Добавить вариант' }));
    await user.type(within(rowN(1)).getByLabelText('Вкус'), 'Ваниль');
    await user.click(barSave());

    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
    expect(api.insertVariantsBatch).toHaveBeenCalledTimes(1);
    expect(whApi.setVariantWarehouseStock).toHaveBeenCalledTimes(1); // the second row holds nothing: no call
    expect(whApi.setVariantWarehouseStock).toHaveBeenCalledWith('v0', { wa: 14, wc: 6 });
    expect(api.setVariantStock).not.toHaveBeenCalled();
  });

  it('a product with no numbers at all is created and nothing is written to the warehouses', async () => {
    const user = userEvent.setup();
    serverAccepts();
    const router = renderForm();
    await screen.findByTestId('stock-block');
    await fillMain(user);
    await user.click(barSave());
    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
    expect(whApi.setVariantWarehouseStock).not.toHaveBeenCalled();
    expect(api.setVariantStock).not.toHaveBeenCalled();
  });

  it('a wrong number is marked at its own field, focus goes there, and nothing at all is created', async () => {
    const user = userEvent.setup();
    serverAccepts();
    const router = renderForm();
    await screen.findByTestId('stock-block');
    await fillMain(user);
    await user.clear(fieldOf(0, 'Склад на Заводской'));
    await user.type(fieldOf(0, 'Склад на Заводской'), 'abc');
    expect(within(rowN(0)).queryByTestId('stock-field-error')).not.toBeInTheDocument(); // not while typing
    await user.click(barSave());

    const error = await within(rowN(0)).findByTestId('stock-field-error');
    expect(error).toHaveTextContent('Только целое число, без знаков и пробелов.');
    expect(fieldOf(0, 'Склад на Заводской')).toHaveAttribute('aria-invalid', 'true');
    expect(fieldOf(0, 'Склад на Заводской')).toHaveAccessibleDescription('Только целое число, без знаков и пробелов.');
    await waitFor(() => expect(fieldOf(0, 'Склад на Заводской')).toHaveFocus());
    expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('Проверьте выделенные поля');
    expect(api.insertProduct).not.toHaveBeenCalled();
    expect(api.insertVariantsBatch).not.toHaveBeenCalled();
    expect(whApi.setVariantWarehouseStock).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe(`${BASE}/products/new`);

    // Put right: the mark goes and the creation works.
    await user.clear(fieldOf(0, 'Склад на Заводской'));
    await user.type(fieldOf(0, 'Склад на Заводской'), '4');
    expect(within(rowN(0)).queryByTestId('stock-field-error')).not.toBeInTheDocument();
    await user.click(barSave());
    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
    expect(whApi.setVariantWarehouseStock).toHaveBeenCalledWith('v0', { wb: 4 });
  });

  it('the stock does not reach the warehouses: partial — the owner lands on the card of the created product, the message names the variant', async () => {
    const user = userEvent.setup();
    serverAccepts();
    whApi.setVariantWarehouseStock.mockRejectedValue(new WarehouseError('multi_warehouse_disabled'));
    const router = renderForm();
    await screen.findByTestId('stock-block');
    await fillMain(user);
    await user.type(within(rowN(0)).getByLabelText('Вкус'), 'Клубника');
    await user.type(fieldOf(0, 'Основной склад'), '5');
    await user.click(barSave());

    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products/p9`));
    expect(router.state.location.state).toEqual({ createdIncomplete: 'Товар создан, но сохранилось не всё: остатки не записаны у: Клубника.' });
    expect(api.insertProduct).toHaveBeenCalledTimes(1);
    expect(api.setVariantStock).not.toHaveBeenCalled();
  });
});

describe('NewProductForm with warehouses: the warehouses are not there yet', () => {
  it('while they load: a skeleton instead of the block; «Создать товар» sends nothing and says why', async () => {
    const user = userEvent.setup();
    serverAccepts();
    whApi.fetchWarehouses.mockReturnValue(new Promise(() => {}));
    const router = renderForm();
    expect(await screen.findByTestId('stock-block-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('stock-block')).not.toBeInTheDocument();
    await fillMain(user);
    await user.click(barSave());
    expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('Остатки по складам ещё загружаются — повторите');
    expect(api.insertProduct).not.toHaveBeenCalled();
    expect(api.insertVariantsBatch).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe(`${BASE}/products/new`);
  });

  it('when they did not load: «Не удалось загрузить остатки» with «Повторить»; «Создать товар» sends nothing; after the retry the creation goes on', async () => {
    const user = userEvent.setup();
    serverAccepts();
    whApi.fetchWarehouses.mockRejectedValueOnce(new Error('network'));
    const router = renderForm();
    const error = await screen.findByTestId('stock-block-error');
    expect(error).toHaveTextContent('Не удалось загрузить остатки');
    await fillMain(user);
    await user.click(barSave());
    expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('Не удалось загрузить склады — нажмите «Повторить» в блоке');
    expect(api.insertProduct).not.toHaveBeenCalled();

    await user.click(within(error).getByRole('button', { name: /Повторить/ }));
    await screen.findByTestId('stock-block');
    await user.type(fieldOf(0, 'Основной склад'), '2');
    await user.click(barSave());
    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
    expect(whApi.setVariantWarehouseStock).toHaveBeenCalledWith('v0', { wa: 2 });
    expect(api.insertProduct).toHaveBeenCalledTimes(1);
  });
});
