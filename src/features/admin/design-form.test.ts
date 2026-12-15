import { describe, expect, it } from 'vitest';
import { DARK_PREMIUM_THEME } from '@/domain/theme';
import { THEME_PRESETS } from '@/domain/theme-presets';
import type { AdminShop } from './api';
import { buildDesignPatch, designFormFromShop, effectiveThemeBase, isDesignFormDirty, type DesignAppearance, type DesignFormState } from './design-form';

const row = (patch: Partial<AdminShop> = {}): AdminShop => ({ theme_config: { ...DARK_PREMIUM_THEME }, settings: {}, ...patch }) as AdminShop;
const preset = (id: string) => THEME_PRESETS.find((p) => p.id === id)!;
const DEFAULT_VARIANTS: DesignAppearance = { header: 'classic', categories: 'tiles', catalog: 'grid', titleFont: 'benzin' };
/** A form with the theme and base given and every storefront variant at its default (unless `appearance` says otherwise). */
const form = (theme: DesignFormState['theme'], themeBase: string | null, appearance: Partial<DesignAppearance> = {}): DesignFormState => ({
  theme,
  themeBase,
  appearance: { ...DEFAULT_VARIANTS, ...appearance },
});

describe('designFormFromShop', () => {
  it('тема берётся из строки магазина', () => {
    expect(designFormFromShop(row()).theme).toEqual(DARK_PREMIUM_THEME);
    expect(designFormFromShop(row({ theme_config: { ...DARK_PREMIUM_THEME, primary: '#123456' } })).theme.primary).toBe('#123456');
  });

  it('битый theme_config не ломает форму (как на витрине): тема по умолчанию', () => {
    expect(designFormFromShop(row({ theme_config: { mode: 'dark' } })).theme).toEqual(DARK_PREMIUM_THEME);
  });

  it('основа «Своей» читается из settings.appearance.themeBase; нет ключа или неизвестное значение — null', () => {
    expect(designFormFromShop(row()).themeBase).toBeNull();
    expect(designFormFromShop(row({ settings: undefined as never })).themeBase).toBeNull();
    expect(designFormFromShop(row({ settings: { appearance: { themeBase: 'dark-ice' } } })).themeBase).toBe('dark-ice');
    expect(designFormFromShop(row({ settings: { appearance: { themeBase: 'no-such-theme' } } })).themeBase).toBeNull();
  });

  it('варианты витрины читаются из settings.appearance; нет ключа — умолчания', () => {
    expect(designFormFromShop(row()).appearance).toEqual(DEFAULT_VARIANTS);
    expect(designFormFromShop(row({ settings: undefined as never })).appearance).toEqual(DEFAULT_VARIANTS);
    const stored = { appearance: { header: 'banner', categories: 'icons', catalog: 'list', titleFont: 'oswald', themeBase: 'dark-ice' } };
    expect(designFormFromShop(row({ settings: stored })).appearance).toEqual({ header: 'banner', categories: 'icons', catalog: 'list', titleFont: 'oswald' });
  });

  it('неизвестное или неверно типизированное значение даёт умолчание только своего ключа', () => {
    const settings = { appearance: { header: 'wide', categories: 5, catalog: 'large', titleFont: null } };
    expect(designFormFromShop(row({ settings })).appearance).toEqual({ ...DEFAULT_VARIANTS, catalog: 'large' });
    expect(designFormFromShop(row({ settings: { appearance: 'list' } })).appearance).toEqual(DEFAULT_VARIANTS);
  });

  it('в форме только четыре варианта: themeBase в appearance формы не попадает', () => {
    expect(Object.keys(designFormFromShop(row({ settings: { appearance: { themeBase: 'dark-ice' } } })).appearance).sort()).toEqual(['catalog', 'categories', 'header', 'titleFont']);
  });
});

