import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminShopContext } from '../admin-context';
import type { AdminShop } from '../api';
import type * as FunctionsApi from '../functions-api';
import type { NotificationSettings } from '../functions-api';
import { SaveBar, SaveBarProvider } from '../save-bar';
import { NotificationsPage } from './NotificationsPage';

// «Отключить и удалить»: a window of the admin instead of the system `window.confirm` (0066, P3).
const api = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn(), check: vi.fn(), setEnabled: vi.fn(), remove: vi.fn(), retry: vi.fn() }));
vi.mock('../functions-api', async (importOriginal) => ({ ...(await importOriginal<typeof FunctionsApi>()), notificationsApi: api }));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const shop = { id: 'shop-a', slug: 'noir-vapor', name: 'Noir Vapor' } as AdminShop;

const empty: NotificationSettings = {
  configured: false,
  enabled: false,
  token_hint: null,
  bot_username: null,
  chat_id: null,
  chat_title: null,
  chat_type: null,
  status: 'unverified',
  last_error: null,
  last_checked_at: null,
  updated_at: null,
  queue: { pending: 0, sent: 0, dead: 0 },
};
const connected: NotificationSettings = {
  ...empty,
  configured: true,
  enabled: true,
  token_hint: '123456789:••••cccc',
  bot_username: 'noir_orders_bot',
  chat_id: '@noir_orders',
  chat_title: 'Noir заказы',
  chat_type: 'channel',
  status: 'ok',
  last_checked_at: '2026-10-25T10:00:00Z',
  queue: { pending: 0, sent: 3, dead: 0 },
};

function Shell() {
  return (
    <SaveBarProvider>
      <SaveBar />
      <AdminShopContext.Provider value={shop}>
        <Outlet />
      </AdminShopContext.Provider>
    </SaveBarProvider>
  );
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/', element: <Shell />, children: [{ index: true, element: <NotificationsPage /> }] }], { initialEntries: ['/'] });
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const DIALOG = 'notifications-delete-dialog';
const openDialog = async () => {
  await userEvent.click(await screen.findByTestId('notifications-delete'));
  return screen.findByTestId(DIALOG);
};

let confirmSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  api.get.mockResolvedValue(connected);
  confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  confirmSpy.mockRestore();
});

describe('NotificationsPage: удаление подключения', () => {
  it('the button opens a window with the question and what it will do; nothing is deleted and the system window is not used', async () => {
    renderPage();
    const dialog = await openDialog();
    expect(screen.getByRole('dialog', { name: 'Удалить подключение?' })).toBe(dialog);
    expect(within(dialog).getByText('Токен будет стёрт из хранилища. Уведомления о заказах в Telegram перестанут приходить.')).toBeInTheDocument();
    expect(within(dialog).getByTestId(`${DIALOG}-confirm`)).toHaveTextContent('Удалить');
    expect(api.remove).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('«Отмена» closes the window without deleting anything, and the focus returns to «Отключить и удалить»', async () => {
    renderPage();
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByTestId(DIALOG)).not.toBeInTheDocument());
    expect(api.remove).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('notifications-delete')).toHaveFocus();
  });

  it('«Escape» closes it the same way', async () => {
    renderPage();
    await openDialog();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId(DIALOG)).not.toBeInTheDocument());
    expect(api.remove).not.toHaveBeenCalled();
    expect(screen.getByTestId('notifications-delete')).toHaveFocus();
  });

  it('«Удалить» removes the connection once, closes the window and tells so; the page falls back to the empty form', async () => {
    api.remove.mockResolvedValue(empty);
    renderPage();
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByTestId(`${DIALOG}-confirm`));
    await waitFor(() => expect(screen.queryByTestId(DIALOG)).not.toBeInTheDocument());
    expect(api.remove).toHaveBeenCalledTimes(1);
    expect(api.remove).toHaveBeenCalledWith('shop-a');
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(await screen.findByTestId('notifications-notice')).toHaveTextContent('Подключение удалено, токен стёрт из хранилища.');
    expect(screen.queryByTestId('notifications-delete')).not.toBeInTheDocument();
  });

  it('while the server works the button says «Удаляем…» and the window cannot be closed', async () => {
    let resolve!: (s: NotificationSettings) => void;
    api.remove.mockReturnValue(new Promise<NotificationSettings>((r) => (resolve = r)));
    renderPage();
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByTestId(`${DIALOG}-confirm`));
    expect(await within(dialog).findByTestId(`${DIALOG}-confirm`)).toHaveTextContent('Удаляем…');
    expect(within(dialog).getByTestId(`${DIALOG}-confirm`)).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Отмена' })).toBeDisabled();
    resolve(empty);
    await waitFor(() => expect(screen.queryByTestId(DIALOG)).not.toBeInTheDocument());
  });

  it('a refusal keeps the window open and says why in it; closing and opening it again starts clean', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.remove.mockRejectedValueOnce(new AdminApiError(400, 'bot_cannot_post', null));
    renderPage();
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByTestId(`${DIALOG}-confirm`));
    const error = await within(dialog).findByTestId(`${DIALOG}-error`);
    expect(error).toHaveTextContent('Бот не может отправлять сообщения в этот чат.');
    expect(screen.getByTestId(DIALOG)).toBeInTheDocument();
    expect(within(dialog).getByTestId(`${DIALOG}-confirm`)).toBeEnabled();
    expect(screen.queryByTestId('notifications-notice')).not.toBeInTheDocument();
    expect(api.remove).toHaveBeenCalledTimes(1);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByTestId(DIALOG)).not.toBeInTheDocument());
    const again = await openDialog();
    expect(within(again).queryByTestId(`${DIALOG}-error`)).not.toBeInTheDocument();
  });
});
