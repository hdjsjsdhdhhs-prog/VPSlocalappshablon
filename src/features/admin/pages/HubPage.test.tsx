import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import { AdminShopContext } from '../admin-context';
import type * as Api from '../api';
import type { AdminShop, HubCounts, RecentOrder } from '../api';
import type * as FunctionsApi from '../functions-api';
import { AdminApiError } from '../functions-api';
import type * as WarehousesApi from '../warehouses-api';
import { HubPage } from './HubPage';

const api = vi.hoisted(() => ({ fetchHubCounts: vi.fn(), fetchRecentOrders: vi.fn() }));
const owner = vi.hoisted(() => ({ bot: vi.fn(), notifications: vi.fn(), broadcast: vi.fn() }));
const warehousesApi = vi.hoisted(() => ({ fetchWarehouses: vi.fn() }));

vi.mock('../warehouses-api', async (importOriginal) => ({ ...(await importOriginal<typeof WarehousesApi>()), ...warehousesApi }));

vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal<typeof Api>()), ...api }));
vi.mock('../functions-api', async (importOriginal) => {
  const original = await importOriginal<typeof FunctionsApi>();
  return {
    ...original,
    botApi: { ...original.botApi, get: owner.bot },
    notificationsApi: { ...original.notificationsApi, get: owner.notifications },
    broadcastApi: { ...original.broadcastApi, get: owner.broadcast },
  };
});

const BASE = '/admin/shops/noir-vapor';
const SHOP = {
  id: 'shop-a',
  slug: 'noir-vapor',
  name: 'Noir Vapor',
  mode: 'live',
  is_demo: false,
  delivery_enabled: true,
  pickup_enabled: true,
  theme_config: DARK_PREMIUM_THEME,
  logo_path: 'logo.png',
  cover_path: null,
  description: 'Описание',
  info: { address: 'Москва', hours: '10–20', phone: '+7 900 000-00-00', telegram: '@noir' },
} as unknown as AdminShop;

const COUNTS: HubCounts = { newOrders: 3, active: 5, products: 42, categories: 6, outOfStockVariants: 5 };

const order = (n: number, over: Partial<RecentOrder> = {}): RecentOrder => ({
  id: `o${n}`,
  order_number: 1000 + n,
  contact_name: `Покупатель ${n}`,
  customer_snapshot: {},
  fulfillment_method: 'delivery',
  is_test: false,
  total_minor: 150000,
  currency: 'RUB',
  status: 'new',
  created_at: `2026-12-0${n}T10:00:00Z`,
  ...over,
});

const botView = (connection: unknown) => ({ settings: { shop: { id: 'shop-a', slug: 'noir-vapor', name: 'Noir Vapor' }, connection, welcome: {} }, storefront_url: null });
const CONNECTED = { bot_id: 1, bot_username: 'noir_bot', token_hint: '1:••••', status: 'connected', last_error: null, menu_button_url: null, connected_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' };
const NOTIFICATIONS_OK = { configured: true, enabled: true, status: 'ok' };

const forbidden = () => new AdminApiError(403, 'forbidden', null);
const clientError = () => new AdminApiError(404, 'not_found', null);

function renderHub(shop: AdminShop = SHOP) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[BASE]}>
        <AdminShopContext.Provider value={shop}>
          <HubPage />
        </AdminShopContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const tile = (key: string) => screen.getByTestId(`hub-tile-${key}`);
const chipOf = (key: string) => within(tile(key)).getByTestId('status-chip');
// The name of a bot is a piece of its own inside the chip, so the text is looked up on the whole chip, not on one element.
const findChipText = (text: string) => screen.findByText((_, el) => el?.getAttribute('data-testid') === 'status-chip' && el.textContent === text);

beforeEach(() => {
  api.fetchHubCounts.mockReset().mockResolvedValue(COUNTS);
  api.fetchRecentOrders.mockReset().mockResolvedValue([order(1), order(2)]);
  owner.bot.mockReset().mockResolvedValue(botView(null));
  owner.notifications.mockReset().mockResolvedValue({ configured: false, enabled: false, status: 'unverified' });
  owner.broadcast.mockReset().mockResolvedValue({ overview: { active: null, history: [] } });
  warehousesApi.fetchWarehouses.mockReset().mockResolvedValue([]);
});

