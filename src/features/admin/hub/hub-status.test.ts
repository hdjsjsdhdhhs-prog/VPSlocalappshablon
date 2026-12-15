import { describe, expect, it } from 'vitest';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import { THEME_PRESETS } from '@/domain/theme-presets';
import { AdminApiError, type BotView, type BroadcastView, type NotificationSettings } from '../functions-api';
import {
  areNotificationsReady,
  botStatus,
  broadcastStatus,
  buildGettingStarted,
  categoriesStatus,
  designStatus,
  FORBIDDEN_STATUS,
  fulfillmentSectionState,
  fulfillmentStatus,
  isBotConnected,
  isGettingStartedVisible,
  notificationsStatus,
  ordersStatus,
  productsStatus,
  sectionState,
  storeCompleteness,
  storeStatus,
  themePresetName,
} from './hub-status';

const notifications = (over: Partial<NotificationSettings> = {}): NotificationSettings => ({
  configured: true,
  enabled: true,
  token_hint: null,
  bot_username: null,
  chat_id: null,
  chat_title: null,
  chat_type: null,
  status: 'ok',
  last_error: null,
  last_checked_at: null,
  updated_at: null,
  queue: { pending: 0, sent: 0, dead: 0 },
  ...over,
});

const bot = (connection: Partial<NonNullable<BotView['settings']['connection']>> | null): BotView => ({
  settings: {
    shop: { id: 's', slug: 's', name: 'S' },
    connection: connection && {
      bot_id: 1,
      bot_username: 'noir_bot',
      token_hint: '1:••••',
      status: 'connected',
      last_error: null,
      menu_button_url: null,
      connected_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T10:00:00Z',
      ...connection,
    },
    welcome: {} as BotView['settings']['welcome'],
  },
  storefront_url: null,
});

const broadcastItem = (id: string, created_at: string, total: number) =>
  ({ id, created_at, total, status: 'completed' }) as unknown as BroadcastView['overview']['history'][number];

const broadcast = (history: BroadcastView['overview']['history'], active: BroadcastView['overview']['active'] = null): BroadcastView => ({
  overview: { shop: { id: 's', slug: 's', name: 'S' }, bot: null, audience: { active: 0, unsubscribed: 0, blocked: 0 }, active, history },
  storefront_url: null,
  limits: { text: 4096, caption: 1024, button: 64 },
});

describe('orders', () => {
  it('«N новых» is a warning, with «В работе: N» beside it', () => {
    expect(ordersStatus({ newOrders: 3, active: 5 })).toEqual({ tone: 'warn', text: '3 новых', secondary: 'В работе: 5' });
  });
  it('«Новых нет» is neutral', () => {
    expect(ordersStatus({ newOrders: 0, active: 2 })).toEqual({ tone: 'neutral', text: 'Новых нет', secondary: 'В работе: 2' });
  });
});

describe('products', () => {
  it('none → «Добавьте первый товар» (warn), whatever the variants say', () => {
    expect(productsStatus({ products: 0, outOfStockVariants: 0 })).toEqual({ tone: 'warn', text: 'Добавьте первый товар' });
  });
  it('some are out of stock → warn with the count', () => {
    expect(productsStatus({ products: 42, outOfStockVariants: 5 })).toEqual({ tone: 'warn', text: '42 товара · 5 нет в наличии' });
  });
  it('all in stock → neutral', () => {
    expect(productsStatus({ products: 1, outOfStockVariants: 0 })).toEqual({ tone: 'neutral', text: '1 товар' });
    expect(productsStatus({ products: 25, outOfStockVariants: 0 })).toEqual({ tone: 'neutral', text: '25 товаров' });
  });
});

describe('categories', () => {
  it('declines the noun; none is a warning', () => {
    expect(categoriesStatus(0)).toEqual({ tone: 'warn', text: 'Добавьте категорию' });
    expect(categoriesStatus(1).text).toBe('1 категория');
    expect(categoriesStatus(2).text).toBe('2 категории');
    expect(categoriesStatus(6).text).toBe('6 категорий');
    expect(categoriesStatus(11).text).toBe('11 категорий');
  });
});

