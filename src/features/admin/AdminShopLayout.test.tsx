import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Api from './api';
import type * as FunctionsApi from './functions-api';
import { AdminShopLayout } from './AdminShopLayout';
import { SIDEBAR_COLLAPSED_KEY } from './shell/AdminSidebar';

const api = vi.hoisted(() => ({ fetchAdminShop: vi.fn(), fetchNewOrdersCount: vi.fn(), fetchHubCounts: vi.fn() }));
// The sheet «Ещё» shows statuses: these are the three owner-only sources behind them.
const owner = vi.hoisted(() => ({ bot: vi.fn(), notifications: vi.fn(), broadcast: vi.fn() }));

vi.mock('./api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));
vi.mock('./functions-api', async (importOriginal) => {
  const original = await importOriginal<typeof FunctionsApi>();
  return {
    ...original,
    botApi: { ...original.botApi, get: owner.bot },
    notificationsApi: { ...original.notificationsApi, get: owner.notifications },
    broadcastApi: { ...original.broadcastApi, get: owner.broadcast },
  };
});

const BASE = '/admin/shops/noir-vapor';
const SHOP = { id: 'shop-a', slug: 'noir-vapor', name: 'Noir Vapor', mode: 'live', is_demo: false, delivery_enabled: true, pickup_enabled: true };

/** jsdom has no `matchMedia`: a computer is a stub that matches `(min-width: 1024px)`, a phone is its absence (the hook's default). */
function viewport(kind: 'desktop' | 'phone'): void {
  if (kind === 'phone') return;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query === '(min-width: 1024px)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

function renderAt(path: string, { field = false }: { field?: boolean } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`${BASE}${path}`]}>
        <Routes>
          <Route path="/admin/shops/:slug" element={<AdminShopLayout />}>
            <Route index element={<p>Страница главной</p>} />
            <Route path="orders" element={field ? <input aria-label="Поле" /> : <p>Страница заказов</p>} />
            <Route path="products" element={<p>Страница товаров</p>} />
            <Route path="products/:productId" element={<p>Карточка товара</p>} />
            <Route path="categories" element={<p>Страница категорий</p>} />
            <Route path="settings" element={<p>Страница оформления</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  api.fetchAdminShop.mockReset().mockResolvedValue({ ...SHOP });
  api.fetchNewOrdersCount.mockReset().mockResolvedValue(0);
  api.fetchHubCounts.mockReset().mockResolvedValue({ newOrders: 2, active: 3, products: 5, categories: 6, outOfStockVariants: 0 });
  owner.bot.mockReset().mockResolvedValue({ settings: { shop: { id: 'shop-a', slug: 'noir-vapor', name: 'Noir Vapor' }, connection: null, welcome: {} }, storefront_url: null });
  owner.notifications.mockReset().mockResolvedValue({ configured: false, enabled: false, status: 'unverified' });
  owner.broadcast.mockReset().mockResolvedValue({ overview: { active: null, history: [] } });
});

afterEach(() => {
  // @ts-expect-error — removing what a test defined; jsdom has neither.
  delete window.matchMedia;
  // @ts-expect-error — as above.
  delete window.visualViewport;
});

const SECTIONS_NAV = { name: 'Разделы магазина' } as const;
const ALL_HREFS = [
  ['Главная', BASE],
  ['Заказы', `${BASE}/orders`],
  ['Товары', `${BASE}/products`],
  ['Категории', `${BASE}/categories`],
  ['Оформление', `${BASE}/settings`],
  ['Склады и получение', `${BASE}/fulfillment`],
  ['Магазин и контакты', `${BASE}/store`],
  ['Подключение бота', `${BASE}/bot`],
  ['Уведомления', `${BASE}/notifications`],
  ['Рассылка', `${BASE}/broadcast`],
];