describe('HubPage — tiles', () => {
  it('nine tiles in the order of spec §3.1, without «Главная», each a link to its section', async () => {
    renderHub();
    await screen.findByText('Заполнено 6 из 7');
    const tiles = screen.getAllByTestId(/^hub-tile-/);
    expect(tiles.map((t) => [t.getAttribute('data-testid'), t.getAttribute('href')])).toEqual([
      ['hub-tile-orders', `${BASE}/orders`],
      ['hub-tile-products', `${BASE}/products`],
      ['hub-tile-categories', `${BASE}/categories`],
      ['hub-tile-design', `${BASE}/settings`],
      ['hub-tile-fulfillment', `${BASE}/fulfillment`],
      ['hub-tile-store', `${BASE}/store`],
      ['hub-tile-bot', `${BASE}/bot`],
      ['hub-tile-notifications', `${BASE}/notifications`],
      ['hub-tile-broadcast', `${BASE}/broadcast`],
    ]);
    expect(screen.queryByTestId('hub-tile-home')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Главная/ })).not.toBeInTheDocument();
  });

  it('«Заказы» and «Товары» are the dominant tiles, the other seven are equal', async () => {
    renderHub();
    await screen.findByText('Заполнено 6 из 7');
    const dominant = screen.getAllByTestId(/^hub-tile-/).filter((t) => t.getAttribute('data-dominant') === 'true');
    expect(dominant.map((t) => t.getAttribute('data-testid'))).toEqual(['hub-tile-orders', 'hub-tile-products']);
  });

  it('the grid has four columns from 1024; the dominant tiles take two and come first, so the regular ones start a row', async () => {
    renderHub();
    await screen.findByText('Заполнено 6 из 7');
    const grid = screen.getByTestId('hub-tiles');
    expect(grid).toHaveClass('grid-cols-2', 'lg:grid-cols-4');
    const tiles = screen.getAllByTestId(/^hub-tile-/);
    const [first, second, ...regular] = tiles;
    for (const t of [first, second]) {
      expect(t).toHaveAttribute('data-dominant', 'true');
      expect(t).toHaveClass('col-span-2');
      expect(t).not.toHaveClass('lg:col-span-3');
    }
    // The dominant tiles take a whole row each on two columns, so the regular ones go in pairs: an odd number of them
    // (seven now) leaves one alone, and the next test checks that this one is widened.
    expect(regular).toHaveLength(7);
    for (const t of regular) expect(t).toHaveClass('col-span-1');
  });

  it('the odd one out on two columns takes the whole row: the last regular tile only, and only below 1024', async () => {
    renderHub();
    await screen.findByText('Заполнено 6 из 7');
    // CSS is not computed in jsdom, so this is the class (it matches when the last child stands in an odd place).
    const widen = 'max-lg:[&:last-child:nth-child(odd)]:col-span-2';
    const tiles = screen.getAllByTestId(/^hub-tile-/);
    for (const t of tiles) {
      if (t.getAttribute('data-dominant') === 'true') expect(t).not.toHaveClass(widen);
      else expect(t).toHaveClass(widen);
    }
    // The class does the job only when the tile really is the last child, and the count of tiles is odd: 2 + 7.
    expect(screen.getByTestId('hub-tiles').lastElementChild).toBe(tile('broadcast'));
    expect(tiles.length % 2).toBe(1);
  });

  it('each tile reads as «Название. Описание … Статус» and carries the description', async () => {
    renderHub();
    await screen.findByText('Заполнено 6 из 7');
    const t = tile('orders');
    await within(t).findByText('3 новых');
    expect(t).toHaveTextContent('Заказы');
    expect(t).toHaveTextContent('Новые заказы, статусы и контакты покупателей');
    expect(t).toHaveTextContent('3 новых');
    // The name starts with the section and a full stop (the sr-only one), then the rest of the tile's text.
    expect(screen.getByRole('link', { name: /^Заказы\./ })).toBe(t);
  });

  it('statuses follow the data; the tone says it again in data-tone', async () => {
    owner.bot.mockResolvedValue(botView(CONNECTED));
    owner.notifications.mockResolvedValue(NOTIFICATIONS_OK);
    renderHub();
    await findChipText('Подключён @noir_bot');
    await screen.findByText('Подключены');
    expect(chipOf('orders')).toHaveTextContent('3 новых');
    expect(chipOf('orders')).toHaveAttribute('data-tone', 'warn');
    expect(tile('orders')).toHaveTextContent('В работе: 5');
    expect(chipOf('products')).toHaveTextContent('42 товара · 5 нет в наличии');
    expect(chipOf('products')).toHaveAttribute('data-tone', 'warn');
    expect(chipOf('categories')).toHaveTextContent('6 категорий');
    expect(chipOf('categories')).toHaveAttribute('data-tone', 'neutral');
    // The shop's old gold colours are the ready-made «Тёмное золото» now (found by the colours).
    // The name already says «тёмное»: the mode word is not repeated (anchored, the old text contained the new one).
    expect(chipOf('design')).toHaveTextContent(/^Тёмное золото · Скруглённый$/);
    expect(chipOf('fulfillment')).toHaveTextContent('Доставка и самовывоз');
    expect(chipOf('fulfillment')).toHaveAttribute('data-tone', 'ok');
    expect(chipOf('store')).toHaveTextContent('Заполнено 6 из 7');
    expect(chipOf('bot')).toHaveAttribute('data-tone', 'ok');
    expect(chipOf('notifications')).toHaveAttribute('data-tone', 'ok');
    expect(chipOf('broadcast')).toHaveTextContent('Ещё не отправляли');
  });

  it('warn and error states: nothing set up yet', async () => {
    api.fetchHubCounts.mockResolvedValue({ newOrders: 0, active: 0, products: 0, categories: 0, outOfStockVariants: 0 });
    renderHub({ ...SHOP, delivery_enabled: false, pickup_enabled: false });
    await screen.findByText('Добавьте первый товар');
    expect(chipOf('orders')).toHaveTextContent('Новых нет');
    expect(chipOf('categories')).toHaveTextContent('Добавьте категорию');
    expect(chipOf('categories')).toHaveAttribute('data-tone', 'warn');
    expect(chipOf('fulfillment')).toHaveTextContent('Способы не включены');
    expect(chipOf('fulfillment')).toHaveAttribute('data-tone', 'error');
    await waitFor(() => expect(chipOf('bot')).toHaveTextContent('Не подключён'));
    expect(chipOf('bot')).toHaveAttribute('data-tone', 'warn');
    expect(chipOf('notifications')).toHaveTextContent('Не подключены');
  });

  it('while a source is loading its tile shows a skeleton chip, the tile stays a link with its name', async () => {
    api.fetchHubCounts.mockReturnValue(new Promise(() => {}));
    renderHub();
    expect(within(tile('orders')).getByTestId('status-skeleton')).toBeInTheDocument();
    expect(tile('orders')).toHaveAttribute('href', `${BASE}/orders`);
    expect(tile('orders')).toHaveTextContent('Заказы');
    // The tiles that do not depend on it are already complete.
    expect(chipOf('design')).toHaveTextContent(/Тёмное золото · Скруглённый$/);
  });
});

