import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import { THEME_PRESETS } from '@/domain/theme-presets';
import { barSave, barStatus, renderAdminPage, replaceText, server, wireApi } from '@/test/admin-settings-kit';

const api = vi.hoisted(() => ({ fetchAdminShop: vi.fn(), updateShopSettings: vi.fn() }));
vi.mock('../api', () => api);
vi.mock('../components/ImagePicker', () => ({ ImagePicker: () => null }));
vi.mock('../media', () => ({ uploadShopImage: vi.fn(), removeImageIfUnused: vi.fn() }));

const preset = (id: string) => THEME_PRESETS.find((p) => p.id === id)!;
const GOLD = DARK_PREMIUM_THEME; // the colours of the ready-made «Тёмное золото»

const colorsToggle = () => screen.findByRole('button', { name: 'Точная настройка цветов' });

/** Opens the fold-out block of the 11 colours (once) and returns the hex field of a colour. */
async function hex(label: string) {
  const toggle = await colorsToggle();
  if (toggle.getAttribute('aria-expanded') !== 'true') await userEvent.click(toggle);
  return screen.findByLabelText(`${label} (hex)`);
}

const modeGroup = () => screen.findByRole('radiogroup', { name: 'Режим темы' });
const modeRadio = async (name: string) => within(await modeGroup()).getByRole('radio', { name });
const styleRadio = async (name: string) => within(await screen.findByRole('radiogroup', { name: 'Стиль углов' })).getByRole('radio', { name });
const themeGroup = () => screen.findByRole('radiogroup', { name: 'Готовые темы' });
const themeCard = async (name: string | RegExp) => within(await themeGroup()).getByRole('radio', { name });
const slider = () => screen.queryByLabelText('Скругление углов');
const patchOf = (call = 0) => api.updateShopSettings.mock.calls[call]![1] as Record<string, unknown>;

// The live preview (0038): an iframe of `/builder-preview`. jsdom loads nothing into it, so the tests play the frame's part
// by dispatching its `ready` message with the frame's `contentWindow` as the source, and read what the page posts to it.
const frame = () => screen.getByTitle('Предпросмотр витрины') as HTMLIFrameElement;
const ready = (init: { origin?: string; source?: MessageEventSource | null } = {}) =>
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'builder-preview:ready' },
        origin: init.origin ?? window.location.origin,
        source: init.source === undefined ? frame().contentWindow : init.source,
      }),
    );
  });
type SentState = { type: string; theme: typeof DARK_PREMIUM_THEME; appearance: Record<string, string>; shop: Record<string, unknown> };
const sentStates = (post: { mock: { calls: unknown[][] } }) => post.mock.calls.map((c) => c[0] as SentState);

beforeEach(() => {
  vi.clearAllMocks();
  wireApi(api);
});