describe('design', () => {
  const graphite = THEME_PRESETS.find((p) => p.id === 'dark-graphite')!;
  const whiteGraphite = THEME_PRESETS.find((p) => p.id === 'light-graphite')!;
  const noSettings = { settings: {} };

  it('a ready-made theme shows its name: «Тёмная · Графит · Скруглённый»', () => {
    expect(designStatus({ theme_config: graphite.theme, ...noSettings })).toEqual({ tone: 'neutral', text: 'Тёмная · Графит · Скруглённый' });
    expect(themePresetName(graphite.theme)).toBe('Графит');
  });
  it('the old gold theme of a shop is the ready-made «Тёмное золото» (found by its colours)', () => {
    expect(themePresetName(DARK_PREMIUM_THEME)).toBe('Тёмное золото');
    // The name already says «тёмное»: the mode word is not written twice.
    expect(designStatus({ theme_config: DARK_PREMIUM_THEME, ...noSettings }).text).toBe('Тёмное золото · Скруглённый');
  });
  it('hand-made colours: «Своя» (the stored base does not change the name, it only says what the colours started from)', () => {
    const custom = { ...graphite.theme, primary: '#7c3aed' };
    expect(themePresetName(custom)).toBeNull();
    expect(designStatus({ theme_config: custom, ...noSettings }).text).toBe('Тёмная · Своя · Скруглённый');
    expect(designStatus({ theme_config: custom, settings: { appearance: { themeBase: 'dark-graphite' } } }).text).toBe('Тёмная · Своя · Скруглённый');
  });
  it('a light theme with square corners: only radius 0 is «Прямой»', () => {
    expect(designStatus({ theme_config: { ...whiteGraphite.theme, radius: 0 }, ...noSettings }).text).toBe('Светлая · Белый графит · Прямой');
    expect(designStatus({ theme_config: { ...DARK_PREMIUM_THEME, mode: 'light', radius: 0 }, ...noSettings }).text).toBe('Светлая · Своя · Прямой');
    expect(designStatus({ theme_config: { ...graphite.theme, radius: 1 }, ...noSettings }).text).toBe('Тёмная · Графит · Скруглённый');
    expect(designStatus({ theme_config: { ...graphite.theme, radius: 7 }, ...noSettings }).text).toBe('Тёмная · Графит · Скруглённый');
  });
  it('a broken theme falls back to the default one instead of failing', () => {
    expect(designStatus({ theme_config: { nonsense: true }, settings: {} }).text).toBe('Тёмное золото · Скруглённый');
  });

  // The root of the mode word: «Тёмн…» / «Светл…» (without the ending), compared without case and «ё».
  const ROOT = { dark: 'темн', light: 'светл' } as const;
  const occurrences = (text: string, root: string) => text.toLowerCase().replaceAll('ё', 'е').split(root).length - 1;

  it.each(THEME_PRESETS.flatMap((p) => [0, 14].map((radius) => [p.id, p.label, radius] as const)))(
    'the preset %s («%s»), radius %s: the mode word stands in the chip exactly once, and the name of the preset is in it whole',
    (id, label, radius) => {
      const preset = THEME_PRESETS.find((p) => p.id === id)!;
      const { text } = designStatus({ theme_config: { ...preset.theme, radius }, settings: {} });
      expect(occurrences(text, ROOT[preset.mode])).toBe(1);
      expect(text.split(' · ')).toContain(label);
    },
  );

  it.each(['dark', 'light'] as const)('hand-made colours in the %s mode: «Своя» keeps the mode word, once', (mode) => {
    const base = THEME_PRESETS.find((p) => p.mode === mode)!;
    const text = designStatus({ theme_config: { ...base.theme, primary: '#7c3aed' }, settings: {} }).text;
    expect(occurrences(text, ROOT[mode])).toBe(1);
    expect(text).toMatch(/ · Своя · /);
  });
});

describe('fulfillment', () => {
  it.each([
    [true, true, 'ok', 'Доставка и самовывоз'],
    [false, true, 'ok', 'Только самовывоз'],
    [true, false, 'ok', 'Только доставка'],
    [false, false, 'error', 'Способы не включены'],
  ] as const)('delivery %s, pickup %s → %s «%s»', (delivery_enabled, pickup_enabled, tone, text) => {
    expect(fulfillmentStatus({ delivery_enabled, pickup_enabled })).toEqual({ tone, text });
  });
});