describe('effectiveThemeBase', () => {
  const graphite = preset('dark-graphite').theme;

  it('готовая тема — основы нет, даже если форма помнит её же (цвет правили и вернули)', () => {
    expect(effectiveThemeBase(form(graphite, null))).toBeNull();
    expect(effectiveThemeBase(form(graphite, 'dark-graphite'))).toBeNull();
  });

  it('«Своя» — основа: запомненная, иначе по цветам, иначе предустановка режима', () => {
    const custom = { ...graphite, primary: '#7c3aed' };
    expect(effectiveThemeBase(form(custom, 'dark-ice'))).toBe('dark-ice');
    expect(effectiveThemeBase(form(custom, null))).toBe('dark-graphite');
    // Основа другого режима не принимается.
    expect(effectiveThemeBase(form(custom, 'light-mint'))).toBe('dark-graphite');
  });
});

describe('isDesignFormDirty', () => {
  const saved = designFormFromShop(row());

  it('та же тема (даже с другим порядком ключей) — не изменена', () => {
    expect(isDesignFormDirty(designFormFromShop(row()), saved)).toBe(false);
    const reordered = { ...saved, theme: Object.fromEntries(Object.entries(saved.theme).reverse()) as typeof saved.theme };
    expect(isDesignFormDirty(reordered, saved)).toBe(false);
  });

  it.each([
    ['цвет темы', { ...saved, theme: { ...saved.theme, primary: '#123456' } }],
    ['режим темы', { ...saved, theme: { ...saved.theme, mode: 'light' as const } }],
    ['скругление', { ...saved, theme: { ...saved.theme, radius: 0 } }],
  ])('изменено: %s', (_name, form) => {
    expect(isDesignFormDirty(form, saved)).toBe(true);
  });

  it('сравнивается с ТЕКУЩЕЙ строкой: после сохранения новая строка делает ту же форму чистой', () => {
    const edited = { ...saved, theme: { ...saved.theme, primary: '#123456' } };
    expect(isDesignFormDirty(edited, saved)).toBe(true);
    expect(isDesignFormDirty(edited, designFormFromShop(row({ theme_config: edited.theme })))).toBe(false);
  });

  it('основа, которую экран запомнил при правке цвета, сама по себе не «изменение»: цвет вернули — страница чиста', () => {
    expect(isDesignFormDirty({ ...saved, themeBase: 'dark-gold' }, saved)).toBe(false);
  });

  it.each([
    ['шапка', { header: 'centered' as const }],
    ['шрифт названия', { titleFont: 'oswald' as const }],
    ['категории', { categories: 'chips' as const }],
    ['каталог', { catalog: 'list' as const }],
  ])('изменён вариант витрины: %s', (_name, change) => {
    expect(isDesignFormDirty({ ...saved, appearance: { ...saved.appearance, ...change } }, saved)).toBe(true);
  });

  it('возврат варианта к сохранённому делает форму чистой; сравнение — с ТЕКУЩЕЙ строкой', () => {
    const picked = { ...saved, appearance: { ...saved.appearance, catalog: 'list' as const } };
    expect(isDesignFormDirty(picked, saved)).toBe(true);
    expect(isDesignFormDirty({ ...picked, appearance: { ...picked.appearance, catalog: 'grid' } }, saved)).toBe(false);
    expect(isDesignFormDirty(picked, designFormFromShop(row({ settings: { appearance: { catalog: 'list' } } })))).toBe(false);
  });

  it('другой порядок ключей варианта не считается изменением', () => {
    const reorderedAppearance = Object.fromEntries(Object.entries(saved.appearance).reverse()) as typeof saved.appearance;
    expect(isDesignFormDirty({ ...saved, appearance: reorderedAppearance }, saved)).toBe(false);
  });

  it('у «Своей» темы другая основа при тех же цветах — это изменение (она уйдёт в settings)', () => {
    const custom = { ...preset('dark-graphite').theme, primary: '#7c3aed' };
    const savedCustom = designFormFromShop(row({ theme_config: custom, settings: { appearance: { themeBase: 'dark-graphite' } } }));
    expect(isDesignFormDirty(form(custom, 'dark-graphite'), savedCustom)).toBe(false);
    expect(isDesignFormDirty(form(custom, 'dark-ice'), savedCustom)).toBe(true);
  });
});