describe('«Оформление»: блоки страницы', () => {
  it('«Тема», «Скругление», «Точная настройка цветов» и предпросмотр; прежнего переключателя режима нет', async () => {
    renderAdminPage('settings');
    await colorsToggle();
    expect(screen.getByText('Тема')).toBeInTheDocument();
    expect(screen.getByText('Скругление')).toBeInTheDocument();
    // The live preview is the storefront in an iframe (the old card «Предпросмотр темы» is gone).
    expect(screen.getByTitle('Предпросмотр витрины')).toBeInTheDocument();
    expect(screen.queryByLabelText('Предпросмотр темы')).not.toBeInTheDocument();
    expect(screen.queryByText('Карточка товара')).not.toBeInTheDocument();
    expect(screen.queryByText('Палитра')).not.toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByTestId('settings-name')).not.toBeInTheDocument();
    expect(screen.queryByTestId('settings-channel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('settings-fulfillment')).not.toBeInTheDocument();
    expect(screen.queryByText('Показывать категории')).not.toBeInTheDocument();
    expect(screen.queryByText('Загружается сразу')).not.toBeInTheDocument();
  });

  it('два сегмента (режим, скругление) и группа карточек тем; других переключателей нет', async () => {
    renderAdminPage('settings');
    await themeGroup();
    // A single-choice ToggleGroup is a `radiogroup` of `radio`s itself.
    // The four variant groups (0037) follow «Скругление»; their own tests are in «варианты витрины» below.
    expect(screen.getAllByRole('radiogroup').map((g) => g.getAttribute('aria-label'))).toEqual([
      'Режим экрана', // «Настройки | Предпросмотр» (below 1024 px), added with the live preview (0038)
      'Режим темы',
      'Готовые темы',
      'Стиль углов',
      'Шапка магазина',
      'Шрифт названия',
      'Категории',
      'Товары в каталоге',
    ]);
    expect(within(await modeGroup()).getAllByRole('radio')).toHaveLength(2);
    expect(within(await screen.findByRole('radiogroup', { name: 'Стиль углов' })).getAllByRole('radio')).toHaveLength(2);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('предпросмотр получает СОХРАНЁННОЕ название магазина (его правят на «Магазин и контакты»)', async () => {
    renderAdminPage('settings');
    await colorsToggle();
    const post = vi.spyOn(frame().contentWindow!, 'postMessage');
    ready();
    expect(sentStates(post)).toHaveLength(1);
    expect(sentStates(post)[0]!.shop).toMatchObject({ name: 'Демо-магазин', description: 'Описание магазина' });
  });
});

describe('«Оформление»: переключатели в предпросмотре (0039)', () => {
  it('предпросмотр получает СОХРАНЁННЫЕ «Показывать категории» и «Показывать блок „О магазине“»; остальные ключи settings не уходят', async () => {
    wireApi(api, { settings: { showFeatured: false, showInfo: false, showCategories: false, appearance: { header: 'banner' }, foreign: { a: 1 } } });
    renderAdminPage('settings');
    await colorsToggle();
    const post = vi.spyOn(frame().contentWindow!, 'postMessage');
    ready();
    expect(sentStates(post)).toHaveLength(1);
    expect(sentStates(post)[0]!.shop.settings).toEqual({ showCategories: false, showInfo: false });
  });

  it('после «Сохранить» на странице «Магазин и контакты» предпросмотр получает обновлённые значения (кеш магазина обновлён)', async () => {
    const router = renderAdminPage('store');
    await userEvent.click(await screen.findByLabelText('Показывать блок «О магазине»'));
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(server.stored.settings).toMatchObject({ showInfo: false, showCategories: true });

    await act(async () => {
      await router.navigate('/admin/shops/demo/settings');
    });
    await colorsToggle();
    const post = vi.spyOn(frame().contentWindow!, 'postMessage');
    ready();
    expect(sentStates(post)[0]!.shop.settings).toEqual({ showCategories: true, showInfo: false });
  });
});

describe('«Оформление»: светлая / тёмная', () => {
  it('«Светлая» применяет палитру светлого режима по умолчанию и оставляет радиус', async () => {
    wireApi(api, { theme_config: { ...GOLD, radius: 20 } });
    renderAdminPage('settings');
    await userEvent.click(await modeRadio('Светлая'));
    expect(await modeRadio('Светлая')).toHaveAttribute('aria-checked', 'true');
    expect(await modeRadio('Тёмная')).toHaveAttribute('aria-checked', 'false');
    expect(await themeCard(/^Белый графит/)).toHaveAttribute('aria-checked', 'true');
    expect((await hex('Фон')).getAttribute('value')).toBe(preset('light-graphite').theme.background);
    expect(screen.getByLabelText('Скругление углов')).toHaveValue('20');
    expect(barSave()).toBeEnabled();

    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(patchOf().theme_config).toEqual({ ...preset('light-graphite').theme, radius: 20 });
  });

  it('повторный клик по выбранному сегменту ничего не меняет и не снимает выбор', async () => {
    renderAdminPage('settings');
    await userEvent.click(await modeRadio('Тёмная'));
    expect(await modeRadio('Тёмная')).toHaveAttribute('aria-checked', 'true');
    expect(barSave()).toBeDisabled();
    expect(await themeCard('Тёмное золото')).toHaveAttribute('aria-checked', 'true');
  });

  it('ручные цвета при смене режима не переносятся; «Отменить» возвращает сохранённую тему', async () => {
    renderAdminPage('settings');
    await replaceText(await hex('Основной (кнопки)'), '#7c3aed');
    await userEvent.click(await modeRadio('Светлая'));
    expect(screen.getByLabelText('Основной (кнопки) (hex)')).toHaveValue(preset('light-graphite').theme.primary);
    expect(screen.queryByTestId('theme-custom')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(await modeRadio('Тёмная')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('Основной (кнопки) (hex)')).toHaveValue(GOLD.primary);
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
  });

  it('стрелки двигают фокус по сегментам, Enter выбирает', async () => {
    renderAdminPage('settings');
    const dark = await modeRadio('Тёмная');
    dark.focus();
    await userEvent.keyboard('{ArrowLeft}');
    const light = await modeRadio('Светлая');
    expect(light).toHaveFocus();
    expect(dark).toHaveAttribute('aria-checked', 'true');
    await userEvent.keyboard('{Enter}');
    expect(light).toHaveAttribute('aria-checked', 'true');
    expect(dark).toHaveAttribute('aria-checked', 'false');
  });
});

describe('«Оформление»: готовые темы', () => {
  it('пять карточек на режим; выбрана та, чьи цвета у магазина (старое золото — «Тёмное золото»)', async () => {
    renderAdminPage('settings');
    const cards = within(await themeGroup()).getAllByRole('radio');
    expect(cards).toHaveLength(5);
    expect(cards.map((c) => c.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false', 'false', 'false']);
    expect(await themeCard('Тёмное золото')).toHaveAttribute('aria-checked', 'true');
    expect(await themeCard(/^Графит/)).toHaveTextContent('по умолчанию');

    await userEvent.click(await modeRadio('Светлая'));
    expect(within(await themeGroup()).getAllByRole('radio')).toHaveLength(5);
    expect(within(await themeGroup()).getAllByRole('radio').map((c) => c.textContent)).toEqual([
      'Белый графитпо умолчанию',
      'Мята',
      'Роза',
      'Индиго',
      'Песок',
    ]);
  });

  it('клик по карточке применяет тему и оставляет радиус; сохранение пишет только theme_config', async () => {
    wireApi(api, { theme_config: { ...GOLD, radius: 6 } });
    renderAdminPage('settings');
    await userEvent.click(await themeCard('Лёд'));
    expect(await themeCard('Лёд')).toHaveAttribute('aria-checked', 'true');
    expect((await hex('Основной (кнопки)')).getAttribute('value')).toBe(preset('dark-ice').theme.primary);
    expect(screen.getByLabelText('Скругление углов')).toHaveValue('6');
    expect(screen.queryByTestId('theme-custom')).not.toBeInTheDocument();

    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(Object.keys(patchOf())).toEqual(['theme_config']);
    expect(patchOf().theme_config).toEqual({ ...preset('dark-ice').theme, radius: 6 });
    // The shop chose a ready-made theme: nothing about `appearance` was written, the other `settings` are as they were.
    expect(server.stored.settings).toEqual({ showFeatured: true, showInfo: true, showCategories: true });
  });

  it('одна точка входа Tab; стрелки двигают фокус, но не выбор; Enter и пробел выбирают', async () => {
    renderAdminPage('settings');
    const cards = within(await themeGroup()).getAllByRole('radio');
    expect(cards.filter((c) => c.tabIndex === 0)).toEqual([cards[1]]);

    cards[1]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(cards[2]).toHaveFocus();
    expect(cards[2]).toHaveAttribute('tabindex', '0');
    expect(cards[1]).toHaveAttribute('tabindex', '-1');
    expect(cards[1]).toHaveAttribute('aria-checked', 'true');
    expect(barSave()).toBeDisabled();

    await userEvent.keyboard('{Enter}');
    expect(cards[2]).toHaveAttribute('aria-checked', 'true');
    expect(cards[1]).toHaveAttribute('aria-checked', 'false');

    await userEvent.keyboard('{Home}');
    expect(cards[0]).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(cards[4]).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(cards[4]).toHaveAttribute('aria-checked', 'true');
  });
});

describe('«Оформление»: «Своя» тема', () => {
  it('правка цвета делает тему «Своя»: строка с основой, ни одна карточка не выбрана; «Вернуть тему» возвращает цвета основы', async () => {
    renderAdminPage('settings');
    expect(screen.queryByTestId('theme-custom')).not.toBeInTheDocument();
    await replaceText(await hex('Основной (кнопки)'), '#7c3aed');

    expect(screen.getByTestId('theme-custom')).toHaveTextContent('Своя тема на основе «Тёмное золото»');
    const cards = within(await themeGroup()).getAllByRole('radio');
    expect(cards.every((c) => c.getAttribute('aria-checked') === 'false')).toBe(true);
    // One Tab stop even when nothing is chosen.
    expect(cards.filter((c) => c.tabIndex === 0)).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'Вернуть тему' }));
    expect(screen.getByLabelText('Основной (кнопки) (hex)')).toHaveValue(GOLD.primary);
    expect(screen.queryByTestId('theme-custom')).not.toBeInTheDocument();
    expect(await themeCard('Тёмное золото')).toHaveAttribute('aria-checked', 'true');
    expect(barSave()).toBeDisabled();
  });

  it('«Вернуть тему» оставляет радиус', async () => {
    renderAdminPage('settings');
    await replaceText(await hex('Фон'), '#123456');
    await userEvent.click(await styleRadio('Прямой интерфейс'));
    await userEvent.click(screen.getByRole('button', { name: 'Вернуть тему' }));
    expect(screen.getByLabelText('Фон (hex)')).toHaveValue(GOLD.background);
    expect(slider()).not.toBeInTheDocument();
    expect(await styleRadio('Прямой интерфейс')).toHaveAttribute('aria-checked', 'true');
  });

  it('основа запоминается на правке цвета: после смены нескольких цветов она прежняя', async () => {
    renderAdminPage('settings');
    await userEvent.click(await themeCard('Изумруд'));
    await replaceText(await hex('Фон'), '#123456');
    await replaceText(screen.getByLabelText('Карточки (hex)'), '#234567');
    expect(screen.getByTestId('theme-custom')).toHaveTextContent('Своя тема на основе «Изумруд»');
  });

  it('сохранение «Своей»: themeBase уходит в settings.appearance, чужие ключи settings остаются', async () => {
    wireApi(api, { settings: { showFeatured: true, showInfo: true, showCategories: false, foreign: { a: 1 } } });
    renderAdminPage('settings');
    await replaceText(await hex('Основной (кнопки)'), '#7c3aed');
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));

    expect(patchOf().settings).toEqual({ showFeatured: true, showInfo: true, showCategories: false, foreign: { a: 1 }, appearance: { themeBase: 'dark-gold' } });
    expect(server.stored.settings).toEqual({ showFeatured: true, showInfo: true, showCategories: false, foreign: { a: 1 }, appearance: { themeBase: 'dark-gold' } });
    // After the save the page is clean and still knows the base.
    expect(barSave()).toBeDisabled();
    expect(screen.getByTestId('theme-custom')).toHaveTextContent('Своя тема на основе «Тёмное золото»');
  });

  it('после перезагрузки «Вернуть тему» знает основу, а возврат к готовой теме удаляет themeBase; showCategories остаётся', async () => {
    const custom = { ...preset('dark-ice').theme, primary: '#7c3aed' };
    wireApi(api, { theme_config: custom, settings: { showCategories: false, appearance: { themeBase: 'dark-ice' } } });
    renderAdminPage('settings');
    expect(await screen.findByTestId('theme-custom')).toHaveTextContent('Своя тема на основе «Лёд»');

    await userEvent.click(screen.getByRole('button', { name: 'Вернуть тему' }));
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(patchOf().theme_config).toEqual(preset('dark-ice').theme);
    expect(patchOf().settings).toEqual({ showCategories: false });
    expect(server.stored.settings).toEqual({ showCategories: false });
  });

  it('«Своя» правится дальше без записи settings: основа не менялась', async () => {
    const custom = { ...preset('dark-ice').theme, primary: '#7c3aed' };
    wireApi(api, { theme_config: custom, settings: { appearance: { themeBase: 'dark-ice' } } });
    renderAdminPage('settings');
    await replaceText(await hex('Основной (кнопки)'), '#8b5cf6');
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(Object.keys(patchOf())).toEqual(['theme_config']);
  });
});

describe('«Оформление»: скругление', () => {
  it('«Прямой интерфейс» прячет ползунок и ставит 0; «Скруглённый» возвращает последнее ненулевое', async () => {
    wireApi(api, { theme_config: { ...GOLD, radius: 20 } });
    renderAdminPage('settings');
    expect(await styleRadio('Скруглённый интерфейс')).toHaveAttribute('aria-checked', 'true');
    expect(slider()).toHaveValue('20');

    await userEvent.click(await styleRadio('Прямой интерфейс'));
    expect(slider()).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Степень скругления' })).not.toBeInTheDocument();
    expect(barSave()).toBeEnabled();

    await userEvent.click(await styleRadio('Скруглённый интерфейс'));
    expect(slider()).toHaveValue('20');
    // Back to what it was: the page is clean again.
    expect(barSave()).toBeDisabled();

    await userEvent.click(await styleRadio('Прямой интерфейс'));
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(patchOf().theme_config).toMatchObject({ radius: 0 });
  });

  it('у магазина с радиусом 0 «Скруглённый интерфейс» ставит 14; степени 6/10/14/20/28 и ползунок 1–28', async () => {
    wireApi(api, { theme_config: { ...GOLD, radius: 0 } });
    renderAdminPage('settings');
    expect(await styleRadio('Прямой интерфейс')).toHaveAttribute('aria-checked', 'true');
    expect(slider()).not.toBeInTheDocument();

    await userEvent.click(await styleRadio('Скруглённый интерфейс'));
    expect(slider()).toHaveValue('14');
    expect(slider()).toHaveAttribute('min', '1');
    expect(slider()).toHaveAttribute('max', '28');
    expect(screen.getByText('14 px')).toBeInTheDocument();

    const steps = within(screen.getByRole('group', { name: 'Степень скругления' })).getAllByRole('button');
    expect(steps.map((s) => s.getAttribute('aria-label'))).toEqual(['6 px', '10 px', '14 px', '20 px', '28 px']);
    expect(steps.map((s) => s.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false', 'false']);

    await userEvent.click(steps[4]!);
    expect(slider()).toHaveValue('28');
    expect(steps[4]).toHaveAttribute('aria-pressed', 'true');

    fireEvent.change(slider()!, { target: { value: '9' } });
    expect(screen.getByText('9 px')).toBeInTheDocument();
    expect(steps.every((s) => s.getAttribute('aria-pressed') === 'false')).toBe(true);

    // 0 is only «Прямой»; coming back brings the last non-zero value (9), not 14.
    await userEvent.click(await styleRadio('Прямой интерфейс'));
    await userEvent.click(await styleRadio('Скруглённый интерфейс'));
    expect(slider()).toHaveValue('9');
  });
});

describe('«Оформление»: варианты витрины', () => {
  const GROUPS = ['Шапка магазина', 'Шрифт названия', 'Категории', 'Товары в каталоге'] as const;
  const STORED = { header: 'banner', categories: 'icons', catalog: 'list', titleFont: 'oswald' };
  const FOREIGN = { showFeatured: false, showInfo: true, showCategories: false, foreign: { a: 1 } };

  const group = (name: string) => screen.findByRole('radiogroup', { name });
  const radios = async (name: string) => within(await group(name)).getAllByRole('radio');
  const radio = async (name: string, label: RegExp | string) => within(await group(name)).getByRole('radio', { name: label });
  /** The names of the cards of a group (the font sample «Аа Кофе» is not a name) and which of them is chosen. */
  const state = async (name: string) =>
    (await radios(name)).map((c) => ({ label: (c.textContent ?? '').replace('Аа Кофе', ''), checked: c.getAttribute('aria-checked') === 'true' }));
  const chosen = async (name: string) => (await state(name)).filter((c) => c.checked).map((c) => c.label);

  it('четыре группы после «Скругления» с точными названиями; у каждой своя подпись и список плиток', async () => {
    renderAdminPage('settings');
    await group('Шапка магазина');
    expect((await state('Шапка магазина')).map((c) => c.label)).toEqual(['Классическаяпо умолчанию', 'По центру', 'Баннер']);
    expect((await state('Шрифт названия')).map((c) => c.label)).toEqual(['Benzinпо умолчанию', 'Manrope', 'Playfair Display', 'Unbounded', 'Oswald']);
    expect((await state('Категории')).map((c) => c.label)).toEqual(['Плитки с фотопо умолчанию', 'Чипыбез фото', 'Иконки с фото']);
    expect((await state('Товары в каталоге')).map((c) => c.label)).toEqual(['Сеткапо умолчанию', 'Список', 'Крупные карточки']);
    // Order on the page: «Тема», «Скругление», the four variant blocks, then the colours.
    const radiogroups = screen.getAllByRole('radiogroup');
    const position = (name: string) => radiogroups.indexOf(radiogroups.find((g) => g.getAttribute('aria-label') === name)!);
    // (Index 0 is «Режим экрана» — the segment above the blocks.)
    expect(['Стиль углов', ...GROUPS].map(position)).toEqual([3, 4, 5, 6, 7]);
    // Card titles and the sub-heading of the font group (the `aria-label`s above are not text).
    for (const title of ['Шапка магазина', 'Шрифт названия', 'Товары в каталоге']) expect(screen.getByText(title)).toBeInTheDocument();
  });

  it('у магазина без выбора в каждой группе выбрано умолчание, а выбранная плитка — одна', async () => {
    renderAdminPage('settings');
    await group('Шапка магазина');
    expect(await chosen('Шапка магазина')).toEqual(['Классическаяпо умолчанию']);
    expect(await chosen('Шрифт названия')).toEqual(['Benzinпо умолчанию']);
    expect(await chosen('Категории')).toEqual(['Плитки с фотопо умолчанию']);
    expect(await chosen('Товары в каталоге')).toEqual(['Сеткапо умолчанию']);
    expect(barSave()).toBeDisabled();
  });

  it('сохранённые значения выбраны в каждой группе', async () => {
    wireApi(api, { settings: { ...FOREIGN, appearance: { ...STORED, themeBase: 'dark-gold' } } });
    renderAdminPage('settings');
    await group('Шапка магазина');
    expect(await chosen('Шапка магазина')).toEqual(['Баннер']);
    expect(await chosen('Шрифт названия')).toEqual(['Oswald']);
    expect(await chosen('Категории')).toEqual(['Иконки с фото']);
    expect(await chosen('Товары в каталоге')).toEqual(['Список']);
    expect(await radio('Товары в каталоге', 'Список')).toHaveAttribute('aria-checked', 'true');
    expect(barSave()).toBeDisabled();
  });

  it('битое значение в строке: умолчание своего ключа, остальные ключи читаются', async () => {
    wireApi(api, { settings: { appearance: { header: 'wide', catalog: 'large' } } });
    renderAdminPage('settings');
    await group('Шапка магазина');
    expect(await chosen('Шапка магазина')).toEqual(['Классическаяпо умолчанию']);
    expect(await chosen('Товары в каталоге')).toEqual(['Крупные карточки']);
  });

  it('выбор плитки делает панель «грязной»; «Отменить» возвращает сохранённое', async () => {
    renderAdminPage('settings');
    await userEvent.click(await radio('Товары в каталоге', 'Список'));
    expect(await radio('Товары в каталоге', 'Список')).toHaveAttribute('aria-checked', 'true');
    expect(await radio('Товары в каталоге', /^Сетка/)).toHaveAttribute('aria-checked', 'false');
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
    expect(barSave()).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(await chosen('Товары в каталоге')).toEqual(['Сеткапо умолчанию']);
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(barSave()).toBeDisabled();
    expect(api.updateShopSettings).not.toHaveBeenCalled();
  });

  it('«Отменить» возвращает все четыре выбора, а не только последний', async () => {
    wireApi(api, { settings: { appearance: { header: 'centered', catalog: 'large' } } });
    renderAdminPage('settings');
    await userEvent.click(await radio('Шапка магазина', 'Баннер'));
    await userEvent.click(await radio('Шрифт названия', 'Unbounded'));
    await userEvent.click(await radio('Категории', /Чипы/));
    await userEvent.click(await radio('Товары в каталоге', /^Сетка/));
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(await chosen('Шапка магазина')).toEqual(['По центру']);
    expect(await chosen('Шрифт названия')).toEqual(['Benzinпо умолчанию']);
    expect(await chosen('Категории')).toEqual(['Плитки с фотопо умолчанию']);
    expect(await chosen('Товары в каталоге')).toEqual(['Крупные карточки']);
    expect(barSave()).toBeDisabled();
  });

  it('возврат плитки к сохранённой руками делает страницу чистой', async () => {
    renderAdminPage('settings');
    await userEvent.click(await radio('Шапка магазина', 'По центру'));
    expect(barSave()).toBeEnabled();
    await userEvent.click(await radio('Шапка магазина', /^Классическая/));
    expect(barSave()).toBeDisabled();
  });

  it('«Сохранить» отправляет settings.appearance только с отличиями; чужие ключи settings на месте; после записи страница чиста', async () => {
    wireApi(api, { settings: FOREIGN });
    renderAdminPage('settings');
    await userEvent.click(await radio('Шапка магазина', 'Баннер'));
    await userEvent.click(await radio('Шрифт названия', 'Playfair Display'));
    await userEvent.click(await radio('Категории', 'Иконки с фото'));
    await userEvent.click(await radio('Товары в каталоге', 'Крупные карточки'));
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));

    const appearance = { header: 'banner', titleFont: 'playfair', categories: 'icons', catalog: 'large' };
    expect(api.updateShopSettings).toHaveBeenCalledTimes(1);
    expect(patchOf().theme_config).toEqual(GOLD);
    expect(patchOf().settings).toEqual({ ...FOREIGN, appearance });
    expect(server.stored.settings).toEqual({ ...FOREIGN, appearance });
    // The page shows what was stored and is clean again.
    expect(barSave()).toBeDisabled();
    expect(await chosen('Шапка магазина')).toEqual(['Баннер']);
    expect(await chosen('Шрифт названия')).toEqual(['Playfair Display']);
    expect(await chosen('Категории')).toEqual(['Иконки с фото']);
    expect(await chosen('Товары в каталоге')).toEqual(['Крупные карточки']);
  });

  it('один выбор — один ключ: «Список» пишет только catalog', async () => {
    wireApi(api, { settings: FOREIGN });
    renderAdminPage('settings');
    await userEvent.click(await radio('Товары в каталоге', 'Список'));
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(patchOf().settings).toEqual({ ...FOREIGN, appearance: { catalog: 'list' } });
  });

  it('выбор умолчания обратно удаляет ключ; последний ключ — и appearance исчезает, флаги settings остаются', async () => {
    wireApi(api, { settings: { ...FOREIGN, appearance: { catalog: 'list', header: 'banner' } } });
    renderAdminPage('settings');
    await userEvent.click(await radio('Товары в каталоге', /^Сетка/));
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(patchOf(0).settings).toEqual({ ...FOREIGN, appearance: { header: 'banner' } });

    await userEvent.click(await radio('Шапка магазина', /^Классическая/));
    await userEvent.click(barSave());
    await waitFor(() => expect(api.updateShopSettings).toHaveBeenCalledTimes(2));
    expect(patchOf(1).settings).toEqual(FOREIGN);
    expect(patchOf(1).settings).not.toHaveProperty('appearance');
    await waitFor(() => expect(server.stored.settings).toEqual(FOREIGN));
  });

  it('правка только цвета не меняет варианты: к сохранённым ключам добавляется лишь themeBase', async () => {
    wireApi(api, { settings: { ...FOREIGN, appearance: STORED } });
    renderAdminPage('settings');
    await replaceText(await hex('Фон'), '#123456');
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(patchOf().settings).toEqual({ ...FOREIGN, appearance: { ...STORED, themeBase: 'dark-gold' } });
  });

  it('магазин с вариантами правит только цвет у готовой темы: settings в патче нет, пока основа и варианты прежние', async () => {
    wireApi(api, { settings: { ...FOREIGN, appearance: STORED } });
    renderAdminPage('settings');
    await userEvent.click(await themeCard('Лёд'));
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(Object.keys(patchOf())).toEqual(['theme_config']);
    expect(server.stored.settings).toEqual({ ...FOREIGN, appearance: STORED });
  });

  it('«Своя» тема и варианты уходят одним патчем', async () => {
    wireApi(api, { settings: FOREIGN });
    renderAdminPage('settings');
    await replaceText(await hex('Основной (кнопки)'), '#7c3aed');
    await userEvent.click(await radio('Категории', /Чипы/));
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(patchOf().settings).toEqual({ ...FOREIGN, appearance: { themeBase: 'dark-gold', categories: 'chips' } });
    expect(screen.getByTestId('theme-custom')).toHaveTextContent('Своя тема на основе «Тёмное золото»');
    expect(await chosen('Категории')).toEqual(['Чипыбез фото']);
  });

  it('режим, готовая тема и скругление не трогают выбранные варианты — и наоборот', async () => {
    wireApi(api, { settings: { appearance: STORED } });
    renderAdminPage('settings');
    const all = async () => [await chosen('Шапка магазина'), await chosen('Шрифт названия'), await chosen('Категории'), await chosen('Товары в каталоге')];
    const before = await all();
    expect(before).toEqual([['Баннер'], ['Oswald'], ['Иконки с фото'], ['Список']]);

    await userEvent.click(await modeRadio('Светлая'));
    expect(await all()).toEqual(before);
    await userEvent.click(await themeCard('Мята'));
    expect(await all()).toEqual(before);
    await userEvent.click(await styleRadio('Прямой интерфейс'));
    expect(await all()).toEqual(before);
    await replaceText(await hex('Основной (кнопки)'), '#7c3aed');
    expect(await all()).toEqual(before);

    // …and a variant does not touch the theme.
    await userEvent.click(await radio('Шапка магазина', 'По центру'));
    expect(await modeRadio('Светлая')).toHaveAttribute('aria-checked', 'true');
    expect(await styleRadio('Прямой интерфейс')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('Основной (кнопки) (hex)')).toHaveValue('#7c3aed');
  });

  it.each(GROUPS)('«%s»: одна точка Tab; стрелки двигают фокус, но не выбор; Enter и пробел выбирают', async (name) => {
    renderAdminPage('settings');
    const cards = await radios(name);
    const stop = cards.filter((c) => c.tabIndex === 0);
    expect(stop).toHaveLength(1);
    expect(stop[0]).toBe(cards.find((c) => c.getAttribute('aria-checked') === 'true'));
    expect(cards.filter((c) => c.getAttribute('aria-checked') === 'true')).toHaveLength(1);

    cards[0]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(cards[1]).toHaveFocus();
    expect(cards[1]).toHaveAttribute('tabindex', '0');
    expect(cards[0]).toHaveAttribute('tabindex', '-1');
    expect(cards[0]).toHaveAttribute('aria-checked', 'true');
    expect(barSave()).toBeDisabled();

    await userEvent.keyboard('{Enter}');
    expect(cards[1]).toHaveAttribute('aria-checked', 'true');
    expect(cards[0]).toHaveAttribute('aria-checked', 'false');
    expect(barSave()).toBeEnabled();

    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard(' ');
    expect(cards[2]).toHaveAttribute('aria-checked', 'true');
    expect(cards[1]).toHaveAttribute('aria-checked', 'false');
    await userEvent.keyboard('{End}');
    expect(cards[cards.length - 1]).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(cards[0]).toHaveFocus();
  });

  it('образцы шрифтов и мини-схемы спрятаны от скринридера: имя плитки — только подпись', async () => {
    renderAdminPage('settings');
    for (const name of GROUPS) {
      for (const card of await radios(name)) {
        // The picture is the card's first child and hidden; the label and the note are outside it.
        const hidden = card.querySelector(':scope > [aria-hidden="true"]');
        expect(hidden).not.toBeNull();
        expect(card.firstElementChild).toBe(hidden);
      }
    }
    const sample = (await radio('Шрифт названия', 'Oswald')).querySelector('[data-title-font="oswald"]');
    expect(sample).toHaveTextContent('Аа Кофе');
    expect((await radio('Шрифт названия', /^Benzin/)).querySelector('.font-brand')).toHaveTextContent('Аа Кофе');
    expect((await radio('Шрифт названия', /^Benzin/)).querySelector('[data-title-font="benzin"]')).not.toBeNull();
  });

  it('блок «Тема» не изменился: карточки по-прежнему строкой на телефоне (без плиточной раскладки)', async () => {
    renderAdminPage('settings');
    const themeCards = within(await themeGroup()).getAllByRole('radio');
    const variantCards = await radios('Шапка магазина');
    expect(themeCards[0]!.className).toContain('md:flex-col');
    expect(themeCards[0]!.className).toContain('min-h-14');
    expect(variantCards[0]!.className).not.toContain('md:flex-col');
    expect(variantCards[0]!.className).toContain('flex-col');
  });
});

describe('«Оформление»: «Точная настройка цветов»', () => {
  it('закрыта по умолчанию, открывается кнопкой с aria-expanded, в ней 11 цветов с пояснениями', async () => {
    renderAdminPage('settings');
    const toggle = await colorsToggle();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Фон (hex)')).not.toBeInTheDocument();

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findAllByLabelText(/\(hex\)$/)).toHaveLength(11);
    expect(screen.getByText('Фон всей витрины')).toBeInTheDocument();
    expect(screen.getByText('Кнопки, ссылки, выбранные элементы')).toBeInTheDocument();
    expect(screen.getByText('Линии и рамки')).toBeInTheDocument();
    expect(screen.getByLabelText('Границы')).toHaveAttribute('type', 'color');

    await userEvent.click(toggle);
    expect(screen.queryByLabelText('Фон (hex)')).not.toBeInTheDocument();
  });

  it('раскрытие блока не делает страницу изменённой', async () => {
    renderAdminPage('settings');
    await hex('Фон');
    expect(barSave()).toBeDisabled();
  });

  it('предупреждение о контрасте видно и при закрытом блоке: короткая строка над ним', async () => {
    wireApi(api, { theme_config: { ...GOLD, primaryForeground: GOLD.primary } });
    renderAdminPage('settings');
    const hint = await screen.findByTestId('colors-contrast-hint');
    expect(hint).toHaveTextContent('Низкий контраст у 1 пары — откройте точную настройку');
    expect(screen.queryByText(/Нужно не меньше/)).not.toBeInTheDocument();

    await userEvent.click(await colorsToggle());
    expect(screen.queryByTestId('colors-contrast-hint')).not.toBeInTheDocument();
    // A decimal comma and words, not «.» and «≥»: «… (1,0:1). Нужно не меньше 4,5:1.»
    const message = screen.getByText(/Низкий контраст: Текст на основном \/ Основной \(кнопки\) \(\d,\d:1\)\. Нужно не меньше 4,5:1\.$/);
    expect(message).toBeInTheDocument();
    expect(message.textContent).not.toMatch(/\d\.\d:1|≥|Рекомендуется/);
  });

  it('число пар склоняется: «у 1 пары», «у 2 пар»', async () => {
    wireApi(api, { theme_config: { ...GOLD, primaryForeground: GOLD.primary, accentForeground: GOLD.accent } });
    renderAdminPage('settings');
    expect(await screen.findByTestId('colors-contrast-hint')).toHaveTextContent('Низкий контраст у 2 пар — откройте точную настройку');
  });

  it('нет проблем с контрастом — строки нет', async () => {
    renderAdminPage('settings');
    await colorsToggle();
    expect(screen.queryByTestId('colors-contrast-hint')).not.toBeInTheDocument();
  });
});

