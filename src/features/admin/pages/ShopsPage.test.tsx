import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as FunctionsApi from '../functions-api';
import { ShopsPage } from './ShopsPage';

const role = vi.hoisted(() => ({ isAdmin: false }));
const myShops = vi.hoisted(() => vi.fn());

vi.mock('../functions-api', async (importOriginal) => ({
  ...(await importOriginal<typeof FunctionsApi>()),
  fetchIsPlatformAdmin: async () => role.isAdmin,
}));
vi.mock('../api', () => ({ fetchMyShops: myShops }));
vi.mock('../auth', () => ({
  useSession: () => ({ session: { user: { id: 'u-1', email: 'owner@local.test' } }, loading: false }),
  signOut: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ publicImageUrl: () => null, supabase: {}, functionsUrl: (n: string) => n }));

type Mode = 'live' | 'preview';
const entry = (slug: string, name: string, memberRole: 'owner' | 'manager', mode: Mode, isDemo = false) => ({
  role: memberRole,
  shop: { id: `id-${slug}`, slug, name, mode, is_demo: isDemo, logo_path: null },
});

const THREE = [
  entry('noir-vapor', 'Noir Vapor', 'owner', 'live'),
  entry('neon-district', 'Neon District', 'manager', 'preview', true),
  entry('mint-lab', 'Mint Lab', 'owner', 'preview'),
];

function renderPage() {
  // retry: false: a failing list must show its error at once, not after the page's own repeats.
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/admin/shops']}>
        <ShopsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  role.isAdmin = false;
});

describe('«Мои магазины»: плитки', () => {
  it('a tile per shop in the order the server gave, in a list that is a grid of one, two and three columns', async () => {
    myShops.mockResolvedValue(THREE);
    renderPage();
    const list = await screen.findByTestId('my-shops');
    expect(list.tagName).toBe('UL');
    expect(list).toHaveClass('grid-cols-1', 'md:grid-cols-2', 'xl:grid-cols-3');
    const tiles = screen.getAllByTestId('my-shop');
    expect(tiles.map((t) => t.tagName)).toEqual(['LI', 'LI', 'LI']);
    expect(tiles.map((t) => within(t).getByRole('link', { name: /^(Noir Vapor|Neon District|Mint Lab)$/ }).textContent)).toEqual(['Noir Vapor', 'Neon District', 'Mint Lab']);
  });

  it('chips: the mode with a word, «DEMO» only for a demo shop, the role as a neutral chip', async () => {
    myShops.mockResolvedValue(THREE);
    renderPage();
    const [published, demoPreview, plainPreview] = await screen.findAllByTestId('my-shop');
    expect(within(published!).getByTestId('mode-chip')).toHaveTextContent('Опубликован');
    expect(within(published!).getByTestId('neutral-chip')).toHaveTextContent('Владелец');
    expect(within(published!).queryByText('DEMO')).not.toBeInTheDocument();
    expect(within(demoPreview!).getByTestId('mode-chip')).toHaveTextContent('Предпросмотр');
    expect(within(demoPreview!).getByText('DEMO')).toBeInTheDocument();
    expect(within(demoPreview!).getByTestId('neutral-chip')).toHaveTextContent('Менеджер');
    expect(within(plainPreview!).getByTestId('mode-chip')).toHaveTextContent('Предпросмотр');
    // The old English words are gone.
    for (const tile of [published!, demoPreview!, plainPreview!]) expect(tile).not.toHaveTextContent(/\b(live|preview)\b/);
  });

  it('the name is a link into the admin (with the full name in `title`), the address of the storefront is a small line', async () => {
    myShops.mockResolvedValue(THREE);
    renderPage();
    const [tile] = await screen.findAllByTestId('my-shop');
    const name = within(tile!).getByRole('link', { name: 'Noir Vapor' });
    expect(name).toHaveAttribute('href', '/admin/shops/noir-vapor');
    expect(name).toHaveAttribute('title', 'Noir Vapor');
    const address = within(tile!).getByText('/s/noir-vapor/');
    expect(address).toHaveClass('truncate', 'font-mono');
  });

  it('two actions per tile: «Открыть админку» and «Витрина» (a new tab, noreferrer), each named with the shop', async () => {
    myShops.mockResolvedValue(THREE);
    renderPage();
    const tiles = await screen.findAllByTestId('my-shop');
    const open = within(tiles[1]!).getByRole('link', { name: 'Открыть админку: Neon District' });
    expect(open).toHaveAttribute('href', '/admin/shops/neon-district');
    expect(open).toHaveTextContent('Открыть админку');
    const storefront = within(tiles[1]!).getByRole('link', { name: 'Витрина: Neon District' });
    expect(storefront).toHaveAttribute('href', '/s/neon-district/');
    expect(storefront).toHaveAttribute('target', '_blank');
    expect(storefront.getAttribute('rel')).toContain('noreferrer');
    // Nothing else in a tile: the name, «Открыть админку», «Витрина».
    expect(within(tiles[1]!).getAllByRole('link')).toHaveLength(3);
    // The same names do not repeat across tiles: every link tells which shop it is for.
    expect(screen.getAllByRole('link', { name: /^Открыть админку:/ })).toHaveLength(3);
    expect(screen.getAllByRole('link', { name: /^Витрина:/ })).toHaveLength(3);
  });

  it('one shop stays a tile: nothing opens by itself', async () => {
    myShops.mockResolvedValue([THREE[0]]);
    renderPage();
    expect(await screen.findAllByTestId('my-shop')).toHaveLength(1);
  });

  it('a very long name in one word stays in the tile: two lines at most, the whole name in `title`', async () => {
    const long = 'Очень-длинное-название-магазина-без-пробелов-для-проверки-переноса-1234567890';
    myShops.mockResolvedValue([entry('long', long, 'owner', 'live')]);
    renderPage();
    const link = await screen.findByRole('link', { name: long });
    expect(link).toHaveAttribute('title', long);
    expect(within(link).getByText(long)).toHaveClass('line-clamp-2', 'break-words');
  });
});

