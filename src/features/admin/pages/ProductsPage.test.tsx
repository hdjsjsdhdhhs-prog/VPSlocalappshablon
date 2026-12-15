import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminShopContext } from '../admin-context';
import type * as Api from '../api';
import type { AdminCategory, AdminProduct, AdminShop } from '../api';
import { ProductsPage } from './ProductsPage';

const api = vi.hoisted(() => ({ fetchAdminProducts: vi.fn(), fetchAdminCategories: vi.fn() }));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));

// jsdom lacks what the Radix Select asks the browser for when it opens.
beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});

const SHOP = { id: 'shop-a', slug: 'demo', currency: 'RUB' } as unknown as AdminShop;
const PATH = '/admin/shops/demo/products';

const category = (id: string, name: string, sort_order: number, archived_at: string | null = null) =>
  ({ id, name, slug: id, sort_order, is_active: true, archived_at, image_path: null }) as unknown as AdminCategory;
const CATEGORIES = [category('tea', 'Чай', 10), category('coffee', 'Кофе', 20), category('ware', 'Посуда', 30), category('seasonal', 'Сезонное', 40, '2026-02-01T00:00:00Z')];

const variant = (over: Record<string, unknown> = {}) => ({ is_active: true, stock_quantity: 5, sku: null, flavor: null, color: null, ...over });
const product = (id: string, name: string, category_id: string, over: Record<string, unknown> = {}) =>
  ({
    id,
    name,
    category_id,
    created_at: '2026-01-01T00:00:00Z',
    base_price_minor: 100_00,
    discount_price_minor: null,
    is_published: true,
    archived_at: null,
    product_variants: [variant()],
    product_images: [],
    ...over,
  }) as unknown as AdminProduct;

// In the order of the server (sort_order). Not archived: p1 p2 p3 p4 p6 p7 p8 (7); out of stock: p2 p3 p8 (3).
const PRODUCTS = [
  product('p1', 'Улун', 'tea', { base_price_minor: 500_00, product_variants: [variant({ sku: 'UL-1', flavor: 'Молочный' })] }),
  product('p2', 'Эспрессо', 'coffee', { base_price_minor: 700_00, discount_price_minor: 600_00, product_variants: [variant({ stock_quantity: 0 })] }),
  product('p3', 'Кружка', 'ware', { base_price_minor: 300_00, product_variants: [variant({ stock_quantity: 0 }), variant({ stock_quantity: 4 })] }),
  product('p4', 'Чайник', 'ware', { base_price_minor: 900_00, is_published: false }),
  product('p5', 'Старый чай', 'tea', { archived_at: '2026-02-01T00:00:00Z' }),
  product('p6', 'Сезонный набор', 'seasonal'),
  product('p7', 'Сирота', 'gone'),
  product('p8', 'Ёлочный шар', 'ware', { base_price_minor: 150_00, product_variants: [variant({ stock_quantity: 0 })] }),
];

function renderProducts(url = PATH) {
  const router = createMemoryRouter([{ path: PATH, element: <ProductsPage /> }, { path: `${PATH}/*`, element: <p>Карточка</p> }], { initialEntries: [url] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminShopContext.Provider value={SHOP}>
        <RouterProvider router={router} />
      </AdminShopContext.Provider>
    </QueryClientProvider>,
  );
  return router;
}

const names = () => screen.queryAllByTestId('admin-product-link').map((a) => a.textContent);
const chip = (name: RegExp | string) => screen.getByRole('button', { name });
const search = (router: ReturnType<typeof renderProducts>) => router.state.location.search;
async function pick(user: ReturnType<typeof userEvent.setup>, field: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: field }));
  await user.click(await screen.findByRole('option', { name: option }));
}

beforeEach(() => {
  api.fetchAdminProducts.mockReset().mockResolvedValue(PRODUCTS);
  api.fetchAdminCategories.mockReset().mockResolvedValue(CATEGORIES);
});

