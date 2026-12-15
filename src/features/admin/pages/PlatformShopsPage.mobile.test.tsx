import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as FunctionsApi from '../functions-api';
import { AdminApiError, type PlatformShop } from '../functions-api';
import { PlatformShopsPage } from './PlatformShopsPage';

const platform = vi.hoisted(() => ({ list: vi.fn(), setMark: vi.fn() }));
const role = vi.hoisted(() => ({ isAdmin: true }));

vi.mock('../functions-api', async (importOriginal) => ({
  ...(await importOriginal<typeof FunctionsApi>()),
  platformApi: platform,
  fetchIsPlatformAdmin: async () => role.isAdmin,
}));
vi.mock('../api', () => ({ fetchMyShops: vi.fn() }));
vi.mock('../auth', () => ({
  useSession: () => ({ session: { user: { id: 'u-creator', email: 'creator@local.test' } }, loading: false }),
  signOut: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ publicImageUrl: () => null, supabase: {}, functionsUrl: (n: string) => n }));

const original = Element.prototype.scrollIntoView;
const scrollIntoView = vi.fn();

const shop = (slug: string, name: string, extra: Partial<PlatformShop> = {}): PlatformShop => ({
  id: `id-${slug}`,
  slug,
  name,
  mode: 'live',
  status: 'active',
  is_demo: false,
  logo_path: null,
  delivery_enabled: true,
  pickup_enabled: true,
  created_at: '2026-10-01T10:00:00Z',
  published_at: null,
  last_transfer_at: null,
  last_handover_at: null,
  members: [{ user_id: `u-${slug}`, email: `${slug}@example.invalid`, role: 'owner', since: '2026-10-01T10:00:00Z' }],
  notifications: null,
  ...extra,
});

const LIST = [
  shop('tea', 'Чайная лавка'),
  shop('demo', 'Демо-кофейня', { is_demo: true }),
  shop('gone', 'Спортивный дом', { is_demo: true, status: 'deleting' }),
];

function renderPage(url = '/admin/platform') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <PlatformShopsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const card = (slug: string) => screen.getAllByTestId('platform-shop').find((li) => li.textContent?.includes(`/s/${slug}/`))!;
/** The same name the e2e and the tests use for an element: the test id, else the accessible label, else the text. */
const key = (el: Element | null) => (el as HTMLElement).dataset.testid ?? el?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? '';

beforeEach(() => {
  vi.clearAllMocks();
  role.isAdmin = true;
  Element.prototype.scrollIntoView = scrollIntoView;
  platform.list.mockReset().mockResolvedValue(LIST);
});
afterEach(() => {
  Element.prototype.scrollIntoView = original;
});

