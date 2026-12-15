import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminShopContext } from '../admin-context';
import type { AdminShop } from '../api';
import type * as FunctionsApi from '../functions-api';
import type { BotView } from '../functions-api';
import { SaveBar, SaveBarProvider } from '../save-bar';
import { BotConnectionPage } from './BotConnectionPage';

const api = vi.hoisted(() => ({ get: vi.fn(), connect: vi.fn(), sync: vi.fn(), disconnect: vi.fn(), saveWelcome: vi.fn() }));
const notifications = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn(), check: vi.fn(), setEnabled: vi.fn(), remove: vi.fn(), retry: vi.fn() }));
vi.mock('../functions-api', async (importOriginal) => ({ ...(await importOriginal<typeof FunctionsApi>()), botApi: api, notificationsApi: notifications }));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

// Fake token in BotFather format (never valid).
const TOKEN = '123456789:AAFakeTokenForUnitTestsOnly_abcdefghij';
const SECRET = TOKEN.split(':')[1]!;
const shop = { id: 'shop-a', slug: 'noir-vapor', name: 'Noir Vapor' } as AdminShop;
const STORE = 'https://shop.example.com/s/noir-vapor/';
const WELCOME_DEFAULT =
  'Добро пожаловать в {название_магазина}\n\nНажмите кнопку "Открыть приложение", чтобы просмотреть каталог и ознакомиться с товарами.\n\nПо вопросам и помощи нажмите кнопку "Связаться с менеджером" ниже.';

const empty: BotView = {
  settings: {
    shop: { id: 'shop-a', slug: 'noir-vapor', name: 'Noir Vapor' },
    connection: null,
    welcome: { welcome_text: WELCOME_DEFAULT, open_button_text: 'Открыть приложение', manager_button_text: 'Связаться с менеджером', manager_url: null, customized: false, updated_at: null },
  },
  storefront_url: STORE,
};
const connected: BotView = {
  ...empty,
  settings: {
    ...empty.settings,
    connection: {
      bot_id: 123456789,
      bot_username: 'noir_shop_bot',
      token_hint: '123456789:••••ghij',
      status: 'connected',
      last_error: null,
      menu_button_url: STORE,
      connected_at: '2026-11-07T10:00:00Z',
      updated_at: '2026-11-07T10:00:00Z',
    },
  },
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
          { index: true, element: <BotConnectionPage /> },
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

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('BotConnectionPage — not connected', () => {
  it('shows the instruction, connects with the token (show/hide while typing) and never keeps or shows the token afterwards', async () => {
    api.get.mockResolvedValue(empty);
    api.connect.mockResolvedValue({ ...connected, previous: null });
    renderPage();
    expect(await screen.findByText('Подключите Telegram-бота')).toBeInTheDocument();
    expect(screen.getByTestId('bot-status')).toHaveTextContent('Бот не подключён');
    expect(screen.getByText(/чтобы ваши покупатели могли открывать Mini App прямо из чата с ботом/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Открыть BotFather/ })).toHaveAttribute('href', 'https://t.me/BotFather');
    expect(screen.getByText('/newbot')).toBeInTheDocument();
    expect(screen.getByText(/Не передавайте токен посторонним/)).toBeInTheDocument();

    const input = screen.getByTestId('bot-token');
    expect(screen.getByLabelText('Токен Telegram-бота')).toBe(input);
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('placeholder', '123456789:AA…');
    expect(input).toHaveAttribute('autocomplete', 'off');
    expect(screen.getByTestId('bot-connect')).toBeDisabled();
    await userEvent.type(input, TOKEN);
    await userEvent.click(screen.getByTestId('bot-token-toggle'));
    expect(input).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByTestId('bot-token-toggle'));
    expect(input).toHaveAttribute('type', 'password');

    await userEvent.click(screen.getByTestId('bot-connect'));
    expect(api.connect).toHaveBeenCalledWith('shop-a', TOKEN, false);
    await waitFor(() => expect(screen.getByTestId('bot-status')).toHaveTextContent('Бот подключён'));
    expect(screen.getByTestId('bot-username')).toHaveTextContent('@noir_shop_bot');
    expect(screen.getByTestId('bot-token-hint')).toHaveTextContent('123456789:••••ghij');
    expect(screen.getByTestId('bot-storefront-url')).toHaveTextContent(STORE);
    expect(screen.getByTestId('bot-notice')).toHaveTextContent('Бот @noir_shop_bot подключён');
    expect(document.body.innerHTML).not.toContain(SECRET);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    // «Уведомления» are a separate feature: nothing here touches them.
    expect(Object.values(notifications).every((fn) => fn.mock.calls.length === 0)).toBe(true);
  });

  it.each([
    ['telegram_unauthorized', 'Не удалось подключить бота. Проверьте правильность токена BotFather.'],
    ['bot_in_use', 'Этот Telegram-бот уже используется другим магазином платформы.'],
    ['bot_connect_rate_limited', 'Слишком много попыток подключения'],
  ])('shows a plain error for %s', async (code, text) => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockResolvedValue(empty);
    api.connect.mockRejectedValue(new AdminApiError(400, code, null));
    renderPage();
    await userEvent.type(await screen.findByTestId('bot-token'), TOKEN);
    await userEvent.click(screen.getByTestId('bot-connect'));
    expect(await screen.findByTestId('bot-notice')).toHaveTextContent(text);
    expect(screen.getByTestId('bot-status')).toHaveTextContent('Бот не подключён');
  });

  it('a webhook of another service needs an explicit confirmation before it is replaced', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockResolvedValue(empty);
    api.connect.mockRejectedValueOnce(new AdminApiError(409, 'webhook_conflict', { host: 'crm.example' })).mockResolvedValueOnce({ ...connected, previous: null });
    renderPage();
    await userEvent.type(await screen.findByTestId('bot-token'), TOKEN);
    await userEvent.click(screen.getByTestId('bot-connect'));
    const alert = await screen.findByTestId('bot-webhook-conflict');
    expect(alert).toHaveTextContent('crm.example');
    expect(screen.getByTestId('bot-webhook-replace')).toBeDisabled();
    await userEvent.click(screen.getByTestId('bot-webhook-confirm'));
    await userEvent.click(screen.getByTestId('bot-webhook-replace'));
    expect(api.connect).toHaveBeenLastCalledWith('shop-a', TOKEN, true);
    await waitFor(() => expect(screen.getByTestId('bot-status')).toHaveTextContent('Бот подключён'));
  });

  it('a non-owner sees that the section is owner-only', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockRejectedValue(new AdminApiError(403, 'forbidden', null));
    renderPage();
    expect(await screen.findByText('Подключение бота доступно только владельцу магазина.')).toBeInTheDocument();
    expect(screen.queryByTestId('bot-token')).not.toBeInTheDocument();
  });
});

