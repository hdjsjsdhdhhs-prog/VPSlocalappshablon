import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import { toast } from 'sonner';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatMoney } from '@/domain/money';
import { AdminShopContext } from '../admin-context';
import type * as Api from '../api';
import type * as ProductCreate from '../product-create';
import type { AdminCategory, AdminProduct, AdminShop } from '../api';
import { createProductFlow, newCreateProgress, type CreateOutcome, type CreateProgress } from '../product-create';
import { SaveBar, SaveBarProvider } from '../save-bar';
import { ProductEditPage } from './ProductEditPage';
import { ProductsPage } from './ProductsPage';

const variant = (id: string, flavor: string, price: number | null) => ({
  id,
  shop_id: 'shop',
  product_id: 'p1',
  flavor,
  color: null,
  sku: null,
  price_override_minor: price,
  stock_quantity: 5,
  stock_status: 'in_stock',
  is_active: true,
  sort_order: 0,
  seed_key: null,
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
});

let product: AdminProduct;
const api = vi.hoisted(() => ({
  fetchAdminProduct: vi.fn(),
  fetchAdminProducts: vi.fn(),
  fetchAdminCategories: vi.fn(),
  saveProductWithPrice: vi.fn(),
  updateProduct: vi.fn(),
  deleteProduct: vi.fn(),
  syncVariantPricesToProduct: vi.fn(),
  createVariant: vi.fn(),
  updateVariant: vi.fn(),
  setVariantStock: vi.fn(),
  insertProduct: vi.fn(),
  fetchProductVariantRefs: vi.fn(),
  insertVariantsBatch: vi.fn(),
  addProductImage: vi.fn(),
}));
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));

const media = vi.hoisted(() => ({ prepareImage: vi.fn(), uploadShopImage: vi.fn() }));
vi.mock('../media', () => ({ ImageValidationError: class extends Error {}, ...media }));

vi.mock('../components/ProductImagesEditor', () => ({ ProductImagesEditor: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
// The real flow stays the default; a test can answer with an outcome of its own for one call.
vi.mock('../product-create', async (importOriginal) => {
  const actual = await importOriginal<typeof ProductCreate>();
  return { ...actual, createProductFlow: vi.fn(actual.createProductFlow) };
});

const shop = { id: 'shop', slug: 'noir-vapor', currency: 'RUB' } as AdminShop;
const BASE = '/admin/shops/noir-vapor';

// Radix Switch measures itself with ResizeObserver, and the Select asks the browser for pointer capture; jsdom has neither.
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
  URL.createObjectURL = vi.fn((f: Blob) => `blob:${(f as File).name}`);
  URL.revokeObjectURL = vi.fn();
});

const category = (id: string, name: string, archived_at: string | null = null) =>
  ({ id, name, slug: id, sort_order: 1, is_active: true, archived_at, image_path: null }) as unknown as AdminCategory;

/** The shell's bar around the page, in a data router (the guard of the bar needs one). */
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

function renderAt(url: string, state?: unknown) {
  const router = createMemoryRouter(
    [
      {
        path: BASE,
        element: <Shell />,
        children: [
          { path: 'products', element: <ProductsPage /> },
          { path: 'products/:productId', element: <ProductEditPage /> },
        ],
      },
    ],
    { initialEntries: [state === undefined ? url : { pathname: url.split('?')[0]!, search: url.includes('?') ? `?${url.split('?')[1]}` : '', state }] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminShopContext.Provider value={shop}>
        <RouterProvider router={router} />
      </AdminShopContext.Provider>
    </QueryClientProvider>,
  );
  return router;
}
const renderPage = () => renderAt(`${BASE}/products/p1`);
const renderNew = () => renderAt(`${BASE}/products/new`);

const barSave = () => screen.getByTestId('save-bar-save');
const barStatus = () => screen.getByTestId('save-bar-status');

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(api).forEach((m) => m.mockReset());
  media.prepareImage.mockReset().mockImplementation(async (f: File) => f);
  media.uploadShopImage.mockReset().mockImplementation(async (_shop: string, _entity: string, _id: string, f: File) => `shop/product/${f.name}`);
  product = {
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
    product_variants: [variant('a', 'Мята', null), variant('b', 'Черника', 74000)],
    product_images: [],
  } as unknown as AdminProduct;
  api.fetchAdminProduct.mockImplementation(async () => product);
  api.fetchAdminProducts.mockImplementation(async () => [product]);
  api.fetchAdminCategories.mockResolvedValue([category('c', 'Жидкости'), category('old', 'Старое', '2026-01-01T00:00:00Z')]);
  api.saveProductWithPrice.mockImplementation(async (id: string) => ({ id }));
});