describe('HubPage — independent requests', () => {
  it('all five sources start at once: none waits for another', async () => {
    const never = () => new Promise(() => {});
    api.fetchHubCounts.mockReturnValue(never());
    api.fetchRecentOrders.mockReturnValue(never());
    owner.bot.mockReturnValue(never());
    owner.notifications.mockReturnValue(never());
    owner.broadcast.mockReturnValue(never());
    renderHub();
    // Nothing has been resolved, yet every request is on its way.
    await waitFor(() => {
      expect(api.fetchHubCounts).toHaveBeenCalledWith('shop-a');
      expect(api.fetchRecentOrders).toHaveBeenCalledWith('shop-a', 5);
      expect(owner.bot).toHaveBeenCalledWith('shop-a');
      expect(owner.notifications).toHaveBeenCalledWith('shop-a');
      expect(owner.broadcast).toHaveBeenCalledWith('shop-a');
    });
  });

  it('one failed request hides nothing else: its tile gets a dash, the others keep their statuses', async () => {
    owner.notifications.mockRejectedValue(clientError());
    owner.bot.mockResolvedValue(botView(CONNECTED));
    renderHub();
    await findChipText('Подключён @noir_bot');
    await waitFor(() => expect(chipOf('notifications')).toHaveTextContent('—'));
    expect(chipOf('notifications')).toHaveAttribute('data-tone', 'neutral');
    expect(within(tile('notifications')).getByText('Не удалось загрузить')).toBeInTheDocument();
    expect(tile('notifications')).toHaveAttribute('href', `${BASE}/notifications`);
    expect(chipOf('orders')).toHaveTextContent('3 новых');
    expect(chipOf('products')).toHaveTextContent('42 товара');
    expect(screen.getAllByTestId('hub-recent-order')).toHaveLength(2);
  });

  it('failed counts: the summary row is gone, the tiles that need them show a dash, the rest is fine', async () => {
    api.fetchHubCounts.mockRejectedValue(clientError());
    renderHub();
    await waitFor(() => expect(chipOf('orders')).toHaveTextContent('—'));
    expect(screen.queryByTestId('hub-summary')).not.toBeInTheDocument();
    expect(chipOf('products')).toHaveTextContent('—');
    expect(chipOf('fulfillment')).toHaveTextContent('Доставка и самовывоз');
    expect(screen.getAllByTestId('hub-recent-order')).toHaveLength(2);
  });
});

