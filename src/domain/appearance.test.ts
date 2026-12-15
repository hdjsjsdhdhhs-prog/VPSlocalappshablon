import { describe, expect, it } from 'vitest';
import {
  appearanceToStored,
  CATALOG_STYLES,
  CATEGORY_STYLES,
  DEFAULT_APPEARANCE,
  HEADER_STYLES,
  mergeAppearance,
  parseAppearance,
  TITLE_FONTS,
  type Appearance,
} from './appearance';

const custom: Appearance = { header: 'banner', categories: 'chips', catalog: 'large', titleFont: 'playfair', themeBase: 'dark-ice' };

describe('parseAppearance', () => {
  it('nothing usable gives the defaults', () => {
    for (const settings of [undefined, null, 'x', 42, true, [], {}, { appearance: null }, { appearance: 'x' }, { appearance: [] }, { appearance: 7 }]) {
      expect(parseAppearance(settings), JSON.stringify(settings)).toEqual(DEFAULT_APPEARANCE);
    }
  });

  it('the defaults are the current look', () => {
    expect(DEFAULT_APPEARANCE).toEqual({ header: 'classic', categories: 'tiles', catalog: 'grid', titleFont: 'benzin', themeBase: null });
    expect(HEADER_STYLES).toEqual(['classic', 'centered', 'banner']);
    expect(CATEGORY_STYLES).toEqual(['tiles', 'chips', 'icons']);
    expect(CATALOG_STYLES).toEqual(['grid', 'list', 'large']);
    expect(TITLE_FONTS).toEqual(['benzin', 'manrope', 'playfair', 'unbounded', 'oswald']);
  });

  it('a result is a copy: changing it does not change the defaults', () => {
    const a = parseAppearance(undefined);
    a.header = 'banner';
    expect(DEFAULT_APPEARANCE.header).toBe('classic');
  });

  it('reads a full valid object', () => {
    expect(parseAppearance({ appearance: custom })).toEqual(custom);
  });

  it('each key is read on its own: a bad one falls back, the others stay', () => {
    expect(parseAppearance({ appearance: { header: 'zzz', catalog: 'list' } })).toEqual({ ...DEFAULT_APPEARANCE, catalog: 'list' });
    expect(parseAppearance({ appearance: { header: 'centered', categories: 'nope', titleFont: 'oswald' } })).toEqual({
      ...DEFAULT_APPEARANCE,
      header: 'centered',
      titleFont: 'oswald',
    });
  });

  it('a value of the wrong type falls back for that key only', () => {
    expect(parseAppearance({ appearance: { header: 5, categories: 'icons', catalog: null, titleFont: ['oswald'], themeBase: 3 } })).toEqual({
      ...DEFAULT_APPEARANCE,
      categories: 'icons',
    });
  });

  it('an unknown or non-string themeBase is null; a known one is kept', () => {
    expect(parseAppearance({ appearance: { themeBase: 'nope' } }).themeBase).toBeNull();
    expect(parseAppearance({ appearance: { themeBase: 'light-rose' } }).themeBase).toBe('light-rose');
  });

  it('extra keys are ignored, as are the other settings', () => {
    expect(parseAppearance({ showCategories: false, appearance: { catalog: 'list', future: 'x' }, other: 1 })).toEqual({ ...DEFAULT_APPEARANCE, catalog: 'list' });
  });

  it('values are matched exactly (no case folding, no prototype keys)', () => {
    expect(parseAppearance({ appearance: { header: 'Banner', catalog: 'constructor', categories: '__proto__' } })).toEqual(DEFAULT_APPEARANCE);
  });
});

describe('appearanceToStored', () => {
  it('is empty at the defaults', () => {
    expect(appearanceToStored(DEFAULT_APPEARANCE)).toEqual({});
  });

  it('keeps only the keys that differ from the default', () => {
    expect(appearanceToStored({ ...DEFAULT_APPEARANCE, catalog: 'list' })).toEqual({ catalog: 'list' });
    expect(appearanceToStored(custom)).toEqual({ header: 'banner', categories: 'chips', catalog: 'large', titleFont: 'playfair', themeBase: 'dark-ice' });
  });

  it('themeBase is written only when set and known', () => {
    expect(appearanceToStored({ ...DEFAULT_APPEARANCE, themeBase: null })).toEqual({});
    expect(appearanceToStored({ ...DEFAULT_APPEARANCE, themeBase: 'light-mint' })).toEqual({ themeBase: 'light-mint' });
    expect(appearanceToStored({ ...DEFAULT_APPEARANCE, themeBase: 'unknown-id' })).toEqual({});
  });
});

describe('mergeAppearance', () => {
  it('keeps the other settings, including a hidden block and a foreign key', () => {
    const settings = { showFeatured: true, showInfo: true, showCategories: false, foreign: { a: 1 } };
    expect(mergeAppearance(settings, { ...DEFAULT_APPEARANCE, header: 'centered' })).toEqual({
      showFeatured: true,
      showInfo: true,
      showCategories: false,
      foreign: { a: 1 },
      appearance: { header: 'centered' },
    });
  });

  it('removes `appearance` when everything is back to the defaults, and keeps the rest', () => {
    const settings = { showCategories: false, appearance: { header: 'banner' } };
    const merged = mergeAppearance(settings, DEFAULT_APPEARANCE);
    expect(merged).toEqual({ showCategories: false });
    expect('appearance' in merged).toBe(false);
  });

  it('replaces the old appearance as a whole (a key not in the new value is gone)', () => {
    expect(mergeAppearance({ appearance: { header: 'banner', catalog: 'list' } }, { ...DEFAULT_APPEARANCE, header: 'centered' })).toEqual({
      appearance: { header: 'centered' },
    });
  });

  it('does not change its input', () => {
    const settings = { showInfo: false, appearance: { header: 'banner' } };
    const snapshot = JSON.parse(JSON.stringify(settings));
    mergeAppearance(settings, DEFAULT_APPEARANCE);
    mergeAppearance(settings, custom);
    expect(settings).toEqual(snapshot);
  });

  it('a settings value that is not an object gives just the appearance (or nothing)', () => {
    expect(mergeAppearance(null, custom)).toEqual({ appearance: appearanceToStored(custom) });
    expect(mergeAppearance('x', DEFAULT_APPEARANCE)).toEqual({});
    expect(mergeAppearance([], DEFAULT_APPEARANCE)).toEqual({});
  });

  it('round trip: parse(merge(settings, a)) = a', () => {
    for (const a of [custom, DEFAULT_APPEARANCE, { ...DEFAULT_APPEARANCE, titleFont: 'oswald' as const }, { ...DEFAULT_APPEARANCE, themeBase: 'light-sand' }]) {
      expect(parseAppearance(mergeAppearance({ showInfo: false, appearance: { header: 'banner' } }, a))).toEqual(a);
    }
  });
});