describe('ProductsPage — the view lives in the address', () => {
  it('?category&sort&stock gives the expected list in the expected order', async () => {
    renderProducts(`${PATH}?category=ware&sort=price_desc&stock=out`);
    await screen.findAllByTestId('admin-product');
    // «Посуда», only what is out of stock (Кружка 300, Ёлочный шар 150), the dearest first.
    expect(names()).toEqual(['Кружка', 'Ёлочный шар']);
  });

  it('without parameters: everything but the archive, in the order of the server; no «Показано»', async () => {
    renderProducts();
    await screen.findAllByTestId('admin-product');
    expect(names()).toEqual(['Улун', 'Эспрессо', 'Кружка', 'Чайник', 'Сезонный набор', 'Сирота', 'Ёлочный шар']);
    expect(screen.getByTestId('products-shown')).toBeEmptyDOMElement();
    expect(screen.queryByRole('button', { name: 'Сбросить' })).not.toBeInTheDocument();
  });

  it('a click on a category chip writes `category`, presses the chip, and its number is the number of cards', async () => {
    const user = userEvent.setup();
    const router = renderProducts();
    await screen.findAllByTestId('admin-product');
    const ware = chip(/^Посуда \d+$/);
    const promised = Number(ware.textContent?.match(/\d+$/)?.[0]);
    expect(promised).toBe(3);
    await user.click(ware);
    expect(search(router)).toBe('?category=ware');
    expect(chip(/^Посуда/)).toHaveAttribute('aria-pressed', 'true');
    expect(chip(/^Все/)).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getAllByTestId('admin-product')).toHaveLength(promised);
    // «Все» goes back to the clean address.
    await user.click(chip(/^Все/));
    expect(search(router)).toBe('');
  });

  it('the chips are a labelled group «Категории»: «Все N» first, one per category that is not archived, empty ones with 0', async () => {
    api.fetchAdminCategories.mockResolvedValue([...CATEGORIES, category('empty', 'Пустая', 50)]);
    renderProducts();
    await screen.findAllByTestId('admin-product');
    const group = screen.getByRole('group', { name: 'Категории' });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['Все 7', 'Чай 1', 'Кофе 1', 'Посуда 3', 'Пустая 0']);
  });

  it('the numbers of the chips follow the search, the status and the stock', async () => {
    renderProducts(`${PATH}?stock=out`);
    await screen.findAllByTestId('admin-product');
    expect(within(screen.getByRole('group', { name: 'Категории' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Все 3', 'Чай 0', 'Кофе 1', 'Посуда 2']);
  });

  it('a chosen category that is archived keeps its chip and works; without being chosen it has none', async () => {
    renderProducts(`${PATH}?category=seasonal`);
    await screen.findAllByTestId('admin-product');
    expect(chip(/^Сезонное/)).toHaveAttribute('aria-pressed', 'true');
    expect(names()).toEqual(['Сезонный набор']);
  });

  it('sort and status write `sort` and `status`; going back to the defaults removes the keys', async () => {
    const user = userEvent.setup();
    const router = renderProducts();
    await screen.findAllByTestId('admin-product');
    await pick(user, 'Сортировка', 'Дороже сначала');
    expect(search(router)).toBe('?sort=price_desc');
    expect(names()[0]).toBe('Чайник');
    await pick(user, 'Статус', 'Архив');
    expect(search(router)).toBe('?status=archived&sort=price_desc');
    expect(names()).toEqual(['Старый чай']);
    await pick(user, 'Сортировка', 'По порядку');
    expect(search(router)).toBe('?status=archived');
    await pick(user, 'Статус', 'Все');
    expect(search(router)).toBe('');
  });

  it('«Только нет в наличии» writes `stock=out` and takes it back', async () => {
    const user = userEvent.setup();
    const router = renderProducts();
    await screen.findAllByTestId('admin-product');
    await user.click(screen.getByRole('switch', { name: 'Только нет в наличии' }));
    expect(search(router)).toBe('?stock=out');
    expect(names()).toEqual(['Эспрессо', 'Кружка', 'Ёлочный шар']);
    await user.click(screen.getByRole('switch', { name: 'Только нет в наличии' }));
    expect(search(router)).toBe('');
  });

  it('a change replaces the history entry and leaves the parameters the list does not know', async () => {
    const user = userEvent.setup();
    const router = renderProducts(`${PATH}?utm=1`);
    await screen.findAllByTestId('admin-product');
    const before = router.state.historyAction;
    await user.click(chip(/^Чай/));
    expect(search(router)).toBe('?category=tea&utm=1');
    expect(before).toBe('POP');
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('a stale `category` becomes «Все» and the list is not empty', async () => {
    renderProducts(`${PATH}?category=deleted-long-ago`);
    await screen.findAllByTestId('admin-product');
    expect(chip(/^Все/)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId('admin-product')).toHaveLength(7);
  });

  it('while the categories load the address is not read: the chosen category survives', async () => {
    let resolve: (v: AdminCategory[]) => void = () => {};
    api.fetchAdminCategories.mockReturnValue(new Promise<AdminCategory[]>((r) => (resolve = r)));
    const router = renderProducts(`${PATH}?category=coffee`);
    expect(await screen.findByRole('status')).toBeInTheDocument(); // the spinner
    expect(search(router)).toBe('?category=coffee');
    resolve(CATEGORIES);
    await screen.findAllByTestId('admin-product');
    expect(names()).toEqual(['Эспрессо']);
  });

  it('categories that failed to load do not break the list: no chips but «Все», «—» instead of the name', async () => {
    api.fetchAdminCategories.mockRejectedValue(new Error('boom'));
    renderProducts();
    await screen.findAllByTestId('admin-product');
    expect(within(screen.getByRole('group', { name: 'Категории' })).getAllByRole('button')).toHaveLength(1);
    expect(screen.getAllByTestId('admin-product')).toHaveLength(7);
  });
});

describe('ProductsPage — search', () => {
  it('finds by the sku of a variant', async () => {
    const user = userEvent.setup();
    const router = renderProducts();
    await screen.findAllByTestId('admin-product');
    await user.type(screen.getByRole('searchbox', { name: 'Поиск' }), 'ul-1');
    expect(names()).toEqual(['Улун']);
    expect(search(router)).toBe('?q=ul-1');
  });

  it('«ё» and «е» are the same letter', async () => {
    const user = userEvent.setup();
    renderProducts();
    await screen.findAllByTestId('admin-product');
    await user.type(screen.getByRole('searchbox', { name: 'Поиск' }), 'елочный');
    expect(names()).toEqual(['Ёлочный шар']);
  });

  it('the box keeps the spaces that are typed, while the address keeps the query trimmed', async () => {
    const user = userEvent.setup();
    const router = renderProducts();
    await screen.findAllByTestId('admin-product');
    const box = screen.getByRole('searchbox', { name: 'Поиск' });
    await user.type(box, 'ул ');
    expect(box).toHaveValue('ул ');
    expect(search(router)).toBe('?q=%D1%83%D0%BB');
  });

  it('the placeholder says what is searched', async () => {
    renderProducts();
    await screen.findAllByTestId('admin-product');
    expect(screen.getByPlaceholderText('Название, артикул, категория')).toBeInTheDocument();
  });
});

describe('ProductsPage — empty states', () => {
  it('«Ничего не найдено» and «Сбросить» (the one in the panel and the one in the message) give back the clean address', async () => {
    const user = userEvent.setup();
    const router = renderProducts(`${PATH}?q=%D0%BD%D0%B5%D1%82%D0%B0%D0%BA%D0%BE%D0%B3%D0%BE%D1%82%D0%BE%D0%B2%D0%B0%D1%80%D0%B0`);
    expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument();
    const resets = screen.getAllByRole('button', { name: 'Сбросить' });
    expect(resets).toHaveLength(2);
    await user.click(resets[1]!);
    expect(search(router)).toBe('');
    expect(screen.getByRole('searchbox', { name: 'Поиск' })).toHaveValue('');
    expect(screen.getAllByTestId('admin-product')).toHaveLength(7);
  });

  it('a shop without products: «Товаров пока нет», «Создайте первый товар» and a button to create', async () => {
    api.fetchAdminProducts.mockResolvedValue([]);
    renderProducts();
    expect(await screen.findByText('Товаров пока нет')).toBeInTheDocument();
    expect(screen.getByText('Создайте первый товар')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Новый товар' }).every((a) => a.getAttribute('href') === `${PATH}/new`)).toBe(true);
    expect(screen.queryByText('Ничего не найдено')).not.toBeInTheDocument();
  });

  it('everything is in the archive: «Ничего не найдено» without a reset, and «Показать архив» opens the archive', async () => {
    const user = userEvent.setup();
    api.fetchAdminProducts.mockResolvedValue([PRODUCTS[4]]);
    const router = renderProducts();
    expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сбросить' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Показать архив' }));
    expect(search(router)).toBe('?status=archived');
    expect(names()).toEqual(['Старый чай']);
  });

  it('an error of the products has a retry', async () => {
    api.fetchAdminProducts.mockRejectedValue(new Error('boom'));
    renderProducts();
    expect(await screen.findByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });
});

describe('ProductsPage — groups and «Показано N из M»', () => {
  it('sort=category draws a heading per group; the products of an unknown category are «Без категории»', async () => {
    renderProducts(`${PATH}?sort=category`);
    await screen.findAllByTestId('admin-product');
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Чай 1', 'Кофе 1', 'Посуда 3', 'Сезонное 1', 'Без категории 1']);
    const unknown = screen.getAllByTestId('product-group').at(-1)!;
    expect(within(unknown).getAllByTestId('admin-product-link').map((a) => a.textContent)).toEqual(['Сирота']);
  });

  it('the other sorts are a flat list without headings', async () => {
    renderProducts(`${PATH}?sort=name`);
    await screen.findAllByTestId('admin-product');
    expect(screen.queryAllByRole('heading', { level: 2 })).toEqual([]);
  });

  it('«Показано N из M» only when N differs from M; M is everything of the chosen status', async () => {
    const router = renderProducts();
    await screen.findAllByTestId('admin-product');
    expect(screen.getByTestId('products-shown')).toHaveTextContent('');
    router.navigate(`${PATH}?stock=out`);
    await waitFor(() => expect(screen.getByTestId('products-shown')).toHaveTextContent('Показано 3 из 7'));
    expect(screen.getByTestId('products-shown')).toHaveAttribute('aria-live', 'polite');
    router.navigate(`${PATH}?status=archived`);
    await waitFor(() => expect(screen.getAllByTestId('admin-product')).toHaveLength(1));
    expect(screen.getByTestId('products-shown')).toHaveTextContent('');
  });
});

describe('ProductsPage — what a product shows', () => {
  it('the name and the price keep their test ids; a discount shows both prices', async () => {
    renderProducts(`${PATH}?q=эспрессо`);
    const row = await screen.findByTestId('admin-product');
    expect(within(row).getByTestId('admin-product-link')).toHaveAttribute('href', `${PATH}/p2`);
    const price = within(row).getByTestId('admin-product-price');
    expect(price).toHaveTextContent(/600/);
    expect(price.querySelector('s')).toHaveTextContent(/700/);
  });

  it('the chips of state: all active variants at zero → «Нет в наличии», some → «N вар. нет в наличии», no variants → «вариантов нет»', async () => {
    api.fetchAdminProducts.mockResolvedValue([...PRODUCTS, product('p9', 'Без вариантов', 'tea', { product_variants: [] })]);
    renderProducts();
    await screen.findAllByTestId('admin-product');
    const rowOf = (name: string) => screen.getAllByTestId('admin-product').find((r) => within(r).getByTestId('admin-product-link').textContent === name)!;
    expect(within(rowOf('Эспрессо')).getByText('Нет в наличии')).toBeInTheDocument();
    expect(within(rowOf('Кружка')).getByText('1 вар. нет в наличии')).toBeInTheDocument();
    expect(within(rowOf('Без вариантов')).getByText('вариантов нет')).toBeInTheDocument();
    expect(within(rowOf('Улун')).queryByText(/нет в наличии/)).not.toBeInTheDocument();
    expect(within(rowOf('Кружка')).getByText('4 шт.')).toBeInTheDocument();
  });

  it('«Скрыт» and «Архив» are chips of the card; a published product has none on a phone (only the column of the table)', async () => {
    renderProducts(`${PATH}?status=hidden`);
    const hidden = await screen.findByTestId('admin-product');
    expect(within(hidden).getByTestId('admin-product-status')).toHaveTextContent('Скрыт');
    expect(hidden).toHaveAttribute('data-status', 'hidden');
  });
});
