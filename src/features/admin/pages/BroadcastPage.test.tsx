// «Рассылка»: the browser composes the message and shows the progress; the recipients are chosen and the messages are
// sent by the server (supabase/functions/_shared/broadcast.test.ts, tests/integration/security/broadcast.test.ts).
// «Отправить» is the save bar of the shell in its «send» mode (save-bar/save-bar-send-mode.test.tsx tests the mechanism).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminShopContext } from '../admin-context';
import type { AdminShop } from '../api';
import type * as FunctionsApi from '../functions-api';
import type { Broadcast, BroadcastView } from '../functions-api';
import type * as Media from '../media';
import { SAVED_VISIBLE_MS } from '../save-bar/save-bar-context';
import { SaveBar, SaveBarProvider } from '../save-bar';
import { BroadcastPage } from './BroadcastPage';

const api = vi.hoisted(() => ({ get: vi.fn(), start: vi.fn(), run: vi.fn(), cancel: vi.fn(), retry: vi.fn() }));
const media = vi.hoisted(() => ({ prepareImage: vi.fn(), uploadBroadcastPhoto: vi.fn(), removeBroadcastPhoto: vi.fn() }));

vi.mock('../functions-api', async (importOriginal) => ({ ...(await importOriginal<typeof FunctionsApi>()), broadcastApi: api }));
vi.mock('../media', async (importOriginal) => ({ ...(await importOriginal<typeof Media>()), ...media }));
vi.mock('@/lib/supabase', () => ({
  publicImageUrl: (path: string | null | undefined) => (path ? `https://cdn.test/${path}` : null),
  supabase: {},
  functionsUrl: (n: string) => n,
}));

const STORE = 'https://shop.example.com/s/noir-vapor/';
const PHOTO = 'shop-a/broadcast/3f2b8c1e-0000-4000-8000-000000000001.jpg';
const FIRE = '5368324170671202286';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const shop = { id: 'shop-a', slug: 'noir-vapor', name: 'Noir Vapor' } as AdminShop;
const BASE = '/admin/shops/noir-vapor';

const counts = (over: Partial<Broadcast['counts']> = {}): Broadcast['counts'] => ({ pending: 0, sent: 12, failed: 0, blocked: 0, cancelled: 0, ...over });
const broadcast = (over: Partial<Broadcast> = {}): Broadcast => ({
  id: 'b-1',
  status: 'completed',
  message_text: 'Скидки сегодня!',
  photo_path: null,
  button_text: null,
  button_emoji_id: null,
  total: 12,
  counts: counts(),
  resume_at: null,
  last_error: null,
  created_at: new Date(Date.now() - 60_000).toISOString(),
  completed_at: new Date().toISOString(),
  ...over,
});
const view = (overview: Partial<BroadcastView['overview']> = {}, top: Partial<Omit<BroadcastView, 'overview'>> = {}): BroadcastView => ({
  overview: {
    shop: { id: 'shop-a', slug: 'noir-vapor', name: 'Noir Vapor' },
    bot: { bot_username: 'noir_shop_bot', status: 'connected' },
    audience: { active: 12, unsubscribed: 2, blocked: 1 },
    active: null,
    history: [],
    ...overview,
  },
  storefront_url: STORE,
  limits: { text: 4096, caption: 1024, button: 64 },
  ...top,
});
const sending = broadcast({ id: 'b-new', status: 'sending', counts: counts({ pending: 12, sent: 0 }), completed_at: null });

/** The page inside the save bar of the shell (provider + bar), in a data router so the guard against leaving works. */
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
        path: '/admin/shops/:slug',
        element: <Shell />,
        children: [
          { path: 'broadcast', element: <BroadcastPage /> },
          { path: 'bot', element: <p>Страница бота</p> },
          { path: 'other', element: <p>Другая страница</p> },
        ],
      },
    ],
    { initialEntries: [`${BASE}/broadcast`] },
  );
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const setText = (value: string) => fireEvent.change(screen.getByTestId('broadcast-text'), { target: { value } });
const barStatus = () => screen.getByTestId('save-bar-status');
const barSave = () => screen.getByTestId('save-bar-save');
const barError = () => screen.findByTestId('save-bar-error');
/** «Отправить» on the bar and the confirmation. */
async function sendAndConfirm() {
  await userEvent.click(barSave());
  await userEvent.click(await screen.findByTestId('broadcast-confirm-ok'));
}
/** «Отправить» on the bar, up to the open confirmation. */
async function openConfirm() {
  await userEvent.click(barSave());
  return screen.findByTestId('broadcast-confirm');
}