describe('ProductEditPage: one price per product', () => {
  it('has a single product price field and no price fields on variants', async () => {
    renderPage();
    expect(await screen.findByTestId('product-price-input')).toHaveValue('690');
    expect(screen.getAllByTestId('variant-row')).toHaveLength(2);
    expect(screen.queryByLabelText(/Цена варианта|Цена нового варианта/)).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Цена' })).not.toBeInTheDocument();
  });

  it('the variants block shows no price at all and offers no way to set one', async () => {
    renderPage();
    await screen.findAllByTestId('variant-row');
    const rows = screen.getAllByTestId('variant-row');
    for (const row of rows) {
      expect(row.querySelectorAll('input')).toHaveLength(4); // вкус, цвет, SKU, остаток
      expect(row).not.toHaveTextContent(/₽|740/);
    }
    expect(screen.queryByText(/отдельная цена|Сбросить к цене товара/)).not.toBeInTheDocument();
    expect(screen.getByText('Одна цена для всех вкусов и цветов товара.')).toBeInTheDocument();
  });

  it('a new variant is created without a price of its own; saving a row never sends a price', async () => {
    api.createVariant.mockResolvedValue({ id: 'new' });
    api.updateVariant.mockResolvedValue({});
    renderPage();
    await userEvent.type(await screen.findByLabelText('Новый вкус'), 'Персик');
    await userEvent.clear(screen.getByLabelText('Остаток нового варианта'));
    await userEvent.type(screen.getByLabelText('Остаток нового варианта'), '7');
    await userEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    expect(api.createVariant).toHaveBeenCalledWith('shop', 'p1', { flavor: 'Персик', color: null, sku: null, is_active: true }, 7);

    const [first] = screen.getAllByLabelText('SKU');
    await userEvent.type(first!, 'NS-MINT');
    await userEvent.click(screen.getAllByTestId('variant-save')[0]!);
    expect(api.updateVariant).toHaveBeenCalledTimes(1);
    expect(api.updateVariant.mock.calls[0]![1]).not.toHaveProperty('price_override_minor');
    expect(api.setVariantStock).not.toHaveBeenCalled(); // stock untouched
  });

  it('saving the price writes it for the product and synchronizes all its variants in one action', async () => {
    renderPage();
    const price = await screen.findByTestId('product-price-input');
    await userEvent.clear(price);
    await userEvent.type(price, '700');
    await userEvent.click(barSave());
    await waitFor(() => expect(api.saveProductWithPrice).toHaveBeenCalledTimes(1));
    expect(api.saveProductWithPrice).toHaveBeenCalledWith('p1', expect.objectContaining({ base_price_minor: 70000 }));
    // The plain update (which would leave variant prices untouched) is not used for the card.
    expect(api.updateProduct).not.toHaveBeenCalled();
  });

  it('the discount price is optional; a price below the regular one is previewed as on the storefront and saved with the product', async () => {
    renderPage();
    const discount = await screen.findByTestId('product-discount-input');
    expect(screen.getByLabelText(/Цена со скидкой/)).toBe(discount);
    expect(discount).toHaveValue('');
    expect(screen.queryByTestId('product-discount-preview')).not.toBeInTheDocument();

    await userEvent.type(discount, '590');
    const preview = screen.getByTestId('product-discount-preview');
    expect(preview.textContent).toContain(formatMoney(59000, 'RUB'));
    // The regular price is the struck-through one.
    expect(preview.querySelector('s')!.textContent).toBe(formatMoney(69000, 'RUB'));

    await userEvent.click(barSave());
    await waitFor(() => expect(api.saveProductWithPrice).toHaveBeenCalledTimes(1));
    expect(api.saveProductWithPrice).toHaveBeenCalledWith('p1', expect.objectContaining({ base_price_minor: 69000, discount_price_minor: 59000 }));
  });

  it('an existing discount is shown, and clearing the field removes it', async () => {
    product.discount_price_minor = 59000;
    renderPage();
    const discount = await screen.findByTestId('product-discount-input');
    expect(discount).toHaveValue('590');
    await userEvent.clear(discount);
    await userEvent.click(barSave());
    await waitFor(() => expect(api.saveProductWithPrice).toHaveBeenCalledTimes(1));
    expect(api.saveProductWithPrice).toHaveBeenCalledWith('p1', expect.objectContaining({ base_price_minor: 69000, discount_price_minor: null }));
  });

  it.each([
    ['690', 'Цена со скидкой должна быть ниже обычной цены'],
    ['800', 'Цена со скидкой должна быть ниже обычной цены'],
    ['0', 'Цена со скидкой должна быть больше нуля'],
    ['abc', 'Цена в формате 990 или 990,50'],
  ])('a discount of "%s" is refused and nothing is saved', async (value, message) => {
    renderPage();
    await userEvent.type(await screen.findByTestId('product-discount-input'), value);
    await userEvent.click(barSave());
    expect(await screen.findByTestId('product-discount-error')).toHaveTextContent(message);
    expect(screen.queryByTestId('product-discount-preview')).not.toBeInTheDocument();
    expect(api.saveProductWithPrice).not.toHaveBeenCalled();
    // …and the bar says so, and focus goes to the field.
    expect(await screen.findByTestId('save-bar-error')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('product-discount-input')).toHaveFocus());
  });
});

