import { describe, expect, it } from 'vitest';
import { DEFAULT_APPEARANCE } from '@/domain/appearance';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import { THEME_PRESETS } from '@/domain/theme-presets';
import { buildPreviewMessage, parsePreviewMessage, PREVIEW_LIMITS, PREVIEW_STATE_TYPE } from './parse-preview-message';

const LIGHT = THEME_PRESETS.find((p) => p.id === 'light-graphite')!.theme;
const APPEARANCE = { header: 'banner', categories: 'icons', catalog: 'list', titleFont: 'oswald' } as const;
const NO_INFO = { address: '', hours: '', delivery: '', payment: '', phone: '', telegram: '', telegramChannelUrl: '', telegramChannelLabel: '' };

const message = (patch: Record<string, unknown> = {}) => ({
  type: PREVIEW_STATE_TYPE,
  theme: LIGHT,
  appearance: APPEARANCE,
  shop: { name: 'Магазин', description: 'Описание', logoPath: 'shop/logo.webp', coverPath: 'shop/cover.webp', info: { address: 'Москва' }, settings: { showCategories: false, showInfo: true, showFeatured: false, appearance: { header: 'banner' }, foreign: 1 } },
  ...patch,
});

describe('parsePreviewMessage', () => {
  it('a correct state is read as it is (the theme, the four variants, the shop texts and pictures)', () => {
    expect(parsePreviewMessage(message())).toEqual({
      theme: LIGHT,
      appearance: APPEARANCE,
      shop: { name: 'Магазин', description: 'Описание', logoPath: 'shop/logo.webp', coverPath: 'shop/cover.webp', info: { ...NO_INFO, address: 'Москва' }, settings: { showCategories: false, showInfo: true } },
    });
  });

  it('what the builder builds is read back unchanged', () => {
    const shop = { name: 'Магазин', description: '', logoPath: null, coverPath: null, info: { telegramChannelUrl: 'https://t.me/demo', telegramChannelLabel: 'Канал' }, settings: { showCategories: false, showInfo: false } };
    const state = parsePreviewMessage(buildPreviewMessage(DARK_PREMIUM_THEME, APPEARANCE, shop));
    expect(state).toEqual({ theme: DARK_PREMIUM_THEME, appearance: APPEARANCE, shop: { ...shop, info: { ...NO_INFO, ...shop.info } } });
  });

  it.each([
    ['a foreign type', { ...message(), type: 'something-else' }],
    ['no type', { theme: LIGHT }],
    ['the ready message', { type: 'builder-preview:ready' }],
    ['a string', 'builder-preview:state'],
    ['a number', 42],
    ['null', null],
    ['undefined', undefined],
    ['an array', [message()]],
  ])('is ignored (null): %s', (_name, data) => {
    expect(parsePreviewMessage(data)).toBeNull();
  });

  it('a broken theme is the platform default, as on the storefront', () => {
    expect(parsePreviewMessage(message({ theme: { mode: 'dark', radius: 14 } }))!.theme).toEqual(DARK_PREMIUM_THEME);
    expect(parsePreviewMessage(message({ theme: 'dark' }))!.theme).toEqual(DARK_PREMIUM_THEME);
    expect(parsePreviewMessage(message({ theme: { ...LIGHT, primary: 'red' } }))!.theme).toEqual(DARK_PREMIUM_THEME);
    expect(parsePreviewMessage(message({ theme: undefined }))!.theme).toEqual(DARK_PREMIUM_THEME);
  });

  it('an unknown variant is the default of its key; the other keys stay', () => {
    const state = parsePreviewMessage(message({ appearance: { header: 'wide', categories: 'icons', catalog: 7, titleFont: 'comic' } }))!;
    expect(state.appearance).toEqual({ header: DEFAULT_APPEARANCE.header, categories: 'icons', catalog: DEFAULT_APPEARANCE.catalog, titleFont: DEFAULT_APPEARANCE.titleFont });
  });

  it('no appearance, or one that is not an object: all defaults (and no themeBase in the state)', () => {
    const defaults = { header: 'classic', categories: 'tiles', catalog: 'grid', titleFont: 'benzin' };
    expect(parsePreviewMessage(message({ appearance: undefined }))!.appearance).toEqual(defaults);
    expect(parsePreviewMessage(message({ appearance: 'banner' }))!.appearance).toEqual(defaults);
    expect(parsePreviewMessage(message({ appearance: { ...APPEARANCE, themeBase: 'dark-ice' } }))!.appearance).not.toHaveProperty('themeBase');
  });

  it('the empty state: only the type — the defaults and empty texts', () => {
    expect(parsePreviewMessage({ type: PREVIEW_STATE_TYPE })).toEqual({
      theme: DARK_PREMIUM_THEME,
      appearance: { header: 'classic', categories: 'tiles', catalog: 'grid', titleFont: 'benzin' },
      shop: { name: '', description: '', logoPath: null, coverPath: null, info: NO_INFO, settings: { showCategories: true, showInfo: true } },
    });
  });

  it('switches: a boolean is kept; anything else is on (the storefront default); extra keys of settings are dropped', () => {
    const settings = (value: unknown) => parsePreviewMessage(message({ shop: { settings: value } }))!.shop.settings;
    expect(settings({ showCategories: true, showInfo: false })).toEqual({ showCategories: true, showInfo: false });
    expect(settings({ showCategories: false, showInfo: true })).toEqual({ showCategories: false, showInfo: true });
    expect(settings({ showCategories: 'false', showInfo: 0 })).toEqual({ showCategories: true, showInfo: true });
    expect(settings({ showCategories: null, showInfo: false })).toEqual({ showCategories: true, showInfo: false });
    expect(settings({ showInfo: false, evil: '<b>', appearance: { header: 'banner' }, showFeatured: false })).toEqual({ showCategories: true, showInfo: false });
    expect(Object.keys(settings({ showCategories: false, extra: 1 })).sort()).toEqual(['showCategories', 'showInfo']);
    for (const odd of ['text', 5, null, undefined, ['showCategories'], {}]) expect(settings(odd)).toEqual({ showCategories: true, showInfo: true });
    // No `shop` at all: the same.
    expect(parsePreviewMessage(message({ shop: 'x' }))!.shop.settings).toEqual({ showCategories: true, showInfo: true });
  });

  it('the builder reads the saved shops.settings: the two switches go, the rest (showFeatured, appearance, foreign keys) does not', () => {
    const shop = { name: 'М', description: '', logoPath: null, coverPath: null, info: {} };
    const sent = (settings: unknown) => buildPreviewMessage(DARK_PREMIUM_THEME, APPEARANCE, { ...shop, settings }).shop.settings;
    expect(sent({ showFeatured: false, showInfo: false, showCategories: false, appearance: { header: 'banner' }, foreign: 1 })).toEqual({ showCategories: false, showInfo: false });
    expect(sent({ showInfo: 'no' })).toEqual({ showCategories: true, showInfo: true });
    expect(sent(undefined)).toEqual({ showCategories: true, showInfo: true });
  });

  it('a text that is not a string, or is longer than its limit, is dropped: the field is empty (the rest of the message stays)', () => {
    const long = (n: number) => 'я'.repeat(n);
    const shop = parsePreviewMessage(message({ shop: { name: long(PREVIEW_LIMITS.name + 1), description: long(PREVIEW_LIMITS.description + 1), logoPath: 5, coverPath: {}, info: {} } }))!.shop;
    expect(shop).toMatchObject({ name: '', description: '', logoPath: null, coverPath: null });
    expect(parsePreviewMessage(message({ shop: { name: 12, description: ['x'] } }))!.shop).toMatchObject({ name: '', description: '' });
    // At the limit it is kept.
    const exact = parsePreviewMessage(message({ shop: { name: long(PREVIEW_LIMITS.name), description: long(PREVIEW_LIMITS.description) } }))!.shop;
    expect(exact.name).toHaveLength(PREVIEW_LIMITS.name);
    expect(exact.description).toHaveLength(PREVIEW_LIMITS.description);
    // A message that is not an object in `shop` leaves the other parts alone.
    expect(parsePreviewMessage(message({ shop: 'Магазин' }))!.theme).toEqual(LIGHT);
  });

  it('a picture path is a plain storage path; anything else is «no picture»', () => {
    const logo = (logoPath: unknown) => parsePreviewMessage(message({ shop: { logoPath } }))!.shop.logoPath;
    expect(logo('shop-id/logo-1.webp')).toBe('shop-id/logo-1.webp');
    expect(logo('../secret.png')).toBeNull();
    expect(logo('a/../b.png')).toBeNull();
    expect(logo('/abs/path.png')).toBeNull();
    expect(logo('https://example.com/x.png')).toBeNull();
    expect(logo('javascript:alert(1)')).toBeNull();
    expect(logo('with space.png')).toBeNull();
    expect(logo('')).toBeNull();
    expect(logo('a'.repeat(PREVIEW_LIMITS.path + 1))).toBeNull();
  });

  it('shop info: known keys of the right type and length only; anything else is ignored', () => {
    const info = parsePreviewMessage(
      message({ shop: { info: { address: 'Адрес', phone: 12345, hours: 'ы'.repeat(201), telegramChannelUrl: 'https://t.me/x', evil: '<img onerror=x>' } } }),
    )!.shop.info;
    expect(info).toEqual({ ...NO_INFO, address: 'Адрес', telegramChannelUrl: 'https://t.me/x' });
    expect(info).not.toHaveProperty('evil');
    expect(parsePreviewMessage(message({ shop: { info: 'text' } }))!.shop.info).toEqual(NO_INFO);
  });

  it('does not throw on odd input (a prototype key, a getter that throws is not cloned by postMessage anyway)', () => {
    expect(() => parsePreviewMessage(JSON.parse('{"type":"builder-preview:state","__proto__":{"x":1},"shop":{"__proto__":{"name":"x"}}}'))).not.toThrow();
    expect(parsePreviewMessage(JSON.parse('{"type":"builder-preview:state","shop":{"__proto__":{"name":"x"}}}'))!.shop.name).toBe('');
  });
});
