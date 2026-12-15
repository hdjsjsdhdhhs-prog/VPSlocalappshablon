import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Profiler, useEffect, useState } from 'react';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SAVE_LABELS,
  SAVE_CANCELLED,
  SAVED_VISIBLE_MS,
  useSaveBar,
  useSaveBarApi,
  useSaveBarView,
  type SaveBarApi,
  type SaveBarConfig,
} from './save-bar-context';
import { SaveBar } from './SaveBar';
import { SaveBarProvider } from './SaveBarProvider';

/**
 * The «Отправить» mode of the bar (`labels`, `leaveGuard`, `hotkey`, `SAVE_CANCELLED`) and the proof that a page which does not use
 * it gets the bar it always had. The page here is a tiny «message» form; its confirmation is whatever `onSave` does.
 */

// The wording the «Рассылка» page will pass (the task fixes it; the tests use the same).
const SEND_LABELS = {
  clean: 'Напишите сообщение',
  dirty: 'Сообщение готово к отправке',
  dirtyShort: 'Готово к отправке',
  saving: 'Отправляем…',
  saved: 'Рассылка запущена',
  savedShort: 'Запущена',
  error: 'Не отправилось',
  reset: 'Очистить',
  resetAria: 'Очистить сообщение',
};

interface PageProps {
  initialDirty?: boolean;
  /** What «Отправить» does; `SAVE_CANCELLED` = the user said «Отмена» in the confirmation. */
  onSend?: () => Promise<unknown>;
  config?: Partial<SaveBarConfig>;
  /** Called with the api on every render, so a test can call `save()` directly. */
  apiRef?: { current: SaveBarApi | null };
}

function MessagePage({ initialDirty = false, onSend = async () => undefined, config, apiRef }: PageProps) {
  const [dirty, setDirty] = useState(initialDirty);
  const api = useSaveBarApi();
  useEffect(() => {
    if (apiRef) apiRef.current = api;
  }, [apiRef, api]);
  useSaveBar({
    dirty,
    onSave: async () => {
      const result = await onSend();
      // A cancelled confirmation sends nothing: the form keeps the message.
      if (result !== SAVE_CANCELLED) setDirty(false);
      return result;
    },
    onReset: () => setDirty(false),
    ...config,
  });
  return (
    <div>
      <input aria-label="Сообщение" />
      <button type="button" onClick={() => setDirty(true)}>
        Написать
      </button>
    </div>
  );
}

function Shell() {
  return (
    <SaveBarProvider>
      <SaveBar />
      <div data-save-scope="">
        <Outlet />
      </div>
    </SaveBarProvider>
  );
}

function setup(props: PageProps = {}) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <Shell />,
        children: [
          { index: true, element: <MessagePage {...props} /> },
          { path: 'other', element: <p>Другая страница</p> },
        ],
      },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const status = () => screen.getByTestId('save-bar-status');
const saveButton = () => screen.getByTestId('save-bar-save');
const write = () => userEvent.click(screen.getByRole('button', { name: 'Написать' }));

