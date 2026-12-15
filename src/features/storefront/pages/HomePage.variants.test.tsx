import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE, type CatalogStyle, type CategoryStyle, type HeaderStyle } from '@/domain/appearance';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import { ThemeScope } from '@/features/theme/ThemeScope';
import type { Category, ProductDetail, Shop } from '../api';
import { ShopContext } from '../shop-context';
import { HomePage } from './HomePage';

/**
 * Every combination of the three home-page variants (header × categories × catalog = 27), with and without a cover, plus the
 * borders (no products, no categories, categories switched off). The test only reads the storefront components that exist:
 * nothing is added to them. React warnings arrive through `console.error`, so any call of it fails the test.
 */

const state: { categories: Category[]; products: ProductDetail[] } = { categories: [], products: [] };

vi.mock('../hooks', () => ({
  useProduct: (_shopId: string, id: string) => {
    const data = state.products.find((p) => p.id === id);
    return { data, isError: false, error: null, refetch: async () => ({ data, isError: false, error: null }) };
  },
  useCategories: () => ({ isPending: false, isError: false, data: state.categories, refetch: vi.fn() }),
  useProducts: () => ({
    isPending: false,
    isError: false,
    isFetching: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    data: { pages: [{ items: state.products, nextPage: null }] },
    refetch: vi.fn(),
    fetchNextPage: vi.fn(),
  }),
}));

const CATEGORIES: Category[] = [
  { id: 'c-tea', name: 'Чай', slug: 'tea', imagePath: null },
  { id: 'c-coffee', name: 'Кофе', slug: 'coffee', imagePath: 'shop-1/category-coffee.webp' },
  { id: 'c-ware', name: 'Посуда', slug: 'ware', imagePath: null },
];

const product = (id: string, name: string, categoryId: string): ProductDetail => ({
  id,
  name,
  description: '',
  basePriceMinor: 45_000,
  categoryId,
  categoryName: '',
  categorySlug: '',
  images: [],
  variants: [
    { id: `${id}-a`, flavor: 'Классический', color: null, stock_status: 'in_stock', is_active: true, sort_order: 0 },
    { id: `${id}-b`, flavor: 'Мягкий', color: null, stock_status: 'low_stock', is_active: true, sort_order: 1 },
  ],
});

const PRODUCTS: ProductDetail[] = [
  product('p1', 'Чай зелёный, 100 г', 'c-tea'),
  product('p2', 'Кофе в зёрнах, 250 г', 'c-coffee'),
  product('p3', 'Чашка керамическая', 'c-ware'),
];

const HEADERS: readonly HeaderStyle[] = ['classic', 'centered', 'banner'];
const CATEGORY_STYLES: readonly CategoryStyle[] = ['tiles', 'chips', 'icons'];
const CATALOGS: readonly CatalogStyle[] = ['grid', 'list', 'large'];

/** The test id of a category view and how many elements it draws for the three categories (the chips add «Все»). */
const CATEGORY_VIEW: Record<CategoryStyle, { testId: string; count: number }> = {
  tiles: { testId: 'category-tile', count: 3 },
  chips: { testId: 'category-chip', count: 4 },
  icons: { testId: 'category-icon', count: 3 },
};
const ALL_CATEGORY_TEST_IDS = Object.values(CATEGORY_VIEW).map((v) => v.testId);

function makeShop(options: { header: HeaderStyle; categories: CategoryStyle; catalog: CatalogStyle; cover: boolean; showCategories?: boolean }): Shop {
  return {
    id: 'shop-1',
    slug: 'demo',
    name: 'Демо-магазин',
    description: 'Чай, кофе и посуда для дома.',
    logoPath: null,
    coverPath: options.cover ? 'shop-1/cover.webp' : null,
    theme: DARK_PREMIUM_THEME,
    currency: 'RUB',
    mode: 'live',
    isDemo: false,
    ageRestriction: 0,
    fulfillment: { delivery: true, pickup: true, pickupInstructions: '' },
    info: { address: '', hours: '', delivery: '', payment: '', phone: '', telegram: '', telegramChannelUrl: 'https://t.me/demo', telegramChannelLabel: 'Канал' },
    settings: { showFeatured: true, showInfo: true, showCategories: options.showCategories ?? true },
    appearance: { ...DEFAULT_APPEARANCE, header: options.header, categories: options.categories, catalog: options.catalog },
    telegram: { botUsername: null, miniAppShortName: null },
    multiWarehouse: false,
  };
}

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

let consoleErrors: unknown[][] = [];

beforeEach(() => {
  state.categories = CATEGORIES;
  state.products = PRODUCTS;
  consoleErrors = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    consoleErrors.push(args);
  });
});

afterEach(() => {
  cleanup();
  const seen = consoleErrors;
  vi.restoreAllMocks();
  // A React warning (key, act, DOM nesting, unknown prop …) or a thrown render error that was logged fails the test.
  expect(seen.map((a) => a.map(String).join(' ').slice(0, 200))).toEqual([]);
});

const COMBINATIONS = HEADERS.flatMap((header) =>
  CATEGORY_STYLES.flatMap((categories) => CATALOGS.flatMap((catalog) => [true, false].map((cover) => ({ header, categories, catalog, cover })))),
);

