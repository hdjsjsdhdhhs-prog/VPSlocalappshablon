import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import { THEME_PRESETS } from '@/domain/theme-presets';
import type * as StorefrontApi from '@/features/storefront/api';
import type { DesignAppearance } from '../design-form';
import BuilderPreviewPage from './BuilderPreviewPage';
import { buildPreviewMessage, PREVIEW_READY_TYPE } from './parse-preview-message';

const storefront = vi.hoisted(() => ({ fetchCategories: vi.fn(), fetchProductsPage: vi.fn(), fetchShopBySlug: vi.fn(), fetchProduct: vi.fn() }));
vi.mock('@/features/storefront/api', async (importOriginal) => ({ ...(await importOriginal<typeof StorefrontApi>()), ...storefront }));

const origin = window.location.origin;
const LIGHT = THEME_PRESETS.find((p) => p.id === 'light-graphite')!.theme;
const DEFAULTS: DesignAppearance = { header: 'classic', categories: 'tiles', catalog: 'grid', titleFont: 'benzin' };
const SHOP = { name: 'Демо-магазин', description: 'Описание магазина', logoPath: null, coverPath: null, info: {} as Record<string, string>, settings: {} as Record<string, unknown> };

const state = (appearance: Partial<DesignAppearance> = {}, shop: Partial<typeof SHOP> = {}, theme = DARK_PREMIUM_THEME) =>
  buildPreviewMessage(theme, { ...DEFAULTS, ...appearance }, { ...SHOP, ...shop });

/** A message as the browser delivers it: from the window that embeds the page (in jsdom that is `window` itself). */
function deliver(data: unknown, init: { origin?: string; source?: MessageEventSource | null } = {}) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, origin: init.origin ?? origin, source: init.source === undefined ? window.parent : init.source }));
  });
}

let postToParent: ReturnType<typeof vi.spyOn>;
let fetchSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  postToParent = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => undefined);
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network is not allowed in the preview'));
});

afterEach(() => {
  vi.restoreAllMocks();
});

const idle = (ms = 400) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