describe('HubPage — manager', () => {
  beforeEach(() => {
    owner.bot.mockRejectedValue(forbidden());
    owner.notifications.mockRejectedValue(forbidden());
    owner.broadcast.mockRejectedValue(forbidden());
  });

  it('bot, notifications and broadcast say «Только для владельца» and stay links', async () => {
    renderHub();
    await waitFor(() => expect(chipOf('bot')).toHaveTextContent('Только для владельца'));
    for (const key of ['bot', 'notifications', 'broadcast']) {
      expect(chipOf(key)).toHaveTextContent('Только для владельца');
      expect(chipOf(key)).toHaveAttribute('data-tone', 'neutral');
      expect(tile(key)).toHaveAttribute('href', `${BASE}/${key}`);
    }
    // The others work as for the owner.
    expect(chipOf('orders')).toHaveTextContent('3 новых');
  });

  it('«Начало работы» has no steps about the bot and notifications', async () => {
    api.fetchHubCounts.mockResolvedValue({ ...COUNTS, products: 0 });
    renderHub();
    const card = await screen.findByTestId('hub-getting-started');
    await waitFor(() => expect(chipOf('bot')).toHaveTextContent('Только для владельца'));
    expect(within(card).getByRole('heading', { name: 'Начало работы: 1 из 2' })).toBeInTheDocument();
    expect(within(card).getByText('Добавить первый товар')).toBeInTheDocument();
    expect(within(card).getByText('Заполнить контакты')).toBeInTheDocument();
    expect(within(card).queryByText('Подключить бота')).not.toBeInTheDocument();
    expect(within(card).queryByText('Подключить уведомления')).not.toBeInTheDocument();
  });

  it('a manager who has done his steps sees no card at all', async () => {
    renderHub();
    await waitFor(() => expect(chipOf('bot')).toHaveTextContent('Только для владельца'));
    await screen.findByText('42 товара · 5 нет в наличии');
    expect(screen.queryByTestId('hub-getting-started')).not.toBeInTheDocument();
  });
});