describe('fulfillment tile with warehouses', () => {
  const list = (active: number, disabled = 0) => [
    ...Array.from({ length: active }, (_, i) => ({ id: `a${i}`, shopId: 's', name: `Склад ${i}`, address: null, description: null, sortOrder: i, isActive: true })),
    ...Array.from({ length: disabled }, (_, i) => ({ id: `d${i}`, shopId: 's', name: `Отключён ${i}`, address: null, description: null, sortOrder: 9 + i, isActive: false })),
  ];
  const settled = (data: ReturnType<typeof list>) => ({ isPending: false, isError: false, error: null, data });
  const both = { delivery_enabled: true, pickup_enabled: true };
  const ready = (text: string, tone = 'neutral') => ({ kind: 'ready', status: { tone, text } });

  it('option off (or unknown): exactly the old text, whatever the warehouses query says', () => {
    const idle = { isPending: true, isError: false, error: null, data: undefined };
    expect(fulfillmentSectionState({ ...both, multi_warehouse: false }, idle)).toEqual(ready('Доставка и самовывоз', 'ok'));
    expect(fulfillmentSectionState({ ...both }, idle)).toEqual(ready('Доставка и самовывоз', 'ok'));
    expect(fulfillmentSectionState({ ...both, multi_warehouse: null }, settled(list(2)))).toEqual(ready('Доставка и самовывоз', 'ok'));
    expect(fulfillmentSectionState({ delivery_enabled: false, pickup_enabled: true, multi_warehouse: false }, idle)).toEqual(ready('Только самовывоз', 'ok'));
    expect(fulfillmentSectionState({ delivery_enabled: false, pickup_enabled: false, multi_warehouse: false }, idle)).toEqual(ready('Способы не включены', 'error'));
  });

  it('option on: the number of ACTIVE warehouses with the right form; disabled ones are not counted', () => {
    expect(fulfillmentSectionState({ ...both, multi_warehouse: true }, settled(list(2, 1)))).toEqual(ready('2 склада'));
    expect(fulfillmentSectionState({ ...both, multi_warehouse: true }, settled(list(1)))).toEqual(ready('1 склад'));
    expect(fulfillmentSectionState({ ...both, multi_warehouse: true }, settled(list(5)))).toEqual(ready('5 складов'));
    expect(fulfillmentSectionState({ ...both, multi_warehouse: true }, settled(list(1, 4)))).toEqual(ready('1 склад'));
  });

  it('option on: while they load — a skeleton; a failed request — «—» (an error state), not a made-up number', () => {
    expect(fulfillmentSectionState({ ...both, multi_warehouse: true }, { isPending: true, isError: false, error: null, data: undefined })).toEqual({ kind: 'loading' });
    expect(fulfillmentSectionState({ ...both, multi_warehouse: true }, { isPending: false, isError: true, error: new Error('x'), data: undefined })).toEqual({ kind: 'error' });
  });

  it('option on, no method of receiving on: that warning stays, loaded or not', () => {
    const none = { delivery_enabled: false, pickup_enabled: false, multi_warehouse: true };
    expect(fulfillmentSectionState(none, settled(list(2)))).toEqual(ready('Способы не включены', 'error'));
    expect(fulfillmentSectionState(none, { isPending: true, isError: false, error: null, data: undefined })).toEqual(ready('Способы не включены', 'error'));
    expect(fulfillmentSectionState(none, { isPending: false, isError: true, error: new Error('x'), data: undefined })).toEqual(ready('Способы не включены', 'error'));
  });

  it('option on, one method on: the warehouses, not the method', () => {
    expect(fulfillmentSectionState({ delivery_enabled: false, pickup_enabled: true, multi_warehouse: true }, settled(list(3)))).toEqual(ready('3 склада'));
  });
});

