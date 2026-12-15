import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Profiler, useState } from 'react';
import { createMemoryRouter, MemoryRouter, Outlet, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { SAVED_VISIBLE_MS, deriveStatus, useSaveBar, useSaveBarView } from './save-bar-context';
import { SaveBar } from './SaveBar';
import { SaveBarProvider } from './SaveBarProvider';

interface PageProps {
  initialDirty?: boolean;
  onSave?: () => Promise<unknown>;
  onReset?: () => void;
  noReset?: boolean;
  hint?: string;
  saveLabel?: string;
  /** Marks the field invalid, like a form with a bad value. */
  invalid?: boolean;
}

function FormPage({ initialDirty = false, onSave = async () => undefined, onReset, noReset, hint, saveLabel, invalid }: PageProps) {
  const [dirty, setDirty] = useState(initialDirty);
  const [, setTick] = useState(0);
  // Every render of this page makes brand-new `onSave` / `onReset` closures.
  useSaveBar({
    dirty,
    onSave: async () => {
      await onSave();
      setDirty(false);
    },
    onReset: noReset
      ? undefined
      : () => {
          onReset?.();
          setDirty(false);
        },
    hint,
    saveLabel,
  });
  return (
    <div>
      <input aria-label="Поле" aria-invalid={invalid || undefined} />
      <button type="button" onClick={() => setDirty(true)}>
        Изменить
      </button>
      <button type="button" onClick={() => setTick((t) => t + 1)}>
        Перерисовать
      </button>
    </div>
  );
}

function Shell() {
  return (
    <SaveBarProvider>
      <SaveBar />
      <input aria-label="Вне содержимого" aria-invalid="true" />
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
          { index: true, element: <FormPage {...props} /> },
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
const makeDirty = () => userEvent.click(screen.getByRole('button', { name: 'Изменить' }));

function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('deriveStatus', () => {
  it.each([
    ['idle', false, 'clean'],
    ['idle', true, 'dirty'],
    ['saving', true, 'saving'],
    ['saving', false, 'saving'],
    ['saved', false, 'saved'],
    ['saved', true, 'dirty'],
    ['error', true, 'error'],
    ['error', false, 'clean'],
  ] as const)('%s + dirty=%s → %s', (phase, dirty, expected) => {
    expect(deriveStatus(phase, dirty)).toBe(expected);
  });
});

describe('состояния панели и дословные тексты', () => {
  it('clean: «Все изменения сохранены», «Сохранить» недоступна, отмены нет', () => {
    setup();
    expect(status()).toHaveTextContent('Все изменения сохранены');
    expect(saveButton()).toBeDisabled();
    expect(saveButton()).toHaveTextContent('Сохранить');
    expect(screen.queryByTestId('save-bar-reset')).not.toBeInTheDocument();
  });

  it('dirty: «Есть несохранённые изменения», доступны «Сохранить» и «Отменить»', async () => {
    setup();
    await makeDirty();
    expect(status()).toHaveTextContent('Есть несохранённые изменения');
    expect(saveButton()).toBeEnabled();
    const cancel = screen.getByRole('button', { name: 'Отменить изменения' });
    expect(cancel).toBeEnabled();
    expect(cancel).toHaveTextContent('Отменить');
  });

  it('телефон: короткие подписи в отдельных элементах, полные — от 640 px', async () => {
    setup();
    await makeDirty();
    const short = within(status()).getByText('Есть изменения');
    const full = within(status()).getByText('Есть несохранённые изменения');
    expect(short).toHaveClass('sm:hidden');
    expect(full).toHaveClass('hidden', 'sm:inline');
  });

  it('«Отменить» на телефоне — кнопка-иконка 44×44 с именем, «Сохранить» — 104 px, от 640 px — 128 px', async () => {
    setup();
    await makeDirty();
    const cancel = screen.getByTestId('save-bar-reset');
    expect(cancel).toHaveClass('size-11', 'sm:w-auto');
    expect(cancel.querySelector('svg')).toHaveClass('sm:hidden');
    expect(saveButton()).toHaveClass('h-11', 'w-[104px]', 'sm:w-32');
    // 44 px tall up to 1023 px (touch targets); the compact 36 px only on a desktop.
    expect(saveButton()).toHaveClass('lg:h-9');
    expect(cancel).toHaveClass('lg:h-9');
  });

  it('тестовые идентификаторы: корень, подпись, подсказка, «Сохранить», «Отменить» (e2e и снимки опираются на них)', async () => {
    setup({ hint: 'Изменения сразу видны покупателям' });
    await makeDirty();
    expect(screen.getByTestId('save-bar')).toBeInTheDocument();
    expect(screen.getByTestId('save-bar-status')).toBeInTheDocument();
    expect(screen.getByTestId('save-bar-hint')).toHaveTextContent('Изменения сразу видны покупателям');
    expect(screen.getByTestId('save-bar-save')).toHaveTextContent('Сохранить');
    // One identifier for «Отменить»: the same button shows an icon on a phone and the word from 640 px.
    expect(screen.getAllByTestId('save-bar-reset')).toHaveLength(1);
    expect(screen.getByTestId('save-bar-reset')).toHaveAccessibleName('Отменить изменения');
  });

  it('без onReset «Отменить» нет', async () => {
    setup({ noReset: true });
    await makeDirty();
    expect(screen.queryByTestId('save-bar-reset')).not.toBeInTheDocument();
  });

  it('saving → saved → clean: «Сохраняем…», затем «Сохранено», через 3 с — «Все изменения сохранены»', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const gate = deferred();
    setup({ initialDirty: true, onSave: () => gate.promise });

    await user.click(saveButton());
    expect(status()).toHaveTextContent('Сохраняем…');
    expect(screen.getByTestId('save-bar')).toHaveAttribute('aria-busy', 'true');
    expect(saveButton()).toBeDisabled();
    expect(screen.getByTestId('save-bar-reset')).toBeDisabled();
    // The status is announced politely.
    expect(status()).toHaveAttribute('role', 'status');
    expect(status()).toHaveAttribute('aria-live', 'polite');

    await act(async () => gate.resolve());
    await waitFor(() => expect(status()).toHaveTextContent('Сохранено'));
    expect(screen.getByTestId('save-bar')).toHaveAttribute('aria-busy', 'false');
    expect(saveButton()).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(SAVED_VISIBLE_MS + 50);
    });
    expect(status()).toHaveTextContent('Все изменения сохранены');
  });

  it('error: «Не сохранилось: причина» в role=alert, «К ошибке», «Отменить», «Повторить»', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('Проверьте цвета темы (#RRGGBB)'));
    setup({ initialDirty: true, onSave });
    await userEvent.click(saveButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Не сохранилось: Проверьте цвета темы (#RRGGBB)');
    expect(status()).toBeEmptyDOMElement();
    expect(saveButton()).toHaveTextContent('Повторить');
    expect(saveButton()).toBeEnabled();
    expect(screen.getByRole('button', { name: 'К ошибке' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отменить изменения' })).toBeEnabled();
    // A long reason stays reachable in the title; the label truncates instead of pushing the buttons away.
    expect(screen.getByTitle('Не сохранилось: Проверьте цвета темы (#RRGGBB)')).toBeInTheDocument();
    expect(alert).toHaveClass('truncate');
  });

  it('не Error в отказе — «Неизвестная ошибка»', async () => {
    setup({ initialDirty: true, onSave: () => Promise.reject('boom') });
    await userEvent.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Не сохранилось: Неизвестная ошибка');
  });

  it('«Повторить» вызывает сохранение ещё раз и при успехе даёт «Сохранено»', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error('Сервер недоступен')).mockResolvedValue(undefined);
    setup({ initialDirty: true, onSave });
    await userEvent.click(saveButton());
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(status()).toHaveTextContent('Сохранено'));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('«Отменить» возвращает страницу в исходное состояние', async () => {
    const onReset = vi.fn();
    setup({ onReset });
    await makeDirty();
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(status()).toHaveTextContent('Все изменения сохранены');
  });

  it('после ошибки «Отменить» убирает ошибку', async () => {
    setup({ initialDirty: true, onSave: () => Promise.reject(new Error('Нет связи')) });
    await userEvent.click(saveButton());
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(status()).toHaveTextContent('Все изменения сохранены');
  });

  it('подпись главной кнопки и подсказка «что произойдёт» берутся со страницы', async () => {
    setup({ saveLabel: 'Отправить', hint: 'Изменения сразу видны покупателям' });
    expect(saveButton()).toHaveTextContent('Отправить');
    expect(screen.getByText('Изменения сразу видны покупателям')).toHaveClass('hidden', 'md:block');
    expect(screen.getByTitle('Изменения сразу видны покупателям')).toBeInTheDocument();
  });
});

describe('«К ошибке»', () => {
  it('ведёт фокус на первое поле с aria-invalid внутри содержимого, а не на поле вне него', async () => {
    setup({ initialDirty: true, invalid: true, onSave: () => Promise.reject(new Error('Проверьте поле')) });
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      await userEvent.click(saveButton());
      await screen.findByRole('alert');
      // A failed save already moves focus to the invalid field.
      expect(screen.getByLabelText('Поле')).toHaveFocus();

      (document.activeElement as HTMLElement).blur();
      await userEvent.click(screen.getByRole('button', { name: 'К ошибке' }));
      expect(screen.getByLabelText('Поле')).toHaveFocus();
      expect(screen.getByLabelText('Вне содержимого')).not.toHaveFocus();
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('без невалидных полей фокус получает сообщение об ошибке', async () => {
    setup({ initialDirty: true, onSave: () => Promise.reject(new Error('Сервер недоступен')) });
    await userEvent.click(saveButton());
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'К ошибке' }));
    expect(screen.getByRole('alert')).toHaveFocus();
  });
});

describe('Ctrl/Cmd+S', () => {
  const press = (init: KeyboardEventInit) => fireEvent.keyDown(document, { code: 'KeyS', key: 's', ...init });

  it('сохраняет, если есть изменения, и гасит «Сохранить страницу» браузера', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    setup({ initialDirty: true, onSave });
    expect(press({ ctrlKey: true })).toBe(false); // default prevented
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });

  it('Cmd+S и русская раскладка (key «ы», code KeyS) работают так же', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    setup({ initialDirty: true, onSave });
    press({ metaKey: true, key: 'ы' });
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });

  it('без изменений не сохраняет, но и браузерное окно не открывает', () => {
    const onSave = vi.fn();
    setup({ onSave });
    expect(press({ ctrlKey: true })).toBe(false);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('пока идёт сохранение, повторное нажатие ничего не запускает', async () => {
    const gate = deferred();
    const onSave = vi.fn(() => gate.promise);
    setup({ initialDirty: true, onSave });
    press({ ctrlKey: true });
    press({ ctrlKey: true });
    await waitFor(() => expect(status()).toHaveTextContent('Сохраняем…'));
    expect(onSave).toHaveBeenCalledTimes(1);
    await act(async () => gate.resolve());
  });

  it('другие сочетания (Ctrl+A, Alt+Ctrl+S, S без Ctrl) не затрагиваются', () => {
    const onSave = vi.fn();
    setup({ initialDirty: true, onSave });
    expect(fireEvent.keyDown(document, { code: 'KeyA', key: 'a', ctrlKey: true })).toBe(true);
    expect(press({ ctrlKey: true, altKey: true })).toBe(true);
    expect(press({})).toBe(true);
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('защита от потери изменений', () => {
  const pathname = (router: ReturnType<typeof setup>) => router.state.location.pathname;
  const goOther = (router: ReturnType<typeof setup>) => act(async () => void (await router.navigate('/other')));

  it('чистая страница: уходит без вопросов', async () => {
    const router = setup();
    await goOther(router);
    expect(pathname(router)).toBe('/other');
    expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument();
  });

  it('есть изменения: диалог с заголовком, текстом и тремя кнопками, переход остановлен', async () => {
    const router = setup({ initialDirty: true });
    await goOther(router);
    expect(await screen.findByText('Сохранить изменения?')).toBeInTheDocument();
    expect(screen.getByText('На странице есть несохранённые изменения.')).toBeInTheDocument();
    expect(screen.getByTestId('unsaved-save')).toHaveTextContent('Сохранить');
    expect(screen.getByTestId('unsaved-discard')).toHaveTextContent('Не сохранять');
    expect(screen.getByTestId('unsaved-stay')).toHaveTextContent('Остаться');
    expect(pathname(router)).toBe('/');
  });

  it('«Остаться» и Esc остаются на странице, изменения целы', async () => {
    const onSave = vi.fn();
    const onReset = vi.fn();
    const router = setup({ initialDirty: true, onSave, onReset });
    await goOther(router);
    await userEvent.click(await screen.findByTestId('unsaved-stay'));
    await waitFor(() => expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument());
    expect(pathname(router)).toBe('/');
    expect(status()).toHaveTextContent('Есть несохранённые изменения');

    await goOther(router);
    await screen.findByText('Сохранить изменения?');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument());
    expect(pathname(router)).toBe('/');
    expect(onSave).not.toHaveBeenCalled();
    expect(onReset).not.toHaveBeenCalled();
  });

  it('«Не сохранять» уходит и не вызывает ни сохранение, ни onReset', async () => {
    const onSave = vi.fn();
    const onReset = vi.fn();
    const router = setup({ initialDirty: true, onSave, onReset });
    await goOther(router);
    await userEvent.click(await screen.findByTestId('unsaved-discard'));
    await waitFor(() => expect(pathname(router)).toBe('/other'));
    expect(onSave).not.toHaveBeenCalled();
    expect(onReset).not.toHaveBeenCalled();
    // The page is gone, so is the bar.
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });

  it('«Сохранить» сохраняет и затем уходит', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const router = setup({ initialDirty: true, onSave });
    await goOther(router);
    await userEvent.click(await screen.findByTestId('unsaved-save'));
    await waitFor(() => expect(pathname(router)).toBe('/other'));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('«Сохранить» с ошибкой: остаёмся, диалог закрыт, ошибка в панели', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('Название обязательно'));
    const router = setup({ initialDirty: true, onSave });
    await goOther(router);
    await userEvent.click(await screen.findByTestId('unsaved-save'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Не сохранилось: Название обязательно');
    await waitFor(() => expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument());
    expect(pathname(router)).toBe('/');
  });

  it('изменение только параметров адреса не блокируется', async () => {
    const router = setup({ initialDirty: true });
    await act(async () => void (await router.navigate('/?status=new')));
    expect(router.state.location.search).toBe('?status=new');
    expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument();
  });

  it('beforeunload мешает закрытию вкладки только при изменениях', async () => {
    setup();
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    await makeDirty();
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it('под обычным MemoryRouter (без data router) страница с формой не падает и не блокирует', async () => {
    render(
      <MemoryRouter>
        <SaveBarProvider>
          <SaveBar />
          <FormPage initialDirty />
        </SaveBarProvider>
      </MemoryRouter>,
    );
    expect(status()).toHaveTextContent('Есть несохранённые изменения');
  });
});

describe('регистрация страницы', () => {
  it('без страницы с формой панели нет', () => {
    render(
      <SaveBarProvider>
        <SaveBar />
        <p>Страница без формы</p>
      </SaveBarProvider>,
    );
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });

  it('размонтирование страницы снимает регистрацию: панель исчезает, beforeunload не мешает', async () => {
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <SaveBarProvider>
          <SaveBar />
          {open && <FormPage initialDirty />}
          <button type="button" onClick={() => setOpen(false)}>
            Закрыть страницу
          </button>
        </SaveBarProvider>
      );
    }
    render(<Host />);
    expect(screen.getByTestId('save-bar')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Закрыть страницу' }));
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('useSaveBar вне провайдера — понятная ошибка', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<FormPage />)).toThrow('useSaveBar outside SaveBarProvider');
    spy.mockRestore();
  });

  it('новые колбэки на каждой перерисовке страницы не перерисовывают панель и не создают циклов', async () => {
    const commits = { page: 0, bar: 0 };
    function Probe() {
      useSaveBarView(); // re-renders with every change of what the bar draws
      return null;
    }
    render(
      <SaveBarProvider>
        <Profiler id="bar" onRender={() => void (commits.bar += 1)}>
          <Probe />
        </Profiler>
        <Profiler id="page" onRender={() => void (commits.page += 1)}>
          <FormPage initialDirty />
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

describe('ошибка: причина целиком (на телефоне — второй строкой)', () => {
  const rootHeight = () => document.documentElement.style.getPropertyValue('--admin-savebar-h');
  let rect: MockInstance | undefined;

  afterEach(() => {
    rect?.mockRestore();
    rect = undefined;
    document.documentElement.style.removeProperty('--admin-savebar-h');
  });

  /** jsdom has no layout: the bar «measures» 96 px (two rows), everything else 0. */
  const measureBarAs96 = () => {
    rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return { height: this.getAttribute('data-testid') === 'save-bar' ? 96 : 0, width: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
  };

  it('в панели один role=alert; в нём и в title — вся причина, вторая строка — копия, скрытая от скринридера', async () => {
    const reason = 'Бот не может отправлять сообщения в этот чат. Добавьте его администратором с правом публикации сообщений.';
    setup({ initialDirty: true, onSave: () => Promise.reject(new Error(reason)) });
    await userEvent.click(saveButton());
    await screen.findByRole('alert');

    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent(`Не сохранилось: ${reason}`);
    expect(screen.getByRole('alert')).toBe(screen.getByTestId('save-bar-error'));
    // The short label on a phone is visual only; the sentence for a screen reader is in the alert.
    expect(within(screen.getByRole('alert')).getByText('Не сохранилось')).toHaveAttribute('aria-hidden', 'true');
    expect(within(screen.getByRole('alert')).getByText(`Не сохранилось: ${reason}`)).toHaveClass('max-sm:sr-only');

    // The second row (phone only): the reason as it is, wrapped (up to 3 lines), a visual copy with the full text in `title`.
    const detail = screen.getByTestId('save-bar-error-detail');
    expect(detail).toHaveTextContent(reason);
    expect(detail).toHaveAttribute('title', reason);
    expect(detail).toHaveAttribute('aria-hidden', 'true');
    expect(detail).toHaveClass('line-clamp-3', 'sm:hidden', 'text-destructive-text');
    // Inside the same sticky bar, under the row with the buttons; the text is not announced twice.
    expect(screen.getByTestId('save-bar')).toContainElement(detail);
    // The bare reason (not «Не сохранилось: …») exists in one place only, and that place is hidden from assistive technology.
    expect(screen.getAllByText(reason)).toEqual([detail]);
    // The title of the label still has the whole sentence (tablet and desktop).
    expect(screen.getByTitle(`Не сохранилось: ${reason}`)).toBeInTheDocument();
  });

  it('вторая строка есть только в ошибке и уходит при повторе, сохранении и отмене', async () => {
    const gate = deferred();
    const onSave = vi.fn().mockRejectedValueOnce(new Error('Нет связи')).mockImplementationOnce(() => gate.promise).mockRejectedValue(new Error('Опять нет связи'));
    setup({ initialDirty: true, onSave });
    expect(screen.queryByTestId('save-bar-error-detail')).not.toBeInTheDocument();

    await userEvent.click(saveButton());
    expect(await screen.findByTestId('save-bar-error-detail')).toHaveTextContent('Нет связи');

    await userEvent.click(saveButton()); // «Повторить»
    expect(status()).toHaveTextContent('Сохраняем…');
    expect(screen.queryByTestId('save-bar-error-detail')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await act(async () => gate.resolve());
    await waitFor(() => expect(status()).toHaveTextContent('Сохранено'));
    expect(screen.queryByTestId('save-bar-error-detail')).not.toBeInTheDocument();
  });

  it('«Отменить» после ошибки убирает вторую строку', async () => {
    setup({ initialDirty: true, onSave: () => Promise.reject(new Error('Нет связи')) });
    await userEvent.click(saveButton());
    await screen.findByTestId('save-bar-error-detail');
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(screen.queryByTestId('save-bar-error-detail')).not.toBeInTheDocument();
  });

  it('--admin-savebar-h на <html> равен измеренной высоте панели только в ошибке и снимается при выходе из неё', async () => {
    measureBarAs96();
    const gate = deferred();
    const onSave = vi.fn().mockRejectedValueOnce(new Error('Нет связи')).mockImplementationOnce(() => gate.promise);
    setup({ initialDirty: true, onSave });
    expect(rootHeight()).toBe('');

    await userEvent.click(saveButton());
    await screen.findByRole('alert');
    expect(rootHeight()).toBe('96px');

    await userEvent.click(saveButton()); // «Повторить» → saving
    expect(status()).toHaveTextContent('Сохраняем…');
    expect(rootHeight()).toBe('');

    await act(async () => gate.resolve());
    await waitFor(() => expect(status()).toHaveTextContent('Сохранено'));
    expect(rootHeight()).toBe('');
  });

  it('ошибка, затем «Отменить» и уход со страницы тоже возвращают высоту', async () => {
    measureBarAs96();
    const router = setup({ initialDirty: true, onSave: () => Promise.reject(new Error('Нет связи')) });
    await userEvent.click(saveButton());
    await screen.findByRole('alert');
    expect(rootHeight()).toBe('96px');
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(rootHeight()).toBe('');

    await makeDirty();
    await userEvent.click(saveButton());
    await screen.findByRole('alert');
    expect(rootHeight()).toBe('96px');
    // The bar goes away with the page (the guard is bypassed by discarding): the height must not stay behind.
    await act(async () => {
      void router.navigate('/other');
    });
    await userEvent.click(await screen.findByTestId('unsaved-discard'));
    expect(await screen.findByText('Другая страница')).toBeInTheDocument();
    expect(rootHeight()).toBe('');
  });

  it('строка с кнопками в покое и в ошибке одной высоты — высота панели без ошибки не меняется', async () => {
    setup({ initialDirty: true, onSave: () => Promise.reject(new Error('Нет связи')) });
    const row = () => screen.getByTestId('save-bar').firstElementChild as HTMLElement;
    const resting = row().style.height;
    expect(resting).toBe('calc(var(--admin-savebar-h, 3rem) - 1px)');
    await userEvent.click(saveButton());
    await screen.findByRole('alert');
    expect(row().style.height).toBe(resting);
    expect(screen.getByTestId('save-bar').style.height).toBe('');
  });
});