describe('PlatformShopsPage on a phone: loading and failure', () => {
  it('while the list loads: one status named «Загрузка» with three skeleton cards, not the spinner; gone when the shops come', async () => {
    let resolve: (v: PlatformShop[]) => void = () => {};
    platform.list.mockReturnValue(new Promise<PlatformShop[]>((r) => (resolve = r)));
    renderPage();
    const status = await screen.findByRole('status', { name: 'Загрузка' });
    expect(within(status).getAllByTestId('platform-shop-skeleton')).toHaveLength(3);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.queryByText('Загрузка…')).not.toBeInTheDocument();

    resolve(LIST);
    expect(await screen.findAllByTestId('platform-shop')).toHaveLength(3);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('a failed list: the old error with «Повторить», 44 px high, and it asks again', async () => {
    platform.list.mockRejectedValue(new Error('boom'));
    renderPage();
    const retry = await screen.findByRole('button', { name: 'Повторить' });
    expect(retry).toHaveClass('h-11');
    expect(screen.getByText('Не удалось загрузить данные')).toBeInTheDocument();
    const calls = platform.list.mock.calls.length;
    platform.list.mockResolvedValue(LIST);
    await userEvent.click(retry);
    expect(await screen.findAllByTestId('platform-shop')).toHaveLength(3);
    expect(platform.list.mock.calls.length).toBeGreaterThan(calls);
  });

  it('no access and no second factor keep their texts; the button of the second one is 44 px below 1024', async () => {
    role.isAdmin = false;
    const first = renderPage();
    expect(await screen.findByText('Нет доступа')).toBeInTheDocument();
    expect(screen.getByText('Этот раздел доступен только администратору платформы.')).toBeInTheDocument();
    first.unmount();

    role.isAdmin = true;
    platform.list.mockRejectedValue(new AdminApiError(403, 'mfa_required', null));
    renderPage();
    expect(await screen.findByText('Нужна двухфакторная аутентификация')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Подтвердить вход кодом' })).toHaveClass('max-lg:h-11');
  });
});

describe('PlatformShopsPage on a phone: the page', () => {
  it('has exactly one h1 «Все магазины платформы» (the link of the segment has the same name, but it is a link)', async () => {
    renderPage();
    await screen.findAllByTestId('platform-shop');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Все магазины платформы' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: 'Все магазины платформы' })).toHaveLength(1);
  });

  it('the search and «Создать DEMO-магазин» are 44 px below 1024; the button takes the whole width of a phone', async () => {
    renderPage();
    await screen.findAllByTestId('platform-shop');
    expect(screen.getByRole('searchbox', { name: 'Поиск магазинов' })).toHaveClass('max-lg:h-11');
    const create = screen.getByTestId('platform-create-demo');
    expect(create).toHaveClass('max-lg:h-11', 'max-md:w-full');
  });

  it('every button of the filters is 44 px below 1024 and keeps its pressed state', async () => {
    renderPage('/admin/platform?type=demo&sort=name');
    await screen.findAllByTestId('platform-shop');
    for (const group of ['platform-type-filter', 'platform-mark-filter', 'platform-sort']) {
      const buttons = within(screen.getByTestId(group)).getAllByRole('button');
      expect(buttons.length).toBeGreaterThan(2);
      for (const b of buttons) expect(b).toHaveClass('max-lg:h-11');
      expect(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
    }
    expect(screen.getByRole('button', { name: 'DEMO', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'По названию', pressed: true })).toBeInTheDocument();
  });

  it('the three groups are named groups, one per caption', async () => {
    renderPage();
    await screen.findAllByTestId('platform-shop');
    const groups: Array<[string, string]> = [
      ['platform-type-filter', 'Тип'],
      ['platform-mark-filter', 'Пометка'],
      ['platform-sort', 'Сортировка'],
    ];
    for (const [id, name] of groups) {
      const group = screen.getByTestId(id);
      expect(group).toHaveAttribute('role', 'group');
      expect(group).toHaveAccessibleName(name);
    }
  });
});

describe('PlatformShopsPage on a phone: the strips of filters', () => {
  it('the pressed button is brought into view when the page opens by a link', async () => {
    renderPage('/admin/platform?sort=mark&type=draft');
    await screen.findByRole('button', { name: 'По пометке', pressed: true });
    const pressed = scrollIntoView.mock.contexts as HTMLElement[];
    expect(pressed).toContain(screen.getByRole('button', { name: 'По пометке', pressed: true }));
    expect(pressed).toContain(screen.getByRole('button', { name: 'Черновики', pressed: true }));
    expect(scrollIntoView).toHaveBeenCalledWith({ inline: 'nearest', block: 'nearest' });
  });

  it('and again after a change: the new pressed button', async () => {
    renderPage();
    await screen.findAllByTestId('platform-shop');
    scrollIntoView.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'По типу' }));
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole('button', { name: 'По типу', pressed: true }));
    expect(scrollIntoView).toHaveBeenLastCalledWith({ inline: 'nearest', block: 'nearest' });
  });

  it('a browser without the method does not break the page', async () => {
    Element.prototype.scrollIntoView = undefined as unknown as typeof Element.prototype.scrollIntoView;
    renderPage('/admin/platform?sort=type');
    expect(await screen.findByRole('button', { name: 'По типу', pressed: true })).toBeInTheDocument();
  });
});