beforeEach(() => {
  vi.resetAllMocks();
  // The worker step stays "in flight" unless a test answers it.
  api.run.mockImplementation(() => new Promise(() => undefined));
  media.removeBroadcastPhoto.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('BroadcastPage', () => {
  it('without a connected bot it only points to «Подключение бота»; no bar, no send button', async () => {
    api.get.mockResolvedValue(view({ bot: null, audience: { active: 0, unsubscribed: 0, blocked: 0 } }));
    renderPage();
    const alert = await screen.findByTestId('broadcast-no-bot');
    expect(alert).toHaveTextContent('Сначала подключите бота');
    expect(within(alert).getByRole('link', { name: 'Перейти к подключению бота' })).toHaveAttribute('href', '/admin/shops/noir-vapor/bot');
    expect(screen.queryByTestId('broadcast-text')).not.toBeInTheDocument();
    expect(screen.queryByTestId('broadcast-send')).not.toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('shop-a');
  });

  it('is for the owner only; there is no bar', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockRejectedValue(new AdminApiError(403, 'forbidden', null));
    renderPage();
    expect(await screen.findByText('Рассылка доступна только владельцу магазина.')).toBeInTheDocument();
    expect(screen.queryByTestId('broadcast-text')).not.toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });

  it('shows who gets the message: the users who started the bot, without those who left or blocked it', async () => {
    api.get.mockResolvedValue(view());
    renderPage();
    expect(await screen.findByTestId('broadcast-audience')).toHaveTextContent('12');
    expect(screen.getByTestId('broadcast-audience-rest')).toHaveTextContent('отписались: 2 · заблокировали бота: 1');
    expect(screen.getByRole('link', { name: '@noir_shop_bot' })).toHaveAttribute('href', 'https://t.me/noir_shop_bot');
    expect(screen.getByText(/только тем, кто сам запустил вашего бота/)).toBeInTheDocument();
    // Nothing is written yet: the bar waits for a message.
    expect(barStatus()).toHaveTextContent('Напишите сообщение');
    expect(barSave()).toBeDisabled();
    expect(barSave()).toHaveTextContent('Отправить');
    expect(api.run).not.toHaveBeenCalled();
  });

  it('nobody started the bot yet: the message can be written, but «Отправить» refuses with the reason and opens nothing', async () => {
    api.get.mockResolvedValue(view({ audience: { active: 0, unsubscribed: 0, blocked: 0 } }));
    renderPage();
    await screen.findByTestId('broadcast-text');
    setText('Скидки');
    expect(screen.getByTestId('broadcast-empty-audience')).toHaveTextContent('вашего бота ещё никто не запустил');
    expect(screen.queryByTestId('broadcast-audience-rest')).not.toBeInTheDocument();
    await userEvent.click(barSave());
    expect(await barError()).toHaveTextContent('Не отправилось: Пока некому отправлять: вашего бота ещё никто не запустил');
    expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument();
    expect(api.start).not.toHaveBeenCalled();
    expect(screen.getByTestId('broadcast-text')).toHaveValue('Скидки');
  });

  it('composes a message with a preview, asks for confirmation, starts the broadcast and follows it to the end', async () => {
    const template = 'Скидки в {название_магазина} 🔥';
    const finished = broadcast({ id: 'b-new', message_text: template, button_text: 'Открыть магазин' });
    api.get.mockResolvedValue(view());
    api.start.mockResolvedValue({ ...view({ active: sending, history: [sending] }), replayed: false });
    let finish: () => void = () => undefined;
    api.run.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ ...view({ history: [finished] }), worker: { state: 'done', sent: 12 } });
        }),
    );
    renderPage();
    await screen.findByTestId('broadcast-text');

    setText(template);
    expect(screen.getByTestId('broadcast-preview-text')).toHaveTextContent('Скидки в Noir Vapor 🔥');
    expect(screen.getByTestId('broadcast-counter')).toHaveTextContent('22 / 4096');
    // The Mini App button is on by default.
    expect(screen.getByTestId('broadcast-button-text')).toHaveValue('Открыть магазин');
    expect(screen.getByTestId('broadcast-preview-button-1')).toHaveTextContent('Открыть магазин');
    expect(barStatus()).toHaveTextContent('Сообщение готово к отправке');

    const confirm = await openConfirm();
    expect(confirm).toHaveTextContent('Сообщение получат 12 пользователей бота @noir_shop_bot');
    expect(confirm).toHaveTextContent('Отозвать уже отправленные сообщения нельзя');
    expect(api.start).not.toHaveBeenCalled();
    // While the question is open the bar is «Отправляем…».
    expect(barStatus()).toHaveTextContent('Отправляем…');
    await userEvent.click(screen.getByTestId('broadcast-confirm-ok'));
    expect(api.start).toHaveBeenCalledTimes(1);
    // Content only: the browser never names a recipient.
    expect(api.start).toHaveBeenCalledWith('shop-a', {
      idempotencyKey: expect.stringMatching(UUID),
      text: template,
      photoPath: null,
      button: { text: 'Открыть магазин', emojiId: null },
    });

    // Started: the progress, an empty composer, and no second broadcast until this one is over.
    const progress = await screen.findByTestId('broadcast-progress');
    expect(within(progress).getByTestId('broadcast-progress-total')).toHaveTextContent('0 из 12');
    expect(screen.getByTestId('broadcast-notice')).toHaveTextContent('Рассылка запущена');
    expect(screen.getByTestId('broadcast-text')).toHaveValue('');
    await waitFor(() => expect(barStatus()).toHaveTextContent('Рассылка запущена'));
    expect(barSave()).toBeDisabled();
    expect(screen.getByText('Новую рассылку можно запустить после завершения текущей.')).toBeInTheDocument();
    expect(screen.getByTestId('save-bar-hint')).toHaveTextContent('Новую рассылку можно запустить после завершения текущей');
    expect(screen.queryByTestId('broadcast-history')).not.toBeInTheDocument();

    // The page drives the worker step; when it reports the end, the broadcast moves to the history.
    await waitFor(() => expect(api.run).toHaveBeenCalledWith('shop-a'));
    finish();
    await waitFor(() => expect(screen.queryByTestId('broadcast-progress')).not.toBeInTheDocument());
    const item = screen.getByTestId('broadcast-history-item');
    expect(item).toHaveTextContent('Завершена');
    expect(item).toHaveTextContent('Скидки в Noir Vapor 🔥');
    expect(within(item).getByTestId('broadcast-count-sent')).toHaveTextContent('12');
    expect(api.run).toHaveBeenCalledTimes(1);
  });

  it('a repeated "send" of the same message reuses its idempotency key; a changed message gets a new one', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockResolvedValue(view());
    api.start.mockRejectedValue(new AdminApiError(502, 'telegram_unavailable', null));
    renderPage();
    await screen.findByTestId('broadcast-text');
    const keys = () => api.start.mock.calls.map((call) => (call[1] as { idempotencyKey: string }).idempotencyKey);
    const closed = () => waitFor(() => expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument());

    setText('Скидки');
    await sendAndConfirm();
    // The reason is in the bar (it was the page's own notice before the bar existed).
    expect(await barError()).toHaveTextContent('Не отправилось: Telegram сейчас недоступен');
    expect(screen.queryByTestId('broadcast-notice')).not.toBeInTheDocument();
    // Nothing is lost: the message is still in the composer.
    expect(screen.getByTestId('broadcast-text')).toHaveValue('Скидки');
    await closed();

    await sendAndConfirm();
    await waitFor(() => expect(api.start).toHaveBeenCalledTimes(2));
    expect(keys()[1]).toBe(keys()[0]);
    await closed();

    setText('Скидки и подарки');
    await sendAndConfirm();
    await waitFor(() => expect(api.start).toHaveBeenCalledTimes(3));
    expect(keys()[2]).toMatch(UUID);
    expect(keys()[2]).not.toBe(keys()[0]);
  });

  it('counts the message as Telegram sends it: 4096 characters of text, 1024 with a photo; a Premium emoji tag counts as its emoji', async () => {
    api.get.mockResolvedValue(view());
    media.prepareImage.mockImplementation(async (file: File) => file);
    media.uploadBroadcastPhoto.mockResolvedValue(PHOTO);
    renderPage();
    await screen.findByTestId('broadcast-text');
    const tooLong = async (reason: string) => {
      await userEvent.click(barSave());
      expect(await barError()).toHaveTextContent(reason);
      expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument();
    };
    const fits = async () => {
      expect(await openConfirm()).toBeInTheDocument();
      await userEvent.click(screen.getByTestId('broadcast-confirm-cancel'));
      await waitFor(() => expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument());
    };

    setText('x'.repeat(4096));
    await fits();
    setText('x'.repeat(4097));
    expect(screen.getByTestId('broadcast-too-long')).toHaveTextContent('до 4096 символов');
    expect(screen.getByTestId('broadcast-text')).toHaveAttribute('aria-invalid', 'true');
    await tooLong('Telegram принимает сообщения до 4096 символов.');
    // 4094 characters and one Premium emoji: the 54-character tag is sent as the 2-unit emoji inside it.
    setText(`${'x'.repeat(4094)}<tg-emoji emoji-id="${FIRE}">🔥</tg-emoji>`);
    expect(screen.getByTestId('broadcast-counter')).toHaveTextContent('4096 / 4096');
    expect(screen.getByTestId('broadcast-preview-premium-emoji')).toHaveTextContent('🔥');
    await fits();

    // With a photo the text becomes its caption.
    await userEvent.upload(screen.getByTestId('broadcast-photo-input'), new File(['x'], 'photo.png', { type: 'image/png' }));
    await waitFor(() => expect(screen.getByTestId('broadcast-counter')).toHaveTextContent('4096 / 1024'));
    expect(media.prepareImage).toHaveBeenCalledWith(expect.any(File), 'broadcast');
    expect(media.uploadBroadcastPhoto).toHaveBeenCalledWith('shop-a', expect.any(File));
    expect(screen.getByTestId('broadcast-too-long')).toHaveTextContent('подпись до 1024 символов');
    expect(screen.getByTestId('broadcast-preview-photo')).toHaveAttribute('src', `https://cdn.test/${PHOTO}`);
    await tooLong('С фотографией Telegram принимает подпись до 1024 символов');
    setText('x'.repeat(1024));
    await fits();

    // Removing the photo deletes the uploaded file and restores the limit.
    await userEvent.click(screen.getByTestId('broadcast-photo-remove'));
    expect(media.removeBroadcastPhoto).toHaveBeenCalledWith('shop-a', PHOTO);
    expect(screen.getByTestId('broadcast-counter')).toHaveTextContent('1024 / 4096');
    expect(screen.queryByTestId('broadcast-preview-photo')).not.toBeInTheDocument();
  });

  it('a photo and a Premium emoji icon of the button are sent with the message', async () => {
    api.get.mockResolvedValue(view());
    api.start.mockResolvedValue({ ...view({ active: sending, history: [sending] }), replayed: false });
    media.prepareImage.mockImplementation(async (file: File) => file);
    media.uploadBroadcastPhoto.mockResolvedValue(PHOTO);
    renderPage();
    await screen.findByTestId('broadcast-text');
    setText('Новинка');
    await userEvent.upload(screen.getByTestId('broadcast-photo-input'), new File(['x'], 'photo.png', { type: 'image/png' }));
    await screen.findByTestId('broadcast-preview-photo');

    // The button needs a text; its icon is a number. A wrong one is refused with the reason in the bar and a mark on the field.
    const buttonText = screen.getByTestId('broadcast-button-text');
    await userEvent.clear(buttonText);
    expect(buttonText).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('broadcast-button-text-error')).toHaveTextContent('Введите текст кнопки');
    await userEvent.click(barSave());
    expect(await barError()).toHaveTextContent('Введите текст кнопки');
    expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument();
    await userEvent.type(buttonText, '🛍 Каталог');
    expect(buttonText).not.toHaveAttribute('aria-invalid', 'true');
    const emoji = screen.getByTestId('broadcast-button-emoji');
    await userEvent.type(emoji, 'abc');
    expect(screen.getByTestId('broadcast-button-emoji-error')).toBeInTheDocument();
    await userEvent.click(barSave());
    await waitFor(() => expect(screen.getByTestId('save-bar-error')).toHaveTextContent('ID эмодзи — только цифры'));
    expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument();
    await userEvent.clear(emoji);
    await userEvent.type(emoji, FIRE);
    expect(screen.getByTestId('broadcast-preview-button-1')).toHaveTextContent('🛍 Каталог');
    expect(screen.getByTestId('broadcast-preview-button-1-premium')).toBeInTheDocument();
    // What happens for a bot without Telegram Premium is explained next to the field.
    expect(screen.getByTestId('premium-emoji-hint')).toHaveTextContent('рассылка всё равно будет отправлена');

    await sendAndConfirm();
    expect(api.start).toHaveBeenCalledWith('shop-a', {
      idempotencyKey: expect.stringMatching(UUID),
      text: 'Новинка',
      photoPath: PHOTO,
      button: { text: '🛍 Каталог', emojiId: FIRE },
    });
    // A photo that was sent is kept: the server reads it while the broadcast runs.
    await screen.findByTestId('broadcast-progress');
    expect(media.removeBroadcastPhoto).not.toHaveBeenCalledWith('shop-a', PHOTO);
  });

  it('the button needs a public storefront address; a message without the button does not', async () => {
    api.get.mockResolvedValue(view({}, { storefront_url: null }));
    api.start.mockResolvedValue({ ...view({ active: sending, history: [sending] }, { storefront_url: null }), replayed: false });
    renderPage();
    await screen.findByTestId('broadcast-text');
    setText('Скидки');
    expect(screen.getByTestId('broadcast-no-storefront')).toBeInTheDocument();
    await userEvent.click(barSave());
    expect(await barError()).toHaveTextContent('Публичный адрес витрины ещё не настроен');
    expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument();

    await userEvent.click(screen.getByTestId('broadcast-button-toggle'));
    expect(screen.queryByTestId('broadcast-button-text')).not.toBeInTheDocument();
    expect(screen.queryByTestId('broadcast-preview-button-1')).not.toBeInTheDocument();

    await sendAndConfirm();
    expect(api.start).toHaveBeenCalledWith('shop-a', { idempotencyKey: expect.stringMatching(UUID), text: 'Скидки', photoPath: null, button: null });
  });

  it('a running broadcast: opening the page resumes it; progress, the flood-control pause and «Остановить»; the bar waits', async () => {
    const active = broadcast({
      id: 'b-run',
      status: 'sending',
      counts: counts({ pending: 5, sent: 4, failed: 1, blocked: 2 }),
      resume_at: new Date(Date.now() + 60_000).toISOString(),
      completed_at: null,
    });
    const stopped = broadcast({ id: 'b-run', status: 'cancelled', counts: counts({ sent: 4, failed: 1, blocked: 2, cancelled: 5 }) });
    api.get.mockResolvedValue(view({ active, history: [active] }));
    api.run.mockResolvedValue({ ...view({ active, history: [active] }), worker: { state: 'paused', sent: 0 } });
    api.cancel.mockResolvedValue(view({ history: [stopped] }));
    renderPage();

    const progress = await screen.findByTestId('broadcast-progress');
    expect(within(progress).getByTestId('broadcast-progress-total')).toHaveTextContent('7 из 12');
    expect(within(progress).getByRole('progressbar', { name: 'Ход рассылки' })).toHaveAttribute('aria-valuenow', '58');
    expect(within(progress).getByTestId('broadcast-count-sent')).toHaveTextContent('4');
    expect(within(progress).getByTestId('broadcast-count-pending')).toHaveTextContent('5');
    expect(within(progress).getByTestId('broadcast-count-blocked')).toHaveTextContent('2');
    expect(within(progress).getByTestId('broadcast-count-failed')).toHaveTextContent('1');
    expect(within(progress).getByTestId('broadcast-paused')).toHaveTextContent('Telegram попросил сделать паузу');
    await waitFor(() => expect(api.run).toHaveBeenCalledWith('shop-a'));
    // No new broadcast while this one runs: the bar is disabled and says why.
    setText('Ещё одна');
    expect(barSave()).toBeDisabled();
    expect(screen.getByTestId('save-bar-hint')).toHaveTextContent('Новую рассылку можно запустить после завершения текущей');

    await userEvent.click(screen.getByTestId('broadcast-cancel'));
    expect(api.cancel).toHaveBeenCalledWith('shop-a', 'b-run');
    await waitFor(() => expect(screen.queryByTestId('broadcast-progress')).not.toBeInTheDocument());
    expect(screen.getByTestId('broadcast-notice')).toHaveTextContent('Рассылка остановлена');
    const item = screen.getByTestId('broadcast-history-item');
    expect(item).toHaveTextContent('Остановлена');
    expect(within(item).getByTestId('broadcast-count-cancelled')).toHaveTextContent('5');
    expect(barSave()).toBeEnabled();
    expect(screen.getByTestId('save-bar-hint')).toHaveTextContent('Получателей: 12');
  });

  it('tells when sends that failed are waiting for their retry', async () => {
    const active = broadcast({ id: 'b-run', status: 'sending', counts: counts({ pending: 2, sent: 10 }), completed_at: null });
    api.get.mockResolvedValue(view({ active, history: [active] }));
    api.run.mockResolvedValue({ ...view({ active, history: [active] }), worker: { state: 'waiting', sent: 0 } });
    renderPage();
    expect(await screen.findByTestId('broadcast-waiting')).toHaveTextContent('повторим отправку через несколько секунд');
  });

  it('history: «Повторить неудачные» only for a recent broadcast with failed sends; why a broadcast was stopped', async () => {
    const recent = broadcast({ id: 'b-1', counts: counts({ sent: 9, failed: 3 }) });
    const old = broadcast({ id: 'b-2', created_at: new Date(Date.now() - 49 * 3_600_000).toISOString(), counts: counts({ sent: 10, failed: 2 }) });
    const clean = broadcast({ id: 'b-3', photo_path: PHOTO });
    const stopped = broadcast({ id: 'b-4', status: 'cancelled', last_error: 'bot_changed', counts: counts({ sent: 0, cancelled: 12 }) });
    const retrying = broadcast({ id: 'b-1', status: 'sending', counts: counts({ pending: 3, sent: 9 }), completed_at: null });
    api.get.mockResolvedValue(view({ history: [recent, old, clean, stopped] }));
    api.retry.mockResolvedValue({ ...view({ active: retrying, history: [retrying, old, clean, stopped] }), retried: 3 });
    renderPage();

    const items = await screen.findAllByTestId('broadcast-history-item');
    expect(items).toHaveLength(4);
    expect(within(items[0]!).getByTestId('broadcast-retry')).toHaveTextContent('Повторить неудачные (3)');
    // Older than two days, or nothing failed: no retry.
    expect(within(items[1]!).queryByTestId('broadcast-retry')).not.toBeInTheDocument();
    expect(within(items[1]!).getByTestId('broadcast-count-failed')).toHaveTextContent('2');
    expect(within(items[2]!).queryByTestId('broadcast-retry')).not.toBeInTheDocument();
    expect(items[2]).toHaveTextContent('с фото');
    expect(items[3]).toHaveTextContent('Остановлена');
    expect(items[3]).toHaveTextContent('Бот магазина был заменён или отключён');

    await userEvent.click(within(items[0]!).getByTestId('broadcast-retry'));
    expect(api.retry).toHaveBeenCalledWith('shop-a', 'b-1');
    expect(await screen.findByTestId('broadcast-notice')).toHaveTextContent('Повторяем отправку: 3.');
    expect(await screen.findByTestId('broadcast-progress')).toBeInTheDocument();
    expect(screen.getAllByTestId('broadcast-history-item')).toHaveLength(3);
    await waitFor(() => expect(api.run).toHaveBeenCalledWith('shop-a'));
  });
});