describe('BotConnectionPage — connected', () => {
  it('edits the welcome with a Telegram-style preview of the text and exactly two buttons (no URL field for button 1)', async () => {
    api.get.mockResolvedValue(connected);
    api.saveWelcome.mockImplementation(async (_id: string, w: { welcomeText: string; openButtonText: string; managerButtonText: string }) => ({
      ...connected,
      settings: {
        ...connected.settings,
        welcome: { welcome_text: w.welcomeText, open_button_text: w.openButtonText, manager_button_text: w.managerButtonText, manager_url: 'https://t.me/noir_manager', customized: true, updated_at: '2026-11-07T11:00:00Z' },
      },
      menu_synced: false,
    }));
    renderPage();
    expect(await screen.findByText('Приветственное сообщение')).toBeInTheDocument();
    expect(screen.getByText(/Это сообщение автоматически отправляется пользователю/)).toBeInTheDocument();
    expect(screen.getByLabelText('Текст приветствия')).toHaveValue(WELCOME_DEFAULT);
    expect(screen.getByTestId('bot-preview-text')).toHaveTextContent('Добро пожаловать в Noir Vapor');
    expect(screen.getByTestId('bot-preview-button-1')).toHaveTextContent('Открыть приложение');
    expect(screen.getByTestId('bot-preview-button-2')).toHaveTextContent('Связаться с менеджером');
    expect(screen.getByText('Ссылка автоматически ведёт на вашу Mini App.')).toBeInTheDocument();
    expect(screen.getByTestId('bot-manager-missing')).toHaveTextContent('Ссылка менеджера не заполнена');
    expect(screen.getByTestId('bot-welcome-counter')).toHaveTextContent('/ 4096');
    // Only two text inputs and one link input for the buttons: no URL for button 1.
    expect(screen.getAllByPlaceholderText('https://t.me/username')).toHaveLength(1);

    const text = screen.getByTestId('bot-welcome-text');
    await userEvent.clear(text);
    await userEvent.type(text, 'Привет из {{название_магазина} 🎉');
    expect(screen.getByTestId('bot-preview-text')).toHaveTextContent('Привет из Noir Vapor 🎉');

    const open = screen.getByTestId('bot-open-text');
    await userEvent.clear(open);
    await userEvent.type(open, 'Каталог');
    expect(screen.getByTestId('bot-preview-button-1')).toHaveTextContent('Каталог');

    const link = screen.getByTestId('bot-manager-url');
    await userEvent.type(link, 'javascript:alert(1)');
    expect(screen.getByTestId('bot-manager-url-error')).toHaveTextContent('https://t.me/username');
    // Before the bar existed the button was disabled; now saving is refused with the reason in the bar and nothing is sent.
    await userEvent.click(barSave());
    expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('Укажите Telegram менеджера в виде https://t.me/username или @username.');
    expect(api.saveWelcome).not.toHaveBeenCalled();
    await userEvent.clear(link);
    await userEvent.type(link, '@noir_manager');
    expect(screen.queryByTestId('bot-manager-url-error')).not.toBeInTheDocument();

    await userEvent.click(barSave());
    expect(api.saveWelcome).toHaveBeenCalledWith('shop-a', {
      welcomeText: 'Привет из {название_магазина} 🎉',
      openButtonText: 'Каталог',
      managerButtonText: 'Связаться с менеджером',
      managerUrl: '@noir_manager',
      // No Premium emoji on the buttons.
      openButtonEmojiId: '',
      managerButtonEmojiId: '',
    });
    expect(await screen.findByTestId('bot-welcome-notice')).toHaveTextContent('Новые обращения /start получат обновлённое приветствие');
    await waitFor(() => expect(screen.queryByTestId('bot-manager-missing')).not.toBeInTheDocument());
  });

  it('Premium emoji: a tag is put into the text by its ID, button icons are set by ID, and the preview marks them', async () => {
    const FIRE = '5368324170671202286';
    const HAND = '5368324170671202287';
    api.get.mockResolvedValue(connected);
    api.saveWelcome.mockImplementation(
      async (_id: string, w: { welcomeText: string; openButtonText: string; managerButtonText: string; openButtonEmojiId: string; managerButtonEmojiId: string }) => ({
        ...connected,
        settings: {
          ...connected.settings,
          welcome: {
            welcome_text: w.welcomeText,
            open_button_text: w.openButtonText,
            manager_button_text: w.managerButtonText,
            manager_url: null,
            open_button_emoji_id: w.openButtonEmojiId || null,
            manager_button_emoji_id: w.managerButtonEmojiId || null,
            customized: true,
            updated_at: '2026-11-13T11:00:00Z',
          },
        },
        menu_synced: false,
      }),
    );
    renderPage();

    const text = await screen.findByTestId('bot-welcome-text');
    await userEvent.clear(text);
    await userEvent.type(text, 'Привет ');
    // "Вставить в текст" needs both the ID and the regular emoji shown where Premium emoji are not available.
    expect(screen.getByTestId('bot-welcome-emoji-insert-add')).toBeDisabled();
    await userEvent.type(screen.getByTestId('bot-welcome-emoji-insert-id'), FIRE);
    expect(screen.getByTestId('bot-welcome-emoji-insert-add')).toBeDisabled();
    await userEvent.type(screen.getByTestId('bot-welcome-emoji-insert-fallback'), '🔥');
    await userEvent.click(screen.getByTestId('bot-welcome-emoji-insert-add'));
    const tagged = `Привет <tg-emoji emoji-id="${FIRE}">🔥</tg-emoji>`;
    expect(text).toHaveValue(tagged);

    // The preview shows the regular emoji, marked as Premium; the counter counts it as one emoji, not as the tag.
    expect(screen.getByTestId('bot-preview-text')).toHaveTextContent('Привет 🔥');
    expect(screen.getByTestId('bot-preview-text')).not.toHaveTextContent('tg-emoji');
    expect(screen.getByTestId('bot-preview-premium-emoji')).toHaveTextContent('🔥');
    expect(screen.getByTestId('bot-welcome-counter')).toHaveTextContent('9 / 4096');

    // Button icons: digits only.
    expect(screen.queryByTestId('bot-preview-button-1-premium')).not.toBeInTheDocument();
    const openEmoji = screen.getByTestId('bot-open-emoji');
    await userEvent.type(openEmoji, 'abc');
    expect(screen.getByTestId('bot-open-emoji-error')).toHaveTextContent('только из цифр');
    expect(openEmoji).toHaveAttribute('aria-invalid', 'true');
    // Refused with the reason in the bar (the button used to be disabled); nothing is sent.
    await userEvent.click(barSave());
    expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('ID эмодзи — только цифры');
    expect(api.saveWelcome).not.toHaveBeenCalled();
    await userEvent.clear(openEmoji);
    await userEvent.type(openEmoji, FIRE);
    await userEvent.type(screen.getByTestId('bot-manager-emoji'), HAND);
    expect(screen.queryByTestId('bot-open-emoji-error')).not.toBeInTheDocument();
    expect(screen.getByTestId('bot-preview-button-1-premium')).toBeInTheDocument();
    expect(screen.getByTestId('bot-preview-button-2-premium')).toBeInTheDocument();

    await userEvent.click(barSave());
    expect(api.saveWelcome).toHaveBeenCalledWith('shop-a', {
      welcomeText: tagged,
      openButtonText: 'Открыть приложение',
      managerButtonText: 'Связаться с менеджером',
      managerUrl: '',
      openButtonEmojiId: FIRE,
      managerButtonEmojiId: HAND,
    });
    // What the server stored is shown again.
    expect(await screen.findByTestId('bot-welcome-notice')).toHaveTextContent('Сохранено');
    expect(screen.getByTestId('bot-open-emoji')).toHaveValue(FIRE);
    expect(screen.getByTestId('bot-manager-emoji')).toHaveValue(HAND);
    // The hint names Telegram's restriction and what happens without Premium.
    expect(screen.getByTestId('premium-emoji-hint')).toHaveTextContent('Telegram Premium');
    expect(screen.getByTestId('premium-emoji-hint')).toHaveTextContent('с обычными эмодзи и без значков на кнопках');
  });

  it('explains how to enable the Main Mini App in BotFather without claiming it was done automatically', async () => {
    api.get.mockResolvedValue(connected);
    renderPage();
    const steps = await screen.findByTestId('bot-main-app-steps');
    expect(steps).toHaveTextContent('/mybots');
    expect(steps).toHaveTextContent('Configure Mini App');
    expect(screen.getByText(/позволяет включить только в @BotFather/)).toBeInTheDocument();
  });

  it('disconnect and replacement both ask for confirmation first', async () => {
    api.get.mockResolvedValue(connected);
    api.disconnect.mockResolvedValue({ ...empty, cleanup: { webhook_removed: true, menu_reset: true, telegram: 'ok' } });
    api.connect.mockResolvedValue({ ...connected, previous: { bot_username: 'noir_shop_bot', webhook_removed: true, menu_reset: true, error: null } });
    renderPage();

    await userEvent.click(await screen.findByTestId('bot-replace'));
    await userEvent.type(within(screen.getByTestId('bot-replace-form')).getByTestId('bot-token'), TOKEN);
    await userEvent.click(within(screen.getByTestId('bot-replace-form')).getByTestId('bot-connect'));
    expect(api.connect).not.toHaveBeenCalled();
    expect(await screen.findByTestId('bot-confirm')).toHaveTextContent('Заменить бота?');
    await userEvent.click(screen.getByTestId('bot-confirm-ok'));
    expect(api.connect).toHaveBeenCalledWith('shop-a', TOKEN, false);
    expect(await screen.findByTestId('bot-notice')).toHaveTextContent('Прежний бот @noir_shop_bot отключён от магазина');

    await userEvent.click(screen.getByTestId('bot-disconnect'));
    expect(api.disconnect).not.toHaveBeenCalled();
    expect(await screen.findByTestId('bot-confirm')).toHaveTextContent('Отключить бота?');
    await userEvent.click(screen.getByTestId('bot-confirm-ok'));
    expect(api.disconnect).toHaveBeenCalledWith('shop-a');
    await waitFor(() => expect(screen.getByTestId('bot-status')).toHaveTextContent('Бот не подключён'));
    expect(screen.getByTestId('bot-notice')).toHaveTextContent('Настройки приветствия сохранены');
  });

  it('shows a connection error stored on the server in plain words', async () => {
    api.get.mockResolvedValue({ ...connected, settings: { ...connected.settings, connection: { ...connected.settings.connection!, status: 'error', last_error: 'webhook_replaced' } } });
    renderPage();
    expect(await screen.findByTestId('bot-status')).toHaveTextContent('Ошибка подключения');
    expect(screen.getByTestId('bot-error')).toHaveTextContent('настройки изменил другой сервис');
  });
});

