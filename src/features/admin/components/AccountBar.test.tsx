import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryKeys } from '@/domain/query-keys';
import type * as FunctionsApi from '../functions-api';
import { AccountBar } from './AccountBar';

// `gate`: while it is a pending promise the answer for the role is not in yet.
const role = vi.hoisted(() => ({ isAdmin: true, gate: null as Promise<void> | null }));
const auth = vi.hoisted(() => ({ signOut: vi.fn() }));

vi.mock('../functions-api', async (importOriginal) => ({
  ...(await importOriginal<typeof FunctionsApi>()),
  fetchIsPlatformAdmin: async () => {
    await role.gate;
    return role.isAdmin;
  },
}));
vi.mock('../auth', () => ({
  useSession: () => ({ session: { user: { id: 'u-1', email: 'owner@local.test' } }, loading: false }),
  signOut: auth.signOut,
}));
vi.mock('@/lib/supabase', () => ({ publicImageUrl: () => null, supabase: {}, functionsUrl: (n: string) => n }));

function Where() {
  const { pathname } = useLocation();
  return <span data-testid="where">{pathname}</span>;
}

function renderBar(path = '/admin/shops') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/shops" element={<AccountBar />} />
          <Route path="/admin/platform" element={<AccountBar />} />
          <Route path="/admin" element={<span>Вход</span>} />
        </Routes>
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return qc;
}

beforeEach(() => {
  vi.clearAllMocks();
  role.isAdmin = true;
  role.gate = null;
  auth.signOut.mockResolvedValue(undefined);
});

describe('AccountBar', () => {
  it('a platform admin sees both sections as links in a labelled navigation; the current one is aria-current', async () => {
    renderBar('/admin/shops');
    const platform = await screen.findByRole('link', { name: 'Все магазины платформы' });
    const nav = screen.getByRole('navigation', { name: 'Разделы админки' });
    const mine = screen.getByRole('link', { name: 'Мои магазины' });
    expect(nav).toContainElement(mine);
    expect(nav).toContainElement(platform);
    expect(mine).toHaveAttribute('href', '/admin/shops');
    expect(platform).toHaveAttribute('href', '/admin/platform');
    expect(mine).toHaveAttribute('aria-current', 'page');
    expect(platform).not.toHaveAttribute('aria-current');
  });

  it('on the platform page the platform section is the current one', async () => {
    renderBar('/admin/platform');
    const platform = await screen.findByRole('link', { name: 'Все магазины платформы' });
    expect(platform).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Мои магазины' })).not.toHaveAttribute('aria-current');
  });

  it('wide: the second section shows «Все магазины платформы», and that visible text is its name — no aria-label over it (WCAG 2.5.3)', async () => {
    renderBar();
    const platform = await screen.findByRole('link', { name: 'Все магазины платформы' });
    expect(platform).not.toHaveAttribute('aria-label');
    expect(platform).toHaveTextContent(/^Все магазины платформы$/);
    expect(platform.querySelector('[aria-hidden]')).toBeNull();
    expect(screen.queryByRole('link', { name: /^Платформа/ })).not.toBeInTheDocument();
  });

  describe('narrow (< 640 px)', () => {
    afterEach(() => {
      // @ts-expect-error — removing what a test defined; jsdom has none.
      delete window.matchMedia;
    });

    it('shows «Платформа»; the name starts with that visible word and is completed for assistive tech: «Платформа: все магазины»', async () => {
      window.matchMedia = ((query: string) => ({
        matches: query.includes('max-width'),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })) as unknown as typeof window.matchMedia;
      renderBar();
      const platform = await screen.findByRole('link', { name: 'Платформа: все магазины' });
      expect(platform).not.toHaveAttribute('aria-label');
      expect(platform.firstChild?.textContent).toBe('Платформа');
      expect(platform.querySelector('.sr-only')).toHaveTextContent(': все магазины');
      expect(platform).toHaveAttribute('href', '/admin/platform');
      expect(screen.queryByRole('link', { name: 'Все магазины платформы' })).not.toBeInTheDocument();
    });
  });

  it('a user who is not a platform admin has no segment: no «Разделы админки» navigation and no links, only the e-mail on the left and «Выйти»', async () => {
    role.isAdmin = false;
    const qc = renderBar();
    await waitFor(() => expect(qc.getQueryState(queryKeys.adminIsPlatformAdmin('u-1'))?.status).toBe('success'));
    expect(screen.queryByRole('navigation', { name: 'Разделы админки' })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    const email = screen.getByTestId('admin-user-email');
    expect(email).toHaveTextContent('owner@local.test');
    expect(email).toHaveClass('flex-1', 'text-left', 'truncate');
    expect(screen.getByRole('button', { name: 'Выйти' })).toBeInTheDocument();
  });

  it('the segment is not drawn before the answer for the role is in; then a platform admin gets both links', async () => {
    let open!: () => void;
    role.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    renderBar();
    expect(screen.getByTestId('account-bar')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Разделы админки' })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    open();
    const nav = await screen.findByRole('navigation', { name: 'Разделы админки' });
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Мои магазины', 'Все магазины платформы']);
  });

  it('shows the e-mail of the account in one truncated line', () => {
    renderBar();
    const email = screen.getByTestId('admin-user-email');
    expect(email).toHaveTextContent('owner@local.test');
    expect(email).toHaveClass('truncate');
  });

  it('«Выйти» is a button with its own name; it ends the session and goes to /admin', async () => {
    renderBar();
    const button = screen.getByRole('button', { name: 'Выйти' });
    expect(button).toHaveAttribute('type', 'button');
    await userEvent.click(button);
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Вход')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/admin$/);
  });
});