describe('страница предпросмотра (документ iframe)', () => {
  it('до первого сообщения ничего не рисует и сообщает родителю «ready» его origin', () => {
    const { container } = render(<BuilderPreviewPage />);
    expect(container).toBeEmptyDOMElement();
    expect(postToParent).toHaveBeenCalledWith({ type: PREVIEW_READY_TYPE }, origin);
  });

  it('картинка не страница: body инертен (ничего не берёт фокус и не читается экранным диктором внутри кадра), а при размонтировании инертность снимается (0062)', () => {
    const { unmount } = render(<BuilderPreviewPage />);
    expect(document.body).toHaveAttribute('inert');
    unmount();
    expect(document.body).not.toHaveAttribute('inert');
  });

  it('ставит noindex и убирает его при размонтировании', () => {
    const { unmount } = render(<BuilderPreviewPage />);
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    unmount();
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
  });

  it('после сообщения рисует главную витрину: название в h1 с выбранным шрифтом, 3 плитки категорий, 6 карточек товаров', async () => {
    render(<BuilderPreviewPage />);
    deliver(state({ titleFont: 'oswald' }));
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Демо-магазин');
    expect(screen.getByTestId('shop-title')).toHaveAttribute('data-title-font', 'oswald');
    expect(screen.getByTestId('shop-header')).toHaveAttribute('data-header', 'classic');
    expect(screen.getAllByTestId('category-tile')).toHaveLength(3);
    expect(screen.getByTestId('product-grid')).not.toHaveAttribute('data-catalog');
    expect(screen.getAllByTestId('product-card')).toHaveLength(6);
    expect(screen.getByText('Описание магазина')).toBeInTheDocument();
    expect(screen.getByTestId('bottom-nav')).toBeInTheDocument();
  });

  it('тестовые данные: скидка со старой ценой, длинное название, цена из пяти знаков, названия категорий', async () => {
    render(<BuilderPreviewPage />);
    deliver(state());
    const cards = await screen.findAllByTestId('product-card');
    const names = cards.map((c) => within(c).getByRole('heading', { level: 3 }).textContent ?? '');
    expect(names.some((n) => n.length >= 60)).toBe(true);
    expect(screen.getAllByTestId('price-old')).toHaveLength(1);
    // A five-digit price: «18 500 ₽» (a space or a no-break space between the groups).
    expect(screen.getAllByTestId('product-card-price').some((p) => /\b\d{2}[\s\u00a0\u202f]\d{3}\b/.test(p.textContent ?? ''))).toBe(true);
    expect(screen.getAllByTestId('category-tile').map((t) => t.textContent)).toEqual(['Чай', 'Кофе', 'Посуда']);
  });

  it.each([
    ['tiles', 'category-tile', 3],
    ['chips', 'category-chip', 4],
    ['icons', 'category-icon', 3],
  ] as const)('категории «%s»: %i штук с data-testid %s', async (categories, testId, count) => {
    render(<BuilderPreviewPage />);
    deliver(state({ categories }));
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getAllByTestId(testId)).toHaveLength(count);
  });

  it.each([
    ['grid', null],
    ['list', 'list'],
    ['large', 'large'],
  ] as const)('каталог «%s»: data-catalog = %s, всё те же 6 карточек', async (catalog, attr) => {
    render(<BuilderPreviewPage />);
    deliver(state({ catalog }));
    await screen.findByRole('heading', { level: 1 });
    const grid = screen.getByTestId('product-grid');
    if (attr) expect(grid).toHaveAttribute('data-catalog', attr);
    else expect(grid).not.toHaveAttribute('data-catalog');
    expect(screen.getAllByTestId('product-card')).toHaveLength(6);
  });

  describe('сохранённые переключатели (0039)', () => {
    const WITH_INFO = { address: 'Москва', phone: '+7 900 000-00-00' };

    it('по умолчанию (переключатели включены): категории и блок «О магазине» на месте', async () => {
      render(<BuilderPreviewPage />);
      deliver(state({}, { info: WITH_INFO }));
      await screen.findByRole('heading', { level: 1 });
      expect(screen.getAllByTestId('category-tile')).toHaveLength(3);
      expect(screen.getByRole('heading', { level: 2, name: 'О магазине' })).toBeInTheDocument();
    });

    it.each(['tiles', 'chips', 'icons'] as const)('showCategories: false — ни одной категории вида «%s», каталог на месте', async (categories) => {
      render(<BuilderPreviewPage />);
      deliver(state({ categories }, { info: WITH_INFO, settings: { showCategories: false } }));
      await screen.findByRole('heading', { level: 1 });
      for (const id of ['category-tile', 'category-chip', 'category-icon']) expect(screen.queryAllByTestId(id)).toHaveLength(0);
      expect(screen.getAllByTestId('product-card')).toHaveLength(6);
      expect(screen.getByRole('heading', { level: 2, name: 'О магазине' })).toBeInTheDocument();
    });

    it('showInfo: false — нет блока «О магазине» (категории на месте); у магазина без контактов блока нет и так', async () => {
      render(<BuilderPreviewPage />);
      deliver(state({}, { info: WITH_INFO, settings: { showInfo: false } }));
      await screen.findByRole('heading', { level: 1 });
      expect(screen.queryByRole('heading', { name: 'О магазине' })).not.toBeInTheDocument();
      expect(screen.queryByText('Москва')).not.toBeInTheDocument();
      expect(screen.getAllByTestId('category-tile')).toHaveLength(3);
    });

    it('следующее сообщение возвращает блоки: переключатели берутся из последнего состояния', async () => {
      render(<BuilderPreviewPage />);
      deliver(state({}, { info: WITH_INFO, settings: { showCategories: false, showInfo: false } }));
      await screen.findByRole('heading', { level: 1 });
      expect(screen.queryAllByTestId('category-tile')).toHaveLength(0);
      deliver(state({}, { info: WITH_INFO, settings: { showCategories: true, showInfo: true } }));
      await waitFor(() => expect(screen.getAllByTestId('category-tile')).toHaveLength(3));
      expect(screen.getByRole('heading', { name: 'О магазине' })).toBeInTheDocument();
    });

    it('не-булево значение в сообщении — блок включён, как у витрины', async () => {
      render(<BuilderPreviewPage />);
      const message = state({}, { info: WITH_INFO });
      deliver({ ...message, shop: { ...message.shop, settings: { showCategories: 'false', showInfo: 0 } } });
      await screen.findByRole('heading', { level: 1 });
      expect(screen.getAllByTestId('category-tile')).toHaveLength(3);
      expect(screen.getByRole('heading', { name: 'О магазине' })).toBeInTheDocument();
    });
  });

  it.each(['classic', 'centered', 'banner'] as const)('шапка «%s»', async (header) => {
    render(<BuilderPreviewPage />);
    deliver(state({ header }));
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByTestId('shop-header')).toHaveAttribute('data-header', header);
  });

  it('тема — из сообщения: светлая ставит scope в режим light, разбитая тема — тема платформы', async () => {
    render(<BuilderPreviewPage />);
    deliver(state({}, {}, LIGHT));
    await screen.findByRole('heading', { level: 1 });
    expect(document.querySelector('[data-theme-mode]')).toHaveAttribute('data-theme-mode', 'light');
    deliver({ ...state(), theme: { mode: 'light' } });
    await waitFor(() => expect(document.querySelector('[data-theme-mode]')).toHaveAttribute('data-theme-mode', 'dark'));
  });

  it('несколько сообщений подряд: побеждает последнее корректное; чужое и битое состояние не стирает', async () => {
    render(<BuilderPreviewPage />);
    deliver(state({ catalog: 'list' }, { name: 'Первое' }));
    deliver(state({ catalog: 'large' }, { name: 'Второе' }));
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Второе');
    expect(screen.getByTestId('product-grid')).toHaveAttribute('data-catalog', 'large');
    deliver({ type: 'other', shop: { name: 'Чужое' } });
    deliver('builder-preview:state');
    deliver(null);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Второе');
    expect(screen.getByTestId('product-grid')).toHaveAttribute('data-catalog', 'large');
  });

  it('сообщение с чужим origin игнорируется', async () => {
    render(<BuilderPreviewPage />);
    deliver(state({}, { name: 'Свой' }));
    await screen.findByRole('heading', { level: 1 });
    deliver(state({}, { name: 'Чужой origin' }), { origin: 'https://evil.example' });
    deliver(state({}, { name: 'Чужой origin' }), { origin: 'null' });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Свой');
  });

  it('сообщение с чужого окна (не родителя) игнорируется, и пустое окно не рисует ничего', async () => {
    const { container } = render(<BuilderPreviewPage />);
    const stranger = document.body.appendChild(document.createElement('iframe')).contentWindow;
    deliver(state({}, { name: 'Чужое окно' }), { source: stranger });
    deliver(state({}, { name: 'Без окна' }), { source: null });
    await idle(50);
    expect(container).toBeEmptyDOMElement();
    deliver(state({}, { name: 'Родитель' }));
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Родитель');
  });

  it('предпросмотр не ходит в сеть: ни fetch, ни запросов к API витрины; кеш уже заполнен', async () => {
    render(<BuilderPreviewPage />);
    deliver(state());
    await screen.findAllByTestId('product-card');
    await idle();
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const fn of Object.values(storefront)) expect(fn).not.toHaveBeenCalled();
  });

  it('нажатия не действуют: ссылка товара, «В корзину», плитка категории, «Каталог» — без перехода, без окна, без запроса', async () => {
    render(<BuilderPreviewPage />);
    deliver(state());
    const first = (await screen.findAllByTestId('product-card'))[0]!;

    // A prevented click returns false from dispatchEvent: no navigation by the browser either.
    expect(fireEvent.click(within(first).getByTestId('product-card-link'))).toBe(false);
    expect(fireEvent.click(within(first).getByTestId('quick-add'))).toBe(false);
    await userEvent.click(within(first).getByTestId('quick-add'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const tile = screen.getAllByTestId('category-tile')[1]!;
    await userEvent.click(tile);
    expect(tile).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('products-title')).toHaveTextContent('Все товары');
    expect(screen.getAllByTestId('product-card')).toHaveLength(6);

    await userEvent.click(within(screen.getByTestId('bottom-nav')).getByRole('link', { name: /Корзина/ }));
    expect(within(screen.getByTestId('bottom-nav')).getByRole('link', { name: /Каталог/ })).toHaveAttribute('aria-current', 'page');

    await idle();
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const fn of Object.values(storefront)) expect(fn).not.toHaveBeenCalled();
  });

  it('поиск остаётся картинкой: поле не берёт текст, отправка формы ничего не делает', async () => {
    render(<BuilderPreviewPage />);
    deliver(state());
    await screen.findAllByTestId('product-card');
    const search = screen.getByRole('searchbox', { name: 'Поиск товаров' });
    await userEvent.type(search, 'чай');
    expect(search).toHaveValue('');
    expect(search).not.toHaveFocus();
    expect(fireEvent.submit(screen.getByRole('search'))).toBe(false);
    await idle();
    expect(screen.getAllByTestId('product-card')).toHaveLength(6);
    expect(screen.getByTestId('products-title')).toHaveTextContent('Все товары');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('«Показать ещё» нет: список один, без следующей страницы', async () => {
    render(<BuilderPreviewPage />);
    deliver(state());
    await screen.findAllByTestId('product-card');
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });
});