describe('«Оформление»: панель сохранения вместо нижней кнопки', () => {
  it('нижней кнопки нет, панель вверху, слов «опубликовать изменения» нет', async () => {
    renderAdminPage('settings');
    await hex('Фон');
    expect(screen.queryByTestId('settings-save')).not.toBeInTheDocument();
    expect(screen.queryByText(/опубликовать изменения/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Сохранить/ })).toHaveLength(1);
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(barSave()).toBeDisabled();
    // Between the page header (the sections navigation is now a sidebar / bottom bar) and the form.
    const header = screen.getByTestId('admin-header');
    const bar = screen.getByTestId('save-bar');
    expect(header.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar.compareDocumentPosition(screen.getByLabelText('Фон (hex)')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('подсказка для опубликованного магазина', async () => {
    renderAdminPage('settings');
    await colorsToggle();
    expect(screen.getByText('Изменения сразу видны покупателям')).toBeInTheDocument();
  });

  it('подсказка для предпросмотра', async () => {
    wireApi(api, { mode: 'preview' });
    renderAdminPage('settings');
    await colorsToggle();
    expect(screen.getByText('Витрина в режиме предпросмотра: покупатели изменений не видят')).toBeInTheDocument();
  });

  it('правка цвета делает «Сохранить» доступной, сохранение снова делает страницу чистой', async () => {
    renderAdminPage('settings');
    await replaceText(await hex('Основной (кнопки)'), '#7c3aed');
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
    expect(barSave()).toBeEnabled();

    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.updateShopSettings).toHaveBeenCalledTimes(1);
    expect(barSave()).toBeDisabled();
    expect(screen.getByLabelText('Основной (кнопки) (hex)')).toHaveValue('#7c3aed');
  });

  it('«Оформление» не трогает название, info, показ блоков и способы получения', async () => {
    const before = structuredClone(server.stored);
    renderAdminPage('settings');
    await replaceText(await hex('Основной (кнопки)'), '#7c3aed');
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    const [shopId, patch] = api.updateShopSettings.mock.calls[0]! as [string, Record<string, unknown>];
    expect(shopId).toBe('shop-id');
    expect(Object.keys(patch).sort()).toEqual(['settings', 'theme_config']);
    expect(patch.theme_config).toMatchObject({ primary: '#7c3aed', mode: DARK_PREMIUM_THEME.mode });
    expect(server.stored).toMatchObject({
      name: before.name,
      description: before.description,
      info: before.info,
      delivery_enabled: before.delivery_enabled,
      pickup_enabled: before.pickup_enabled,
      pickup_instructions: before.pickup_instructions,
    });
    expect(server.stored.settings).toMatchObject({ showFeatured: true, showInfo: true, showCategories: true });
  });

  it('режим и скругление идут через панель', async () => {
    renderAdminPage('settings');
    await userEvent.click(await styleRadio('Скруглённый интерфейс'));
    fireEvent.change(screen.getByLabelText('Скругление углов'), { target: { value: '4' } });
    expect(barSave()).toBeEnabled();
    await userEvent.click(await modeRadio('Светлая'));
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(patchOf().theme_config).toMatchObject({ radius: 4, mode: 'light' });
  });

  it('«Отменить» возвращает цвета к сохранённым', async () => {
    renderAdminPage('settings');
    await replaceText(await hex('Фон'), '#123456');
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(screen.getByLabelText('Фон (hex)')).toHaveValue(DARK_PREMIUM_THEME.background);
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(screen.queryByTestId('theme-custom')).not.toBeInTheDocument();
    expect(api.updateShopSettings).not.toHaveBeenCalled();
  });

  it('«Отменить» не закрывает блок цветов и не забывает последнее ненулевое скругление', async () => {
    wireApi(api, { theme_config: { ...GOLD, radius: 20 } });
    renderAdminPage('settings');
    await replaceText(await hex('Фон'), '#123456');
    await userEvent.click(await styleRadio('Прямой интерфейс'));
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(await colorsToggle()).toHaveAttribute('aria-expanded', 'true');
    expect(slider()).toHaveValue('20');
  });

  it('возврат правки руками тоже делает страницу чистой (основа, запомненная на правке, не мешает)', async () => {
    renderAdminPage('settings');
    const input = await hex('Фон');
    await replaceText(input, '#123456');
    expect(barSave()).toBeEnabled();
    await replaceText(input, DARK_PREMIUM_THEME.background);
    expect(barSave()).toBeDisabled();
    expect(screen.queryByTestId('theme-custom')).not.toBeInTheDocument();
  });

  it('Ctrl+S сохраняет', async () => {
    renderAdminPage('settings');
    await replaceText(await hex('Фон'), '#123456');
    fireEvent.keyDown(document, { code: 'KeyS', key: 's', ctrlKey: true });
    await waitFor(() => expect(api.updateShopSettings).toHaveBeenCalledTimes(1));
  });
});

describe('«Оформление»: ошибки в панели и подсветка полей', () => {
  it('неверный цвет: поле hex помечено, ошибка «Проверьте цвета темы (#RRGGBB)», фокус на первом неверном поле', async () => {
    renderAdminPage('settings');
    const field = await hex('Карточки');
    expect(field).not.toHaveAttribute('aria-invalid');
    await replaceText(field, '#12');
    expect(field).toHaveAttribute('aria-invalid', 'true');

    await userEvent.click(barSave());
    expect(await screen.findByRole('alert')).toHaveTextContent('Не сохранилось: Проверьте цвета темы (#RRGGBB)');
    expect(field).toHaveFocus();
    expect(api.updateShopSettings).not.toHaveBeenCalled();

    // Fixing the colour clears the mark, and «Повторить» saves.
    await replaceText(field, '#18181c');
    expect(field).not.toHaveAttribute('aria-invalid');
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
  });

  it('неверный цвет в закрытом блоке: блок раскрывается, и фокус приходит на поле', async () => {
    renderAdminPage('settings');
    await replaceText(await hex('Карточки'), '#12');
    await userEvent.click(await colorsToggle());
    expect(screen.queryByLabelText('Карточки (hex)')).not.toBeInTheDocument();

    await userEvent.click(barSave());
    const field = await screen.findByLabelText('Карточки (hex)');
    expect(await colorsToggle()).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(field).toHaveFocus());
    expect(await screen.findByRole('alert')).toHaveTextContent('Не сохранилось: Проверьте цвета темы (#RRGGBB)');
  });

  it('ошибка сервера показывается в панели, «Повторить» отправляет ту же правку ещё раз', async () => {
    api.updateShopSettings.mockRejectedValueOnce(new Error('Сервер недоступен'));
    renderAdminPage('settings');
    await replaceText(await hex('Фон'), '#123456');
    await userEvent.click(barSave());
    expect(await screen.findByRole('alert')).toHaveTextContent('Не сохранилось: Сервер недоступен');
    expect(screen.getByLabelText('Фон (hex)')).toHaveValue('#123456');

    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.updateShopSettings).toHaveBeenCalledTimes(2);
  });
});

