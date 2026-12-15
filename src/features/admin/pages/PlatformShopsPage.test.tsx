import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as FunctionsApi from '../functions-api';
import { AdminApiError, type PlatformShop } from '../functions-api';
import { PlatformShopsPage } from './PlatformShopsPage';
import { ShopsPage } from './ShopsPage';

const platform = vi.hoisted(() => ({
  list: vi.fn(),
  findUser: vi.fn(),
  transfer: vi.fn(),
  createDemo: vi.fn(),
  handoverCheck: vi.fn(),
  handover: vi.fn(),
  setMark: vi.fn(),
}));
const role = vi.hoisted(() => ({ isAdmin: true }));
const myShops = vi.hoisted(() => vi.fn());

vi.mock('../functions-api', async (importOriginal) => ({
  ...(await importOriginal<typeof FunctionsApi>()),
  platformApi: platform,
  fetchIsPlatformAdmin: async () => role.isAdmin,
}));
vi.mock('../api', () => ({ fetchMyShops: myShops }));
vi.mock('../auth', () => ({
  useSession: () => ({ session: { user: { id: 'u-creator', email: 'creator@local.test' } }, loading: false }),
  signOut: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ publicImageUrl: () => null, supabase: {}, functionsUrl: (n: string) => n }));

const shop = (slug: string, name: string, owner: string | null, extra: Partial<PlatformShop> = {}): PlatformShop => ({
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
  members: owner ? [{ user_id: `u-${owner}`, email: owner, role: 'owner', since: '2026-10-01T10:00:00Z' }] : [],
  notifications: null,
  ...extra,
});

/** Shows the current address, so a test can see that ?create=demo is removed. */
function LocationProbe() {
  const { pathname, search } = useLocation();
  // Not <output>: it has the implicit role "status", which would confuse queries for the page's own spinner.
  return <span data-testid="location">{pathname + search}</span>;
}

function renderAt(ui: React.ReactNode, initialEntries?: string[]) {
  // retryDelay 0: the page's own `retry` (2 repeats) must not make a failing-list test wait for real seconds.
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={initialEntries}>
        {ui}
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  role.isAdmin = true;
});