describe('ProductEditPage: the card is saved by the bar of the shell', () => {
  it('has no save button of its own; the bar is off while nothing changed and on after an edit', async () => {
    renderPage();
    const name = await screen.findByLabelText('Название');
    expect(screen.queryByTestId('product-save')).not.toBeInTheDocument();
    expect(barSave()).toHaveTextContent('Сохранить');
    expect(barSave()).toBeDisabled();
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');

    await userEvent.type(name, '!');
    expect(barSave()).toBeEnabled();
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');

    await userEvent.type(name, '{Backspace}');
    expect(barSave()).toBeDisabled(); // back to the stored value: nothing to save
  });

  it('«Сохранить» writes the main fields, the bar says «Сохранено» and goes quiet; the form keeps what was saved', async () => {
    renderPage();
    const name = await screen.findByLabelText('Название');
    await userEvent.type(name, ' 2');
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.saveProductWithPrice).toHaveBeenCalledWith('p1', expect.objectContaining({ name: 'Noir Salt 30 мл 2' }));
    expect(screen.getByLabelText('Название')).toHaveValue('Noir Salt 30 мл 2');
    expect(barSave()).toBeDisabled();
  });

  it('a failed save keeps the edit, shows the reason in the bar and offers «Повторить»', async () => {
    api.saveProductWithPrice.mockRejectedValueOnce(new Error('сеть пропала'));
    renderPage();
    await userEvent.type(await screen.findByLabelText('Название'), ' 2');
    await userEvent.click(barSave());
    expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('сеть пропала');
    expect(screen.getByLabelText('Название')).toHaveValue('Noir Salt 30 мл 2');
    await userEvent.click(barSave());
    await waitFor(() => expect(api.saveProductWithPrice).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
  });

  it('«Отменить» puts the stored values back', async () => {
    renderPage();
    const name = await screen.findByLabelText('Название');
    await userEvent.type(name, ' 2');
    await userEvent.click(screen.getByTestId('save-bar-reset'));
    expect(screen.getByLabelText('Название')).toHaveValue('Noir Salt 30 мл');
    expect(barSave()).toBeDisabled();
  });

  it('a category that is in the archive is not offered', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('combobox', { name: 'Категория' }));
    expect(await screen.findByRole('option', { name: 'Жидкости' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Старое' })).not.toBeInTheDocument();
  });
});

describe('ProductEditPage: back to the list, with its parameters', () => {
  const LIST = `${BASE}/products?q=noir&category=c&status=published&stock=out&sort=price_desc`;
  const out = () => ({ ...product, product_variants: [{ ...variant('a', 'Мята', null), stock_quantity: 0 }, variant('b', 'Черника', null)] }) as unknown as AdminProduct;

  it('a card opened from a filtered list returns to the very same address', async () => {
    product = out();
    const router = renderAt(LIST);
    await userEvent.click(await screen.findByTestId('admin-product-link'));
    await screen.findByLabelText('Название');
    expect(router.state.location.pathname).toBe(`${BASE}/products/p1`);

    await userEvent.click(screen.getByRole('link', { name: '← Все товары' }));
    await screen.findByTestId('admin-product-link');
    expect(router.state.location.pathname).toBe(`${BASE}/products`);
    expect(router.state.location.search).toBe('?q=noir&category=c&status=published&stock=out&sort=price_desc');
  });

  it('the parameters the list does not own come back too', async () => {
    product = out();
    const router = renderAt(`${LIST}&utm=1`);
    await userEvent.click(await screen.findByTestId('admin-product-link'));
    await screen.findByLabelText('Название');
    await userEvent.click(screen.getByRole('link', { name: '← Все товары' }));
    await screen.findByTestId('admin-product-link');
    expect(router.state.location.search).toBe('?q=noir&category=c&status=published&stock=out&sort=price_desc&utm=1');
  });

  it('a card opened by its own address (no state) returns to the clean list', async () => {
    renderPage();
    const link = await screen.findByRole('link', { name: '← Все товары' });
    expect(link).toHaveAttribute('href', `${BASE}/products`);
  });

  it('a state that is not an address is ignored', async () => {
    renderAt(`${BASE}/products/p1`, { listSearch: 'https://evil.example/#x' });
    const link = await screen.findByRole('link', { name: '← Все товары' });
    expect(link).toHaveAttribute('href', `${BASE}/products`);
  });

  it('after the product is deleted the page returns to the same list view', async () => {
    product = out();
    api.deleteProduct.mockResolvedValue({ id: 'p1', deleted: true, unused_media: [], media: { removed: 0, failed: false } });
    const router = renderAt(LIST);
    await userEvent.click(await screen.findByTestId('admin-product-link'));
    await userEvent.click(await screen.findByTestId('product-delete'));
    await userEvent.click(await screen.findByTestId('product-delete-dialog-confirm'));
    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
    expect(router.state.location.search).toBe('?q=noir&category=c&status=published&stock=out&sort=price_desc');
  });

  it('unsaved edits of a card that has just been deleted do not stop the way back with a question', async () => {
    api.deleteProduct.mockResolvedValue({ id: 'p1', deleted: true, unused_media: [], media: { removed: 0, failed: false } });
    const router = renderPage();
    await userEvent.type(await screen.findByLabelText('Название'), ' 2');
    await userEvent.click(screen.getByTestId('product-delete'));
    await userEvent.click(await screen.findByTestId('product-delete-dialog-confirm'));
    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
    expect(screen.queryByTestId('unsaved-dialog')).not.toBeInTheDocument();
  });
});

// ---- a new product ------------------------------------------------------------------------------------------

const file = (name: string) => new File([name], name, { type: 'image/webp' });

async function pickCategory(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('combobox', { name: 'Категория' }));
  await user.click(await screen.findByRole('option', { name: 'Жидкости' }));
}
const rowN = (n: number) => screen.getAllByTestId('draft-variant')[n]!;
const photoSrcs = () => screen.getAllByTestId('draft-photo').map((li) => li.querySelector('img')!.getAttribute('src'));

