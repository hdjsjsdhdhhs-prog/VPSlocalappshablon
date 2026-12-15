import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminShopContext } from '../admin-context';
import type { AdminShop } from '../api';
import type * as FunctionsApi from '../functions-api';
import type { NotificationSettings } from '../functions-api';
import { SaveBar, SaveBarProvider } from '../save-bar';
import { NotificationsPage } from './NotificationsPage';

const api = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn(), check: vi.fn(), setEnabled: vi.fn(), remove: vi.fn(), retry: vi.fn() }));
vi.mock('../functions-api', async (importOriginal) => ({ ...(await importOriginal<typeof FunctionsApi>()), notificationsApi: api }));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

// Fake token in BotFather format (never valid).
const TOKEN = '123456789:FAKE_ui_token_cccccccccccccccccccccccc';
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

/** The page inside the save bar of the shell (provider + bar), in a data router so the unsaved-changes guard works. */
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
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <Shell />,
        children: [
          { index: true, element: <NotificationsPage /> },
          { path: 'other', element: <p>Другая страница</p> },
        ],
      },
    ],
    { initialEntries: ['/'] },
  );
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const barStatus = () => screen.getByTestId('save-bar-status');
const barSave = () => screen.getByTestId('save-bar-save');
const typeToken = async () => userEvent.type(await screen.findByTestId('notifications-token'), TOKEN);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('NotificationsPage', () => {
  it('explains the setup and saves token + chat; the token is cleared and only its mask is shown', async () => {
    api.get.mockResolvedValue(empty);
    api.save.mockResolvedValue(connected);
    renderPage();
    expect(await screen.findByText('Уведомления в Telegram')).toBeInTheDocument();
    expect(screen.getByTestId('notifications-status')).toHaveTextContent('Не настроено');
    expect(screen.getByText(/администратором с правом отправлять/)).toBeInTheDocument();
    const tokenInput = screen.getByTestId('notifications-token');
    expect(tokenInput).toHaveAttribute('type', 'password');
    expect(tokenInput).toHaveAttribute('autocomplete', 'off');
    expect(barSave()).toBeDisabled();

    await userEvent.type(tokenInput, TOKEN);
    await userEvent.type(screen.getByTestId('notifications-chat'), '@noir_orders');
    await userEvent.click(barSave());
    expect(api.save).toHaveBeenCalledWith('shop-a', { botToken: TOKEN, chatId: '@noir_orders' });

    await waitFor(() => expect(screen.getByTestId('notifications-status')).toHaveTextContent('Подключено'));
    expect(barStatus()).toHaveTextContent('Сохранено');
    expect(screen.getByTestId('notifications-token')).toHaveValue('');
    expect(screen.getByTestId('notifications-token-hint')).toHaveTextContent('123456789:••••cccc');
    expect(document.body.innerHTML).not.toContain(TOKEN.split(':')[1]);
    expect(screen.getByTestId('notifications-notice')).toHaveTextContent('Новые заказы будут приходить в Telegram');
    // Nothing about the connection is kept in the browser.
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('keeps the stored token when only the chat changes, checks the stored connection and toggles sending', async () => {
    api.get.mockResolvedValue(connected);
    api.save.mockResolvedValue({ ...connected, chat_id: '@noir_orders2' });
    api.check.mockResolvedValue({ ok: true, bot: { username: 'noir_orders_bot' }, chat: { title: 'Noir заказы', type: 'channel' }, settings: connected });
    api.setEnabled.mockResolvedValue({ ...connected, enabled: false });
    renderPage();
    expect(await screen.findByText('@noir_orders_bot')).toBeInTheDocument();
    expect(screen.getByTestId('notifications-queue')).toHaveTextContent('отправлено 3');

    await userEvent.click(screen.getByTestId('notifications-check'));
    expect(api.check).toHaveBeenCalledWith('shop-a', {});
    expect(await screen.findByTestId('notifications-notice')).toHaveTextContent('Тестовое сообщение отправлено в «Noir заказы» ботом @noir_orders_bot');

    const chat = screen.getByTestId('notifications-chat');
    await userEvent.clear(chat);
    await userEvent.type(chat, '@noir_orders2');
    await userEvent.click(barSave());
    expect(api.save).toHaveBeenCalledWith('shop-a', { botToken: undefined, chatId: '@noir_orders2' });

    await userEvent.click(screen.getByTestId('notifications-enabled'));
    expect(api.setEnabled).toHaveBeenCalledWith('shop-a', false);
    await waitFor(() => expect(screen.getByTestId('notifications-status')).toHaveTextContent('Выключено'));
  });

  it('shows clear Telegram errors and the owner-only message', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockResolvedValue(empty);
    api.save.mockRejectedValue(new AdminApiError(400, 'bot_cannot_post', null));
    renderPage();
    await typeToken();
    await userEvent.type(screen.getByTestId('notifications-chat'), '@noir_orders');
    await userEvent.click(barSave());
    // The refusal is shown by the save bar (it was the page's own notice before the bar existed).
    expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('Добавьте его администратором с правом публикации');
    expect(screen.queryByTestId('notifications-notice')).not.toBeInTheDocument();
  });

  it('a non-owner sees that the section is owner-only', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockRejectedValue(new AdminApiError(403, 'forbidden', null));
    renderPage();
    expect(await screen.findByText('Настройки уведомлений доступны только владельцу магазина.')).toBeInTheDocument();
    expect(screen.queryByTestId('notifications-token')).not.toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });
});