describe('buildDesignPatch', () => {
  const graphite = preset('dark-graphite').theme;
  const ice = preset('dark-ice').theme;

  it('магазин без выбора и без правок: только theme_config, settings в патче нет', () => {
    const shop = row();
    const patch = buildDesignPatch(designFormFromShop(shop), shop);
    expect(Object.keys(patch)).toEqual(['theme_config']);
    expect(patch.theme_config).toEqual(DARK_PREMIUM_THEME);
  });

  it('готовая тема без appearance в строке: settings не передаётся, чужие ключи не нужны', () => {
    const shop = row({ settings: { showCategories: false, showInfo: true } });
    const patch = buildDesignPatch(form(ice, null), shop);
    expect(Object.keys(patch)).toEqual(['theme_config']);
    expect(patch.theme_config).toEqual(ice);
  });

  it('«Своя»: themeBase пишется в settings.appearance, остальные ключи settings сохранены', () => {
    const shop = row({ theme_config: graphite, settings: { showCategories: false, showInfo: true, foreign: { a: 1 } } });
    const custom = { ...graphite, primary: '#7c3aed' };
    const patch = buildDesignPatch(form(custom, 'dark-graphite'), shop);
    expect(patch.theme_config).toEqual(custom);
    expect(patch.settings).toEqual({ showCategories: false, showInfo: true, foreign: { a: 1 }, appearance: { themeBase: 'dark-graphite' } });
  });

  it('«Своя» без запомненной основы: основа выводится из режима', () => {
    const patch = buildDesignPatch(form({ ...graphite, primary: '#7c3aed' }, null), row({ theme_config: graphite }));
    expect(patch.settings).toEqual({ appearance: { themeBase: 'dark-graphite' } });
  });

  it('основа не изменилась — settings не передаётся (у «Своей» темы правка только цвета)', () => {
    const shop = row({ theme_config: { ...graphite, primary: '#7c3aed' }, settings: { appearance: { themeBase: 'dark-graphite' } } });
    const patch = buildDesignPatch(form({ ...graphite, primary: '#8b5cf6' }, 'dark-graphite'), shop);
    expect(Object.keys(patch)).toEqual(['theme_config']);
  });

  it('возврат к готовой теме: themeBase и пустой appearance удалены, showCategories остался', () => {
    const shop = row({ theme_config: { ...graphite, primary: '#7c3aed' }, settings: { showCategories: false, appearance: { themeBase: 'dark-graphite' } } });
    const patch = buildDesignPatch({ ...designFormFromShop(shop), theme: graphite, themeBase: null }, shop);
    expect(patch.settings).toEqual({ showCategories: false });
    expect(patch.settings).not.toHaveProperty('appearance');
  });

  it('другие ключи appearance (варианты витрины) не затираются', () => {
    const shop = row({ theme_config: { ...graphite, primary: '#7c3aed' }, settings: { appearance: { themeBase: 'dark-graphite', catalog: 'list' } } });
    const patch = buildDesignPatch({ ...designFormFromShop(shop), theme: graphite, themeBase: null }, shop);
    expect(patch.settings).toEqual({ appearance: { catalog: 'list' } });
  });

  describe('варианты витрины', () => {
    const base = { showFeatured: true, showInfo: true, showCategories: false, foreign: { a: 1 } };

    it('выбор «Список» у магазина без appearance: settings.appearance = { catalog: list }, чужие ключи settings на месте', () => {
      const patch = buildDesignPatch(form(DARK_PREMIUM_THEME, null, { catalog: 'list' }), row({ settings: base }));
      expect(patch.settings).toEqual({ ...base, appearance: { catalog: 'list' } });
      expect(patch.theme_config).toEqual(DARK_PREMIUM_THEME);
    });

    it('в патч идут только отличия от умолчаний', () => {
      const all = buildDesignPatch(form(DARK_PREMIUM_THEME, null, { header: 'banner', titleFont: 'playfair', categories: 'icons', catalog: 'large' }), row({ settings: base }));
      expect(all.settings).toEqual({ ...base, appearance: { header: 'banner', categories: 'icons', catalog: 'large', titleFont: 'playfair' } });
      const some = buildDesignPatch(form(DARK_PREMIUM_THEME, null, { titleFont: 'benzin', header: 'centered' }), row({ settings: base }));
      expect(some.settings).toEqual({ ...base, appearance: { header: 'centered' } });
    });

    it('без изменений вариантов — как раньше: только theme_config', () => {
      const shop = row({ settings: { ...base, appearance: { catalog: 'list', header: 'banner' } } });
      expect(Object.keys(buildDesignPatch(designFormFromShop(shop), shop))).toEqual(['theme_config']);
    });

    it('другой порядок ключей и явные умолчания в строке не дают лишнего патча', () => {
      const shop = row({ settings: { appearance: { titleFont: 'oswald', catalog: 'grid', header: 'banner' } } });
      const patch = buildDesignPatch(form(DARK_PREMIUM_THEME, null, { header: 'banner', titleFont: 'oswald' }), shop);
      expect(Object.keys(patch)).toEqual(['theme_config']);
    });

    it('выбор умолчания обратно удаляет ключ; последний ключ — и appearance исчезает, остальные settings остаются', () => {
      const shop = row({ settings: { ...base, appearance: { catalog: 'list', header: 'banner' } } });
      const one = buildDesignPatch(form(DARK_PREMIUM_THEME, null, { header: 'banner' }), shop);
      expect(one.settings).toEqual({ ...base, appearance: { header: 'banner' } });
      const none = buildDesignPatch(form(DARK_PREMIUM_THEME, null), shop);
      expect(none.settings).toEqual(base);
      expect(none.settings).not.toHaveProperty('appearance');
    });

    it('«Своя» тема и варианты уходят одним патчем', () => {
      const graphite = preset('dark-graphite').theme;
      const shop = row({ theme_config: graphite, settings: base });
      const patch = buildDesignPatch(form({ ...graphite, primary: '#7c3aed' }, 'dark-graphite', { catalog: 'list', titleFont: 'oswald' }), shop);
      expect(patch.settings).toEqual({ ...base, appearance: { themeBase: 'dark-graphite', catalog: 'list', titleFont: 'oswald' } });
    });

    it('смена только варианта у «Своей» темы сохраняет её основу', () => {
      const custom = { ...preset('dark-graphite').theme, primary: '#7c3aed' };
      const shop = row({ theme_config: custom, settings: { appearance: { themeBase: 'dark-graphite' } } });
      const patch = buildDesignPatch(form(custom, 'dark-graphite', { header: 'centered' }), shop);
      expect(patch.settings).toEqual({ appearance: { themeBase: 'dark-graphite', header: 'centered' } });
    });

    it('ключи appearance, которых форма не знает, сохраняются', () => {
      const shop = row({ settings: { appearance: { catalog: 'list', futureKey: { x: 1 } } } });
      expect(buildDesignPatch(form(DARK_PREMIUM_THEME, null, { catalog: 'large' }), shop).settings).toEqual({ appearance: { catalog: 'large', futureKey: { x: 1 } } });
      expect(buildDesignPatch(form(DARK_PREMIUM_THEME, null), shop).settings).toEqual({ appearance: { futureKey: { x: 1 } } });
    });

    it('значения вне списков домена до строки не доходят: ключ получает умолчание', () => {
      const bad = form(DARK_PREMIUM_THEME, null, { header: 'wide' as never, catalog: 'list' });
      expect(buildDesignPatch(bad, row()).settings).toEqual({ appearance: { catalog: 'list' } });
    });

    it('патч строится на последних известных settings магазина и не меняет их', () => {
      const settings = { showFeatured: false, showInfo: true, showCategories: true, other: 'x' };
      const shop = row({ settings });
      const patch = buildDesignPatch(form(DARK_PREMIUM_THEME, null, { categories: 'chips' }), shop);
      expect(patch.settings).toEqual({ ...settings, appearance: { categories: 'chips' } });
      expect(shop.settings).toEqual({ showFeatured: false, showInfo: true, showCategories: true, other: 'x' });
    });
  });

  it('неверный цвет — прежний текст ошибки', () => {
    const invalid = form({ ...DARK_PREMIUM_THEME, card: '#12' }, null);
    expect(() => buildDesignPatch(invalid, row())).toThrowError('Проверьте цвета темы (#RRGGBB)');
  });
});