describe('Все магазины платформы', () => {
  it('lists every shop with owner, status and dates, and searches by owner email', async () => {
    platform.list.mockResolvedValue([
      shop('noir-vapor', 'Noir Vapor', 'creator@local.test', { is_demo: true, notifications: { enabled: true, status: 'ok' } }),
      shop('mint-lab', 'Mint Lab', 'client@local.test', { mode: 'preview', last_transfer_at: '2026-10-20T10:00:00Z' }),
    ]);
    renderAt(<PlatformShopsPage />);
    const rows = await screen.findAllByTestId('platform-shop');
    expect(rows).toHaveLength(2);
    expect(screen.getByTestId('platform-summary')).toHaveTextContent('Всего: 2 · опубликованы: 1 · предпросмотр: 1');
    expect(within(rows[1]!).getByTestId('platform-shop-owner')).toHaveTextContent('client@local.test');
    expect(rows[1]).toHaveTextContent('передан 20.10.2026');
    expect(within(rows[0]!).getByRole('link', { name: 'Админка' })).toHaveAttribute('href', '/admin/shops/noir-vapor');
    expect(within(rows[0]!).getByRole('link', { name: /Витрина/ })).toHaveAttribute('href', '/s/noir-vapor/');
    expect(screen.getByRole('link', { name: 'Все магазины платформы' })).toBeInTheDocument();

    await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск магазинов' }), 'client@');
    expect(screen.getAllByTestId('platform-shop')).toHaveLength(1);
    expect(screen.getByTestId('platform-shop')).toHaveTextContent('Mint Lab');
  });

  it('a non-admin sees no platform tab and the list is never requested', async () => {
    role.isAdmin = false;
    renderAt(<PlatformShopsPage />);
    expect(await screen.findByText('Этот раздел доступен только администратору платформы.')).toBeInTheDocument();
    expect(platform.list).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Все магазины платформы' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('platform-create-demo')).not.toBeInTheDocument();
    expect(screen.queryByTestId('platform-create-demo-hint')).not.toBeInTheDocument();
  });

  it('the summary and the mode chips are in Russian: no «live»/«preview» in them; the create dialog says nothing about shop_id', async () => {
    platform.list.mockResolvedValue([
      shop('noir-vapor', 'Noir Vapor', 'creator@local.test'),
      shop('mint-lab', 'Mint Lab', 'client@local.test', { mode: 'preview' }),
      shop('tpl-demo', 'Шаблон', null, { is_demo: true }),
    ]);
    renderAt(<PlatformShopsPage />);
    const rows = await screen.findAllByTestId('platform-shop');
    const summary = screen.getByTestId('platform-summary');
    expect(summary).toHaveTextContent('Всего: 3 · опубликованы: 2 · предпросмотр: 1 · DEMO: 1');
    expect(summary.textContent).not.toMatch(/live|preview/i);
    expect(within(rows[0]!).getByText('Опубликован')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Предпросмотр')).toBeInTheDocument();
    for (const row of rows) expect(within(row).queryByText(/^(live|preview)$/i)).not.toBeInTheDocument();

    await userEvent.click(screen.getByTestId('platform-create-demo'));
    const dialog = screen.getByTestId('create-demo-dialog');
    expect(dialog).toHaveTextContent('Отдельный магазин на основе DEMO-шаблона: каталог, фото, оформление.');
    expect(dialog.textContent).not.toMatch(/shop_id/);
  });

  it('hand-over: find an existing account, review who loses access, transfer, show the verified result', async () => {
    platform.list.mockResolvedValue([shop('noir-vapor', 'Noir Vapor', 'creator@local.test')]);
    platform.findUser.mockResolvedValueOnce(null).mockResolvedValueOnce({
      user_id: 'u-client',
      email: 'client@local.test',
      is_platform_admin: false,
      shops: [],
    });
    platform.transfer.mockResolvedValue({
      shop: { id: 'id-noir-vapor', slug: 'noir-vapor', name: 'Noir Vapor' },
      owner: { user_id: 'u-client', email: 'client@local.test' },
      removed: [{ user_id: 'u-creator@local.test', email: 'creator@local.test', role: 'owner' }],
      members: [],
      transferred_at: '2026-10-25T10:00:00Z',
    });
    renderAt(<PlatformShopsPage />);
    await userEvent.click(await screen.findByTestId('platform-transfer'));
    const dialog = screen.getByTestId('transfer-dialog');
    expect(within(dialog).getByTestId('transfer-confirm')).toBeDisabled();

    const email = within(dialog).getByLabelText('Email учётной записи нового владельца');
    await userEvent.type(email, 'new@local.test');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Найти' }));
    expect(await within(dialog).findByTestId('transfer-user-missing')).toHaveTextContent('pnpm owner:add --slug noir-vapor --email new@local.test');
    expect(within(dialog).getByTestId('transfer-confirm')).toBeDisabled();

    await userEvent.clear(email);
    await userEvent.type(email, 'client@local.test');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Найти' }));
    expect(await within(dialog).findByTestId('transfer-review')).toHaveTextContent('Потеряют доступ: creator@local.test');
    await userEvent.click(within(dialog).getByTestId('transfer-confirm'));
    expect(platform.transfer).toHaveBeenCalledWith('id-noir-vapor', 'u-client');
    const result = await within(dialog).findByTestId('transfer-result');
    expect(result).toHaveTextContent('Магазин передан. Владелец: client@local.test');
    expect(result).toHaveTextContent('Доступ снят: creator@local.test');
    expect(result).toHaveTextContent('остаётся в разделе «Все магазины платформы»');
  });

  it('every row shows its public link with a copy button; DEMO rows offer "Передать клиенту" instead of "Передать"', async () => {
    platform.list.mockResolvedValue([shop('noir-vapor', 'Noir Vapor', null, { is_demo: true }), shop('neon', 'Neon', 'o@local.test')]);
    renderAt(<PlatformShopsPage />);
    const rows = await screen.findAllByTestId('platform-shop');
    expect(within(rows[0]!).getByTestId('platform-shop-url')).toHaveTextContent(`${window.location.origin}/s/noir-vapor/`);
    expect(within(rows[0]!).getByTestId('platform-copy-link')).toBeInTheDocument();
    expect(within(rows[0]!).getByTestId('platform-handover')).toHaveTextContent('Передать клиенту');
    expect(within(rows[0]!).queryByTestId('platform-transfer')).not.toBeInTheDocument();
    expect(within(rows[1]!).getByTestId('platform-transfer')).toBeInTheDocument();
    expect(within(rows[1]!).queryByTestId('platform-handover')).not.toBeInTheDocument();
  });

  it('create DEMO: slug from the name, taken slug blocked, server call with the DEMO template, link shown with copy', async () => {
    platform.list.mockResolvedValue([
      shop('mint-lab', 'Mint Lab', null, { is_demo: true, created_at: '2026-10-02T10:00:00Z' }),
      shop('noir-vapor', 'Noir Vapor', null, { is_demo: true, created_at: '2026-10-01T09:00:00Z' }),
      shop('real-shop', 'Real', 'o@local.test', { created_at: '2026-09-01T10:00:00Z' }),
    ]);
    platform.createDemo.mockResolvedValue({
      shop: { id: 'new-id', slug: 'myatnaya-lavka', name: 'Мятная лавка', mode: 'live', is_demo: true },
      media: { copied: 12, missing: 0 },
    });
    renderAt(<PlatformShopsPage />);
    await userEvent.click(await screen.findByTestId('platform-create-demo'));
    const dialog = screen.getByTestId('create-demo-dialog');
    const submit = within(dialog).getByTestId('create-demo-submit');
    expect(submit).toBeDisabled();

    await userEvent.type(within(dialog).getByTestId('create-demo-name'), 'Мятная лавка');
    expect(within(dialog).getByTestId('create-demo-slug')).toHaveValue('myatnaya-lavka');
    // The default template is the original (oldest active) DEMO storefront, not the first one in the list;
    // an older non-DEMO shop is never a template.
    expect(within(dialog).getByTestId('create-demo-template')).toHaveTextContent('Noir Vapor (noir-vapor)');

    await userEvent.clear(within(dialog).getByTestId('create-demo-slug'));
    await userEvent.type(within(dialog).getByTestId('create-demo-slug'), 'real-shop');
    expect(dialog).toHaveTextContent('Этот slug уже занят.');
    expect(submit).toBeDisabled();
    await userEvent.clear(within(dialog).getByTestId('create-demo-slug'));
    await userEvent.type(within(dialog).getByTestId('create-demo-slug'), '-bad');
    expect(submit).toBeDisabled();

    await userEvent.clear(within(dialog).getByTestId('create-demo-slug'));
    await userEvent.type(within(dialog).getByTestId('create-demo-slug'), 'myatnaya-lavka');
    await userEvent.click(submit);
    expect(platform.createDemo).toHaveBeenCalledWith({ templateId: 'id-noir-vapor', slug: 'myatnaya-lavka', name: 'Мятная лавка' });
    const result = await within(dialog).findByTestId('create-demo-result');
    expect(within(result).getByTestId('create-demo-url')).toHaveValue(`${window.location.origin}/s/myatnaya-lavka/`);
    expect(within(result).getByTestId('create-demo-copy')).toBeInTheDocument();
  });

  it('create DEMO: a server-side slug conflict is shown and nothing is reported as created', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    platform.list.mockResolvedValue([shop('noir-vapor', 'Noir Vapor', null, { is_demo: true })]);
    platform.createDemo.mockRejectedValue(new AdminApiError(409, 'slug_taken', null));
    renderAt(<PlatformShopsPage />);
    await userEvent.click(await screen.findByTestId('platform-create-demo'));
    const dialog = screen.getByTestId('create-demo-dialog');
    await userEvent.type(within(dialog).getByTestId('create-demo-name'), 'Race');
    await userEvent.click(within(dialog).getByTestId('create-demo-submit'));
    expect(await within(dialog).findByTestId('create-demo-error')).toHaveTextContent('уже занят');
    expect(within(dialog).queryByTestId('create-demo-result')).not.toBeInTheDocument();
  });

  it('hand-over to a client: blocked when not ready; otherwise e-mail + payment confirmation → invitation result', async () => {
    platform.list.mockResolvedValue([shop('demo-a', 'Demo A', null, { is_demo: true })]);
    platform.handoverCheck.mockResolvedValueOnce({ ready: false, problems: ['no_fulfillment'], shop: {} });
    renderAt(<PlatformShopsPage />);
    await userEvent.click(await screen.findByTestId('platform-handover'));
    let dialog = screen.getByTestId('handover-dialog');
    expect(await within(dialog).findByTestId('handover-not-ready')).toHaveTextContent('Не включён ни один способ получения');
    expect(within(dialog).getByTestId('handover-confirm')).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));

    platform.handoverCheck.mockResolvedValue({ ready: true, problems: [], shop: {} });
    platform.handover.mockResolvedValue({
      handover: {
        shop: { id: 'id-demo-a', slug: 'demo-a', name: 'Demo A', mode: 'live', is_demo: false },
        owner: { user_id: 'u-c', email: 'client@local.test' },
        removed: [],
        members: [],
        invitation: 'sent',
        legacy_test_orders: 0,
        transferred_at: '2026-10-26T10:00:00Z',
      },
      invitation: { status: 'sent', link: null },
    });
    await userEvent.click(screen.getByTestId('platform-handover'));
    dialog = screen.getByTestId('handover-dialog');
    const confirm = await within(dialog).findByTestId('handover-confirm');
    await userEvent.type(await within(dialog).findByTestId('handover-email'), 'client@local.test');
    expect(confirm).toBeDisabled(); // payment not confirmed yet
    await userEvent.click(within(dialog).getByTestId('handover-paid'));
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    expect(platform.handover).toHaveBeenCalledWith('id-demo-a', 'client@local.test');
    const result = await within(dialog).findByTestId('handover-result');
    expect(result).toHaveTextContent('владелец client@local.test, режим live, DEMO выключен');
    expect(within(result).getByTestId('handover-invitation')).toHaveTextContent('Письмо-приглашение отправлено на client@local.test');
  });
});

describe('Все магазины платформы: кнопка «Создать DEMO-магазин» у администратора', () => {
  const ready = () =>
    platform.list.mockResolvedValue([
      shop('noir-vapor', 'Noir Vapor', null, { is_demo: true, created_at: '2026-10-01T09:00:00Z' }),
      shop('real-shop', 'Real', 'o@local.test'),
    ]);

  it('while the list loads: shown but disabled, with a visible reason linked by aria-describedby', async () => {
    platform.list.mockReturnValue(new Promise(() => {}));
    renderAt(<PlatformShopsPage />);
    const button = await screen.findByTestId('platform-create-demo');
    const hint = screen.getByTestId('platform-create-demo-hint');
    expect(button).toBeDisabled();
    expect(hint).toHaveTextContent('Список магазинов загружается…');
    expect(button).toHaveAttribute('aria-describedby', hint.id);
  });

  it('when the list fails: shown but disabled, with a visible reason (the page keeps its own retry button)', async () => {
    platform.list.mockRejectedValue(new AdminApiError(500, 'unknown_error', null));
    renderAt(<PlatformShopsPage />);
    // The hint first reads "загружается…" while the page's own retries run, then switches to the error text.
    const hint = await screen.findByText(/Не удалось загрузить список магазинов — обновите страницу или повторите попытку/);
    expect(hint).toHaveAttribute('data-testid', 'platform-create-demo-hint');
    expect(screen.getByTestId('platform-create-demo')).toBeDisabled();
    expect(await screen.findByRole('button', { name: /Повторить/ })).toBeInTheDocument();
  });

  it('when a second factor is required: shown but disabled, the link to confirm the sign-in stays', async () => {
    platform.list.mockRejectedValue(new AdminApiError(403, 'mfa_required', null));
    renderAt(<PlatformShopsPage />);
    const hint = await screen.findByText('Сначала подтвердите вход кодом.');
    expect(hint).toHaveAttribute('data-testid', 'platform-create-demo-hint');
    expect(screen.getByTestId('platform-create-demo')).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Подтвердить вход кодом' })).toHaveAttribute('href', '/admin/mfa');
  });

  it('when the list is loaded: enabled, no reason shown, opens the dialog', async () => {
    ready();
    renderAt(<PlatformShopsPage />);
    const button = await screen.findByTestId('platform-create-demo');
    await screen.findAllByTestId('platform-shop');
    expect(button).toBeEnabled();
    expect(screen.queryByTestId('platform-create-demo-hint')).not.toBeInTheDocument();
    expect(button).not.toHaveAttribute('aria-describedby');
    await userEvent.click(button);
    expect(screen.getByTestId('create-demo-dialog')).toBeInTheDocument();
  });

  it('when the server refuses an admin with "forbidden": «Нет доступа» and no button', async () => {
    platform.list.mockRejectedValue(new AdminApiError(403, 'forbidden', null));
    renderAt(<PlatformShopsPage />);
    expect(await screen.findByText('Нет доступа')).toBeInTheDocument();
    expect(screen.queryByTestId('platform-create-demo')).not.toBeInTheDocument();
    expect(screen.queryByTestId('platform-create-demo-hint')).not.toBeInTheDocument();
  });
});