describe('«Мои магазины»: состояния списка', () => {
  it('while loading: three skeleton tiles inside one status named «Загрузка», no spinner text', async () => {
    myShops.mockReturnValue(new Promise(() => {}));
    renderPage();
    const status = screen.getByRole('status', { name: 'Загрузка' });
    expect(within(status).getAllByTestId('my-shop-skeleton')).toHaveLength(3);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.queryByTestId('my-shops')).not.toBeInTheDocument();
  });

  it('the skeleton is replaced by the tiles', async () => {
    myShops.mockResolvedValue(THREE);
    renderPage();
    expect(await screen.findAllByTestId('my-shop')).toHaveLength(3);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByTestId('my-shop-skeleton')).not.toBeInTheDocument();
  });

  it('an error: the alert with «Повторить», and a repeat asks for the list again', async () => {
    myShops.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(THREE);
    renderPage();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Не удалось загрузить данные');
    await userEvent.click(within(alert).getByRole('button', { name: /Повторить/ }));
    expect(await screen.findAllByTestId('my-shop')).toHaveLength(3);
    expect(myShops).toHaveBeenCalledTimes(2);
  });

  it('no shops: a platform admin gets the old explanation and the way to the platform section, others the old plain text', async () => {
    myShops.mockResolvedValue([]);
    role.isAdmin = true;
    const first = renderPage();
    expect(await screen.findByText('У этой учётной записи нет собственных магазинов')).toBeInTheDocument();
    expect(screen.getByTestId('my-shops-open-platform')).toHaveAttribute('href', '/admin/platform');
    first.unmount();

    role.isAdmin = false;
    renderPage();
    expect(await screen.findByText('Нет доступных магазинов')).toBeInTheDocument();
    expect(screen.getByText('Магазин появится здесь, когда администратор платформы назначит вас владельцем.')).toBeInTheDocument();
    expect(screen.queryByTestId('my-shops-open-platform')).not.toBeInTheDocument();
  });

  it('search narrows by name or address; nothing found shows the old text with the query', async () => {
    myShops.mockResolvedValue(THREE);
    renderPage();
    await screen.findAllByTestId('my-shop');
    const search = screen.getByRole('searchbox', { name: 'Поиск магазинов' });
    await userEvent.type(search, 'mint');
    expect(screen.getAllByTestId('my-shop')).toHaveLength(1);
    await userEvent.clear(search);
    await userEvent.type(search, 'neon-dis');
    expect(screen.getAllByTestId('my-shop')).toHaveLength(1);
    await userEvent.clear(search);
    await userEvent.type(search, 'zzz');
    expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();
    expect(screen.getByText('Нет магазинов по запросу «zzz».')).toBeInTheDocument();
  });
});

describe('«Мои магазины»: роли и порядок Tab', () => {
  it('a manager who is not a platform admin has no «Создать DEMO-магазин» and no platform section', async () => {
    myShops.mockResolvedValue([entry('neon-district', 'Neon District', 'manager', 'live')]);
    renderPage();
    await screen.findAllByTestId('my-shop');
    expect(screen.queryByTestId('my-shops-create-demo')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Все магазины платформы' })).not.toBeInTheDocument();
  });

  it('a platform admin sees the button, the second section and a heading; the button leads to the creation window', async () => {
    role.isAdmin = true;
    myShops.mockResolvedValue(THREE);
    renderPage();
    expect(await screen.findByTestId('my-shops-create-demo')).toHaveAttribute('href', '/admin/platform?create=demo');
    expect(screen.getByRole('heading', { level: 1, name: 'Мои магазины' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Все магазины платформы' })).toBeInTheDocument();
  });

  it('Tab goes: sections → «Выйти» → search → «Создать DEMO-магазин» → the first tile (name → «Открыть админку» → «Витрина»)', async () => {
    role.isAdmin = true;
    myShops.mockResolvedValue(THREE);
    renderPage();
    await screen.findAllByTestId('my-shop');
    await screen.findByRole('link', { name: 'Все магазины платформы' });
    const order: string[] = [];
    for (let i = 0; i < 9; i += 1) {
      await userEvent.tab();
      const el = document.activeElement as HTMLElement;
      order.push(el.getAttribute('aria-label') ?? el.textContent?.trim() ?? el.tagName);
    }
    expect(order).toEqual([
      'Мои магазины',
      'Все магазины платформы',
      'Выйти',
      'Поиск магазинов',
      'Создать DEMO-магазин',
      'Noir Vapor',
      'Открыть админку: Noir Vapor',
      'Витрина: Noir Vapor',
      'Neon District',
    ]);
  });
});