describe('store and contacts', () => {
  const empty = { logo_path: null, cover_path: null, description: '', info: {} };
  const full = {
    logo_path: 'l.png',
    cover_path: 'c.png',
    description: 'О нас',
    info: { address: 'Москва', hours: '10–20', phone: '+7 900 000-00-00', telegram: '@shop' },
  };

  it('seven signs exactly', () => {
    expect(storeCompleteness(empty)).toEqual({ filled: 0, total: 7 });
    expect(storeCompleteness(full)).toEqual({ filled: 7, total: 7 });
  });
  it('whitespace does not count; unknown keys and wrong types are ignored', () => {
    expect(storeCompleteness({ ...empty, description: '   ', info: { address: '  ', phone: 5, extra: 'x', delivery: 'доставка' } })).toEqual({ filled: 0, total: 7 });
    expect(storeCompleteness({ ...empty, info: 'not an object' })).toEqual({ filled: 0, total: 7 });
    expect(storeCompleteness({ ...empty, logo_path: '', info: { hours: ' 9–18 ' } })).toEqual({ filled: 1, total: 7 });
  });
  it('«Заполнено N из 7», ok only when everything is filled', () => {
    // «N из M» is glued with non-breaking spaces (\u00A0), so a narrow chip never leaves the last number alone on a line.
    expect(storeStatus({ ...empty, logo_path: 'l.png', description: 'x' })).toEqual({ tone: 'neutral', text: 'Заполнено 2\u00A0из\u00A07' });
    expect(storeStatus(full)).toEqual({ tone: 'ok', text: 'Заполнено 7\u00A0из\u00A07' });
    expect(storeStatus(full).text).not.toMatch(/\d из|из \d/);
  });
});

describe('bot', () => {
  it('not connected → warn', () => {
    expect(botStatus(bot(null))).toEqual({ tone: 'warn', text: 'Не подключён' });
    expect(isBotConnected(bot(null))).toBe(false);
  });
  it('connected → ok with the name', () => {
    expect(botStatus(bot({}))).toEqual({ tone: 'ok', text: 'Подключён @noir_bot' });
    expect(isBotConnected(bot({}))).toBe(true);
  });
  it('error → error, and it is not «connected»', () => {
    expect(botStatus(bot({ status: 'error' }))).toEqual({ tone: 'error', text: 'Ошибка подключения' });
    expect(isBotConnected(bot({ status: 'error' }))).toBe(false);
  });
});

describe('notifications', () => {
  it.each([
    [{ configured: false }, 'warn', 'Не подключены'],
    [{ configured: true, enabled: false }, 'neutral', 'Выключены'],
    [{ status: 'ok' as const }, 'ok', 'Подключены'],
    [{ status: 'error' as const }, 'error', 'Ошибка'],
    [{ status: 'unverified' as const }, 'warn', 'Не проверены'],
  ] as const)('%j → %s «%s»', (over, tone, text) => {
    expect(notificationsStatus(notifications(over))).toEqual({ tone, text });
  });
  it('only a configured, enabled and verified connection is «ready»', () => {
    expect(areNotificationsReady(notifications())).toBe(true);
    expect(areNotificationsReady(notifications({ enabled: false }))).toBe(false);
    expect(areNotificationsReady(notifications({ status: 'error' }))).toBe(false);
    expect(areNotificationsReady(notifications({ status: 'unverified' }))).toBe(false);
    expect(areNotificationsReady(notifications({ configured: false }))).toBe(false);
  });
});

describe('broadcast', () => {
  it('none yet', () => {
    expect(broadcastStatus(broadcast([]))).toEqual({ tone: 'neutral', text: 'Ещё не отправляли' });
  });
  it('the latest one by date, with a declined «получатель»', () => {
    const view = broadcast([broadcastItem('a', '2026-11-01T10:00:00Z', 7), broadcastItem('b', '2026-12-03T10:00:00Z', 21), broadcastItem('c', '2026-11-20T10:00:00Z', 3)]);
    const status = broadcastStatus(view);
    expect(status.tone).toBe('neutral');
    expect(status.text).toMatch(/^Последняя: 3 дек\.? · 21 получатель$/);
    expect(broadcastStatus(broadcast([broadcastItem('a', '2026-12-03T10:00:00Z', 22)])).text).toMatch(/22 получателя$/);
    expect(broadcastStatus(broadcast([broadcastItem('a', '2026-12-03T10:00:00Z', 5)])).text).toMatch(/5 получателей$/);
  });
  it('a running broadcast counts as the last one', () => {
    const active = broadcastItem('x', '2026-12-04T10:00:00Z', 9) as NonNullable<BroadcastView['overview']['active']>;
    expect(broadcastStatus(broadcast([broadcastItem('a', '2026-12-01T10:00:00Z', 7)], active)).text).toMatch(/4 дек\.? · 9 получателей$/);
  });
});