const MANAGER = 'https://t.me/noir_manager';
const withManager: BotView = { ...connected, settings: { ...connected.settings, welcome: { ...connected.settings.welcome, manager_url: MANAGER, customized: true } } };

/** The server stores what it is sent (the link normalised) and answers with the whole view. */
function echoSaveWelcome() {
  api.saveWelcome.mockImplementation(
    async (_id: string, w: { welcomeText: string; openButtonText: string; managerButtonText: string; managerUrl: string; openButtonEmojiId: string; managerButtonEmojiId: string }) => ({
      ...connected,
      settings: {
        ...connected.settings,
        welcome: {
          welcome_text: w.welcomeText,
          open_button_text: w.openButtonText.trim(),
          manager_button_text: w.managerButtonText.trim(),
          manager_url: w.managerUrl.startsWith('@') ? `https://t.me/${w.managerUrl.slice(1)}` : w.managerUrl || null,
          open_button_emoji_id: w.openButtonEmojiId || null,
          manager_button_emoji_id: w.managerButtonEmojiId || null,
          customized: true,
          updated_at: '2026-12-03T11:00:00Z',
        },
      },
      menu_synced: false,
    }),
  );
}

describe('BotConnectionPage — панель сохранения', () => {
  it('вместо двух кнопок одна панель: «Сохранить сообщение» и «Сохранить кнопки» нет, предпросмотр на месте', async () => {
    api.get.mockResolvedValue(connected);
    renderPage();
    await screen.findByTestId('bot-welcome-text');
    expect(screen.queryByTestId('bot-welcome-save')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bot-buttons-save')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Сохранить (сообщение|кнопки)/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Сохранить/ })).toHaveLength(1);
    expect(screen.queryAllByRole('form')).toHaveLength(0);
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(barSave()).toBeDisabled();
    expect(screen.getByTestId('save-bar-hint')).toHaveTextContent('Изменения увидят новые обращения /start');
    expect(screen.getByTestId('bot-preview')).toBeInTheDocument();
  });

  it('панели нет, пока бот не подключён и пока идёт загрузка', async () => {
    let resolve!: (v: BotView) => void;
    api.get.mockReturnValueOnce(new Promise<BotView>((r) => (resolve = r)));
    renderPage();
    expect(screen.getByText('Загрузка…')).toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
    await act(async () => resolve(empty));
    expect(await screen.findByTestId('bot-token')).toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });

  it('forbidden: панели нет', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockRejectedValue(new AdminApiError(403, 'forbidden', null));
    renderPage();
    await screen.findByText('Подключение бота доступно только владельцу магазина.');
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });

  it('ошибка загрузки: панели нет', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockRejectedValue(new AdminApiError(400, 'bad_request', null));
    renderPage();
    expect(await screen.findByText('Не удалось загрузить данные')).toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });

  it('панель появляется, когда бот подключается, и уходит вместе с формой при отключении', async () => {
    api.get.mockResolvedValue(empty);
    api.connect.mockResolvedValue({ ...connected, previous: null });
    api.disconnect.mockResolvedValue({ ...empty, cleanup: { webhook_removed: true, menu_reset: true, telegram: 'ok' } });
    renderPage();
    await userEvent.type(await screen.findByTestId('bot-token'), TOKEN);
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('bot-connect'));
    expect(await screen.findByTestId('save-bar')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('bot-disconnect'));
    await userEvent.click(await screen.findByTestId('bot-confirm-ok'));
    await waitFor(() => expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument());
  });

  it('dirty по тексту приветствия: правка включает панель, возврат руками выключает', async () => {
    api.get.mockResolvedValue(connected);
    renderPage();
    const text = await screen.findByTestId('bot-welcome-text');
    await userEvent.type(text, '!');
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
    expect(barSave()).toBeEnabled();
    await userEvent.type(text, '{Backspace}');
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(barSave()).toBeDisabled();
  });

  it('dirty по тексту кнопки; те же значения и пробелы по краям — не правка', async () => {
    api.get.mockResolvedValue(connected);
    renderPage();
    const open = await screen.findByTestId('bot-open-text');
    await userEvent.type(open, ' ');
    expect(barSave()).toBeDisabled();
    await userEvent.type(open, '{Backspace}{Backspace}');
    expect(barSave()).toBeEnabled();
    await userEvent.type(open, 'е');
    expect(open).toHaveValue('Открыть приложение');
    expect(barSave()).toBeDisabled();
    const manager = screen.getByTestId('bot-manager-text');
    await userEvent.type(manager, 'x');
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
    await userEvent.type(manager, '{Backspace}');
    expect(barSave()).toBeDisabled();
  });

  it('«Отменить» возвращает черновик, предпросмотр и уведомление без запроса', async () => {
    api.get.mockResolvedValue(withManager);
    renderPage();
    const text = await screen.findByTestId('bot-welcome-text');
    await userEvent.type(text, ' лишнее');
    await userEvent.type(screen.getByTestId('bot-open-text'), '!');
    await userEvent.clear(screen.getByTestId('bot-manager-url'));
    await userEvent.type(screen.getByTestId('bot-open-emoji'), '12345');
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(screen.getByTestId('bot-welcome-text')).toHaveValue(WELCOME_DEFAULT);
    expect(screen.getByTestId('bot-open-text')).toHaveValue('Открыть приложение');
    expect(screen.getByTestId('bot-manager-url')).toHaveValue(MANAGER);
    expect(screen.getByTestId('bot-open-emoji')).toHaveValue('');
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(api.saveWelcome).not.toHaveBeenCalled();
  });

  it('успех: «Сохранено» в панели, прежний текст уведомления, черновик — ответ сервера (ссылка нормализована), страница снова чистая', async () => {
    api.get.mockResolvedValue(connected);
    echoSaveWelcome();
    renderPage();
    const link = await screen.findByTestId('bot-manager-url');
    await userEvent.type(link, '@noir_manager');
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.saveWelcome).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('bot-welcome-notice')).toHaveTextContent('Сохранено. Новые обращения /start получат обновлённое приветствие.');
    expect(screen.getByTestId('bot-manager-url')).toHaveValue(MANAGER);
    expect(barSave()).toBeDisabled();
  });

  it('ошибка сервера: текст в панели, черновик остаётся, уведомление ошибку не дублирует; «Повторить» отправляет то же', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockResolvedValue(connected);
    api.saveWelcome.mockRejectedValueOnce(new AdminApiError(400, 'too_many_custom_emoji', null));
    echoSaveWelcome();
    renderPage();
    const text = await screen.findByTestId('bot-welcome-text');
    await userEvent.type(text, ' Новости');
    await userEvent.type(screen.getByTestId('bot-open-text'), '!');
    await userEvent.click(barSave());
    expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('В одном сообщении может быть не больше 100 Premium Emoji.');
    expect(screen.getByTestId('save-bar-error-detail')).toHaveTextContent('В одном сообщении может быть не больше 100 Premium Emoji.');
    expect(screen.queryByTestId('bot-welcome-notice')).not.toBeInTheDocument();
    expect(screen.getByTestId('bot-welcome-text')).toHaveValue(`${WELCOME_DEFAULT} Новости`);
    expect(screen.getByTestId('bot-open-text')).toHaveValue('Открыть приложение!');
    expect(within(screen.getByTestId('save-bar')).getAllByRole('alert')).toHaveLength(1);

    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.saveWelcome).toHaveBeenCalledTimes(2);
    expect(api.saveWelcome.mock.calls[1]![1]).toMatchObject({ welcomeText: `${WELCOME_DEFAULT} Новости`, openButtonText: 'Открыть приложение!' });
  });

  it('пустой текст кнопки: поле помечено, рядом и в панели текст, запрос не уходит', async () => {
    api.get.mockResolvedValue(connected);
    renderPage();
    const open = await screen.findByTestId('bot-open-text');
    expect(open).not.toHaveAttribute('aria-invalid');
    await userEvent.clear(open);
    expect(open).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('bot-open-text-error')).toHaveTextContent('Введите текст кнопки');
    expect(open).toHaveAccessibleDescription('Введите текст кнопки');
    await userEvent.click(barSave());
    expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('Введите текст кнопки открытия');
    expect(api.saveWelcome).not.toHaveBeenCalled();
    expect(open).toHaveFocus();

    await userEvent.type(open, 'Каталог');
    expect(open).not.toHaveAttribute('aria-invalid');
    const manager = screen.getByTestId('bot-manager-text');
    await userEvent.clear(manager);
    expect(manager).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('bot-manager-text-error')).toBeInTheDocument();
    await userEvent.click(barSave());
    expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('Введите текст кнопки менеджера');
    expect(api.saveWelcome).not.toHaveBeenCalled();
  });

  it('пустой текст приветствия и слишком длинный текст отклоняются с причиной в панели', async () => {
    api.get.mockResolvedValue(connected);
    renderPage();
    const text = await screen.findByTestId('bot-welcome-text');
    await userEvent.clear(text);
    await userEvent.click(barSave());
    expect(await screen.findByTestId('save-bar-error')).toHaveTextContent('Введите текст приветствия');
    expect(api.saveWelcome).not.toHaveBeenCalled();
    fireEvent.change(text, { target: { value: 'я'.repeat(4097) } });
    expect(screen.getByTestId('bot-welcome-counter')).toHaveTextContent('4097 / 4096');
    await userEvent.click(barSave());
    await waitFor(() => expect(screen.getByTestId('save-bar-error')).toHaveTextContent('Приветствие длиннее 4096 символов'));
    expect(api.saveWelcome).not.toHaveBeenCalled();
  });

  it('Enter в однострочном поле сохраняет один раз, без правок — ничего', async () => {
    api.get.mockResolvedValue(connected);
    echoSaveWelcome();
    renderPage();
    const open = await screen.findByTestId('bot-open-text');
    await userEvent.type(open, '{Enter}');
    expect(api.saveWelcome).not.toHaveBeenCalled();

    await userEvent.type(open, '!{Enter}');
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.saveWelcome).toHaveBeenCalledTimes(1);
    expect(api.saveWelcome.mock.calls[0]![1]).toMatchObject({ openButtonText: 'Открыть приложение!' });
  });

  it('Enter в поле ссылки менеджера и в поле ID эмодзи тоже сохраняет', async () => {
    api.get.mockResolvedValue(connected);
    echoSaveWelcome();
    renderPage();
    await userEvent.type(await screen.findByTestId('bot-manager-url'), '@noir_manager{Enter}');
    await waitFor(() => expect(api.saveWelcome).toHaveBeenCalledTimes(1));
    await userEvent.type(screen.getByTestId('bot-manager-emoji'), '5368324170671202286{Enter}');
    await waitFor(() => expect(api.saveWelcome).toHaveBeenCalledTimes(2));
  });

  it('Enter в многострочном тексте приветствия — перенос строки, а не сохранение', async () => {
    api.get.mockResolvedValue(connected);
    renderPage();
    const text = await screen.findByTestId('bot-welcome-text');
    await userEvent.type(text, '{Enter}Вторая строка');
    expect(text).toHaveValue(`${WELCOME_DEFAULT}\nВторая строка`);
    expect(api.saveWelcome).not.toHaveBeenCalled();
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
  });

  it('Ctrl+S сохраняет', async () => {
    api.get.mockResolvedValue(connected);
    echoSaveWelcome();
    renderPage();
    await userEvent.type(await screen.findByTestId('bot-open-text'), '!');
    fireEvent.keyDown(document, { code: 'KeyS', key: 's', ctrlKey: true });
    await waitFor(() => expect(api.saveWelcome).toHaveBeenCalledTimes(1));
  });

  it('уход со страницы с правками спрашивает «Сохранить изменения?»; «Остаться» оставляет черновик, без правок вопроса нет', async () => {
    api.get.mockResolvedValue(connected);
    const router = renderPage();
    await userEvent.type(await screen.findByTestId('bot-open-text'), '!');
    await act(async () => {
      void router.navigate('/other');
    });
    expect(await screen.findByText('Сохранить изменения?')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('unsaved-stay'));
    await waitFor(() => expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/');
    expect(screen.getByTestId('bot-open-text')).toHaveValue('Открыть приложение!');

    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    await act(async () => {
      void router.navigate('/other');
    });
    expect(await screen.findByText('Другая страница')).toBeInTheDocument();
    expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });

  it('пока идёт проверка подключения, панель заблокирована; потом снова доступна', async () => {
    api.get.mockResolvedValue(connected);
    let finish!: (v: unknown) => void;
    api.sync.mockReturnValueOnce(new Promise((r) => (finish = r)));
    renderPage();
    await userEvent.type(await screen.findByTestId('bot-open-text'), '!');
    expect(barSave()).toBeEnabled();
    await userEvent.click(screen.getByTestId('bot-sync'));
    await waitFor(() => expect(barSave()).toBeDisabled());
    await act(async () => finish({ ...connected, webhook_ok: true }));
    await waitFor(() => expect(barSave()).toBeEnabled());
    // The check refreshed the stored welcome with the same values: the draft stays and is still an edit.
    expect(screen.getByTestId('bot-open-text')).toHaveValue('Открыть приложение!');
  });

  it('правка судится по текущему сохранённому: после проверки подключения с новым приветствием от сервера черновик, равный ему, чист', async () => {
    api.get.mockResolvedValue(connected);
    api.sync.mockResolvedValue({
      ...connected,
      settings: { ...connected.settings, welcome: { ...connected.settings.welcome, open_button_text: 'Каталог' } },
      webhook_ok: true,
    });
    renderPage();
    const open = await screen.findByTestId('bot-open-text');
    await userEvent.clear(open);
    await userEvent.type(open, 'Каталог');
    expect(barSave()).toBeEnabled();
    await userEvent.click(screen.getByTestId('bot-sync'));
    await waitFor(() => expect(barStatus()).toHaveTextContent('Все изменения сохранены'));
    expect(open).toHaveValue('Каталог');
  });
});