describe('«Оформление»: живой предпросмотр', () => {
  const catalogRadio = async (label: RegExp | string) =>
    within(await screen.findByRole('radiogroup', { name: 'Товары в каталоге' })).getByRole('radio', { name: label });
  const watch = async () => {
    renderAdminPage('settings');
    await colorsToggle();
    return vi.spyOn(frame().contentWindow!, 'postMessage');
  };

  it('iframe того же origin: «Предпросмотр витрины», /builder-preview, вне Tab-порядка, без sandbox и aria-hidden', async () => {
    renderAdminPage('settings');
    await colorsToggle();
    const f = frame();
    expect(f).toHaveAttribute('src', '/builder-preview');
    expect(f).toHaveAttribute('loading', 'eager');
    expect(f).toHaveAttribute('tabindex', '-1');
    expect(f).not.toHaveAttribute('sandbox');
    expect(f.closest('[aria-hidden="true"]')).toBeNull();
    // Until the frame answers, a skeleton with its status stands over it.
    expect(within(f.closest('aside')!).getByRole('status')).toHaveTextContent('Загрузка предпросмотра…');
  });

  it('пока кадр не ответил, ничего не отправляется; после «ready» уходит ОДНО сообщение с текущими темой и вариантами', async () => {
    wireApi(api, { settings: { appearance: { header: 'banner', titleFont: 'oswald' } } });
    const post = await watch();
    expect(post).not.toHaveBeenCalled();
    ready();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ type: 'builder-preview:state' }), window.location.origin);
    const [state] = sentStates(post);
    expect(state!.theme).toEqual(GOLD);
    expect(state!.appearance).toEqual({ header: 'banner', categories: 'tiles', catalog: 'grid', titleFont: 'oswald' });
    expect(state!.shop).toMatchObject({ name: 'Демо-магазин', logoPath: null, coverPath: null });
    // The skeleton is gone once the frame has answered.
    expect(within(frame().closest('aside')!).queryByRole('status')).not.toBeInTheDocument();
  });

  it('«ready» от чужого окна или с чужим origin не вызывает отправки и не прячет заставку', async () => {
    const post = await watch();
    const stranger = document.body.appendChild(document.createElement('iframe')).contentWindow;
    ready({ source: stranger });
    ready({ source: null });
    ready({ origin: 'https://evil.example' });
    ready({ origin: 'null' });
    expect(post).not.toHaveBeenCalled();
    expect(within(frame().closest('aside')!).getByRole('status')).toBeInTheDocument();
  });

  it('смена плитки шлёт новое сообщение с новым appearance; «Отменить» шлёт возвращённое', async () => {
    const post = await watch();
    ready();
    expect(sentStates(post).at(-1)!.appearance.catalog).toBe('grid');

    await userEvent.click(await catalogRadio('Крупные карточки'));
    expect(post).toHaveBeenCalledTimes(2);
    expect(sentStates(post).at(-1)!.appearance).toEqual({ header: 'classic', categories: 'tiles', catalog: 'large', titleFont: 'benzin' });

    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(post).toHaveBeenCalledTimes(3);
    expect(sentStates(post).at(-1)!.appearance.catalog).toBe('grid');
    expect(sentStates(post).at(-1)!.theme).toEqual(GOLD);
  });

  it('смена темы и цвета шлёт новую тему; «Отменить» возвращает сохранённую', async () => {
    const post = await watch();
    ready();
    await userEvent.click(await modeRadio('Светлая'));
    expect(sentStates(post).at(-1)!.theme).toEqual(preset('light-graphite').theme);
    await replaceText(await hex('Основной (кнопки)'), '#7c3aed');
    expect(sentStates(post).at(-1)!.theme.primary).toBe('#7c3aed');
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(sentStates(post).at(-1)!.theme).toEqual(GOLD);
  });

  it('сообщение — простые данные: структурно копируется postMessage без ошибок', async () => {
    const post = await watch();
    ready();
    expect(() => structuredClone(post.mock.calls[0]![0])).not.toThrow();
  });

  it('сегмент «Настройки | Предпросмотр»: по умолчанию «Настройки»; переключение прячет блоки, не размонтируя их, и не теряет правок', async () => {
    renderAdminPage('settings');
    await colorsToggle();
    const segment = screen.getByRole('radiogroup', { name: 'Режим экрана' });
    const settings = within(segment).getByRole('radio', { name: 'Настройки' });
    const preview = within(segment).getByRole('radio', { name: 'Предпросмотр' });
    expect(settings).toHaveAttribute('aria-checked', 'true');
    expect(preview).toHaveAttribute('aria-checked', 'false');
    // Below 1024 px the segment shows (`lg:hidden` above it).
    expect(segment).toHaveClass('lg:hidden');

    const blocks = screen.getByTestId('design-header').parentElement!;
    const aside = frame().closest('aside')!;
    expect(blocks).not.toHaveClass('hidden');
    expect(aside).toHaveClass('hidden', 'lg:block');

    await replaceText(await hex('Фон'), '#123456');
    await userEvent.click(preview);
    expect(preview).toHaveAttribute('aria-checked', 'true');
    expect(blocks).toHaveClass('hidden', 'lg:block');
    expect(aside).not.toHaveClass('hidden');
    // The same frame stays in place; the blocks are still in the tree with what was typed.
    expect(frame().closest('aside')).toBe(aside);
    expect(screen.getByLabelText('Фон (hex)')).toHaveValue('#123456');
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');

    await userEvent.click(settings);
    expect(blocks).not.toHaveClass('hidden');
    expect(aside).toHaveClass('hidden', 'lg:block');
    expect(screen.getByLabelText('Фон (hex)')).toHaveValue('#123456');
  });

  // 0062: the <aside> is a named landmark now («Предпросмотр витрины», so it is told apart from the sidebar `<aside>`); it was unnamed before (0038).
  // The visible caption is still only a caption (`hidden lg:block`), and nothing else is added to the frame.
  it('подпись «Предпросмотр» над рамкой есть (от 1024 px), а область названа «Предпросмотр витрины» — других подписей у рамки нет', async () => {
    renderAdminPage('settings');
    await colorsToggle();
    const aside = frame().closest('aside')!;
    expect(within(aside).getByText('Предпросмотр')).toHaveClass('hidden', 'lg:block');
    expect(aside).toHaveAttribute('aria-label', 'Предпросмотр витрины');
    expect(aside).not.toHaveAttribute('aria-labelledby');
    expect(frame()).toHaveAttribute('title', 'Предпросмотр витрины');
  });
});

describe('«Оформление»: уход со страницы с несохранёнными изменениями', () => {
  it('переход на другую вкладку открывает диалог; «Остаться» остаётся с правкой', async () => {
    const router = renderAdminPage('settings');
    await replaceText(await hex('Фон'), '#123456');
    await userEvent.click(screen.getByRole('link', { name: 'Заказы' }));
    expect(await screen.findByText('Сохранить изменения?')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('unsaved-stay'));
    await waitFor(() => expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/admin/shops/demo/settings');
    expect(screen.getByLabelText('Фон (hex)')).toHaveValue('#123456');
  });
});