describe('BroadcastPage — «Отправить» на панели', () => {
  it('нижней кнопки нет: одна панель в режиме «Отправить», подсказка с числом получателей', async () => {
    api.get.mockResolvedValue(view());
    renderPage();
    await screen.findByTestId('broadcast-text');
    expect(screen.queryByTestId('broadcast-send')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Отправить рассылку/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Отправить' })).toHaveLength(1);
    expect(screen.getByTestId('save-bar-hint')).toHaveTextContent('Получателей: 12');
    // The bar sits above the form.
    expect(screen.getByTestId('save-bar').compareDocumentPosition(screen.getByTestId('broadcast-text')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('панели нет, пока идёт загрузка; она появляется вместе с формой', async () => {
    let resolve!: (v: BroadcastView) => void;
    api.get.mockReturnValueOnce(new Promise<BroadcastView>((r) => (resolve = r)));
    renderPage();
    expect(screen.getByText('Загрузка…')).toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
    await act(async () => resolve(view()));
    expect(await screen.findByTestId('save-bar')).toBeInTheDocument();
  });

  it('ошибка загрузки: панели нет', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockRejectedValue(new AdminApiError(400, 'bad_request', null));
    renderPage();
    expect(await screen.findByText('Не удалось загрузить данные')).toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });

  it('dirty по тексту и по фото; одни пробелы — не сообщение', async () => {
    api.get.mockResolvedValue(view());
    media.prepareImage.mockImplementation(async (file: File) => file);
    media.uploadBroadcastPhoto.mockResolvedValue(PHOTO);
    renderPage();
    await screen.findByTestId('broadcast-text');
    setText('   \n ');
    expect(barStatus()).toHaveTextContent('Напишите сообщение');
    expect(barSave()).toBeDisabled();
    setText('Привет');
    expect(barStatus()).toHaveTextContent('Сообщение готово к отправке');
    expect(barSave()).toBeEnabled();
    setText('');
    expect(barStatus()).toHaveTextContent('Напишите сообщение');

    // A photo alone is already a message (and is refused without a text on the click).
    await userEvent.upload(screen.getByTestId('broadcast-photo-input'), new File(['x'], 'photo.png', { type: 'image/png' }));
    await screen.findByTestId('broadcast-preview-photo');
    expect(barStatus()).toHaveTextContent('Сообщение готово к отправке');
    await userEvent.click(barSave());
    expect(await barError()).toHaveTextContent('Не отправилось: Введите текст сообщения');
    expect(screen.getByTestId('broadcast-text')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('broadcast-text-error')).toHaveTextContent('Введите текст сообщения');
    expect(screen.getByTestId('broadcast-text')).toHaveFocus();
    expect(api.start).not.toHaveBeenCalled();
  });

  it('красная подсказка «Введите текст сообщения» только после попытки отправить', async () => {
    api.get.mockResolvedValue(view());
    renderPage();
    const text = await screen.findByTestId('broadcast-text');
    expect(text).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByTestId('broadcast-text-error')).not.toBeInTheDocument();
    setText('x');
    setText('');
    expect(screen.queryByTestId('broadcast-text-error')).not.toBeInTheDocument();
    // A refused or backed-out attempt counts: from then on an empty text is marked.
    setText('текст');
    await userEvent.click(barSave());
    await userEvent.click(await screen.findByTestId('broadcast-confirm-cancel'));
    setText('');
    expect(screen.getByTestId('broadcast-text-error')).toBeInTheDocument();
  });

  it('«Отмена» в окне: панель снова «готово к отправке», рассылка не запущена, «Рассылка запущена» нет, текст на месте', async () => {
    api.get.mockResolvedValue(view());
    renderPage();
    await screen.findByTestId('broadcast-text');
    setText('Скидки');
    await openConfirm();
    await userEvent.click(screen.getByTestId('broadcast-confirm-cancel'));
    await waitFor(() => expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сообщение готово к отправке'));
    expect(barStatus()).not.toHaveTextContent('Рассылка запущена');
    expect(screen.queryByTestId('save-bar-error')).not.toBeInTheDocument();
    expect(api.start).not.toHaveBeenCalled();
    expect(screen.getByTestId('broadcast-text')).toHaveValue('Скидки');
    expect(barSave()).toBeEnabled();

    // Esc is the same «Отмена»; and it can be sent afterwards.
    await openConfirm();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сообщение готово к отправке'));
    expect(api.start).not.toHaveBeenCalled();

    // Отмена не оставляет за собой фазу «сохранено»: стёрли текст — «Напишите сообщение», а не «Рассылка запущена».
    setText('');
    expect(barStatus()).toHaveTextContent('Напишите сообщение');
    expect(barStatus()).not.toHaveTextContent('Рассылка запущена');
  });

  it('успех: «Рассылка запущена» на панели, форма очищена, затем «Напишите сообщение»', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    api.get.mockResolvedValue(view());
    api.start.mockResolvedValue({ ...view({ active: sending, history: [sending] }), replayed: false });
    renderPage();
    await screen.findByTestId('broadcast-text');
    setText('Скидки');
    await user.click(barSave());
    await user.click(await screen.findByTestId('broadcast-confirm-ok'));
    await waitFor(() => expect(barStatus()).toHaveTextContent('Рассылка запущена'));
    expect(screen.getByTestId('broadcast-text')).toHaveValue('');
    expect(screen.queryByTestId('save-bar-reset')).not.toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(SAVED_VISIBLE_MS + 50);
    });
    expect(barStatus()).toHaveTextContent('Напишите сообщение');
  });

  it('сбой запуска: причина в панели, текст сообщения остался, окно закрыто, уведомление ошибку не дублирует', async () => {
    const { AdminApiError } = await vi.importActual<typeof FunctionsApi>('../functions-api');
    api.get.mockResolvedValue(view());
    api.start.mockRejectedValue(new AdminApiError(502, 'telegram_unavailable', null));
    renderPage();
    await screen.findByTestId('broadcast-text');
    setText('Скидки сегодня');
    await sendAndConfirm();
    expect(await barError()).toHaveTextContent('Не отправилось: Telegram сейчас недоступен. Повторите позже.');
    await waitFor(() => expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument());
    expect(screen.getByTestId('broadcast-text')).toHaveValue('Скидки сегодня');
    expect(screen.queryByTestId('broadcast-notice')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('save-bar')).getAllByRole('alert')).toHaveLength(1);
    expect(barSave()).toHaveTextContent('Повторить');
    expect(barSave()).toBeEnabled();
  });

  it('Ctrl+S не отправляет и не открывает окно, но браузерное «Сохранить страницу» не появляется', async () => {
    api.get.mockResolvedValue(view());
    renderPage();
    await screen.findByTestId('broadcast-text');
    setText('Скидки');
    expect(fireEvent.keyDown(document, { code: 'KeyS', key: 's', ctrlKey: true })).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument();
    expect(api.start).not.toHaveBeenCalled();
    expect(barStatus()).toHaveTextContent('Сообщение готово к отправке');
  });

  it('Enter в поле кнопки и в поле ID эмодзи ничего не отправляет и не открывает окно; в тексте — перенос строки', async () => {
    api.get.mockResolvedValue(view());
    renderPage();
    await screen.findByTestId('broadcast-text');
    setText('Скидки');
    await userEvent.type(screen.getByTestId('broadcast-button-text'), '{Enter}');
    await userEvent.type(screen.getByTestId('broadcast-button-emoji'), `${FIRE}{Enter}`);
    expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument();
    expect(api.start).not.toHaveBeenCalled();
    await userEvent.type(screen.getByTestId('broadcast-text'), '{Enter}ещё');
    expect(screen.getByTestId('broadcast-text')).toHaveValue('Скидки\nещё');
    expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument();
  });

  it('«Очистить» убирает текст и фото (файл удаляется), настройки кнопки остаются', async () => {
    api.get.mockResolvedValue(view());
    media.prepareImage.mockImplementation(async (file: File) => file);
    media.uploadBroadcastPhoto.mockResolvedValue(PHOTO);
    renderPage();
    await screen.findByTestId('broadcast-text');
    setText('Скидки');
    const buttonText = screen.getByTestId('broadcast-button-text');
    await userEvent.clear(buttonText);
    await userEvent.type(buttonText, 'Каталог');
    await userEvent.type(screen.getByTestId('broadcast-button-emoji'), FIRE);
    await userEvent.upload(screen.getByTestId('broadcast-photo-input'), new File(['x'], 'photo.png', { type: 'image/png' }));
    await screen.findByTestId('broadcast-preview-photo');

    const reset = screen.getByRole('button', { name: 'Очистить сообщение' });
    expect(reset).toHaveTextContent('Очистить');
    await userEvent.click(reset);
    expect(screen.getByTestId('broadcast-text')).toHaveValue('');
    expect(screen.queryByTestId('broadcast-preview-photo')).not.toBeInTheDocument();
    expect(media.removeBroadcastPhoto).toHaveBeenCalledWith('shop-a', PHOTO);
    expect(screen.getByTestId('broadcast-button-text')).toHaveValue('Каталог');
    expect(screen.getByTestId('broadcast-button-emoji')).toHaveValue(FIRE);
    expect(screen.getByTestId('broadcast-button-toggle')).toBeChecked();
    expect(barStatus()).toHaveTextContent('Напишите сообщение');
    expect(api.start).not.toHaveBeenCalled();
  });

  it('пока фото загружается, панель заблокирована', async () => {
    api.get.mockResolvedValue(view());
    media.prepareImage.mockImplementation(async (file: File) => file);
    let finish!: (path: string) => void;
    media.uploadBroadcastPhoto.mockReturnValue(new Promise<string>((r) => (finish = r)));
    renderPage();
    await screen.findByTestId('broadcast-text');
    setText('Скидки');
    expect(barSave()).toBeEnabled();
    await userEvent.upload(screen.getByTestId('broadcast-photo-input'), new File(['x'], 'photo.png', { type: 'image/png' }));
    await waitFor(() => expect(barSave()).toBeDisabled());
    await act(async () => finish(PHOTO));
    await waitFor(() => expect(barSave()).toBeEnabled());
  });

  it('выход со страницы с текстом: «Выйти без отправки?» без кнопки «Сохранить»; «Остаться» остаётся, «Выйти» уходит и ничего не отправляет', async () => {
    api.get.mockResolvedValue(view());
    const router = renderPage();
    await screen.findByTestId('broadcast-text');
    setText('Скидки');
    await act(async () => void router.navigate(`${BASE}/other`));
    const dialog = await screen.findByTestId('unsaved-dialog');
    expect(within(dialog).getByText('Выйти без отправки?')).toBeInTheDocument();
    expect(within(dialog).getByText('Сообщение не отправлено.')).toBeInTheDocument();
    expect(screen.queryByTestId('unsaved-save')).not.toBeInTheDocument();
    expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('unsaved-stay'));
    await waitFor(() => expect(screen.queryByTestId('unsaved-dialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe(`${BASE}/broadcast`);
    expect(screen.getByTestId('broadcast-text')).toHaveValue('Скидки');

    await act(async () => void router.navigate(`${BASE}/other`));
    await userEvent.click(await screen.findByTestId('unsaved-discard'));
    expect(await screen.findByText('Другая страница')).toBeInTheDocument();
    expect(api.start).not.toHaveBeenCalled();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });

  it('пустая форма уходит без вопросов', async () => {
    api.get.mockResolvedValue(view());
    const router = renderPage();
    await screen.findByTestId('broadcast-text');
    await act(async () => void router.navigate(`${BASE}/other`));
    expect(await screen.findByText('Другая страница')).toBeInTheDocument();
    expect(screen.queryByTestId('unsaved-dialog')).not.toBeInTheDocument();
  });
});