describe('HubPage — «Начало работы»', () => {
  it('shows the progress, the four steps in order with links, and dims the done ones', async () => {
    renderHub();
    const card = await screen.findByTestId('hub-getting-started');
    await waitFor(() => expect(within(card).getByRole('heading', { name: 'Начало работы: 2 из 4' })).toBeInTheDocument());
    const steps = within(card).getAllByRole('link');
    expect(steps.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('data-done')])).toEqual([
      ['Добавить первый товар — готово', `${BASE}/products`, 'true'],
      ['Подключить бота', `${BASE}/bot`, 'false'],
      ['Подключить уведомления', `${BASE}/notifications`, 'false'],
      ['Заполнить контакты — готово', `${BASE}/store`, 'true'],
    ]);
    expect(within(card).getByText('Осталось: бот, уведомления')).toBeInTheDocument();
    expect(within(card).getByText('Закроется, когда всё готово')).toBeInTheDocument();
  });

  it('is hidden once everything is done', async () => {
    owner.bot.mockResolvedValue(botView(CONNECTED));
    owner.notifications.mockResolvedValue(NOTIFICATIONS_OK);
    renderHub();
    await findChipText('Подключён @noir_bot');
    await screen.findByText('Подключены');
    expect(screen.queryByTestId('hub-getting-started')).not.toBeInTheDocument();
  });

  it('the card waits for its three sources and then appears whole: it never grows by a step later', async () => {
    // Contacts are empty, so the contacts step alone would already make a card of one step.
    const bare = { ...SHOP, logo_path: null, description: '', info: {} } as unknown as AdminShop;
    let resolveBot: (v: unknown) => void = () => {};
    owner.bot.mockReturnValue(new Promise((r) => (resolveBot = r)));
    renderHub(bare);
    await screen.findByText('42 товара · 5 нет в наличии'); // counts have answered, the bot has not
    await waitFor(() => expect(owner.notifications).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('hub-getting-started')).not.toBeInTheDocument();
    resolveBot(botView(null));
    const card = await screen.findByTestId('hub-getting-started');
    expect(within(card).getAllByRole('link')).toHaveLength(4);
    expect(within(card).getByRole('heading', { name: 'Начало работы: 1 из 4' })).toBeInTheDocument();
  });

  it('a source that failed (not «forbidden») drops its step; the card still comes', async () => {
    const bare = { ...SHOP, logo_path: null, description: '', info: {} } as unknown as AdminShop;
    owner.notifications.mockRejectedValue(clientError());
    renderHub(bare);
    const card = await screen.findByTestId('hub-getting-started');
    expect(within(card).getAllByRole('link').map((a) => a.getAttribute('data-testid'))).toEqual(['getting-started-product', 'getting-started-bot', 'getting-started-contacts']);
  });
});

describe('HubPage — summary and the newest orders', () => {
  it('the summary chips are links with the numbers', async () => {
    renderHub();
    const summary = await screen.findByTestId('hub-summary');
    await waitFor(() => expect(within(summary).getAllByRole('link')).toHaveLength(3));
    expect(within(summary).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['3 новых', `${BASE}/orders?status=new`],
      ['5 в работе', `${BASE}/orders?status=active`],
      ['5 нет в наличии', `${BASE}/products`],
    ]);
  });

  it('skeleton chips while the counts load', () => {
    api.fetchHubCounts.mockReturnValue(new Promise(() => {}));
    renderHub();
    expect(within(screen.getByTestId('hub-summary')).getAllByTestId('summary-skeleton')).toHaveLength(3);
  });

  it('asks for five orders only and shows them with the link «Все заказы»', async () => {
    api.fetchRecentOrders.mockResolvedValue([1, 2, 3, 4, 5].map((n) => order(n, { is_test: n === 2 })));
    renderHub();
    const section = await screen.findByTestId('hub-recent-orders');
    await waitFor(() => expect(within(section).getAllByTestId('hub-recent-order')).toHaveLength(5));
    expect(api.fetchRecentOrders).toHaveBeenCalledWith('shop-a', 5);
    expect(within(section).getAllByTestId('hub-recent-order')[0]).toHaveTextContent('№1001 · Покупатель 1 · доставка');
    expect(within(section).getByText('тест')).toBeInTheDocument();
    expect(within(section).getAllByText('Новый')).toHaveLength(5);
    expect(within(section).getByRole('link', { name: 'Все заказы' })).toHaveAttribute('href', `${BASE}/orders?status=all`);
  });

  it('an empty list says so', async () => {
    api.fetchRecentOrders.mockResolvedValue([]);
    renderHub();
    expect(await screen.findByText('Заказов пока нет.')).toBeInTheDocument();
  });

  it('a long buyer name is cut with the full one in the title', async () => {
    const name = 'Очень длинное имя покупателя '.repeat(5);
    api.fetchRecentOrders.mockResolvedValue([order(1, { contact_name: name })]);
    renderHub();
    const row = await screen.findByTestId('hub-recent-order');
    expect(row.querySelector('.truncate')).toHaveAttribute('title', name);
  });

  it('a failed list has a retry and does not touch the tiles', async () => {
    api.fetchRecentOrders.mockRejectedValue(clientError());
    renderHub();
    expect(await screen.findByRole('button', { name: 'Повторить' })).toBeInTheDocument();
    expect(chipOf('orders')).toBeInTheDocument();
  });

  it('there is no «Закончились» block and no old stat tiles any more', async () => {
    renderHub();
    await screen.findByText('Заполнено 6 из 7');
    expect(screen.queryByText('Закончились')).not.toBeInTheDocument();
    expect(screen.queryByText('Завершённые')).not.toBeInTheDocument();
    expect(screen.queryByTestId('stat-Новые заказы')).not.toBeInTheDocument();
  });
});