describe('Создать DEMO-магазин: нет шаблонов', () => {
  async function openDialog() {
    renderAt(<PlatformShopsPage />);
    await userEvent.click(await screen.findByTestId('platform-create-demo'));
    return screen.getByTestId('create-demo-dialog');
  }
  async function fillValid(dialog: HTMLElement) {
    await userEvent.type(within(dialog).getByTestId('create-demo-name'), 'Новая витрина');
    await userEvent.clear(within(dialog).getByTestId('create-demo-slug'));
    await userEvent.type(within(dialog).getByTestId('create-demo-slug'), 'new-showcase');
  }

  it('no DEMO shop at all: explains what to do, «Создать» stays disabled even with a valid name and slug', async () => {
    platform.list.mockResolvedValue([shop('real-shop', 'Real', 'o@local.test')]);
    const dialog = await openDialog();
    const note = within(dialog).getByTestId('create-demo-no-template');
    expect(note).toHaveTextContent('Нет ни одного DEMO-магазина');
    expect(note).toHaveTextContent('Шаблоном служит только активный DEMO-магазин');
    expect(note).toHaveTextContent('Попросите оператора платформы добавить DEMO-шаблон');
    await fillValid(dialog);
    expect(within(dialog).getByTestId('create-demo-submit')).toBeDisabled();
    expect(within(dialog).queryByTestId('create-demo-template')).not.toBeInTheDocument();
  });

  it('DEMO shops exist but none is active: says how many, «Создать» stays disabled', async () => {
    platform.list.mockResolvedValue([
      shop('demo-a', 'Demo A', null, { is_demo: true, status: 'suspended' }),
      shop('demo-b', 'Demo B', null, { is_demo: true, status: 'deleting' }),
      shop('real-shop', 'Real', 'o@local.test'),
    ]);
    const dialog = await openDialog();
    const note = within(dialog).getByTestId('create-demo-no-template');
    expect(note).toHaveTextContent('DEMO-магазинов: 2, но ни один не активен');
    expect(note).toHaveTextContent('Попросите оператора платформы восстановить DEMO-шаблон');
    await fillValid(dialog);
    expect(within(dialog).getByTestId('create-demo-submit')).toBeDisabled();
  });

  it('with an active DEMO template the explanation is not shown', async () => {
    platform.list.mockResolvedValue([shop('noir-vapor', 'Noir Vapor', null, { is_demo: true })]);
    const dialog = await openDialog();
    expect(within(dialog).queryByTestId('create-demo-no-template')).not.toBeInTheDocument();
    expect(within(dialog).getByTestId('create-demo-template')).toBeInTheDocument();
  });
});

