import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Warehouse, WarehouseStockRow } from '@/domain/warehouses';
import { AdminShopContext } from '../admin-context';
import type * as Api from '../api';
import type { AdminCategory, AdminProduct, AdminShop } from '../api';
import type * as WarehousesApi from '../warehouses-api';
import { ProductsPage } from './ProductsPage';

const api = vi.hoisted(() => ({ fetchAdminProducts: vi.fn(), fetchAdminCategories: vi.fn() }));
const whApi = vi.hoisted(() => ({ fetchWarehouses: vi.fn(), fetchWarehouseStock: vi.fn() }));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));
vi.mock('../warehouses-api', async (importOriginal) => ({ ...(await importOriginal<typeof WarehousesApi>()), ...whApi }));

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

const PATH = '/admin/shops/demo/products';
const shopOf = (multi: boolean | null) => ({ id: 'shop-a', slug: 'demo', currency: 'RUB', ...(multi === null ? {} : { multi_warehouse: multi }) }) as unknown as AdminShop;

const category = (id: string, name: string, sort_order: number) => ({ id, name, slug: id, sort_order, is_active: true, archived_at: null, image_path: null }) as unknown as AdminCategory;
const CATEGORIES = [category('tea', 'Чай', 10), category('ware', 'Посуда', 20)];

const variant = (id: string, stock_quantity: number, over: Record<string, unknown> = {}) => ({ id, is_active: true, stock_quantity, sku: null, flavor: null, color: null, ...over });
const product = (id: string, name: string, category_id: string, variants: ReturnType<typeof variant>[]) =>
  ({
    id,
    name,
    category_id,
    created_at: '2026-01-01T00:00:00Z',
    base_price_minor: 100_00,
    discount_price_minor: null,
    is_published: true,
    archived_at: null,
    product_variants: variants,
    product_images: [],
  }) as unknown as AdminProduct;

// The «total» (stock_quantity) is what the table keeps: the sum over the ACTIVE warehouses.
const PRODUCTS = [
  product('p1', 'Улун', 'tea', [variant('v1', 54)]), // Основной 40, Север 14, Резерв (disabled) 6
  product('p2', 'Кружка', 'ware', [variant('v2', 5)]), // Основной 5
  product('p3', 'Чайник', 'ware', [variant('v3', 0)]), // nowhere
  product('p4', 'Набор', 'tea', [variant('v4', 3, { flavor: 'А' }), variant('v5', 0, { flavor: 'Б' })]), // А: Основной 3
];
const wh = (id: string, name: string, sortOrder: number, isActive = true): Warehouse => ({ id, shopId: 'shop-a', name, address: null, description: null, sortOrder, isActive });
// The server order puts the disabled «Резерв» in the middle: the list must move it to the end.
const WAREHOUSES = [wh('wa', 'Основной склад', 0), wh('wc', 'Резерв', 1, false), wh('wb', 'Север', 2)];
const row = (variant_id: string, warehouse_id: string, quantity: number): WarehouseStockRow => ({ variant_id, warehouse_id, quantity });
const STOCK = [row('v1', 'wa', 40), row('v1', 'wb', 14), row('v1', 'wc', 6), row('v2', 'wa', 5), row('v4', 'wa', 3)];

/** `multi`: the flag of the shop; `null` — no such field at all. */
function renderProducts(url = PATH, multi: boolean | null = true) {
  const router = createMemoryRouter([{ path: PATH, element: <ProductsPage /> }, { path: `${PATH}/*`, element: <p>Карточка</p> }], { initialEntries: [url] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminShopContext.Provider value={shopOf(multi)}>
        <RouterProvider router={router} />
      </AdminShopContext.Provider>
    </QueryClientProvider>,
  );
  return router;
}

const names = () => screen.queryAllByTestId('admin-product-link').map((a) => a.textContent);
const card = (name: string) => screen.getAllByTestId('admin-product').find((li) => within(li).queryByText(name))!;
const stockOf = (name: string) => within(card(name)).getByTestId('admin-product-stock').textContent;
const search = (router: ReturnType<typeof renderProducts>) => router.state.location.search;
async function pick(user: ReturnType<typeof userEvent.setup>, field: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: field }));
  await user.click(await screen.findByRole('option', { name: option }));
}
const ready = async (url = PATH) => {
  const router = renderProducts(url);
  await screen.findByRole('combobox', { name: 'Склад' });
  return router;
};

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchAdminProducts.mockReset().mockResolvedValue(PRODUCTS);
  api.fetchAdminCategories.mockReset().mockResolvedValue(CATEGORIES);
  whApi.fetchWarehouses.mockReset().mockResolvedValue(WAREHOUSES);
  whApi.fetchWarehouseStock.mockReset().mockResolvedValue(STOCK);
});