async function fillMain(user: ReturnType<typeof userEvent.setup>, over: { name?: string; price?: string; discount?: string } = {}) {
  await user.type(screen.getByLabelText('Название'), over.name ?? 'Клубничный йогурт');
  await pickCategory(user);
  await user.type(screen.getByTestId('product-price-input'), over.price ?? '890');
  if (over.discount) await user.type(screen.getByTestId('product-discount-input'), over.discount);
}

const lastFlow = () => vi.mocked(createProductFlow).mock.calls.at(-1)!;

describe('a new product: one page, one «Создать товар»', () => {
  it('shows the three sections in order, one «Основной вариант», no price on the variants and the note about the photos', async () => {
    renderNew();
    await screen.findByLabelText('Название');
    // The page title («Новый товар») is the heading of the shell, not of the page.
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Основное', 'Фото', 'Варианты и остатки']);
    expect(screen.getByRole('form', { name: 'Новый товар' })).toBeInTheDocument();
    expect(screen.getAllByTestId('draft-variant')).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'Основной вариант' })).toBeInTheDocument();
    expect(within(rowN(0)).queryByLabelText(/Цена/)).not.toBeInTheDocument();
    expect(within(rowN(0)).getByLabelText('Остаток')).toHaveValue('0');
    expect(screen.getByText('Фото загрузятся при создании товара.')).toBeInTheDocument();
    expect(screen.queryByTestId('product-save')).not.toBeInTheDocument();
    expect(barSave()).toHaveTextContent('Создать товар');
    expect(barSave()).toBeDisabled(); // nothing typed yet
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
  });

  it('offers only categories that are not archived', async () => {
    const user = userEvent.setup();
    renderNew();
    await user.click(await screen.findByRole('combobox', { name: 'Категория' }));
    expect(await screen.findByRole('option', { name: 'Жидкости' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Старое' })).not.toBeInTheDocument();
  });

  it('the whole flow: product, variants with stock and photos are written by one press, then the list with the new one first', async () => {
    const user = userEvent.setup();
    api.insertProduct.mockResolvedValue({ id: 'p9' });
    api.fetchProductVariantRefs.mockResolvedValue([]);
    api.insertVariantsBatch.mockImplementation(async (_s: string, _p: string, rows: Array<{ flavor: string | null; color: string | null }>) =>
      rows.map((r, i) => ({ id: `v${i}`, flavor: r.flavor, color: r.color })),
    );
    api.setVariantStock.mockResolvedValue(undefined);
    api.addProductImage.mockResolvedValue({});
    const router = renderNew();
    await screen.findByLabelText('Название');

    await fillMain(user, { discount: '690' });
    await user.type(within(rowN(0)).getByLabelText('Вкус'), 'Клубника');
    await user.type(within(rowN(0)).getByLabelText('SKU'), 'KL-01');
    await user.clear(within(rowN(0)).getByLabelText('Остаток'));
    await user.type(within(rowN(0)).getByLabelText('Остаток'), '12');
    await user.click(screen.getByRole('button', { name: 'Добавить вариант' }));
    await user.type(within(rowN(1)).getByLabelText('Вкус'), 'Ваниль');
    await user.upload(screen.getByLabelText('Добавить фото: выбрать файлы'), [file('a.webp'), file('b.webp')]);
    await screen.findAllByTestId('draft-photo');

    expect(barSave()).toBeEnabled();
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
    await user.click(barSave());

    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
    expect(router.state.location.search).toBe('?sort=new');

    expect(createProductFlow).toHaveBeenCalledTimes(1);
    expect(api.insertProduct).toHaveBeenCalledWith('shop', {
      name: 'Клубничный йогурт',
      description: '',
      category_id: 'c',
      base_price_minor: 89000,
      discount_price_minor: 69000,
      is_published: false,
      sort_order: 0,
    });
    expect(api.insertVariantsBatch).toHaveBeenCalledTimes(1);
    expect(api.insertVariantsBatch).toHaveBeenCalledWith('shop', 'p9', [
      { flavor: 'Клубника', color: null, sku: 'KL-01', is_active: true },
      { flavor: 'Ваниль', color: null, sku: null, is_active: true },
    ]);
    expect(api.setVariantStock).toHaveBeenCalledTimes(1);
    expect(api.setVariantStock).toHaveBeenCalledWith('v0', 12);
    expect(media.uploadShopImage).toHaveBeenCalledTimes(2);
    expect(media.uploadShopImage).toHaveBeenCalledWith('shop', 'product', 'p9', expect.any(File));
    expect(api.addProductImage.mock.calls.map((c) => [c[1], c[2], c[3], c[4], c[5]])).toEqual([
      ['p9', 'shop/product/a.webp', 0, true, 'Клубничный йогурт'],
      ['p9', 'shop/product/b.webp', 1, false, 'Клубничный йогурт'],
    ]);
    // «Товар создан» with an action that opens the card.
    expect(toast.success).toHaveBeenCalledWith('Товар создан', expect.objectContaining({ action: expect.objectContaining({ label: 'Открыть' }) }));
    const action = vi.mocked(toast.success).mock.calls.find((c) => c[0] === 'Товар создан')![1]!.action as unknown as { onClick: () => void };
    action.onClick();
    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products/p9`));
  });

  it('the guard of the bar does not stop the page after a successful create (and the photos are released)', async () => {
    const user = userEvent.setup();
    api.insertProduct.mockResolvedValue({ id: 'p9' });
    api.fetchProductVariantRefs.mockResolvedValue([]);
    api.insertVariantsBatch.mockResolvedValue([{ id: 'v0', flavor: null, color: null }]);
    const router = renderNew();
    await fillMain(user);
    await user.click(barSave());
    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
    expect(screen.queryByTestId('unsaved-dialog')).not.toBeInTheDocument();
  });

  describe('validation', () => {
    it('empty category and price: both are marked, nothing is written, the bar names the problem and focus goes to the first mark', async () => {
      const user = userEvent.setup();
      renderNew();
      await user.type(await screen.findByLabelText('Название'), 'Йогурт');
      await user.click(barSave());
      expect(await screen.findByText('Выберите категорию')).toBeInTheDocument();
      expect(screen.getByText('Цена в формате 1290 или 1290,50')).toBeInTheDocument();
      expect(createProductFlow).not.toHaveBeenCalled();
      expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('Проверьте выделенные поля');
      await waitFor(() => expect(screen.getByRole('combobox', { name: 'Категория' })).toHaveFocus());
    });

    it('an empty name is refused', async () => {
      const user = userEvent.setup();
      renderNew();
      await pickCategory(user);
      await user.type(screen.getByTestId('product-price-input'), '100');
      await user.click(barSave());
      expect(await screen.findByText('Укажите название')).toBeInTheDocument();
      expect(createProductFlow).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.getByLabelText('Название')).toHaveFocus());
    });

    it.each([
      ['890', 'Цена со скидкой должна быть ниже обычной цены'],
      ['1000', 'Цена со скидкой должна быть ниже обычной цены'],
      ['0', 'Цена со скидкой должна быть больше нуля'],
    ])('a discount of "%s" is refused', async (discount, message) => {
      const user = userEvent.setup();
      renderNew();
      await fillMain(user, { discount });
      await user.click(barSave());
      expect(await screen.findByTestId('product-discount-error')).toHaveTextContent(message);
      expect(createProductFlow).not.toHaveBeenCalled();
    });

    it('the same flavor and color twice: the later row is marked, the first is not, nothing is written', async () => {
      const user = userEvent.setup();
      renderNew();
      await fillMain(user);
      await user.type(within(rowN(0)).getByLabelText('Вкус'), 'Мята');
      await user.click(screen.getByRole('button', { name: 'Добавить вариант' }));
      await user.type(within(rowN(1)).getByLabelText('Вкус'), 'мята');
      await user.click(barSave());
      expect(await within(rowN(1)).findByTestId('draft-variant-error')).toHaveTextContent('Такое сочетание вкус/цвет уже есть');
      expect(within(rowN(0)).queryByTestId('draft-variant-error')).not.toBeInTheDocument();
      expect(within(rowN(1)).getByLabelText('Вкус')).toHaveAttribute('aria-invalid', 'true');
      expect(createProductFlow).not.toHaveBeenCalled();
      await waitFor(() => expect(within(rowN(1)).getByLabelText('Вкус')).toHaveFocus());
    });

    it('a stock that is not a whole number is refused on the stock field, in Russian', async () => {
      const user = userEvent.setup();
      renderNew();
      await fillMain(user);
      await user.clear(within(rowN(0)).getByLabelText('Остаток'));
      await user.type(within(rowN(0)).getByLabelText('Остаток'), '-3');
      await user.click(barSave());
      expect(await within(rowN(0)).findByTestId('draft-variant-error')).toHaveTextContent('Остаток: целое число от 0');
      expect(within(rowN(0)).getByLabelText('Остаток')).toHaveAttribute('aria-invalid', 'true');
      expect(createProductFlow).not.toHaveBeenCalled();
    });

    it('a mistake in a variant row is not shown while the owner is still typing, only after the first try to create', async () => {
      const user = userEvent.setup();
      renderNew();
      await user.type(within(rowN(0)).getByLabelText('Остаток'), 'x');
      expect(within(rowN(0)).queryByTestId('draft-variant-error')).not.toBeInTheDocument();
    });
  });

  describe('the variants of the draft', () => {
    it('the last row cannot be removed; others can; a row is titled by its flavor and color', async () => {
      const user = userEvent.setup();
      renderNew();
      await screen.findByLabelText('Название');
      expect(screen.getByRole('button', { name: /Удалить вариант/ })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: 'Добавить вариант' }));
      await user.type(within(rowN(1)).getByLabelText('Вкус'), 'Манго');
      await user.type(within(rowN(1)).getByLabelText('Цвет'), 'Красный');
      expect(screen.getByRole('group', { name: 'Манго · Красный' })).toBeInTheDocument();
      expect(screen.getByText('2 варианта')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Удалить вариант: Манго · Красный' }));
      expect(screen.getAllByTestId('draft-variant')).toHaveLength(1);
      expect(screen.getByText('1 вариант')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Удалить вариант/ })).toBeDisabled();
    });

    it('a row can be switched off («Активен») and goes to the flow as inactive', async () => {
      const user = userEvent.setup();
      renderNew();
      await fillMain(user);
      await user.click(within(rowN(0)).getByRole('switch', { name: 'Активен' }));
      await user.click(barSave());
      await waitFor(() => expect(createProductFlow).toHaveBeenCalled());
      expect(lastFlow()[1].variants[0]).toMatchObject({ isActive: false, flavor: null, color: null, stock: 0 });
    });
  });

  describe('the photos of the draft', () => {
    it('are chosen before anything is saved, shown in tiles, the first one «Главное»; nothing is uploaded yet', async () => {
      const user = userEvent.setup();
      renderNew();
      await user.upload(await screen.findByLabelText('Добавить фото: выбрать файлы'), [file('a.webp'), file('b.webp'), file('c.webp')]);
      expect(await screen.findAllByTestId('draft-photo')).toHaveLength(3);
      expect(photoSrcs()).toEqual(['blob:a.webp', 'blob:b.webp', 'blob:c.webp']);
      expect(screen.getByRole('button', { name: 'Фото 1, главное' })).toBeInTheDocument();
      expect(screen.getByText('3 из 10')).toBeInTheDocument();
      expect(media.prepareImage).toHaveBeenCalledTimes(3);
      expect(media.uploadShopImage).not.toHaveBeenCalled();
      expect(barSave()).toBeEnabled(); // a photo alone is a change
    });

    it('«Сделать главным», «Поднять фото», «Опустить фото» and «Удалить фото» reorder the draft; the first one is always the main one', async () => {
      const user = userEvent.setup();
      renderNew();
      await user.upload(await screen.findByLabelText('Добавить фото: выбрать файлы'), [file('a.webp'), file('b.webp'), file('c.webp')]);
      await screen.findAllByTestId('draft-photo');

      await user.click(screen.getByRole('button', { name: 'Фото 3' }));
      await user.click(screen.getByRole('button', { name: 'Сделать главным' }));
      expect(photoSrcs()).toEqual(['blob:c.webp', 'blob:a.webp', 'blob:b.webp']);
      expect(screen.getByRole('button', { name: 'Фото 1, главное' })).toHaveAttribute('aria-pressed', 'true'); // still selected
      expect(screen.queryByRole('button', { name: 'Сделать главным' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Поднять фото 1' })).toBeDisabled();

      await user.click(screen.getByRole('button', { name: 'Опустить фото 1' }));
      expect(photoSrcs()).toEqual(['blob:a.webp', 'blob:c.webp', 'blob:b.webp']);
      await user.click(screen.getByRole('button', { name: 'Поднять фото 2' }));
      expect(photoSrcs()).toEqual(['blob:c.webp', 'blob:a.webp', 'blob:b.webp']);

      await user.click(screen.getByRole('button', { name: 'Удалить фото' }));
      expect(photoSrcs()).toEqual(['blob:a.webp', 'blob:b.webp']);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:c.webp');
      expect(screen.queryByTestId('draft-photo-toolbar')).not.toBeInTheDocument();
    });

    it('the order of the tiles is the order the flow gets', async () => {
      const user = userEvent.setup();
      renderNew();
      await fillMain(user);
      await user.upload(screen.getByLabelText('Добавить фото: выбрать файлы'), [file('a.webp'), file('b.webp')]);
      await screen.findAllByTestId('draft-photo');
      await user.click(screen.getByRole('button', { name: 'Фото 2' }));
      await user.click(screen.getByRole('button', { name: 'Сделать главным' }));
      await user.click(barSave());
      await waitFor(() => expect(createProductFlow).toHaveBeenCalled());
      expect(lastFlow()[1].images.map((i) => i.file.name)).toEqual(['b.webp', 'a.webp']);
    });

    it('more than ten are refused: ten stay, the rest are named in a message, no «Добавить фото» tile is left', async () => {
      const user = userEvent.setup();
      renderNew();
      const eleven = Array.from({ length: 11 }, (_, i) => file(`f${i}.webp`));
      await user.upload(await screen.findByLabelText('Добавить фото: выбрать файлы'), eleven);
      await waitFor(() => expect(screen.getAllByTestId('draft-photo')).toHaveLength(10));
      expect(toast.error).toHaveBeenCalledWith('Не больше 10 фото: лишние не добавлены.');
      expect(screen.getByText('10 из 10')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Добавить фото' })).not.toBeInTheDocument();
      expect(media.prepareImage).toHaveBeenCalledTimes(10);
    });

    it('a file that cannot be used is reported and left out, the others are kept', async () => {
      const user = userEvent.setup();
      const { ImageValidationError } = await import('../media');
      media.prepareImage.mockImplementationOnce(async () => {
        throw new ImageValidationError('Файл больше 10 МБ.');
      });
      renderNew();
      await user.upload(await screen.findByLabelText('Добавить фото: выбрать файлы'), [file('big.webp'), file('ok.webp')]);
      await waitFor(() => expect(screen.getAllByTestId('draft-photo')).toHaveLength(1));
      expect(toast.error).toHaveBeenCalledWith('Файл больше 10 МБ.');
      expect(photoSrcs()).toEqual(['blob:ok.webp']);
    });
  });

  describe('when something does not work', () => {
    const outcome = (o: CreateOutcome) => vi.mocked(createProductFlow).mockResolvedValueOnce(o);

    it('the product is not created: the page stays, the draft is intact, the bar says why; the repeat uses the same progress and the same draft', async () => {
      const user = userEvent.setup();
      const router = renderNew();
      await fillMain(user);
      await user.type(within(rowN(0)).getByLabelText('Вкус'), 'Мята');
      await user.upload(screen.getByLabelText('Добавить фото: выбрать файлы'), [file('a.webp')]);
      await screen.findAllByTestId('draft-photo');

      outcome({ kind: 'failed_before_product', message: 'Не удалось создать товар. Проверьте соединение и повторите: ничего не создано.' });
      await user.click(barSave());
      expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('ничего не создано');
      expect(router.state.location.pathname).toBe(`${BASE}/products/new`);
      expect(screen.getByLabelText('Название')).toHaveValue('Клубничный йогурт');
      expect(within(rowN(0)).getByLabelText('Вкус')).toHaveValue('Мята');
      expect(screen.getAllByTestId('draft-photo')).toHaveLength(1);
      expect(screen.queryByTestId('product-created-alert')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Название')).toBeEnabled();

      // «Повторить»: the real flow this time (the product insert now works).
      api.insertProduct.mockResolvedValue({ id: 'p9' });
      api.fetchProductVariantRefs.mockResolvedValue([]);
      api.insertVariantsBatch.mockResolvedValue([{ id: 'v0', flavor: 'Мята', color: null }]);
      api.addProductImage.mockResolvedValue({});
      expect(barSave()).toHaveTextContent('Повторить');
      await user.click(barSave());
      await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));

      const [first, second] = vi.mocked(createProductFlow).mock.calls;
      expect(second![2]).toBe(first![2]); // the very same progress object
      expect(second![1]).toEqual(first![1]); // and the same draft (the same keys)
      expect(api.insertProduct).toHaveBeenCalledTimes(1);
    });

    it('the product exists but its variants do not: its fields are locked, the variants are not, the repeat goes on from where it stopped', async () => {
      const user = userEvent.setup();
      const router = renderNew();
      await fillMain(user);
      vi.mocked(createProductFlow).mockImplementationOnce(async (_deps, _draft, progress: CreateProgress) => {
        progress.productId = 'p9';
        return { kind: 'failed_in_step_a', productId: 'p9', message: 'Такой SKU уже занят другим вариантом магазина. Измените SKU.' };
      });
      await user.click(barSave());
      expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('Такой SKU уже занят');
      expect(router.state.location.pathname).toBe(`${BASE}/products/new`);
      expect(await screen.findByTestId('product-created-alert')).toHaveTextContent('Товар уже создан');
      expect(within(screen.getByTestId('product-created-alert')).getByRole('link', { name: 'Открыть товар' })).toHaveAttribute('href', `${BASE}/products/p9`);
      // The row of the product no longer reaches the server (a repeat does not rewrite it); the variants still do.
      expect(screen.getByLabelText('Название')).toBeDisabled();
      expect(screen.getByTestId('product-price-input')).toBeDisabled();
      expect(within(rowN(0)).getByLabelText('SKU')).toBeEnabled();

      await user.type(within(rowN(0)).getByLabelText('SKU'), 'NEW-1');
      outcome({ kind: 'created', productId: 'p9' });
      await user.click(barSave());
      await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
      const [first, second] = vi.mocked(createProductFlow).mock.calls;
      expect(second![2]).toBe(first![2]);
      expect(first![2].productId).toBe('p9');
      expect(second![1].variants[0]!.sku).toBe('NEW-1');
    });

    it('the variants are written but not all stock or photos: the owner lands on the card of the created product with a message that stays', async () => {
      const user = userEvent.setup();
      const message = 'Товар создан, но сохранилось не всё: фото 2 из 3; остатки не записаны у: Клубника.';
      product = { ...product, id: 'p9', name: 'Клубничный йогурт' } as AdminProduct;
      const router = renderNew();
      await fillMain(user);
      outcome({ kind: 'partial', productId: 'p9', imagesSaved: 2, imagesTotal: 3, missingStock: ['Клубника'], message });
      await user.click(barSave());

      await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products/p9`));
      const alert = await screen.findByTestId('product-incomplete-alert');
      expect(alert).toHaveTextContent(message);
      expect(alert).toHaveTextContent('Добавьте недостающее ниже.');
      expect(alert).toHaveAttribute('role', 'status');
      expect(toast.success).not.toHaveBeenCalledWith('Товар создан', expect.anything());
      // No «Создать» on the card of an existing product: a second one cannot be made from here.
      await screen.findAllByTestId('variant-row');
      expect(barSave()).toHaveTextContent('Сохранить');
      expect(screen.queryByText('Создать товар')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Название')).toHaveValue('Клубничный йогурт');
    });

    it('a second press while saving is not possible: the bar is busy and the flow is called once', async () => {
      const user = userEvent.setup();
      const router = renderNew();
      await fillMain(user);
      let release!: (o: CreateOutcome) => void;
      vi.mocked(createProductFlow).mockImplementationOnce(() => new Promise<CreateOutcome>((r) => (release = r)));
      await user.click(barSave());
      await waitFor(() => expect(barSave()).toBeDisabled());
      expect(barStatus()).toHaveTextContent('Сохраняем…');
      await user.click(barSave());
      await user.keyboard('{Control>}s{/Control}');
      expect(createProductFlow).toHaveBeenCalledTimes(1);

      release({ kind: 'created', productId: 'p9' });
      await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
      expect(createProductFlow).toHaveBeenCalledTimes(1);
    });
  });

  describe('leaving with a draft', () => {
    it('asks first; «Остаться» keeps the draft, «Не сохранять» leaves', async () => {
      const user = userEvent.setup();
      const router = renderNew();
      await fillMain(user);
      await user.click(screen.getByRole('link', { name: '← Все товары' }));
      expect(await screen.findByTestId('unsaved-dialog')).toBeInTheDocument();
      await user.click(screen.getByTestId('unsaved-stay'));
      expect(router.state.location.pathname).toBe(`${BASE}/products/new`);
      expect(screen.getByLabelText('Название')).toHaveValue('Клубничный йогурт');

      await user.click(screen.getByRole('link', { name: '← Все товары' }));
      await user.click(await screen.findByTestId('unsaved-discard'));
      await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
      expect(createProductFlow).not.toHaveBeenCalled();
    });

    it('an untouched form is left without a question', async () => {
      const user = userEvent.setup();
      const router = renderNew();
      await user.click(await screen.findByRole('link', { name: '← Все товары' }));
      await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
      expect(screen.queryByTestId('unsaved-dialog')).not.toBeInTheDocument();
    });
  });
});

describe('createProductFlow is the real one by default', () => {
  it('a fresh progress is used for a fresh page (a second page does not inherit the first one)', async () => {
    const user = userEvent.setup();
    api.insertProduct.mockResolvedValue({ id: 'p9' });
    api.fetchProductVariantRefs.mockResolvedValue([]);
    api.insertVariantsBatch.mockResolvedValue([{ id: 'v0', flavor: null, color: null }]);
    const router = renderNew();
    await fillMain(user);
    await user.click(barSave());
    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/products`));
    expect(lastFlow()[2]).toEqual({ ...newCreateProgress(), productId: 'p9', variantsDone: true });
  });
});