describe('HomePage: 27 сочетаний «шапка × категории × каталог», с обложкой и без', () => {
  it('в матрице ровно 27 × 2 = 54 случая', () => {
    expect(COMBINATIONS).toHaveLength(54);
  });

  it.each(COMBINATIONS)('$header × $categories × $catalog, обложка: $cover', ({ header, categories, catalog, cover }) => {
    const { container } = renderHome(makeShop({ header, categories, catalog, cover }));

    // One h1 (the shop name) and exactly the chosen header.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Демо-магазин');
    const headers = container.querySelectorAll('[data-header]');
    expect(headers).toHaveLength(1);
    expect(headers[0]).toHaveAttribute('data-header', header);
    expect(screen.getByTestId('shop-header')).toBe(headers[0]);
    // The cover block exists exactly when the shop has a cover; only `centered` always draws its ribbon (a gradient stands in for the cover).
    expect(screen.queryByTestId('shop-header-cover') !== null).toBe(header === 'centered' ? true : cover);
    expect(container.querySelector('[data-testid="shop-header-cover"] img') !== null).toBe(cover);

    // Exactly one category view: the chosen one, with all the categories (chips: «Все» too); the others draw nothing.
    const chosen = CATEGORY_VIEW[categories];
    expect(screen.getAllByTestId(chosen.testId)).toHaveLength(chosen.count);
    for (const id of ALL_CATEGORY_TEST_IDS.filter((t) => t !== chosen.testId)) expect(screen.queryAllByTestId(id)).toHaveLength(0);

    // The chosen catalog, with every product as a card or a row.
    const grid = screen.getByTestId('product-grid');
    if (catalog === 'grid') expect(grid).not.toHaveAttribute('data-catalog');
    else expect(grid).toHaveAttribute('data-catalog', catalog);
    const cards = within(grid).getAllByTestId('product-card');
    expect(cards.length).toBeGreaterThanOrEqual(1);
    expect(cards).toHaveLength(PRODUCTS.length);
    expect(screen.getAllByTestId('quick-add')).toHaveLength(PRODUCTS.length);
  });
});

describe('HomePage: границы', () => {
  it.each(CATEGORY_STYLES)('«Показывать категории» выключено, вид «%s»: ни одной категории, каталог на месте', (categories) => {
    renderHome(makeShop({ header: 'banner', categories, catalog: 'list', cover: true, showCategories: false }));
    for (const id of ALL_CATEGORY_TEST_IDS) expect(screen.queryAllByTestId(id)).toHaveLength(0);
    expect(screen.queryByRole('list', { name: 'Категории' })).not.toBeInTheDocument();
    expect(screen.getAllByTestId('product-card')).toHaveLength(PRODUCTS.length);
  });

  describe.each(CATEGORY_STYLES)('пустой список категорий, вид «%s»', (categories) => {
    it.each(HEADERS)('шапка «%s»: ни одного элемента категории, исключений нет, каталог и заголовок на месте', (header) => {
      state.categories = [];
      renderHome(makeShop({ header, categories, catalog: 'grid', cover: true }));
      for (const id of ALL_CATEGORY_TEST_IDS) expect(screen.queryAllByTestId(id)).toHaveLength(0);
      // A frame of the category view that stays is empty (no item inside it): chips and icons draw nothing at all.
      for (const frame of screen.queryAllByRole('list', { name: 'Категории' })) expect(within(frame).queryAllByRole('listitem')).toHaveLength(0);
      if (categories !== 'tiles') expect(screen.queryByRole('list', { name: 'Категории' })).not.toBeInTheDocument();
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(screen.getAllByTestId('product-card')).toHaveLength(PRODUCTS.length);
    });
  });

  it.each(CATALOGS)('пустой список товаров, каталог «%s»: нет рамки каталога, есть пояснение, шапка и категории на месте', (catalog) => {
    state.products = [];
    renderHome(makeShop({ header: 'centered', categories: 'chips', catalog, cover: false }));
    expect(screen.queryByTestId('product-grid')).not.toBeInTheDocument();
    expect(screen.queryAllByTestId('product-card')).toHaveLength(0);
    expect(screen.getByText('Сейчас нет товаров в наличии')).toBeInTheDocument();
    expect(screen.getAllByTestId('category-chip')).toHaveLength(4);
    expect(screen.getByTestId('shop-header')).toHaveAttribute('data-header', 'centered');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('пусто и то и другое: только шапка, поиск и пояснение, без исключений', () => {
    state.products = [];
    state.categories = [];
    renderHome(makeShop({ header: 'banner', categories: 'icons', catalog: 'large', cover: true }));
    expect(screen.getByTestId('shop-header')).toHaveAttribute('data-header', 'banner');
    expect(screen.getByRole('searchbox', { name: 'Поиск товаров' })).toBeInTheDocument();
    expect(screen.getByText('Сейчас нет товаров в наличии')).toBeInTheDocument();
    expect(screen.queryByTestId('product-grid')).not.toBeInTheDocument();
    expect(screen.queryAllByTestId('category-icon')).toHaveLength(0);
  });
});