function deferred<T = unknown>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('режим «Отправить»: тексты состояний', () => {
  it('чисто: «Напишите сообщение» и на телефоне, и от 640 px; главная кнопка «Отправить», отмены нет', () => {
    setup({ config: { labels: SEND_LABELS, saveLabel: 'Отправить' } });
    const spans = within(status()).getAllByText('Напишите сообщение');
    expect(spans).toHaveLength(2);
    expect(spans[0]).toHaveClass('sm:hidden');
    expect(spans[1]).toHaveClass('hidden', 'sm:inline');
    expect(saveButton()).toHaveTextContent('Отправить');
    expect(saveButton()).toBeDisabled();
    expect(screen.queryByTestId('save-bar-reset')).not.toBeInTheDocument();
  });

  it('есть текст: «Готово к отправке» на телефоне, «Сообщение готово к отправке» от 640 px, кнопка «Очистить»', async () => {
    setup({ config: { labels: SEND_LABELS, saveLabel: 'Отправить' } });
    await write();
    expect(within(status()).getByText('Готово к отправке')).toHaveClass('sm:hidden');
    expect(within(status()).getByText('Сообщение готово к отправке')).toHaveClass('hidden', 'sm:inline');
    expect(saveButton()).toBeEnabled();
    const reset = screen.getByRole('button', { name: 'Очистить сообщение' });
    expect(reset).toBe(screen.getByTestId('save-bar-reset'));
    expect(reset).toHaveTextContent('Очистить');
    expect(screen.queryByRole('button', { name: 'Отменить изменения' })).not.toBeInTheDocument();
    expect(within(reset).queryByText('Отменить')).not.toBeInTheDocument();
  });

  it('отправка: «Отправляем…» в панели и на кнопке; затем «Запущена» (телефон) / «Рассылка запущена»; через 3 с снова «Напишите сообщение»', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const gate = deferred();
    setup({ initialDirty: true, onSend: () => gate.promise, config: { labels: SEND_LABELS, saveLabel: 'Отправить' } });

    await user.click(saveButton());
    expect(status()).toHaveTextContent('Отправляем…');
    expect(within(saveButton()).getByText('Отправляем…')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    expect(screen.getByTestId('save-bar')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('save-bar-reset')).toBeDisabled();

    await act(async () => gate.resolve(undefined));
    await waitFor(() => expect(status()).toHaveTextContent('Рассылка запущена'));
    expect(within(status()).getByText('Запущена')).toHaveClass('sm:hidden');
    expect(within(status()).getByText('Рассылка запущена')).toHaveClass('hidden', 'sm:inline');

    await act(async () => {
      vi.advanceTimersByTime(SAVED_VISIBLE_MS + 50);
    });
    expect(status()).toHaveTextContent('Напишите сообщение');
  });

  it('ошибка: «Не отправилось: причина» в одном alert, короткая подпись на телефоне, причина второй строкой и в title', async () => {
    setup({ initialDirty: true, onSend: () => Promise.reject(new Error('Нет получателей')), config: { labels: SEND_LABELS } });
    await userEvent.click(saveButton());
    const alert = await screen.findByRole('alert');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(alert).toHaveTextContent('Не отправилось: Нет получателей');
    expect(alert).not.toHaveTextContent('Не сохранилось');
    expect(within(alert).getByText('Не отправилось')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTitle('Не отправилось: Нет получателей')).toBeInTheDocument();
    expect(screen.getByTestId('save-bar-error-detail')).toHaveTextContent('Нет получателей');
    expect(saveButton()).toHaveTextContent('Повторить');
  });

  it('тексты, которых страница не задала, остаются прежними', async () => {
    setup({ config: { labels: { dirty: 'Черновик есть' } } });
    expect(status()).toHaveTextContent('Все изменения сохранены');
    await write();
    expect(within(status()).getByText('Черновик есть')).toBeInTheDocument();
    // `dirtyShort` was not given: the phone text is the default one.
    expect(within(status()).getByText('Есть изменения')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отменить изменения' })).toHaveTextContent('Отменить');
  });
});

describe('SAVE_CANCELLED: отказ в окне подтверждения', () => {
  it('«Отмена» в окне: панель возвращается в «готово к отправке», без «Запущена», без ошибки; save() отвечает false', async () => {
    const apiRef: { current: SaveBarApi | null } = { current: null };
    const onSend = vi.fn().mockResolvedValue(SAVE_CANCELLED);
    setup({ initialDirty: true, onSend, apiRef, config: { labels: SEND_LABELS, saveLabel: 'Отправить' } });

    await userEvent.click(saveButton());
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(status()).toHaveTextContent('Сообщение готово к отправке'));
    expect(status()).not.toHaveTextContent('Рассылка запущена');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByTestId('save-bar-error')).not.toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
    expect(saveButton()).toHaveTextContent('Отправить');
    expect(screen.getByTestId('save-bar')).toHaveAttribute('aria-busy', 'false');

    let answer: boolean | undefined;
    await act(async () => {
      answer = await apiRef.current!.save();
    });
    expect(answer).toBe(false);
    expect(status()).toHaveTextContent('Сообщение готово к отправке');
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  it('«Сохранено» после отмены не появляется и позже (таймер не заведён)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    setup({ initialDirty: true, onSend: async () => SAVE_CANCELLED, config: { labels: SEND_LABELS } });
    await user.click(saveButton());
    await waitFor(() => expect(status()).toHaveTextContent('Сообщение готово к отправке'));
    await act(async () => {
      vi.advanceTimersByTime(SAVED_VISIBLE_MS + 50);
    });
    expect(status()).toHaveTextContent('Сообщение готово к отправке');
  });

  it('пока окно открыто, панель в «Отправляем…», кнопка заблокирована, повторный клик и Enter второй раз не вызывают; после отмены можно отправить снова', async () => {
    const gate = deferred();
    const onSend = vi.fn().mockReturnValueOnce(gate.promise).mockResolvedValue(undefined);
    setup({ initialDirty: true, onSend, config: { labels: SEND_LABELS } });

    await userEvent.click(saveButton());
    expect(status()).toHaveTextContent('Отправляем…');
    expect(saveButton()).toBeDisabled();
    await userEvent.click(saveButton());
    fireEvent.keyDown(document, { code: 'KeyS', key: 's', ctrlKey: true });
    expect(onSend).toHaveBeenCalledTimes(1);

    await act(async () => gate.resolve(SAVE_CANCELLED));
    await waitFor(() => expect(status()).toHaveTextContent('Сообщение готово к отправке'));
    await userEvent.click(saveButton());
    await waitFor(() => expect(status()).toHaveTextContent('Рассылка запущена'));
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  it('успех после окна: «Рассылка запущена», форма очищена — страница снова «чистая»', async () => {
    const gate = deferred();
    setup({ initialDirty: true, onSend: () => gate.promise, config: { labels: SEND_LABELS } });
    await userEvent.click(saveButton());
    await act(async () => gate.resolve('ok'));
    await waitFor(() => expect(status()).toHaveTextContent('Рассылка запущена'));
    expect(saveButton()).toBeDisabled();
    expect(screen.queryByTestId('save-bar-reset')).not.toBeInTheDocument();
  });

  it('сбой после окна: причина в панели, «Повторить»; отмена при повторе возвращает «готово к отправке» без ошибки', async () => {
    const onSend = vi.fn().mockRejectedValueOnce(new Error('Сеть недоступна')).mockResolvedValueOnce(SAVE_CANCELLED);
    setup({ initialDirty: true, onSend, config: { labels: SEND_LABELS } });
    await userEvent.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Не отправилось: Сеть недоступна');
    await userEvent.click(saveButton());
    await waitFor(() => expect(status()).toHaveTextContent('Сообщение готово к отправке'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('форма невалидна: отказ с текстом сразу, без окна; после исправления второй клик доходит до окна', async () => {
    let valid = false;
    const confirmation = deferred();
    const onSend = vi.fn(async () => {
      if (!valid) throw new Error('Введите текст сообщения');
      return confirmation.promise;
    });
    setup({ initialDirty: true, onSend, config: { labels: SEND_LABELS } });
    await userEvent.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Не отправилось: Введите текст сообщения');
    valid = true;
    await userEvent.click(saveButton());
    await waitFor(() => expect(status()).toHaveTextContent('Отправляем…'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await act(async () => confirmation.resolve(SAVE_CANCELLED));
    await waitFor(() => expect(status()).toHaveTextContent('Сообщение готово к отправке'));
  });

  it('страницу покинули, пока окно открыто: ответ «Отмена» ничего не обновляет и ничего не ломает', async () => {
    const gate = deferred();
    const router = setup({ initialDirty: true, onSend: () => gate.promise, config: { labels: SEND_LABELS, leaveGuard: 'discard' } });
    await userEvent.click(saveButton());
    await act(async () => void router.navigate('/other'));
    await userEvent.click(await screen.findByTestId('unsaved-discard'));
    expect(await screen.findByText('Другая страница')).toBeInTheDocument();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
    await act(async () => gate.resolve(SAVE_CANCELLED));
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
    expect(screen.getByText('Другая страница')).toBeInTheDocument();
  });
});

describe('leaveGuard', () => {
  const pathname = (router: ReturnType<typeof setup>) => router.state.location.pathname;
  const goOther = (router: ReturnType<typeof setup>) => act(async () => void (await router.navigate('/other')));

  it('discard: «Выйти без отправки?», «Сообщение не отправлено.», две кнопки, кнопки отправки нет', async () => {
    const router = setup({ initialDirty: true, config: { labels: SEND_LABELS, leaveGuard: 'discard' } });
    await goOther(router);
    const dialog = await screen.findByTestId('unsaved-dialog');
    expect(within(dialog).getByText('Выйти без отправки?')).toBeInTheDocument();
    expect(within(dialog).getByText('Сообщение не отправлено.')).toBeInTheDocument();
    expect(screen.getByTestId('unsaved-stay')).toHaveTextContent('Остаться');
    expect(screen.getByTestId('unsaved-discard')).toHaveTextContent('Выйти');
    expect(screen.queryByTestId('unsaved-save')).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument();
    expect(pathname(router)).toBe('/');
    // «Остаться» is the default: it is the first thing in the dialog and holds the focus.
    expect(screen.getByTestId('unsaved-stay')).toHaveFocus();
  });

  it('discard: «Остаться» и Esc остаются (ничего не отправлено), «Выйти» уходит без отправки', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    const router = setup({ initialDirty: true, onSend, config: { labels: SEND_LABELS, leaveGuard: 'discard' } });
    await goOther(router);
    await userEvent.click(await screen.findByTestId('unsaved-stay'));
    await waitFor(() => expect(screen.queryByTestId('unsaved-dialog')).not.toBeInTheDocument());
    expect(pathname(router)).toBe('/');
    expect(status()).toHaveTextContent('Сообщение готово к отправке');

    await goOther(router);
    await screen.findByTestId('unsaved-dialog');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('unsaved-dialog')).not.toBeInTheDocument());
    expect(pathname(router)).toBe('/');

    await goOther(router);
    await userEvent.click(await screen.findByTestId('unsaved-discard'));
    await waitFor(() => expect(pathname(router)).toBe('/other'));
    expect(onSend).not.toHaveBeenCalled();
  });

  it('discard: чистая страница уходит без вопросов', async () => {
    const router = setup({ config: { labels: SEND_LABELS, leaveGuard: 'discard' } });
    await goOther(router);
    expect(pathname(router)).toBe('/other');
    expect(screen.queryByTestId('unsaved-dialog')).not.toBeInTheDocument();
  });

  it('по умолчанию окно прежнее: «Сохранить изменения?», «Остаться / Не сохранять / Сохранить»', async () => {
    const router = setup({ initialDirty: true });
    await goOther(router);
    const dialog = await screen.findByTestId('unsaved-dialog');
    expect(within(dialog).getByText('Сохранить изменения?')).toBeInTheDocument();
    expect(within(dialog).getByText('На странице есть несохранённые изменения.')).toBeInTheDocument();
    expect(screen.getByTestId('unsaved-stay')).toHaveTextContent('Остаться');
    expect(screen.getByTestId('unsaved-discard')).toHaveTextContent('Не сохранять');
    expect(screen.getByTestId('unsaved-save')).toHaveTextContent('Сохранить');
    expect(within(dialog).getAllByRole('button')).toHaveLength(3);
  });

  it('beforeunload при несохранённом тексте остаётся в обоих режимах', async () => {
    setup({ config: { labels: SEND_LABELS, leaveGuard: 'discard' } });
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    await write();
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });
});

describe('hotkey', () => {
  const press = () => fireEvent.keyDown(document, { code: 'KeyS', key: 's', ctrlKey: true });

  it('hotkey: false — Ctrl+S ничего не отправляет, но «Сохранить страницу» браузера не открывается', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    setup({ initialDirty: true, onSend, config: { hotkey: false } });
    expect(press()).toBe(false); // default prevented
    expect(fireEvent.keyDown(document, { code: 'KeyS', key: 'ы', metaKey: true })).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onSend).not.toHaveBeenCalled();
    expect(status()).toHaveTextContent('Есть несохранённые изменения');
  });

  it('по умолчанию Ctrl+S сохраняет', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    setup({ initialDirty: true, onSend });
    expect(press()).toBe(false);
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
  });

  it('hotkey: true явно — то же, что по умолчанию', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    setup({ initialDirty: true, onSend, config: { hotkey: true } });
    press();
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
  });
});

describe('значения по умолчанию: страница без новых полей получает прежнюю панель', () => {
  /** The bar's markup in the clean, dirty, saved and error states, for a config. */
  async function barStates(config: Partial<SaveBarConfig> | undefined): Promise<string[]> {
    const html: string[] = [];
    const onSend = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Причина')).mockRejectedValue(new Error('Причина'));
    const { unmount } = render(
      <SaveBarProvider>
        <SaveBar />
        <MessagePage onSend={onSend} config={config} />
      </SaveBarProvider>,
    );
    const bar = () => screen.getByTestId('save-bar').outerHTML;
    html.push(bar());
    await userEvent.click(screen.getByRole('button', { name: 'Написать' }));
    html.push(bar());
    await userEvent.click(saveButton());
    await waitFor(() => expect(status()).toHaveTextContent('Сохранено'));
    html.push(bar());
    await userEvent.click(screen.getByRole('button', { name: 'Написать' }));
    await userEvent.click(saveButton());
    await screen.findByRole('alert');
    html.push(bar());
    unmount();
    return html;
  }

  it('без полей и с явно заданными значениями по умолчанию разметка панели совпадает до байта в четырёх состояниях', async () => {
    const plain = await barStates(undefined);
    const explicit = await barStates({ labels: DEFAULT_SAVE_LABELS, leaveGuard: 'save', hotkey: true });
    expect(plain).toHaveLength(4);
    expect(explicit).toEqual(plain);
    // And it is the wording the bar always had.
    expect(plain[0]).toContain('Все изменения сохранены');
    expect(plain[1]).toContain('Есть несохранённые изменения');
    expect(plain[1]).toContain('Есть изменения');
    expect(plain[1]).toContain('aria-label="Отменить изменения"');
    expect(plain[2]).toContain('Сохранено');
    expect(plain[3]).toContain('Не сохранилось: Причина');
  });

  it('пустой объект labels тоже ничего не меняет', async () => {
    expect(await barStates({ labels: {} })).toEqual(await barStates(undefined));
  });
});

describe('обновление панели при смене текстов', () => {
  it('смена одного текста обновляет панель на месте', async () => {
    function Page() {
      const [word, setWord] = useState('Готово');
      useSaveBar({ dirty: true, onSave: async () => undefined, labels: { dirty: word, dirtyShort: word } });
      return (
        <button type="button" onClick={() => setWord('Другое')}>
          Сменить
        </button>
      );
    }
    render(
      <SaveBarProvider>
        <SaveBar />
        <Page />
      </SaveBarProvider>,
    );
    expect(within(status()).getAllByText('Готово')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Сменить' }));
    expect(within(status()).getAllByText('Другое')).toHaveLength(2);
    expect(within(status()).queryByText('Готово')).not.toBeInTheDocument();
  });

  it('новый объект labels с теми же строками на каждой перерисовке страницы не перерисовывает панель', async () => {
    const commits = { page: 0, bar: 0 };
    function Probe() {
      useSaveBarView();
      return null;
    }
    function Page() {
      const [, setTick] = useState(0);
      // A brand-new `labels` object (and a brand-new `config`) on every render, the same texts.
      useSaveBar({ dirty: true, onSave: async () => undefined, labels: { ...SEND_LABELS }, leaveGuard: 'discard', hotkey: false });
      return (
        <button type="button" onClick={() => setTick((t) => t + 1)}>
          Перерисовать
        </button>
      );
    }
    render(
      <SaveBarProvider>
        <Profiler id="bar" onRender={() => void (commits.bar += 1)}>
          <Probe />
        </Profiler>
        <Profiler id="page" onRender={() => void (commits.page += 1)}>
          <Page />
        </Profiler>
      </SaveBarProvider>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Перерисовать' })).toBeInTheDocument());
    const barBefore = commits.bar;
    const pageBefore = commits.page;
    for (let i = 0; i < 5; i += 1) await userEvent.click(screen.getByRole('button', { name: 'Перерисовать' }));
    expect(commits.page - pageBefore).toBe(5);
    expect(commits.bar).toBe(barBefore);
  });
});