describe('Все магазины платформы: ?create=demo', () => {
  const withTemplate = () => platform.list.mockResolvedValue([shop('noir-vapor', 'Noir Vapor', null, { is_demo: true })]);

  it('opens the dialog once the list is loaded, and closing it removes the parameter (other parameters stay)', async () => {
    withTemplate();
    renderAt(<PlatformShopsPage />, ['/admin/platform?create=demo&keep=1']);
    const dialog = await screen.findByTestId('create-demo-dialog');
    expect(screen.getByTestId('location')).toHaveTextContent('/admin/platform?create=demo&keep=1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByTestId('create-demo-dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/admin\/platform\?keep=1$/);
  });

  it('does not open before the list is loaded, and the parameter stays meanwhile', async () => {
    platform.list.mockReturnValue(new Promise(() => {}));
    renderAt(<PlatformShopsPage />, ['/admin/platform?create=demo']);
    expect(await screen.findByTestId('platform-create-demo')).toBeDisabled();
    expect(screen.queryByTestId('create-demo-dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/admin/platform?create=demo');
  });

  it('does not open when the list failed', async () => {
    platform.list.mockRejectedValue(new AdminApiError(500, 'unknown_error', null));
    renderAt(<PlatformShopsPage />, ['/admin/platform?create=demo']);
    await screen.findByTestId('platform-create-demo-hint');
    expect(await screen.findByRole('button', { name: /Повторить/ })).toBeInTheDocument();
    expect(screen.queryByTestId('create-demo-dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/admin/platform?create=demo');
  });

  it('a non-admin gets nothing: no list request, no dialog, no button', async () => {
    role.isAdmin = false;
    renderAt(<PlatformShopsPage />, ['/admin/platform?create=demo']);
    expect(await screen.findByText('Этот раздел доступен только администратору платформы.')).toBeInTheDocument();
    expect(platform.list).not.toHaveBeenCalled();
    expect(screen.queryByTestId('create-demo-dialog')).not.toBeInTheDocument();
    expect(screen.queryByTestId('platform-create-demo')).not.toBeInTheDocument();
  });

  it('without the parameter the dialog does not open by itself', async () => {
    withTemplate();
    renderAt(<PlatformShopsPage />, ['/admin/platform']);
    await screen.findAllByTestId('platform-shop');
    expect(screen.queryByTestId('create-demo-dialog')).not.toBeInTheDocument();
  });
});

describe('Мои магазины', () => {
  it('shows own shops with status, storefront path and section links; search narrows the list', async () => {
    myShops.mockResolvedValue([
      { role: 'owner', shop: { id: '1', slug: 'noir-vapor', name: 'Noir Vapor', mode: 'live', is_demo: true, logo_path: null } },
      { role: 'manager', shop: { id: '2', slug: 'neon-district', name: 'Neon District', mode: 'preview', is_demo: false, logo_path: null } },
    ]);
    renderAt(<ShopsPage />);
    const cards = await screen.findAllByTestId('my-shop');
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent('Опубликован');
    expect(cards[0]).toHaveTextContent('DEMO');
    expect(cards[0]).toHaveTextContent('/s/noir-vapor/');
    expect(cards[1]).toHaveTextContent('Предпросмотр');
    expect(cards[1]).toHaveTextContent('Менеджер');
    // The six section links are gone from the tile (0055): one touch leads into the admin of the shop, its hub gives every section.
    expect(within(cards[0]!).getByRole('link', { name: /Открыть админку/ })).toHaveAttribute('href', '/admin/shops/noir-vapor');
    const storefront = within(cards[0]!).getByRole('link', { name: /Витрина/ });
    expect(storefront).toHaveAttribute('href', '/s/noir-vapor/');
    expect(storefront).toHaveAttribute('target', '_blank');
    expect(storefront.getAttribute('rel')).toContain('noreferrer');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск магазинов' }), 'neon');
    expect(screen.getAllByTestId('my-shop')).toHaveLength(1);
    await userEvent.clear(screen.getByRole('searchbox', { name: 'Поиск магазинов' }));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск магазинов' }), 'zzz');
    expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();
  });
});

describe('Мои магазины: «Создать DEMO-магазин» только для администратора платформы', () => {
  const own = [{ role: 'owner', shop: { id: '1', slug: 'noir-vapor', name: 'Noir Vapor', mode: 'live', is_demo: true, logo_path: null } }];
  // [name, arrange the list mock, wait until the page shows the settled list state for a non-admin]
  const states: Array<[string, () => void, () => Promise<unknown>]> = [
    ['с магазинами', () => myShops.mockResolvedValue(own), () => screen.findAllByTestId('my-shop')],
    ['с пустым списком', () => myShops.mockResolvedValue([]), () => screen.findByText('Нет доступных магазинов')],
    ['при ошибке списка', () => myShops.mockRejectedValue(new Error('boom')), () => screen.findByRole('alert')],
  ];

  it.each(states)('администратор: кнопка ведёт на /admin/platform?create=demo — %s', async (_name, arrange) => {
    arrange();
    renderAt(<ShopsPage />);
    const link = await screen.findByTestId('my-shops-create-demo');
    expect(link).toHaveAttribute('href', '/admin/platform?create=demo');
    expect(link).toHaveTextContent('Создать DEMO-магазин');
    // Still there once the list state has settled (not only while it was loading).
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    expect(screen.getByTestId('my-shops-create-demo')).toBeInTheDocument();
  });

  it('администратор: кнопка видна и пока список «Мои магазины» грузится', async () => {
    myShops.mockReturnValue(new Promise(() => {}));
    renderAt(<ShopsPage />);
    expect(await screen.findByTestId('my-shops-create-demo')).toHaveAttribute('href', '/admin/platform?create=demo');
    expect(screen.getByRole('status')).toBeInTheDocument(); // the list spinner
  });

  it.each(states)('не-администратор: кнопки нет — %s', async (_name, arrange, settled) => {
    role.isAdmin = false;
    arrange();
    renderAt(<ShopsPage />);
    await settled();
    expect(screen.queryByTestId('my-shops-create-demo')).not.toBeInTheDocument();
    expect(screen.queryByTestId('my-shops-open-platform')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Создать DEMO-магазин/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Все магазины платформы' })).not.toBeInTheDocument();
  });

  it('не-администратор: пустой экран со старым текстом', async () => {
    role.isAdmin = false;
    myShops.mockResolvedValue([]);
    renderAt(<ShopsPage />);
    expect(await screen.findByText('Нет доступных магазинов')).toBeInTheDocument();
    expect(screen.getByText('Магазин появится здесь, когда администратор платформы назначит вас владельцем.')).toBeInTheDocument();
    expect(screen.queryByText('У этой учётной записи нет собственных магазинов')).not.toBeInTheDocument();
  });

  it('администратор с пустым списком: новое пояснение и ссылка на «Все магазины платформы», старого текста нет', async () => {
    myShops.mockResolvedValue([]);
    renderAt(<ShopsPage />);
    expect(await screen.findByText('У этой учётной записи нет собственных магазинов')).toBeInTheDocument();
    expect(screen.getByText(/Все магазины платформы — в разделе «Все магазины платформы»/)).toBeInTheDocument();
    expect(screen.getByTestId('my-shops-open-platform')).toHaveAttribute('href', '/admin/platform');
    expect(screen.queryByText('Нет доступных магазинов')).not.toBeInTheDocument();
    expect(screen.queryByText(/назначит вас владельцем/)).not.toBeInTheDocument();
  });

  it('администратор с собственными магазинами: обычный список и кнопка', async () => {
    myShops.mockResolvedValue(own);
    renderAt(<ShopsPage />);
    expect(await screen.findAllByTestId('my-shop')).toHaveLength(1);
    expect(screen.getByTestId('my-shops-create-demo')).toBeInTheDocument();
    expect(screen.queryByTestId('my-shops-open-platform')).not.toBeInTheDocument();
  });

  it('клик по кнопке открывает /admin/platform?create=demo с диалогом; закрытие убирает параметр', async () => {
    myShops.mockResolvedValue([]);
    platform.list.mockResolvedValue([shop('noir-vapor', 'Noir Vapor', null, { is_demo: true })]);
    renderAt(
      <Routes>
        <Route path="/admin/shops" element={<ShopsPage />} />
        <Route path="/admin/platform" element={<PlatformShopsPage />} />
      </Routes>,
      ['/admin/shops'],
    );
    await userEvent.click(await screen.findByTestId('my-shops-create-demo'));
    const dialog = await screen.findByTestId('create-demo-dialog');
    expect(screen.getByTestId('location')).toHaveTextContent('/admin/platform?create=demo');
    expect(platform.list).toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByTestId('create-demo-dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/admin\/platform$/);
  });
});

describe('Все магазины платформы: фильтр по типу и сортировка', () => {
  // Server order: live-b, draft-a, demo-live-d, demo-prev-g, gone-e.
  // By name (ru): draft-a (Альфа), live-b (Бета), demo-prev-g (Гамма), demo-live-d (Дельта), gone-e (Эпсилон).
  // By type: live-b, demo-live-d, demo-prev-g, draft-a, gone-e (a shop being deleted has no type: last).
  const dataset = () =>
    platform.list.mockResolvedValue([
      shop('live-b', 'Бета', 'b@local.test'),
      shop('draft-a', 'Альфа', 'a@local.test', { mode: 'preview' }),
      shop('demo-live-d', 'Дельта', null, { is_demo: true, mode: 'live' }),
      shop('demo-prev-g', 'Гамма', null, { is_demo: true, mode: 'preview' }),
      shop('gone-e', 'Эпсилон', null, { is_demo: true, mode: 'live', status: 'deleting' }),
    ]);
  const SERVER_ORDER = ['live-b', 'draft-a', 'demo-live-d', 'demo-prev-g', 'gone-e'];
  const shown = () => screen.getAllByTestId('platform-shop-url').map((el) => /\/s\/(.+)\/$/.exec(el.textContent ?? '')![1]);
  const open = async (url = '/admin/platform') => {
    dataset();
    renderAt(<PlatformShopsPage />, [url]);
    await screen.findAllByTestId('platform-shop');
  };
  const location = () => screen.getByTestId('location');

  it.each([
    ['all', SERVER_ORDER],
    ['live', ['live-b', 'gone-e']],
    ['demo', ['demo-live-d', 'demo-prev-g', 'gone-e']],
    ['draft', ['draft-a', 'gone-e']],
  ])('фильтр «%s» оставляет нужные магазины; магазин в удалении виден при любом фильтре', async (value, expected) => {
    await open();
    await userEvent.click(screen.getByTestId(`platform-type-filter-${value}`));
    expect(shown()).toEqual(expected);
    expect(screen.getByTestId(`platform-type-filter-${value}`)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('platform-demo-delete-resume')).toBeInTheDocument();
  });

  it('DEMO в режиме live не попадает в «Опубликованные», а попадает в «DEMO»', async () => {
    await open();
    await userEvent.click(screen.getByTestId('platform-type-filter-live'));
    expect(shown()).not.toContain('demo-live-d');
    await userEvent.click(screen.getByTestId('platform-type-filter-demo'));
    expect(shown()).toContain('demo-live-d');
  });

  it('сортировка по названию меняет порядок карточек (по-русски, без учёта регистра)', async () => {
    await open();
    await userEvent.click(screen.getByTestId('platform-sort-name'));
    expect(shown()).toEqual(['draft-a', 'live-b', 'demo-prev-g', 'demo-live-d', 'gone-e']);
    expect(screen.getByTestId('platform-sort-name')).toHaveAttribute('aria-pressed', 'true');
  });

  it('сортировка по типу: Опубликован → DEMO → Черновик, магазин в удалении последним', async () => {
    await open();
    await userEvent.click(screen.getByTestId('platform-sort-type'));
    expect(shown()).toEqual(['live-b', 'demo-live-d', 'demo-prev-g', 'draft-a', 'gone-e']);
  });

  it('«Новые сначала» — порядок как отдал сервер, и он по умолчанию; возврат к нему после другой сортировки', async () => {
    await open();
    expect(shown()).toEqual(SERVER_ORDER);
    expect(screen.getByTestId('platform-sort-new')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByTestId('platform-sort-name'));
    await userEvent.click(screen.getByTestId('platform-sort-new'));
    expect(shown()).toEqual(SERVER_ORDER);
  });

  it('фильтр, поиск и сортировка работают вместе', async () => {
    await open();
    await userEvent.click(screen.getByTestId('platform-type-filter-demo'));
    await userEvent.click(screen.getByTestId('platform-sort-name'));
    expect(shown()).toEqual(['demo-prev-g', 'demo-live-d', 'gone-e']);
    await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск магазинов' }), 'дельта');
    // The search still applies to a shop being deleted: it is not shown here.
    expect(shown()).toEqual(['demo-live-d']);
    await userEvent.click(screen.getByTestId('platform-type-filter-live'));
    expect(screen.queryAllByTestId('platform-shop')).toHaveLength(0);
    expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();
  });

  it('пустой результат поиска: «Ничего не найдено» и описание по запросу; без фильтра кнопки «Показать все» нет', async () => {
    await open();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск магазинов' }), 'zzz');
    expect(screen.getByText('Ничего не найдено')).toBeInTheDocument();
    expect(screen.getByText('Нет магазинов по запросу «zzz».')).toBeInTheDocument();
    expect(screen.queryByTestId('platform-reset-filter')).not.toBeInTheDocument();
  });

  it('пустой раздел при фильтре без поиска: описание про раздел, «Показать все» сбрасывает только фильтр', async () => {
    platform.list.mockResolvedValue([shop('live-b', 'Бета', 'b@local.test')]);
    renderAt(<PlatformShopsPage />, ['/admin/platform?type=demo&sort=name']);
    expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument();
    expect(screen.getByText('В этом разделе магазинов нет.')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('platform-reset-filter'));
    expect(shown()).toEqual(['live-b']);
    expect(screen.queryByText('Ничего не найдено')).not.toBeInTheDocument();
    expect(location()).toHaveTextContent(/^\/admin\/platform\?sort=name$/);
  });

  it('пустой список вообще: «Магазинов пока нет.» и без кнопки «Показать все»', async () => {
    platform.list.mockResolvedValue([]);
    renderAt(<PlatformShopsPage />, ['/admin/platform']);
    expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument();
    expect(screen.getByText('Магазинов пока нет.')).toBeInTheDocument();
    expect(screen.queryByTestId('platform-reset-filter')).not.toBeInTheDocument();
  });

  it('выбор попадает в адрес; значения по умолчанию в адрес не пишутся', async () => {
    await open();
    expect(location()).toHaveTextContent(/^\/admin\/platform$/);
    await userEvent.click(screen.getByTestId('platform-type-filter-demo'));
    expect(location()).toHaveTextContent(/^\/admin\/platform\?type=demo$/);
    await userEvent.click(screen.getByTestId('platform-sort-name'));
    expect(location()).toHaveTextContent(/^\/admin\/platform\?type=demo&sort=name$/);
    await userEvent.click(screen.getByTestId('platform-type-filter-all'));
    expect(location()).toHaveTextContent(/^\/admin\/platform\?sort=name$/);
    await userEvent.click(screen.getByTestId('platform-sort-new'));
    expect(location()).toHaveTextContent(/^\/admin\/platform$/);
    // Choosing a default that is already chosen leaves the address clean.
    await userEvent.click(screen.getByTestId('platform-type-filter-all'));
    await userEvent.click(screen.getByTestId('platform-sort-new'));
    expect(location()).toHaveTextContent(/^\/admin\/platform$/);
  });

  it('выбор читается из адреса при первом рендере: страница сразу отфильтрована и отсортирована', async () => {
    await open('/admin/platform?type=demo&sort=name');
    expect(shown()).toEqual(['demo-prev-g', 'demo-live-d', 'gone-e']);
    expect(screen.getByTestId('platform-type-filter-demo')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('platform-type-filter-all')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('platform-sort-name')).toHaveAttribute('aria-pressed', 'true');
  });

  it('мусор в адресе даёт значения по умолчанию', async () => {
    await open('/admin/platform?type=zzz&sort=zzz');
    expect(shown()).toEqual(SERVER_ORDER);
    expect(screen.getByTestId('platform-type-filter-all')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('platform-sort-new')).toHaveAttribute('aria-pressed', 'true');
  });

  // While the "create DEMO" dialog is open the page behind it is modal (a click outside closes it), so the filter cannot be
  // changed at that moment; what must hold is that each of the two parameters survives the other's change.
  it('?create=demo вместе с ?type=…: диалог открыт, список отфильтрован; закрытие диалога убирает только create', async () => {
    await open('/admin/platform?type=demo&create=demo');
    const dialog = await screen.findByTestId('create-demo-dialog');
    expect(shown()).toEqual(['demo-live-d', 'demo-prev-g', 'gone-e']);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(screen.queryByTestId('create-demo-dialog')).not.toBeInTheDocument();
    expect(location()).toHaveTextContent(/^\/admin\/platform\?type=demo$/);
    expect(shown()).toEqual(['demo-live-d', 'demo-prev-g', 'gone-e']);
  });

  it('смена фильтра и сортировки не теряет посторонние параметры адреса', async () => {
    await open('/admin/platform?keep=1');
    await userEvent.click(screen.getByTestId('platform-type-filter-demo'));
    await userEvent.click(screen.getByTestId('platform-sort-name'));
    expect(location()).toHaveTextContent(/^\/admin\/platform\?keep=1&type=demo&sort=name$/);
    await userEvent.click(screen.getByTestId('platform-type-filter-all'));
    expect(location()).toHaveTextContent(/^\/admin\/platform\?keep=1&sort=name$/);
    expect(screen.queryByTestId('create-demo-dialog')).not.toBeInTheDocument();
  });

  it('счётчик «Всего…» не зависит от фильтра; «Показано: K из N» только при сужении', async () => {
    await open();
    const summary = 'Всего: 5 · опубликованы: 3 · предпросмотр: 2 · DEMO: 3';
    expect(screen.getByTestId('platform-summary')).toHaveTextContent(summary);
    expect(screen.queryByTestId('platform-shown')).not.toBeInTheDocument();

    await userEvent.click(screen.getByTestId('platform-type-filter-demo'));
    expect(screen.getByTestId('platform-summary')).toHaveTextContent(summary);
    expect(screen.getByTestId('platform-shown')).toHaveTextContent('Показано: 3 из 5');

    await userEvent.click(screen.getByTestId('platform-type-filter-draft'));
    expect(screen.getByTestId('platform-summary')).toHaveTextContent(summary);
    expect(screen.getByTestId('platform-shown')).toHaveTextContent('Показано: 2 из 5');

    await userEvent.click(screen.getByTestId('platform-type-filter-all'));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск магазинов' }), 'бета');
    expect(screen.getByTestId('platform-shown')).toHaveTextContent('Показано: 1 из 5');
    expect(screen.getByTestId('platform-summary')).toHaveTextContent(summary);

    await userEvent.clear(screen.getByRole('searchbox', { name: 'Поиск магазинов' }));
    expect(screen.queryByTestId('platform-shown')).not.toBeInTheDocument();
    // Sorting alone does not narrow the list.
    await userEvent.click(screen.getByTestId('platform-sort-name'));
    expect(screen.queryByTestId('platform-shown')).not.toBeInTheDocument();
  });

  it('у элементов управления есть подписи: группы «Тип» и «Сортировка», кнопки с русскими названиями', async () => {
    await open();
    const type = screen.getByRole('group', { name: 'Тип' });
    expect(within(type).getAllByRole('button').map((b) => b.textContent)).toEqual(['Все', 'Опубликованные', 'DEMO', 'Черновики']);
    const sort = screen.getByRole('group', { name: 'Сортировка' });
    expect(within(sort).getAllByRole('button').map((b) => b.textContent)).toEqual(['Новые сначала', 'По названию', 'По типу', 'По пометке']);
    expect(screen.getByTestId('platform-type-filter')).toBe(type);
    expect(screen.getByTestId('platform-sort')).toBe(sort);
  });

  describe('элементов управления нет', () => {
    const none = () => {
      expect(screen.queryByTestId('platform-view-controls')).not.toBeInTheDocument();
      expect(screen.queryByTestId('platform-type-filter')).not.toBeInTheDocument();
      expect(screen.queryByTestId('platform-sort')).not.toBeInTheDocument();
    };

    it('пока список загружается', async () => {
      platform.list.mockReturnValue(new Promise(() => {}));
      renderAt(<PlatformShopsPage />);
      await screen.findByTestId('platform-create-demo');
      none();
    });

    it('при ошибке списка', async () => {
      platform.list.mockRejectedValue(new AdminApiError(500, 'unknown_error', null));
      renderAt(<PlatformShopsPage />);
      expect(await screen.findByRole('button', { name: /Повторить/ })).toBeInTheDocument();
      none();
    });

    it('когда нужен второй фактор', async () => {
      platform.list.mockRejectedValue(new AdminApiError(403, 'mfa_required', null));
      renderAt(<PlatformShopsPage />);
      expect(await screen.findByText('Нужна двухфакторная аутентификация')).toBeInTheDocument();
      none();
    });

    it('когда сервер отказал администратору («forbidden»)', async () => {
      platform.list.mockRejectedValue(new AdminApiError(403, 'forbidden', null));
      renderAt(<PlatformShopsPage />);
      expect(await screen.findByText('Нет доступа')).toBeInTheDocument();
      none();
    });

    it('не-администратор их не видит, список не запрашивается', async () => {
      role.isAdmin = false;
      renderAt(<PlatformShopsPage />, ['/admin/platform?type=demo&sort=name']);
      expect(await screen.findByText('Этот раздел доступен только администратору платформы.')).toBeInTheDocument();
      none();
      expect(platform.list).not.toHaveBeenCalled();
    });
  });
});

describe('Все магазины платформы: личные пометки', () => {
  // Server order: a-none, b-ready, c-int, d-decl (DEMO), e-gone (being deleted), f-null, g-odd (unfamiliar value), h-decl2.
  const dataset = () =>
    platform.list.mockResolvedValue([
      shop('a-none', 'Альфа', 'a@local.test'),
      shop('b-ready', 'Бета', 'b@local.test', { mark: 'ready_to_ship' }),
      shop('c-int', 'Гамма', 'c@local.test', { mode: 'preview', mark: 'interested' }),
      shop('d-decl', 'Дельта', null, { is_demo: true, mark: 'declined' }),
      shop('e-gone', 'Эпсилон', null, { is_demo: true, status: 'deleting', mark: null }),
      shop('f-null', 'Зета', 'f@local.test', { mode: 'preview', mark: null }),
      shop('g-odd', 'Йота', 'g@local.test', { mark: 'weird' as never }),
      shop('h-decl2', 'Тета', 'h@local.test', { mark: 'declined' }),
    ]);
  const ALL = ['a-none', 'b-ready', 'c-int', 'd-decl', 'e-gone', 'f-null', 'g-odd', 'h-decl2'];
  const IDS = ['none', 'interested', 'declined', 'ready_to_ship'] as const;

  const slugOf = (el: HTMLElement) => /\/s\/(.+)\/$/.exec(el.textContent ?? '')![1]!;
  const shown = () => screen.getAllByTestId('platform-shop-url').map(slugOf);
  const row = (slug: string) => screen.getAllByTestId('platform-shop').find((li) => slugOf(within(li).getByTestId('platform-shop-url')) === slug)!;
  const pressedIn = (r: HTMLElement) => IDS.filter((id) => within(r).getByTestId(`platform-mark-${id}`).getAttribute('aria-pressed') === 'true');
  const location = () => screen.getByTestId('location');
  const open = async (url = '/admin/platform') => {
    dataset();
    renderAt(<PlatformShopsPage />, [url]);
    await screen.findAllByTestId('platform-shop');
  };
  const markButton = (slug: string, id: (typeof IDS)[number]) => within(row(slug)).getByTestId(`platform-mark-${id}`);
  const answer = (shopId: string, mark: string | null) => platform.setMark.mockResolvedValue({ shop_id: shopId, mark });

  describe('переключатель на карточке', () => {
    it('у каждой карточки есть переключатель: по умолчанию нажата «Без пометки», текущая пометка нажата, незнакомое значение = «Без пометки»', async () => {
      await open();
      expect(pressedIn(row('a-none'))).toEqual(['none']);
      expect(pressedIn(row('b-ready'))).toEqual(['ready_to_ship']);
      expect(pressedIn(row('c-int'))).toEqual(['interested']);
      expect(pressedIn(row('d-decl'))).toEqual(['declined']);
      expect(pressedIn(row('f-null'))).toEqual(['none']);
      expect(pressedIn(row('g-odd'))).toEqual(['none']);
      expect(pressedIn(row('h-decl2'))).toEqual(['declined']);
      expect(screen.getAllByTestId('platform-mark')).toHaveLength(ALL.length - 1);
      for (const slug of ALL.filter((s) => s !== 'e-gone')) {
        const group = within(row(slug)).getByTestId('platform-mark');
        expect(group).toBe(within(row(slug)).getByRole('group', { name: 'Пометка' }));
      }
    });

    it('у магазина, который удаляется, переключателя нет', async () => {
      await open();
      expect(within(row('e-gone')).queryByTestId('platform-mark')).not.toBeInTheDocument();
      expect(within(row('e-gone')).getByTestId('platform-demo-delete-resume')).toBeInTheDocument();
    });

    it('тексты: ровно «Без пометки», «Заинтересовало», «Отказ», «Готов к отправке» (в этом порядке)', async () => {
      await open();
      const labels = within(within(row('a-none')).getByTestId('platform-mark')).getAllByRole('button').map((b) => b.textContent);
      expect(labels).toEqual(['Без пометки', 'Заинтересовало', 'Отказ', 'Готов к отправке']);
      const filterLabels = within(screen.getByTestId('platform-mark-filter')).getAllByRole('button').map((b) => b.textContent);
      expect(filterLabels).toEqual(['Все', 'Без пометки', 'Заинтересовало', 'Отказ', 'Готов к отправке']);
    });

    it('выбор значения вызывает setMark(shopId, значение)', async () => {
      await open();
      answer('id-a-none', 'interested');
      await userEvent.click(markButton('a-none', 'interested'));
      expect(platform.setMark).toHaveBeenCalledTimes(1);
      expect(platform.setMark).toHaveBeenCalledWith('id-a-none', 'interested');
    });

    it('«Без пометки» вызывает setMark(shopId, null)', async () => {
      await open();
      answer('id-b-ready', null);
      await userEvent.click(markButton('b-ready', 'none'));
      expect(platform.setMark).toHaveBeenCalledTimes(1);
      expect(platform.setMark).toHaveBeenCalledWith('id-b-ready', null);
      await waitFor(() => expect(pressedIn(row('b-ready'))).toEqual(['none']));
    });

    it('повторное нажатие на уже нажатую пометку запроса не делает (сброс — только «Без пометки»)', async () => {
      await open();
      await userEvent.click(markButton('c-int', 'interested'));
      await userEvent.click(markButton('a-none', 'none'));
      await userEvent.click(markButton('g-odd', 'none')); // an unfamiliar value reads as «Без пометки»: pressed already
      expect(platform.setMark).not.toHaveBeenCalled();
      expect(pressedIn(row('c-int'))).toEqual(['interested']);
    });

    it('после успеха нажата новая кнопка, список не перезапрашивается, другие карточки не изменились', async () => {
      await open();
      const before = Object.fromEntries(ALL.filter((s) => s !== 'e-gone' && s !== 'a-none').map((s) => [s, pressedIn(row(s))]));
      answer('id-a-none', 'declined');
      await userEvent.click(markButton('a-none', 'declined'));
      await waitFor(() => expect(pressedIn(row('a-none'))).toEqual(['declined']));
      expect(platform.list).toHaveBeenCalledTimes(1);
      for (const [slug, expected] of Object.entries(before)) expect(pressedIn(row(slug)), slug).toEqual(expected);
      expect(screen.queryByTestId('platform-mark-error')).not.toBeInTheDocument();
      // Changing it again moves the pressed button once more, still without a refetch.
      answer('id-a-none', 'ready_to_ship');
      await userEvent.click(markButton('a-none', 'ready_to_ship'));
      await waitFor(() => expect(pressedIn(row('a-none'))).toEqual(['ready_to_ship']));
      expect(platform.list).toHaveBeenCalledTimes(1);
    });

    it('пока запрос идёт, кнопки этой карточки отключены, соседней — нет', async () => {
      await open();
      let release!: (value: unknown) => void;
      platform.setMark.mockImplementation(() => new Promise((resolve) => (release = resolve)));
      await userEvent.click(markButton('a-none', 'declined'));
      for (const id of IDS) expect(markButton('a-none', id), id).toBeDisabled();
      for (const id of IDS) expect(markButton('b-ready', id), id).toBeEnabled();
      // The current value is not changed ahead of the server.
      expect(pressedIn(row('a-none'))).toEqual(['none']);
      // A second click on the same card while it is busy sends nothing.
      await userEvent.click(markButton('a-none', 'interested'));
      expect(platform.setMark).toHaveBeenCalledTimes(1);
      release({ shop_id: 'id-a-none', mark: 'declined' });
      await waitFor(() => expect(markButton('a-none', 'none')).toBeEnabled());
      expect(pressedIn(row('a-none'))).toEqual(['declined']);
    });

    it.each<[string, number, RegExp]>([
      ['forbidden', 403, /Пометки доступны только администратору платформы/],
      ['mfa_required', 403, /подтвердите вход кодом из приложения-аутентификатора/],
      ['shop_not_found', 404, /Магазин уже удалён или недоступен/],
      ['network_error', 0, /Нет связи с сервером/],
    ])('ошибка %s: русский текст в platform-mark-error, значение не изменилось; следующий успех убирает текст', async (code, status, text) => {
      await open();
      platform.setMark.mockRejectedValueOnce(new AdminApiError(status, code, null));
      await userEvent.click(markButton('a-none', 'interested'));
      const message = await within(row('a-none')).findByTestId('platform-mark-error');
      expect(message).toHaveTextContent(text);
      expect(message).toHaveAttribute('role', 'alert');
      expect(message.textContent).not.toContain(code);
      expect(pressedIn(row('a-none'))).toEqual(['none']);
      for (const id of IDS) expect(markButton('a-none', id), id).toBeEnabled();
      expect(screen.getAllByTestId('platform-mark-error')).toHaveLength(1); // only under this card

      answer('id-a-none', 'interested');
      await userEvent.click(markButton('a-none', 'interested'));
      await waitFor(() => expect(pressedIn(row('a-none'))).toEqual(['interested']));
      expect(screen.queryByTestId('platform-mark-error')).not.toBeInTheDocument();
    });

    it('неизвестная ошибка (не AdminApiError) получает общий русский текст', async () => {
      await open();
      platform.setMark.mockRejectedValueOnce(new Error('boom'));
      await userEvent.click(markButton('b-ready', 'declined'));
      expect(await within(row('b-ready')).findByTestId('platform-mark-error')).toHaveTextContent('Не удалось сохранить пометку. Повторите попытку позже.');
      expect(pressedIn(row('b-ready'))).toEqual(['ready_to_ship']);
    });
  });

  describe('фильтр по пометке', () => {
    it.each<[string, string[]]>([
      ['all', ALL],
      ['none', ['a-none', 'e-gone', 'f-null', 'g-odd']],
      ['interested', ['c-int', 'e-gone']],
      ['declined', ['d-decl', 'e-gone', 'h-decl2']],
      ['ready_to_ship', ['b-ready', 'e-gone']],
    ])('«%s» оставляет нужные карточки; магазин в удалении виден при любом значении', async (value, expected) => {
      await open();
      await userEvent.click(screen.getByTestId(`platform-mark-filter-${value}`));
      expect(shown()).toEqual(expected);
      expect(screen.getByTestId(`platform-mark-filter-${value}`)).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('platform-demo-delete-resume')).toBeInTheDocument();
    });

    it('«Без пометки» ловит и null, и отсутствие пометки, и незнакомое значение', async () => {
      await open();
      await userEvent.click(screen.getByTestId('platform-mark-filter-none'));
      expect(shown()).toEqual(expect.arrayContaining(['a-none', 'f-null', 'g-odd']));
    });

    it('работает вместе с типом и поиском; магазин в удалении отсекается только поиском', async () => {
      await open();
      await userEvent.click(screen.getByTestId('platform-mark-filter-declined'));
      await userEvent.click(screen.getByTestId('platform-type-filter-live'));
      expect(shown()).toEqual(['e-gone', 'h-decl2']);
      await userEvent.click(screen.getByTestId('platform-type-filter-demo'));
      expect(shown()).toEqual(['d-decl', 'e-gone']);
      await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск магазинов' }), 'дельта');
      expect(shown()).toEqual(['d-decl']);
    });

    it('пустой результат: «Ничего не найдено», «Показать все» сбрасывает тип и пометку, поиск и сортировка остаются', async () => {
      platform.list.mockResolvedValue([shop('a-none', 'Альфа', 'a@local.test'), shop('b-ready', 'Бета', 'b@local.test', { mark: 'ready_to_ship' })]);
      renderAt(<PlatformShopsPage />, ['/admin/platform?type=demo&mark=declined&sort=name']);
      expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument();
      expect(screen.getByText('В этом разделе магазинов нет.')).toBeInTheDocument();
      await userEvent.type(screen.getByRole('searchbox', { name: 'Поиск магазинов' }), 'бета');
      expect(screen.getByText('Нет магазинов по запросу «бета».')).toBeInTheDocument();
      await userEvent.click(screen.getByTestId('platform-reset-filter'));
      expect(shown()).toEqual(['b-ready']);
      expect(screen.getByRole('searchbox', { name: 'Поиск магазинов' })).toHaveValue('бета');
      expect(screen.getByTestId('platform-type-filter-all')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('platform-mark-filter-all')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('platform-sort-name')).toHaveAttribute('aria-pressed', 'true');
      expect(location()).toHaveTextContent(/^\/admin\/platform\?sort=name$/);
    });

    it('«Показать все» есть и тогда, когда включена только пометка', async () => {
      platform.list.mockResolvedValue([shop('a-none', 'Альфа', 'a@local.test')]);
      renderAt(<PlatformShopsPage />, ['/admin/platform?mark=interested']);
      expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument();
      await userEvent.click(screen.getByTestId('platform-reset-filter'));
      expect(shown()).toEqual(['a-none']);
      expect(location()).toHaveTextContent(/^\/admin\/platform$/);
    });
  });

  describe('сортировка «По пометке»', () => {
    it('порядок: готов к отправке → заинтересовало → без пометки → отказ → магазин в удалении; внутри группы — как отдал сервер', async () => {
      await open();
      await userEvent.click(screen.getByTestId('platform-sort-mark'));
      expect(shown()).toEqual(['b-ready', 'c-int', 'a-none', 'f-null', 'g-odd', 'd-decl', 'h-decl2', 'e-gone']);
      expect(screen.getByTestId('platform-sort-mark')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('platform-sort-mark')).toHaveTextContent('По пометке');
    });

    it('после смены пометки порядок обновляется без перезапроса списка', async () => {
      await open();
      await userEvent.click(screen.getByTestId('platform-sort-mark'));
      answer('id-a-none', 'ready_to_ship');
      await userEvent.click(markButton('a-none', 'ready_to_ship'));
      await waitFor(() => expect(shown()).toEqual(['a-none', 'b-ready', 'c-int', 'f-null', 'g-odd', 'd-decl', 'h-decl2', 'e-gone']));
      expect(platform.list).toHaveBeenCalledTimes(1);
    });

    it('«Новые сначала» и «По названию» работают как раньше, пометки на них не влияют', async () => {
      await open();
      expect(shown()).toEqual(ALL);
      // Альфа, Бета, Гамма, Дельта, Зета, Йота, Тета, Эпсилон
      await userEvent.click(screen.getByTestId('platform-sort-name'));
      expect(shown()).toEqual(['a-none', 'b-ready', 'c-int', 'd-decl', 'f-null', 'g-odd', 'h-decl2', 'e-gone']);
      await userEvent.click(screen.getByTestId('platform-sort-new'));
      expect(shown()).toEqual(ALL);
    });
  });

  describe('адрес', () => {
    it('выбор попадает в ?mark=, «Все» в адрес не пишется', async () => {
      await open();
      expect(location()).toHaveTextContent(/^\/admin\/platform$/);
      await userEvent.click(screen.getByTestId('platform-mark-filter-declined'));
      expect(location()).toHaveTextContent(/^\/admin\/platform\?mark=declined$/);
      await userEvent.click(screen.getByTestId('platform-sort-mark'));
      expect(location()).toHaveTextContent(/^\/admin\/platform\?mark=declined&sort=mark$/);
      await userEvent.click(screen.getByTestId('platform-mark-filter-all'));
      expect(location()).toHaveTextContent(/^\/admin\/platform\?sort=mark$/);
      await userEvent.click(screen.getByTestId('platform-mark-filter-all'));
      expect(location()).toHaveTextContent(/^\/admin\/platform\?sort=mark$/);
      await userEvent.click(screen.getByTestId('platform-sort-new'));
      expect(location()).toHaveTextContent(/^\/admin\/platform$/);
    });

    it('выбор читается из адреса при первом рендере: ?mark=declined&type=live&sort=mark', async () => {
      await open('/admin/platform?mark=declined&type=live&sort=mark');
      expect(shown()).toEqual(['h-decl2', 'e-gone']);
      expect(screen.getByTestId('platform-mark-filter-declined')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('platform-type-filter-live')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('platform-sort-mark')).toHaveAttribute('aria-pressed', 'true');
    });

    it('мусор в ?mark= даёт значение по умолчанию', async () => {
      await open('/admin/platform?mark=zzz');
      expect(shown()).toEqual(ALL);
      expect(screen.getByTestId('platform-mark-filter-all')).toHaveAttribute('aria-pressed', 'true');
    });

    it('посторонние параметры адреса сохраняются при смене фильтра по пометке', async () => {
      await open('/admin/platform?keep=1');
      await userEvent.click(screen.getByTestId('platform-mark-filter-none'));
      expect(location()).toHaveTextContent(/^\/admin\/platform\?keep=1&mark=none$/);
      await userEvent.click(screen.getByTestId('platform-mark-filter-all'));
      expect(location()).toHaveTextContent(/^\/admin\/platform\?keep=1$/);
    });

    it('?create=demo + ?mark=…: диалог открыт, список отфильтрован, закрытие убирает только create', async () => {
      await open('/admin/platform?mark=declined&create=demo');
      const dialog = await screen.findByTestId('create-demo-dialog');
      expect(shown()).toEqual(['d-decl', 'e-gone', 'h-decl2']);
      await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
      expect(location()).toHaveTextContent(/^\/admin\/platform\?mark=declined$/);
      expect(shown()).toEqual(['d-decl', 'e-gone', 'h-decl2']);
    });

    it('пометка на карточке в адрес не попадает', async () => {
      await open('/admin/platform?type=live');
      answer('id-a-none', 'interested');
      await userEvent.click(markButton('a-none', 'interested'));
      await waitFor(() => expect(pressedIn(row('a-none'))).toEqual(['interested']));
      expect(location()).toHaveTextContent(/^\/admin\/platform\?type=live$/);
    });
  });

  describe('счётчики', () => {
    it('«Показано: K из N» учитывает фильтр по пометке; «Всего…» не меняется', async () => {
      await open();
      const summary = 'Всего: 8 · опубликованы: 6 · предпросмотр: 2 · DEMO: 2';
      expect(screen.getByTestId('platform-summary')).toHaveTextContent(summary);
      expect(screen.queryByTestId('platform-shown')).not.toBeInTheDocument();
      await userEvent.click(screen.getByTestId('platform-mark-filter-declined'));
      expect(screen.getByTestId('platform-shown')).toHaveTextContent('Показано: 3 из 8');
      expect(screen.getByTestId('platform-summary')).toHaveTextContent(summary);
      await userEvent.click(screen.getByTestId('platform-mark-filter-interested'));
      expect(screen.getByTestId('platform-shown')).toHaveTextContent('Показано: 2 из 8');
      await userEvent.click(screen.getByTestId('platform-mark-filter-all'));
      expect(screen.queryByTestId('platform-shown')).not.toBeInTheDocument();
      // Sorting by the mark narrows nothing.
      await userEvent.click(screen.getByTestId('platform-sort-mark'));
      expect(screen.queryByTestId('platform-shown')).not.toBeInTheDocument();
    });

    it('смена пометки при включённом фильтре сразу меняет «Показано», без перезапроса', async () => {
      await open('/admin/platform?mark=none');
      expect(screen.getByTestId('platform-shown')).toHaveTextContent('Показано: 4 из 8');
      answer('id-a-none', 'declined');
      await userEvent.click(markButton('a-none', 'declined'));
      await waitFor(() => expect(screen.getByTestId('platform-shown')).toHaveTextContent('Показано: 3 из 8'));
      expect(shown()).toEqual(['e-gone', 'f-null', 'g-odd']);
      expect(platform.list).toHaveBeenCalledTimes(1);
    });
  });

  describe('пометок нет (и setMark не вызывается)', () => {
    const none = () => {
      expect(screen.queryByTestId('platform-view-controls')).not.toBeInTheDocument();
      expect(screen.queryByTestId('platform-mark-filter')).not.toBeInTheDocument();
      expect(screen.queryAllByTestId('platform-mark')).toHaveLength(0);
      expect(platform.setMark).not.toHaveBeenCalled();
    };

    it('пока список загружается', async () => {
      platform.list.mockReturnValue(new Promise(() => {}));
      renderAt(<PlatformShopsPage />);
      await screen.findByTestId('platform-create-demo');
      none();
    });

    it('при ошибке списка', async () => {
      platform.list.mockRejectedValue(new AdminApiError(500, 'unknown_error', null));
      renderAt(<PlatformShopsPage />);
      expect(await screen.findByRole('button', { name: /Повторить/ })).toBeInTheDocument();
      none();
    });

    it('когда нужен второй фактор', async () => {
      platform.list.mockRejectedValue(new AdminApiError(403, 'mfa_required', null));
      renderAt(<PlatformShopsPage />);
      expect(await screen.findByText('Нужна двухфакторная аутентификация')).toBeInTheDocument();
      none();
    });

    it('когда сервер отказал («forbidden»)', async () => {
      platform.list.mockRejectedValue(new AdminApiError(403, 'forbidden', null));
      renderAt(<PlatformShopsPage />);
      expect(await screen.findByText('Нет доступа')).toBeInTheDocument();
      none();
    });

    it('не-администратор: ни фильтра, ни переключателей, список не запрашивается', async () => {
      role.isAdmin = false;
      renderAt(<PlatformShopsPage />, ['/admin/platform?mark=declined&sort=mark']);
      expect(await screen.findByText('Этот раздел доступен только администратору платформы.')).toBeInTheDocument();
      none();
      expect(platform.list).not.toHaveBeenCalled();
    });

    it('«Мои магазины» (экран владельца и менеджера) пометок не показывает', async () => {
      myShops.mockResolvedValue([{ role: 'owner', shop: { id: '1', slug: 'noir-vapor', name: 'Noir Vapor', mode: 'live', is_demo: false, logo_path: null, mark: 'declined' } }]);
      role.isAdmin = false;
      renderAt(<ShopsPage />);
      await screen.findAllByTestId('my-shop');
      expect(screen.queryAllByTestId('platform-mark')).toHaveLength(0);
      expect(screen.queryByText('Заинтересовало')).not.toBeInTheDocument();
      expect(screen.queryByText('Готов к отправке')).not.toBeInTheDocument();
      expect(screen.queryByText('Отказ')).not.toBeInTheDocument();
      expect(screen.queryByText('Без пометки')).not.toBeInTheDocument();
    });
  });
});