describe('sectionState', () => {
  const toStatus = (n: number) => ({ tone: 'ok' as const, text: `n=${n}` });
  it('loading', () => {
    expect(sectionState({ isPending: true, isError: false, error: null, data: undefined }, toStatus)).toEqual({ kind: 'loading' });
  });
  it('data', () => {
    expect(sectionState({ isPending: false, isError: false, error: null, data: 3 }, toStatus)).toEqual({ kind: 'ready', status: { tone: 'ok', text: 'n=3' } });
  });
  it('any error but «forbidden» → a neutral dash', () => {
    expect(sectionState({ isPending: false, isError: true, error: new Error('boom'), data: undefined }, toStatus)).toEqual({ kind: 'error' });
    expect(sectionState({ isPending: false, isError: true, error: new AdminApiError(500, 'unknown_error', null), data: undefined }, toStatus)).toEqual({ kind: 'error' });
  });
  it('«forbidden» → «Только для владельца»', () => {
    expect(sectionState({ isPending: false, isError: true, error: new AdminApiError(403, 'forbidden', null), data: undefined }, toStatus)).toEqual({
      kind: 'ready',
      status: FORBIDDEN_STATUS,
    });
    expect(FORBIDDEN_STATUS).toEqual({ tone: 'neutral', text: 'Только для владельца' });
  });
});

describe('«Начало работы»', () => {
  const owner = { hasProducts: false, botConnected: false, notificationsReady: false, storeFilled: 0 };

  it('four steps for the owner, in order, with the routes', () => {
    const g = buildGettingStarted(owner);
    expect(g.steps.map((s) => [s.key, s.label, s.to, s.done])).toEqual([
      ['product', 'Добавить первый товар', 'products', false],
      ['bot', 'Подключить бота', 'bot', false],
      ['notifications', 'Подключить уведомления', 'notifications', false],
      ['contacts', 'Заполнить контакты', 'store', false],
    ]);
    expect(g).toMatchObject({ done: 0, total: 4 });
    expect(isGettingStartedVisible(g)).toBe(true);
  });

  it('counts the finished steps', () => {
    expect(buildGettingStarted({ ...owner, hasProducts: true, storeFilled: 5 })).toMatchObject({ done: 2, total: 4 });
  });

  it('the contacts step closes at 4 of 7, not before', () => {
    expect(buildGettingStarted({ ...owner, storeFilled: 3 }).steps.at(-1)!.done).toBe(false);
    expect(buildGettingStarted({ ...owner, storeFilled: 4 }).steps.at(-1)!.done).toBe(true);
  });

  it('everything done → the card is not shown', () => {
    const g = buildGettingStarted({ hasProducts: true, botConnected: true, notificationsReady: true, storeFilled: 7 });
    expect(g).toMatchObject({ done: 4, total: 4 });
    expect(isGettingStartedVisible(g)).toBe(false);
  });

  it('the manager (bot and notifications unknown): no such steps, a smaller total', () => {
    const g = buildGettingStarted({ hasProducts: false, botConnected: undefined, notificationsReady: undefined, storeFilled: 0 });
    expect(g.steps.map((s) => s.key)).toEqual(['product', 'contacts']);
    expect(g.total).toBe(2);
  });

  it('a manager who finished his two steps sees no card', () => {
    const g = buildGettingStarted({ hasProducts: true, botConnected: undefined, notificationsReady: undefined, storeFilled: 4 });
    expect(g).toMatchObject({ done: 2, total: 2 });
    expect(isGettingStartedVisible(g)).toBe(false);
  });

  it('answers that have not arrived yet add no steps (they do not blink in later)', () => {
    const g = buildGettingStarted({ hasProducts: undefined, botConnected: undefined, notificationsReady: undefined, storeFilled: 0 });
    expect(g.steps.map((s) => s.key)).toEqual(['contacts']);
  });

  it('short names for «Осталось: …»', () => {
    expect(buildGettingStarted(owner).steps.map((s) => s.short)).toEqual(['товар', 'бот', 'уведомления', 'контакты']);
  });
});