describe('ProductsPage with the option off', () => {
  it('asks for no warehouses and no stock, has no «Склад» field and no breakdown (flag false)', async () => {
    renderProducts(PATH, false);
    await screen.findAllByTestId('admin-product');
    expect(whApi.fetchWarehouses).not.toHaveBeenCalled();
    expect(whApi.fetchWarehouseStock).not.toHaveBeenCalled();
    expect(screen.queryByRole('combobox', { name: 'Склад' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-product-breakdown')).not.toBeInTheDocument();
    expect(stockOf('Улун')).toBe('54 шт.');
  });

  it('the same with no flag at all', async () => {
    renderProducts(PATH, null);
    await screen.findAllByTestId('admin-product');
    expect(whApi.fetchWarehouses).not.toHaveBeenCalled();
    expect(screen.queryByTestId('warehouse-filter')).not.toBeInTheDocument();
  });

  it('a `warehouse` in the address means nothing: the list is the total, and the next change does not write it back', async () => {
    const user = userEvent.setup();
    const router = renderProducts(`${PATH}?warehouse=wb&sort=price_asc`, false);
    await screen.findAllByTestId('admin-product');
    expect(stockOf('Улун')).toBe('54 шт.');
    expect(screen.queryByRole('button', { name: 'Сбросить' })).toBeInTheDocument(); // `sort` is not the default, `warehouse` is ignored
    await pick(user, 'Сортировка', 'По названию');
    expect(search(router)).toBe('?sort=name');
    expect(whApi.fetchWarehouses).not.toHaveBeenCalled();
  });

  it('the panel has the three fields it always had: status and sort', async () => {
    renderProducts(PATH, false);
    await screen.findAllByTestId('admin-product');
    expect(screen.getAllByRole('combobox').map((c) => c.id)).toEqual(['p-status', 'p-sort']);
  });
});

describe('ProductsPage, «Все склады»', () => {
  it('the «Склад» field comes first of the three; the Select says «Все склады»', async () => {
    await ready();
    const fields = screen.getAllByRole('combobox');
    expect(fields.map((c) => c.id)).toEqual(['p-warehouse', 'p-status', 'p-sort']);
    expect(fields[0]).toHaveTextContent('Все склады');
    expect(whApi.fetchWarehouses).toHaveBeenCalledTimes(1);
  });

  it('the options: «Все склады», the active warehouses in order, the disabled one last with «· отключён»', async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(screen.getByRole('combobox', { name: 'Склад' }));
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(options).toEqual(['Все склады', 'Основной склад', 'Север', 'Резерв · отключён']);
  });

  it('the total stays in the column and under it «по складам: …» of the ACTIVE warehouses only, named in the title and the accessible name', async () => {
    await ready();
    await screen.findAllByTestId('admin-product-breakdown');
    expect(stockOf('Улун')).toContain('54 шт.');
    const line = within(card('Улун')).getByTestId('admin-product-breakdown');
    expect(line).toHaveTextContent('по складам: 40 · 14');
    expect(line).toHaveAttribute('aria-label', 'Основной склад: 40, Север: 14'); // the disabled «Резерв» (6) is neither shown nor counted
    expect(line).toHaveAttribute('title', 'Основной склад: 40, Север: 14');
    expect(within(card('Кружка')).getByTestId('admin-product-breakdown')).toHaveTextContent('по складам: 5 · 0');
    expect(within(card('Чайник')).getByTestId('admin-product-breakdown')).toHaveTextContent('по складам: 0 · 0');
    // Only the ACTIVE variants count: the variant «Б» holds nothing.
    expect(within(card('Набор')).getByTestId('admin-product-breakdown')).toHaveTextContent('по складам: 3 · 0');
  });

  it('with one active warehouse the line is not drawn', async () => {
    whApi.fetchWarehouses.mockResolvedValue([wh('wa', 'Основной склад', 0), wh('wb', 'Север', 1, false)]);
    await ready();
    await screen.findAllByTestId('admin-product');
    expect(screen.queryByTestId('admin-product-breakdown')).not.toBeInTheDocument();
  });

  it('five active warehouses: three numbers and «ещё 2»; the title names all five', async () => {
    const five = ['Основной склад', 'Север', 'Юг', 'Запад', 'Восток'].map((name, i) => wh(`w${i}`, name, i));
    whApi.fetchWarehouses.mockResolvedValue(five);
    whApi.fetchWarehouseStock.mockResolvedValue(five.map((w, i) => row('v1', w.id, [40, 14, 0, 7, 9][i]!)));
    await ready();
    const line = await within((await screen.findAllByTestId('admin-product')).find((li) => within(li).queryByText('Улун'))!).findByTestId('admin-product-breakdown');
    expect(line).toHaveTextContent('по складам: 40 · 14 · 0 · ещё 2');
    expect(line).toHaveAttribute('aria-label', 'Основной склад: 40, Север: 14, Юг: 0, Запад: 7, Восток: 9');
  });

  it('a product without variants has no line and says «вариантов нет»', async () => {
    api.fetchAdminProducts.mockResolvedValue([...PRODUCTS, product('p5', 'Пустой', 'tea', [])]);
    await ready();
    await screen.findAllByTestId('admin-product-breakdown');
    expect(within(card('Пустой')).queryByTestId('admin-product-breakdown')).not.toBeInTheDocument();
    expect(stockOf('Пустой')).toBe('вариантов нет');
  });
});

describe('ProductsPage, a warehouse chosen', () => {
  it('choosing a warehouse writes `warehouse`, shows the stock of THAT warehouse, «Нет в наличии» where it is 0, and no breakdown', async () => {
    const user = userEvent.setup();
    const router = await ready();
    await pick(user, 'Склад', 'Север');
    expect(search(router)).toBe('?warehouse=wb');
    expect(screen.getByRole('combobox', { name: 'Склад' })).toHaveTextContent('Север');
    expect(stockOf('Улун')).toBe('14 шт.');
    expect(stockOf('Кружка')).toContain('0 шт.');
    expect(stockOf('Кружка')).toContain('Нет в наличии');
    expect(stockOf('Чайник')).toContain('Нет в наличии');
    expect(stockOf('Улун')).not.toContain('Нет в наличии');
    // Variant «А» is out at «Север»; so is «Б»: the whole product.
    expect(stockOf('Набор')).toContain('Нет в наличии');
    expect(screen.queryByTestId('admin-product-breakdown')).not.toBeInTheDocument();
  });

  it('?warehouse=wa shows the stock of «Основной склад»; one variant of two out says «1 вар. нет в наличии»', async () => {
    await ready(`${PATH}?warehouse=wa`);
    expect(stockOf('Улун')).toBe('40 шт.');
    expect(stockOf('Набор')).toContain('3 шт.');
    expect(stockOf('Набор')).toContain('1 вар. нет в наличии');
  });

  it('«Только нет в наличии» follows the chosen warehouse', async () => {
    await ready(`${PATH}?warehouse=wb&stock=out`);
    expect(names()).toEqual(['Кружка', 'Чайник', 'Набор']);
  });

  it('the sort «Мало на складе» and the counters of the categories follow the chosen warehouse', async () => {
    await ready(`${PATH}?warehouse=wa&sort=stock_asc`);
    expect(names()).toEqual(['Чайник', 'Набор', 'Кружка', 'Улун']);
    const chips = within(screen.getByRole('group', { name: 'Категории' })).getAllByRole('button').map((b) => b.textContent);
    expect(chips).toEqual(['Все 4', 'Чай 2', 'Посуда 2']);
  });

  it('the counters of the chips under «Только нет в наличии» are those of the warehouse', async () => {
    await ready(`${PATH}?warehouse=wa&stock=out`);
    const chips = within(screen.getByRole('group', { name: 'Категории' })).getAllByRole('button').map((b) => b.textContent);
    expect(chips).toEqual(['Все 2', 'Чай 1', 'Посуда 1']); // Набор (variant «Б») and Чайник
    expect(names()).toEqual(['Чайник', 'Набор']);
  });

  it('a disabled warehouse can be chosen: its stock shows', async () => {
    await ready(`${PATH}?warehouse=wc`);
    expect(screen.getByRole('combobox', { name: 'Склад' })).toHaveTextContent('Резерв · отключён');
    expect(stockOf('Улун')).toBe('6 шт.');
  });

  it('an unknown id in the address means «Все склады», and the next change drops it from the address', async () => {
    const user = userEvent.setup();
    const router = await ready(`${PATH}?warehouse=gone`);
    expect(screen.getByRole('combobox', { name: 'Склад' })).toHaveTextContent('Все склады');
    expect(stockOf('Улун')).toContain('54 шт.');
    expect(screen.queryByRole('button', { name: 'Сбросить' })).not.toBeInTheDocument();
    await pick(user, 'Сортировка', 'По названию');
    expect(search(router)).toBe('?sort=name');
  });

  it('«Сбросить» takes the warehouse back to «Все склады» and clears the address', async () => {
    const user = userEvent.setup();
    const router = await ready(`${PATH}?warehouse=wb&stock=out`);
    await user.click(screen.getByRole('button', { name: 'Сбросить' }));
    expect(search(router)).toBe('');
    expect(screen.getByRole('combobox', { name: 'Склад' })).toHaveTextContent('Все склады');
    expect(stockOf('Улун')).toContain('54 шт.');
  });

  it('nothing found at the chosen warehouse: the empty state offers «Сбросить»', async () => {
    const user = userEvent.setup();
    const router = await ready(`${PATH}?warehouse=wa&q=нету`);
    const empty = screen.getByTestId('products-empty');
    expect(empty).toHaveTextContent('Ничего не найдено');
    await user.click(within(empty).getByRole('button', { name: 'Сбросить' }));
    expect(search(router)).toBe('');
    expect(screen.getAllByTestId('admin-product')).toHaveLength(4);
  });

  it('choosing «Все склады» again clears `warehouse`', async () => {
    const user = userEvent.setup();
    const router = await ready(`${PATH}?warehouse=wb`);
    await pick(user, 'Склад', 'Все склады');
    expect(search(router)).toBe('');
  });

  it('other parameters of the address stay when the warehouse changes', async () => {
    const user = userEvent.setup();
    const router = await ready(`${PATH}?utm=1`);
    await pick(user, 'Склад', 'Основной склад');
    expect(search(router)).toBe('?warehouse=wa&utm=1');
  });
});

describe('ProductsPage while the warehouses are not there', () => {
  it('loading: a skeleton in place of the Select, the list shows the totals; the `warehouse` of the address is kept when another filter changes', async () => {
    const user = userEvent.setup();
    let release!: (list: Warehouse[]) => void;
    whApi.fetchWarehouses.mockReturnValue(new Promise<Warehouse[]>((resolve) => (release = resolve)));
    const router = renderProducts(`${PATH}?warehouse=wb&q=улун`);
    await screen.findAllByTestId('admin-product');
    expect(screen.getByTestId('warehouse-filter-loading')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Склад' })).not.toBeInTheDocument();
    expect(stockOf('Улун')).toBe('54 шт.'); // the total, not a number of another warehouse
    expect(screen.queryByTestId('admin-product-breakdown')).not.toBeInTheDocument();

    await pick(user, 'Сортировка', 'По названию');
    expect(search(router)).toBe('?q=%D1%83%D0%BB%D1%83%D0%BD&warehouse=wb&sort=name'); // not lost

    await act(async () => release(WAREHOUSES));
    const select = await screen.findByRole('combobox', { name: 'Склад' });
    expect(select).toHaveTextContent('Север');
    expect(stockOf('Улун')).toBe('14 шт.');
    expect(screen.queryByTestId('warehouse-filter-loading')).not.toBeInTheDocument();
  });

  it('loading: the panel offers the other fields as usual', async () => {
    whApi.fetchWarehouses.mockReturnValue(new Promise(() => {}));
    renderProducts();
    await screen.findAllByTestId('admin-product');
    expect(screen.getAllByRole('combobox').map((c) => c.id)).toEqual(['p-status', 'p-sort']);
  });

  it('failed: «Остатки по складам не загрузились.» and «Повторить»; the list shows the totals and keeps the address; the retry brings the Select', async () => {
    const user = userEvent.setup();
    whApi.fetchWarehouses.mockRejectedValueOnce(new Error('network'));
    const router = renderProducts(`${PATH}?warehouse=wb`);
    const alert = await screen.findByTestId('warehouse-filter-error');
    expect(alert).toHaveTextContent('Остатки по складам не загрузились.');
    expect(stockOf('Улун')).toBe('54 шт.'); // no numbers of another warehouse
    expect(screen.queryByTestId('admin-product-breakdown')).not.toBeInTheDocument();

    await pick(user, 'Сортировка', 'По названию');
    expect(search(router)).toBe('?warehouse=wb&sort=name');

    await user.click(within(alert).getByRole('button', { name: 'Повторить' }));
    const select = await screen.findByRole('combobox', { name: 'Склад' });
    expect(select).toHaveTextContent('Север');
    expect(stockOf('Улун')).toBe('14 шт.');
    expect(screen.queryByTestId('warehouse-filter-error')).not.toBeInTheDocument();
  });

  it('failed stock (the warehouses came): the same state, the list is not broken', async () => {
    whApi.fetchWarehouseStock.mockRejectedValue(new Error('network'));
    renderProducts();
    expect(await screen.findByTestId('warehouse-filter-error')).toBeInTheDocument();
    await waitFor(() => expect(names()).toHaveLength(4));
  });
});