describe('HubPage — «Склады и получение» и склады', () => {
  const on = { ...SHOP, multi_warehouse: true } as unknown as AdminShop;
  const w = (id: string, isActive = true) => ({ id, shopId: 'shop-a', name: `Склад ${id}`, address: null, description: null, sortOrder: 0, isActive });

  it('опция выключена: прежний текст плитки и НИ ОДНОГО запроса складов', async () => {
    renderHub({ ...SHOP, multi_warehouse: false } as unknown as AdminShop);
    await screen.findByText('Заполнено 6 из 7');
    expect(chipOf('fulfillment')).toHaveTextContent('Доставка и самовывоз');
    expect(chipOf('fulfillment')).toHaveAttribute('data-tone', 'ok');
    await new Promise((r) => setTimeout(r, 30));
    expect(warehousesApi.fetchWarehouses).not.toHaveBeenCalled();
  });

  it('у магазина без самого поля (старая строка) тоже ни одного запроса', async () => {
    renderHub();
    await screen.findByText('Заполнено 6 из 7');
    await new Promise((r) => setTimeout(r, 30));
    expect(warehousesApi.fetchWarehouses).not.toHaveBeenCalled();
  });

  it('опция включена: «N склада» по активным (отключённый не считается); запрос по складам магазина', async () => {
    warehousesApi.fetchWarehouses.mockResolvedValue([w('a'), w('b'), w('c', false)]);
    renderHub(on);
    await waitFor(() => expect(chipOf('fulfillment')).toHaveTextContent('2 склада'));
    expect(chipOf('fulfillment')).toHaveAttribute('data-tone', 'neutral');
    expect(warehousesApi.fetchWarehouses).toHaveBeenCalledWith('shop-a');
    expect(tile('fulfillment')).toHaveAttribute('href', `${BASE}/fulfillment`);
  });

  it('один активный склад — «1 склад»', async () => {
    warehousesApi.fetchWarehouses.mockResolvedValue([w('a'), w('b', false)]);
    renderHub(on);
    await waitFor(() => expect(chipOf('fulfillment')).toHaveTextContent('1 склад'));
  });

  it('пока склады грузятся — скелетон плитки, плитка остаётся ссылкой', async () => {
    warehousesApi.fetchWarehouses.mockReturnValue(new Promise(() => {}));
    renderHub(on);
    expect(within(tile('fulfillment')).getByTestId('status-skeleton')).toBeInTheDocument();
    expect(tile('fulfillment')).toHaveAttribute('href', `${BASE}/fulfillment`);
    // The other tiles do not wait for it.
    expect(chipOf('design')).toHaveTextContent(/Тёмное золото · Скруглённый$/);
  });

  it('ошибка запроса складов — «—», остальные плитки целы', async () => {
    warehousesApi.fetchWarehouses.mockRejectedValue(clientError());
    renderHub(on);
    await waitFor(() => expect(chipOf('fulfillment')).toHaveTextContent('—'));
    expect(chipOf('fulfillment')).toHaveAttribute('data-tone', 'neutral');
    expect(chipOf('orders')).toHaveTextContent('3 новых');
  });

  it('оба способа выключены — остаётся «Способы не включены», склады не подменяют это предупреждение', async () => {
    warehousesApi.fetchWarehouses.mockResolvedValue([w('a'), w('b')]);
    renderHub({ ...on, delivery_enabled: false, pickup_enabled: false });
    await waitFor(() => expect(warehousesApi.fetchWarehouses).toHaveBeenCalled());
    expect(chipOf('fulfillment')).toHaveTextContent('Способы не включены');
    expect(chipOf('fulfillment')).toHaveAttribute('data-tone', 'error');
  });
});