describe('BotConnectionPage — окно отключения при несохранённых правках', () => {
  it('при правках в окне «Отключить бота?» есть строка о том, что они пропадут; без правок её нет', async () => {
    api.get.mockResolvedValue(connected);
    renderPage();
    await userEvent.click(await screen.findByTestId('bot-disconnect'));
    expect(await screen.findByTestId('bot-confirm')).toHaveTextContent('Отключить бота?');
    expect(screen.queryByTestId('bot-confirm-unsaved')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByTestId('bot-confirm')).not.toBeInTheDocument());

    await userEvent.type(screen.getByTestId('bot-open-text'), '!');
    await userEvent.click(screen.getByTestId('bot-disconnect'));
    expect(await screen.findByTestId('bot-confirm-unsaved')).toHaveTextContent('Несохранённые изменения приветствия пропадут.');
    expect(screen.getByTestId('bot-confirm')).toHaveTextContent('Отключить бота?');
  });

  it('при замене бота строки нет: форма остаётся, правки не пропадают', async () => {
    api.get.mockResolvedValue(connected);
    api.connect.mockResolvedValue({ ...connected, previous: { bot_username: 'noir_shop_bot', webhook_removed: true, menu_reset: true, error: null } });
    renderPage();
    await userEvent.type(await screen.findByTestId('bot-open-text'), '!');
    await userEvent.click(screen.getByTestId('bot-replace'));
    await userEvent.type(within(screen.getByTestId('bot-replace-form')).getByTestId('bot-token'), TOKEN);
    await userEvent.click(within(screen.getByTestId('bot-replace-form')).getByTestId('bot-connect'));
    expect(await screen.findByTestId('bot-confirm')).toHaveTextContent('Заменить бота?');
    expect(screen.queryByTestId('bot-confirm-unsaved')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('bot-confirm-ok'));
    await screen.findByText(/Прежний бот @noir_shop_bot отключён/);
    expect(screen.getByTestId('bot-open-text')).toHaveValue('Открыть приложение!');
  });
});