describe('NotificationsPage: панель сохранения', () => {
  it('while loading there is no bar; it appears with the form', async () => {
    let resolve!: (s: NotificationSettings) => void;
    api.get.mockReturnValueOnce(new Promise<NotificationSettings>((r) => (resolve = r)));
    renderPage();
    expect(screen.getByText('Загрузка…')).toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
    await act(async () => resolve(empty));
    expect(await screen.findByTestId('notifications-token')).toBeInTheDocument();
    expect(screen.getByTestId('save-bar')).toBeInTheDocument();
  });

  it('a failed load shows the error state without a bar', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockRejectedValue(new AdminApiError(400, 'bad_request', null));
    renderPage();
    expect(await screen.findByText('Не удалось загрузить данные')).toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('notifications-token')).not.toBeInTheDocument();
  });

  it('the form has no save button of its own; one «Сохранить» (the bar) and the hint', async () => {
    api.get.mockResolvedValue(empty);
    renderPage();
    await screen.findByTestId('notifications-token');
    expect(screen.queryByTestId('notifications-save')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Сохранить/ })).toHaveLength(1);
    expect(screen.getByTestId('save-bar-hint')).toHaveTextContent('Токен и получатель проверяются в Telegram');
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
  });

  it('token placeholder when connected is short enough for a phone', async () => {
    api.get.mockResolvedValueOnce(connected);
    renderPage();
    expect(await screen.findByTestId('notifications-token')).toHaveAttribute('placeholder', 'Пусто — токен прежний');
  });

  it('token placeholder when nothing is connected is the BotFather format', async () => {
    api.get.mockResolvedValueOnce(empty);
    renderPage();
    expect(await screen.findByTestId('notifications-token')).toHaveAttribute('placeholder', '123456789:AA…');
  });

  it('dirty by token; dirty by a changed channel; not dirty when the channel is typed as stored', async () => {
    api.get.mockResolvedValue(connected);
    renderPage();
    await screen.findByText('@noir_orders_bot');
    expect(barSave()).toBeDisabled();

    const chat = screen.getByTestId('notifications-chat');
    await userEvent.type(chat, '2');
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
    expect(barSave()).toBeEnabled();
    await userEvent.type(chat, '{Backspace}');
    expect(chat).toHaveValue('@noir_orders');
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(barSave()).toBeDisabled();

    await userEvent.type(screen.getByTestId('notifications-token'), 'x');
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
    expect(barSave()).toBeEnabled();
    await userEvent.clear(screen.getByTestId('notifications-token'));
    expect(barSave()).toBeDisabled();
  });

  it('a channel without a token cannot be saved while nothing is connected', async () => {
    api.get.mockResolvedValue(empty);
    renderPage();
    await userEvent.type(await screen.findByTestId('notifications-chat'), '@noir_orders');
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
    expect(barSave()).toBeDisabled();
    await userEvent.type(screen.getByTestId('notifications-token'), TOKEN);
    expect(barSave()).toBeEnabled();
  });

  it('a server refusal: the text is in the bar, the typed token and channel stay in the fields', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockResolvedValue(empty);
    api.save.mockRejectedValueOnce(new AdminApiError(400, 'bot_cannot_post', null));
    renderPage();
    await typeToken();
    await userEvent.type(screen.getByTestId('notifications-chat'), '@noir_orders');
    await userEvent.click(barSave());
    expect(await screen.findByRole('alert')).toHaveTextContent('Добавьте его администратором с правом публикации');
    expect(screen.getByTestId('notifications-token')).toHaveValue(TOKEN);
    expect(screen.getByTestId('notifications-chat')).toHaveValue('@noir_orders');
    expect(barSave()).toHaveTextContent('Повторить');
    expect(screen.queryByTestId('notifications-notice')).not.toBeInTheDocument();

    api.save.mockResolvedValueOnce(connected);
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.save).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('notifications-token')).toHaveValue('');
  });

  it('a saved connection that Telegram reports as broken says so in the notice', async () => {
    api.get.mockResolvedValue(empty);
    api.save.mockResolvedValue({ ...connected, status: 'error', last_error: 'bot_cannot_post' });
    renderPage();
    await typeToken();
    await userEvent.type(screen.getByTestId('notifications-chat'), '@noir_orders');
    await userEvent.click(barSave());
    expect(await screen.findByTestId('notifications-notice')).toHaveTextContent(/^Сохранено, но /);
    expect(barStatus()).toHaveTextContent('Сохранено');
  });

  it('«Отменить» clears the token, the channel and the notice without a request', async () => {
    api.get.mockResolvedValue(connected);
    api.check.mockResolvedValue({ ok: true, bot: { username: 'noir_orders_bot' }, chat: { title: 'Noir заказы', type: 'channel' }, settings: connected });
    renderPage();
    await screen.findByText('@noir_orders_bot');
    await userEvent.click(screen.getByTestId('notifications-check'));
    expect(await screen.findByTestId('notifications-notice')).toBeInTheDocument();
    await userEvent.type(screen.getByTestId('notifications-token'), TOKEN);
    await userEvent.type(screen.getByTestId('notifications-chat'), '9');
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(screen.getByTestId('notifications-token')).toHaveValue('');
    expect(screen.getByTestId('notifications-chat')).toHaveValue('@noir_orders');
    expect(screen.queryByTestId('notifications-notice')).not.toBeInTheDocument();
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(api.save).not.toHaveBeenCalled();
  });

  it('Enter in a field saves once; Enter with nothing to save does nothing', async () => {
    api.get.mockResolvedValue(connected);
    api.save.mockResolvedValue({ ...connected, chat_id: '@noir_orders2' });
    renderPage();
    const chat = await screen.findByTestId('notifications-chat');
    await userEvent.type(chat, '{Enter}');
    expect(api.save).not.toHaveBeenCalled();

    await userEvent.type(chat, '2{Enter}');
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(api.save).toHaveBeenCalledWith('shop-a', { botToken: undefined, chatId: '@noir_orders2' });
  });

  it('Enter does not save while the save is not allowed (no token yet) and Ctrl+S saves when it is', async () => {
    api.get.mockResolvedValue(empty);
    api.save.mockResolvedValue(connected);
    renderPage();
    const chat = await screen.findByTestId('notifications-chat');
    await userEvent.type(chat, '@noir_orders{Enter}');
    expect(api.save).not.toHaveBeenCalled();

    await userEvent.type(screen.getByTestId('notifications-token'), TOKEN);
    fireEvent.keyDown(document, { code: 'KeyS', key: 's', ctrlKey: true });
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  });

  it('leaving with a typed token asks «Сохранить изменения?»; «Остаться» keeps the token', async () => {
    api.get.mockResolvedValue(connected);
    const router = renderPage();
    await userEvent.type(await screen.findByTestId('notifications-token'), TOKEN);
    await act(async () => {
      void router.navigate('/other');
    });
    expect(await screen.findByText('Сохранить изменения?')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('unsaved-stay'));
    await waitFor(() => expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/');
    expect(screen.getByTestId('notifications-token')).toHaveValue(TOKEN);
  });

  it('without edits leaving does not ask, and the other page has no bar', async () => {
    api.get.mockResolvedValue(connected);
    const router = renderPage();
    await screen.findByText('@noir_orders_bot');
    await act(async () => {
      void router.navigate('/other');
    });
    expect(await screen.findByText('Другая страница')).toBeInTheDocument();
    expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });

  it('other buttons are blocked while the save runs, and the bar is blocked while another operation runs', async () => {
    const queued = { ...connected, queue: { pending: 2, sent: 3, dead: 0 } };
    api.get.mockResolvedValue(queued);
    let finish!: (s: NotificationSettings) => void;
    api.save.mockReturnValueOnce(new Promise<NotificationSettings>((r) => (finish = r)));
    api.retry.mockReturnValueOnce(new Promise(() => undefined));
    renderPage();
    await userEvent.type(await screen.findByTestId('notifications-token'), TOKEN);
    await userEvent.click(barSave());
    expect(screen.getByTestId('notifications-check')).toBeDisabled();
    expect(screen.getByTestId('notifications-delete')).toBeDisabled();
    await act(async () => finish(queued));
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));

    await userEvent.type(screen.getByTestId('notifications-chat'), '2');
    expect(barSave()).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Повторить неотправленные' }));
    await waitFor(() => expect(barSave()).toBeDisabled());
  });
});