describe('PlatformShopsPage on a phone: a card', () => {
  it('the list is one markup: cards below 1024 (a frame of their own), rows in one frame from 1024', async () => {
    renderPage();
    const [first] = await screen.findAllByTestId('platform-shop');
    const list = screen.getByTestId('platform-shops');
    expect(list.className).toContain('flex-col');
    expect(list.className).toContain('lg:border');
    for (const part of ['rounded-xl', 'border', 'bg-card', 'lg:rounded-none', 'lg:border-x-0']) expect(first!.className).toContain(part);
  });

  it('the actions are a grid of two columns below 1024 and one row from it; every button is 44 px below 1024', async () => {
    renderPage();
    await screen.findAllByTestId('platform-shop');
    const grid = within(card('tea')).getByRole('link', { name: 'Админка' }).parentElement!;
    expect(grid.className).toContain('grid-cols-2');
    expect(grid.className).toContain('lg:flex');
    for (const el of [...grid.children]) expect(el.className).toContain('max-lg:h-11');
  });

  it('the dangerous action is the last one of the card, alone on its line below 1024; the others come before it', async () => {
    renderPage();
    await screen.findAllByTestId('platform-shop');
    const cases: Array<[string, string, string]> = [
      ['tea', 'platform-shop-delete', 'platform-transfer'],
      ['demo', 'platform-demo-delete', 'platform-handover'],
      ['gone', 'platform-demo-delete-resume', 'platform-copy-link'],
    ];
    for (const [slug, danger, usual] of cases) {
      const li = card(slug);
      const d = within(li).getByTestId(danger);
      const u = within(li).getByTestId(usual);
      expect(d.className).toContain('max-lg:col-span-2');
      expect(d.className).toContain('max-lg:h-11');
      expect(d.compareDocumentPosition(u) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
      expect(d.parentElement!.lastElementChild).toBe(d);
    }
  });

  it('the marks are a grid of 44 px buttons under their caption; the old names and pressed state stay', async () => {
    renderPage();
    await screen.findAllByTestId('platform-shop');
    const marks = within(card('tea')).getByTestId('platform-mark');
    expect(marks).toHaveAttribute('role', 'group');
    expect(marks).toHaveAccessibleName('Пометка');
    expect(marks.className).toContain('grid-cols-2');
    const buttons = within(marks).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Без пометки', 'Заинтересовало', 'Отказ', 'Готов к отправке']);
    for (const b of buttons) expect(b).toHaveClass('max-lg:h-11');
    expect(within(marks).getByRole('button', { name: 'Без пометки', pressed: true })).toBeInTheDocument();
  });

  it('a shop that is being deleted has no marks, as before', async () => {
    renderPage();
    await screen.findAllByTestId('platform-shop');
    expect(within(card('gone')).queryByTestId('platform-mark')).not.toBeInTheDocument();
  });

  it('a long name, address and e-mail break inside the card instead of widening it', async () => {
    const long = 'Суперпупердлинноеназваниемагазинабезединогопробелавообще';
    const email = 'very.long.owner.address.of.a.client.with.many.parts@subdomain.of.some.company.example.invalid';
    platform.list.mockResolvedValue([shop('long', long, { members: [{ user_id: 'u1', email, role: 'owner', since: '2026-10-01T10:00:00Z' }] })]);
    renderPage();
    const [li] = await screen.findAllByTestId('platform-shop');
    expect(within(li!).getByText(long)).toHaveClass('min-w-0', 'break-words');
    expect(within(li!).getByTestId('platform-shop-url').className).toContain('break-all');
    expect(within(li!).getByTestId('platform-shop-url').className).toContain('lg:truncate');
    expect(within(li!).getByTestId('platform-shop-owner').className).toContain('break-words');
  });

  it('the Tab order is the order of the page: segment, «Выйти», search, create, the three filters, then the first card top to bottom', async () => {
    renderPage();
    await screen.findAllByTestId('platform-shop');
    const user = userEvent.setup();
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      await user.tab();
      seen.push(key(document.activeElement));
      if (document.activeElement === within(card('tea')).getByTestId('platform-shop-delete')) break;
    }
    const at = (k: string) => seen.findIndex((s) => s === k || s.startsWith(`${k}:`));
    const landmarks = [
      'Мои магазины',
      'Все магазины платформы',
      'Выйти',
      'Поиск магазинов',
      'platform-create-demo',
      'platform-type-filter-all',
      'platform-mark-filter-all',
      'platform-sort-new',
      'platform-mark-none',
      'platform-copy-link',
      'Витрина',
      'Админка',
      'platform-transfer',
      'platform-shop-delete',
    ];
    const positions = landmarks.map(at);
    expect(landmarks.filter((_, i) => positions[i]! < 0)).toEqual([]);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });
});