describe('AdminShopLayout — computer (≥ 1024 px)', () => {
  beforeEach(() => viewport('desktop'));

  it('shows the sidebar with all ten sections in the order of spec §3.1, with the same hrefs as before, and no tab strip', async () => {
    renderAt('');
    const nav = await screen.findByRole('navigation', SECTIONS_NAV);
    expect(screen.getByTestId('admin-sidebar')).toContainElement(nav);
    const links = [...nav.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual(ALL_HREFS);
    // One navigation in the tree; no bottom bar.
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    expect(screen.queryByTestId('admin-bottom-nav')).not.toBeInTheDocument();
  });

  it('the sidebar is a complementary landmark with its own name, so it is told apart from the other asides of a page (preview, hints)', async () => {
    renderAt('');
    const aside = await screen.findByRole('complementary', { name: 'Меню магазина' });
    expect(aside).toBe(screen.getByTestId('admin-sidebar'));
    expect(within(aside).getByRole('navigation', SECTIONS_NAV)).toBeInTheDocument();
  });

  it('marks the open section with aria-current="page"; a product card keeps «Товары» active', async () => {
    renderAt('/products/42');
    const nav = await screen.findByRole('navigation', SECTIONS_NAV);
    expect(within(nav).getByRole('link', { name: 'Товары' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')).toHaveLength(1);
  });

  it('the hub is active only on the hub itself (end), not on every page', async () => {
    renderAt('/orders');
    const nav = await screen.findByRole('navigation', SECTIONS_NAV);
    expect(within(nav).getByRole('link', { name: 'Главная' })).not.toHaveAttribute('aria-current');
    expect(within(nav).getByRole('link', { name: 'Заказы' })).toHaveAttribute('aria-current', 'page');
  });

  it('the top of the sidebar: the way back, the shop name (full name in title) and the mode chips', async () => {
    api.fetchAdminShop.mockResolvedValue({ ...SHOP, name: 'Очень длинное название магазина '.repeat(3), mode: 'draft', is_demo: true });
    renderAt('');
    const aside = await screen.findByTestId('admin-sidebar');
    expect(within(aside).getByRole('link', { name: 'Мои магазины' })).toHaveAttribute('href', '/admin/shops');
    const name = within(aside).getByTestId('sidebar-shop-name');
    expect(name).toHaveAttribute('title', 'Очень длинное название магазина '.repeat(3));
    expect(name).toHaveClass('truncate');
    expect(within(aside).getByText('Предпросмотр')).toBeInTheDocument();
    expect(within(aside).getByText('DEMO')).toBeInTheDocument();
  });

  it('a published shop shows «Опубликован»', async () => {
    renderAt('');
    expect(await within(await screen.findByTestId('admin-sidebar')).findByText('Опубликован')).toBeInTheDocument();
  });

  it('the counter of new orders: «3», «99+» above 99, and the link is named «Заказы N новых» from its content (no aria-label over the visible words)', async () => {
    api.fetchNewOrdersCount.mockResolvedValue(3);
    const first = renderAt('');
    const named = await screen.findByRole('link', { name: 'Заказы 3 новых' });
    expect(named).not.toHaveAttribute('aria-label');
    expect(named.querySelector('.sr-only')).toHaveTextContent('3 новых');
    expect(screen.getByTestId('orders-badge')).toHaveTextContent('3');
    first.unmount();

    api.fetchNewOrdersCount.mockResolvedValue(120);
    renderAt('');
    expect(await screen.findByRole('link', { name: 'Заказы 120 новых' })).toBeInTheDocument();
    expect(screen.getByTestId('orders-badge')).toHaveTextContent('99+');
  });

  it('no badge for zero new orders, and none when the count fails', async () => {
    renderAt('');
    await screen.findByRole('navigation', SECTIONS_NAV);
    await waitFor(() => expect(api.fetchNewOrdersCount).toHaveBeenCalledWith('shop-a'));
    expect(screen.queryByTestId('orders-badge')).not.toBeInTheDocument();
  });

  it('folding: «Свернуть» → aria-expanded=false, remembered in localStorage; the names stay as aria-labels', async () => {
    renderAt('');
    const toggle = await screen.findByRole('button', { name: 'Свернуть' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(toggle);
    const unfold = screen.getByRole('button', { name: 'Развернуть' });
    expect(unfold).toHaveAttribute('aria-expanded', 'false');
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('1');
    expect(screen.getByTestId('admin-sidebar')).toHaveAttribute('data-collapsed', 'true');
    // Folded: icons only, but every entry still has its name.
    expect(screen.getByRole('link', { name: 'Рассылка' })).toBeInTheDocument();
    await userEvent.click(unfold);
    expect(localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe('0');
    expect(screen.getByTestId('admin-sidebar')).toHaveAttribute('data-collapsed', 'false');
  });

  it('folded: the links keep their classes under the tooltip wrapper (active highlight) and the badge sits inside «Заказы»', async () => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, '1');
    api.fetchNewOrdersCount.mockResolvedValue(2);
    renderAt('/orders');
    const orders = await screen.findByRole('link', { name: 'Заказы 2 новых' });
    // Only the counter is on screen here, so the name is the aria-label (it contains the visible «2»).
    expect(orders).toHaveAttribute('aria-label', 'Заказы 2 новых');
    expect(orders).toHaveClass('relative', 'flex', 'bg-accent');
    expect(orders).toHaveAttribute('aria-current', 'page');
    expect(orders).toContainElement(screen.getByTestId('orders-badge'));
    expect(screen.getByRole('link', { name: 'Товары' })).not.toHaveClass('bg-accent');
  });

  it('a folded sidebar stays folded on the next visit', async () => {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, '1');
    renderAt('');
    expect(await screen.findByRole('button', { name: 'Развернуть' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('admin-sidebar')).toHaveAttribute('data-collapsed', 'true');
  });

  it('header: the section name as the only h1, «Витрина» (outside link) and «Выйти»; the hub shows the shop name', async () => {
    renderAt('/orders');
    expect(await screen.findByRole('heading', { level: 1, name: 'Заказы' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const header = screen.getByTestId('admin-header');
    const shopLink = within(header).getByRole('link', { name: /Витрина/ });
    expect(shopLink).toHaveAttribute('href', '/s/noir-vapor/');
    expect(shopLink).toHaveAttribute('target', '_blank');
    expect(shopLink).toHaveAttribute('rel', expect.stringContaining('noreferrer'));
    expect(within(header).getByRole('button', { name: /Выйти/ })).toBeInTheDocument();
  });

  it('hub: h1 is the shop name; a product card: h1 «Товар» with a «Товары» crumb back to the list', async () => {
    const hub = renderAt('');
    expect(await screen.findByRole('heading', { level: 1, name: 'Noir Vapor' })).toBeInTheDocument();
    hub.unmount();
    renderAt('/products/42');
    expect(await screen.findByRole('heading', { level: 1, name: 'Товар' })).toBeInTheDocument();
    expect(within(screen.getByTestId('admin-header')).getByRole('link', { name: 'Товары' })).toHaveAttribute('href', `${BASE}/products`);
  });

  it('no mode chip row above the hub content on a computer (the sidebar has it)', async () => {
    renderAt('');
    await screen.findByText('Страница главной');
    expect(screen.getAllByTestId('mode-chips')).toHaveLength(1);
  });
});

describe('AdminShopLayout — phone and tablet (< 1024 px)', () => {
  beforeEach(() => viewport('phone'));

  it('shows the bottom bar: four sections and «Ещё», one navigation, no sidebar', async () => {
    renderAt('/orders');
    const nav = await screen.findByRole('navigation', SECTIONS_NAV);
    expect(screen.getByTestId('admin-bottom-nav')).toBe(nav);
    const slots = [...nav.querySelectorAll('li')].map((li) => li.textContent);
    expect(slots).toEqual(['Главная', 'Заказы', 'Товары', 'Оформление', 'Ещё']);
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([BASE, `${BASE}/orders`, `${BASE}/products`, `${BASE}/settings`]);
    expect(within(nav).getByRole('button', { name: 'Ещё' })).toBeInTheDocument();
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    expect(screen.queryByTestId('admin-sidebar')).not.toBeInTheDocument();
  });

  it('the bottom bar names «Заказы» from its content — label, then the number: «Заказы 2 новых» — without an aria-label over the visible words', async () => {
    api.fetchNewOrdersCount.mockResolvedValue(2);
    renderAt('');
    const orders = await screen.findByRole('link', { name: 'Заказы 2 новых' });
    expect(orders).not.toHaveAttribute('aria-label');
    expect(orders).toContainElement(screen.getByTestId('orders-badge'));
    expect(within(orders).getByText('Заказы')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Заказы' })).not.toBeInTheDocument();
  });

  it('the open section is aria-current; a product card keeps «Товары»', async () => {
    renderAt('/products/42');
    const nav = await screen.findByRole('navigation', SECTIONS_NAV);
    expect(within(nav).getByRole('link', { name: 'Товары' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('button', { name: 'Ещё' })).not.toHaveAttribute('aria-current');
  });

  it('«Ещё» opens a sheet «Разделы» with the six other sections and the three actions', async () => {
    renderAt('');
    const more = await screen.findByRole('button', { name: 'Ещё' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    const sheet = await screen.findByRole('dialog', { name: 'Разделы' });
    const links = within(sheet).getAllByRole('link');
    expect(links.map((a) => [a.querySelector('span span')?.textContent, a.getAttribute('href')])).toEqual([
      ['Категории', `${BASE}/categories`],
      ['Склады и получение', `${BASE}/fulfillment`],
      ['Магазин и контакты', `${BASE}/store`],
      ['Подключение бота', `${BASE}/bot`],
      ['Уведомления', `${BASE}/notifications`],
      ['Рассылка', `${BASE}/broadcast`],
      // actions
      [undefined, '/admin/shops'],
      [undefined, '/s/noir-vapor/'],
    ]);
    // Under the name of each row is the section's status (the one the hub tile shows), not its description.
    expect(within(sheet).queryByText('Разделы каталога и их порядок')).not.toBeInTheDocument();
    await waitFor(() => expect(within(sheet).getByText('6 категорий')).toBeInTheDocument());
    expect(within(sheet).getByText('Доставка и самовывоз')).toBeInTheDocument();
    expect(within(sheet).getByText('Заполнено 0 из 7')).toBeInTheDocument();
    expect(within(sheet).getByText('Не подключён')).toBeInTheDocument();
    expect(within(sheet).getByText('Не подключены')).toBeInTheDocument();
    expect(within(sheet).getByText('Ещё не отправляли')).toBeInTheDocument();
    expect(within(sheet).getByRole('link', { name: 'Мои магазины' })).toBeInTheDocument();
    const shopLink = within(sheet).getByRole('link', { name: 'Витрина' });
    expect(shopLink).toHaveAttribute('target', '_blank');
    expect(shopLink).toHaveAttribute('rel', expect.stringContaining('noreferrer'));
    expect(within(sheet).getByRole('button', { name: 'Выйти' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Закрыть' })).toBeInTheDocument();
  });

  it('sheet rows keep their classes under the SheetClose wrapper (a flex row with the arrow last); the open section is highlighted', async () => {
    renderAt('/categories');
    await userEvent.click(await screen.findByRole('button', { name: 'Ещё' }));
    const sheet = await screen.findByRole('dialog', { name: 'Разделы' });
    const row = within(sheet).getAllByRole('link')[0]!;
    expect(row).toHaveAttribute('href', `${BASE}/categories`);
    expect(row).toHaveClass('flex', 'items-center', 'bg-accent');
    expect(row.lastElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(within(sheet).getAllByRole('link')[1]).not.toHaveClass('bg-accent');
  });

  it('Esc closes the sheet and the focus goes back to «Ещё»', async () => {
    renderAt('');
    const more = await screen.findByRole('button', { name: 'Ещё' });
    await userEvent.click(more);
    await screen.findByRole('dialog', { name: 'Разделы' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(more).toHaveFocus();
  });

  it('the «Закрыть» button closes it too', async () => {
    renderAt('');
    await userEvent.click(await screen.findByRole('button', { name: 'Ещё' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Закрыть' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('choosing a section from the sheet goes there and closes the sheet', async () => {
    renderAt('');
    await userEvent.click(await screen.findByRole('button', { name: 'Ещё' }));
    await userEvent.click(await screen.findByRole('link', { name: /Категории/ }));
    expect(await screen.findByText('Страница категорий')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('«Ещё» is the active slot on a section that has no slot of its own', async () => {
    renderAt('/categories');
    const nav = await screen.findByRole('navigation', SECTIONS_NAV);
    expect(within(nav).getByRole('button', { name: 'Ещё' })).toHaveAttribute('aria-current', 'true');
    expect(within(nav).queryAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')).toHaveLength(0);
  });

  it('header: «На главную» on a section, «Товары» on a product card, nothing on the hub', async () => {
    const orders = renderAt('/orders');
    const back = await screen.findByRole('link', { name: 'На главную' });
    expect(back).toHaveAttribute('href', BASE);
    orders.unmount();

    const card = renderAt('/products/42');
    expect(await screen.findByTestId('header-back')).toHaveAttribute('href', `${BASE}/products`);
    expect(within(screen.getByTestId('admin-header')).getByRole('link', { name: 'Товары' })).toBeInTheDocument();
    card.unmount();

    renderAt('');
    await screen.findByText('Страница главной');
    expect(screen.queryByTestId('header-back')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'На главную' })).not.toBeInTheDocument();
  });

  it('header: title, «Открыть витрину» and the «⋯» menu; the mode chip is not in the header but is the first row of the hub', async () => {
    renderAt('');
    await screen.findByText('Страница главной');
    const header = screen.getByTestId('admin-header');
    expect(within(header).getByRole('heading', { level: 1, name: 'Noir Vapor' })).toBeInTheDocument();
    expect(within(header).getByRole('link', { name: 'Открыть витрину' })).toHaveAttribute('href', '/s/noir-vapor/');
    expect(within(header).queryByText('Опубликован')).not.toBeInTheDocument();
    expect(within(header).queryByTestId('mode-chips')).not.toBeInTheDocument();
    const chips = screen.getByTestId('mode-chips');
    expect(chips).toHaveTextContent('Опубликован');
    // Above the content of the page.
    expect(chips.compareDocumentPosition(screen.getByText('Страница главной')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('no mode chips on the pages of other sections', async () => {
    renderAt('/orders');
    await screen.findByText('Страница заказов');
    expect(screen.queryByTestId('mode-chips')).not.toBeInTheDocument();
  });

  it('the header is not sticky', async () => {
    renderAt('/orders');
    const header = await screen.findByTestId('admin-header');
    expect(header.className).not.toMatch(/sticky|fixed/);
    expect(header).toHaveClass('h-14');
  });

  it('«⋯» opens a menu with «Мои магазины» and «Выйти»', async () => {
    renderAt('/orders');
    await userEvent.click(await screen.findByRole('button', { name: 'Меню магазина' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Мои магазины' })).toHaveAttribute('href', '/admin/shops');
    expect(within(menu).getByRole('menuitem', { name: 'Выйти' })).toBeInTheDocument();
  });

  it('the badge of new orders sits in the «Заказы» slot; a failed count draws none', async () => {
    api.fetchNewOrdersCount.mockResolvedValue(2);
    const first = renderAt('');
    expect(await screen.findByRole('link', { name: 'Заказы 2 новых' })).toBeInTheDocument();
    first.unmount();

    api.fetchNewOrdersCount.mockReset().mockRejectedValue(new Error('boom'));
    renderAt('');
    await screen.findByRole('navigation', SECTIONS_NAV);
    await waitFor(() => expect(api.fetchNewOrdersCount).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('orders-badge')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Заказы' })).toBeInTheDocument();
  });

  it('the bottom bar is hidden while the on-screen keyboard is open (small visual viewport and a text field focused)', async () => {
    const listeners: Array<() => void> = [];
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      writable: true,
      value: { height: window.innerHeight, addEventListener: (_: string, cb: () => void) => listeners.push(cb), removeEventListener: () => {} },
    });
    renderAt('/orders', { field: true });
    await screen.findByRole('navigation', SECTIONS_NAV);

    // Keyboard up: the viewport shrinks, then a field takes focus.
    (window.visualViewport as unknown as { height: number }).height = window.innerHeight * 0.5;
    listeners.forEach((cb) => cb());
    expect(screen.getByTestId('admin-bottom-nav')).toBeInTheDocument(); // no field focused yet: not a keyboard
    screen.getByLabelText('Поле').focus();
    await waitFor(() => expect(screen.queryByTestId('admin-bottom-nav')).not.toBeInTheDocument());

    // Keyboard down: the bar returns.
    (window.visualViewport as unknown as { height: number }).height = window.innerHeight;
    listeners.forEach((cb) => cb());
    await waitFor(() => expect(screen.getByTestId('admin-bottom-nav')).toBeInTheDocument());
  });

  it('a field focused without a keyboard (viewport not shrunk) leaves the bar in place', async () => {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      writable: true,
      value: { height: window.innerHeight, addEventListener: () => {}, removeEventListener: () => {} },
    });
    renderAt('/orders', { field: true });
    await screen.findByRole('navigation', SECTIONS_NAV);
    screen.getByLabelText('Поле').focus();
    expect(screen.getByTestId('admin-bottom-nav')).toBeInTheDocument();
  });

  it('content keeps clear of the bottom bar: its container has a bottom padding of the bar height', async () => {
    renderAt('/orders');
    const main = await screen.findByRole('main');
    expect(main.parentElement?.className).toContain('pb-[calc(var(--admin-bottomnav-h)+env(safe-area-inset-bottom)+16px)]');
  });
});

describe('AdminShopLayout — both layouts', () => {
  it.each(['desktop', 'phone'] as const)('«Перейти к содержимому» is the first stop of Tab and moves focus to <main> (%s)', async (kind) => {
    viewport(kind);
    renderAt('/orders');
    await screen.findByRole('navigation', SECTIONS_NAV);
    await userEvent.tab();
    const skip = screen.getByRole('link', { name: 'Перейти к содержимому' });
    expect(skip).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'admin-main');
    expect(main).toHaveAttribute('tabindex', '-1');
    expect(main).toHaveFocus();
  });

  it.each(['desktop', 'phone'] as const)('the save bar slot and the page stay inside <main>, under the header (%s)', async (kind) => {
    viewport(kind);
    renderAt('/orders');
    const main = await screen.findByRole('main');
    expect(main).toHaveTextContent('Страница заказов');
    expect(screen.getByTestId('admin-header').compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(main.querySelector('[data-save-scope]')).not.toBeNull();
  });

  it.each(['desktop', 'phone'] as const)('exactly one navigation «Разделы магазина» in the tree (%s)', async (kind) => {
    viewport(kind);
    renderAt('/settings');
    await screen.findByText('Страница оформления');
    expect(screen.getAllByRole('navigation', SECTIONS_NAV)).toHaveLength(1);
  });

  it('a shop that cannot be opened keeps the old «Нет доступа» screen without the shell', async () => {
    viewport('phone');
    api.fetchAdminShop.mockResolvedValue(null);
    renderAt('');
    expect(await screen.findByText('Нет доступа к магазину')).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Мои магазины' })).toHaveAttribute('href', '/admin/shops');
  });
});
