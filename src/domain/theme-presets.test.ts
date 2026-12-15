import { describe, expect, it } from 'vitest';
import {
  applyPreset,
  defaultRoundedRadius,
  DEFAULT_PRESET_ID,
  getPreset,
  isCustomTheme,
  isPresetId,
  presetsForMode,
  radiusStyle,
  RADIUS_STEPS,
  resolveBasePreset,
  switchMode,
  themeColorsMatch,
  THEME_PRESETS,
  toRounded,
  toSharp,
} from './theme-presets';
import { contrastRatio, DARK_PREMIUM_THEME, THEME_COLOR_KEYS, themeContrastIssues, themeSchema, type ShopTheme } from './theme';

const PAIRS = [
  ['foreground', 'background'],
  ['cardForeground', 'card'],
  ['primaryForeground', 'primary'],
  ['accentForeground', 'accent'],
  ['mutedForeground', 'background'],
] as const;

function minContrast(theme: ShopTheme): number {
  return Math.min(...PAIRS.map(([fg, bg]) => contrastRatio(theme[fg], theme[bg])));
}

const preset = (id: string) => {
  const p = getPreset(id);
  if (!p) throw new Error(`no preset ${id}`);
  return p;
};

describe('THEME_PRESETS', () => {
  it('ten presets: five dark and five light, the default of each mode first', () => {
    expect(THEME_PRESETS).toHaveLength(10);
    expect(presetsForMode('dark')).toHaveLength(5);
    expect(presetsForMode('light')).toHaveLength(5);
    expect(presetsForMode('dark')[0]?.id).toBe(DEFAULT_PRESET_ID.dark);
    expect(presetsForMode('light')[0]?.id).toBe(DEFAULT_PRESET_ID.light);
    expect(DEFAULT_PRESET_ID).toEqual({ dark: 'dark-graphite', light: 'light-graphite' });
    expect(presetsForMode('dark').map((p) => p.id)).toEqual(['dark-graphite', 'dark-gold', 'dark-neon', 'dark-emerald', 'dark-ice']);
    expect(presetsForMode('light').map((p) => p.id)).toEqual(['light-graphite', 'light-mint', 'light-rose', 'light-indigo', 'light-sand']);
  });

  it('the mode of every preset is the mode of its theme, and the radius is 14', () => {
    for (const p of THEME_PRESETS) {
      expect(p.theme.mode).toBe(p.mode);
      expect(p.theme.radius).toBe(14);
    }
  });

  it('ids and labels are unique; colours are lower-case #rrggbb', () => {
    expect(new Set(THEME_PRESETS.map((p) => p.id)).size).toBe(10);
    expect(new Set(THEME_PRESETS.map((p) => p.label)).size).toBe(10);
    for (const p of THEME_PRESETS) {
      for (const key of THEME_COLOR_KEYS) expect(p.theme[key], `${p.id}.${key}`).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('every theme is a valid stored theme', () => {
    for (const p of THEME_PRESETS) expect(() => themeSchema.parse(p.theme), p.id).not.toThrow();
  });

  it('«Тёмное золото» is exactly the theme existing gold shops have', () => {
    expect(preset('dark-gold').theme).toEqual(DARK_PREMIUM_THEME);
  });

  it('no preset has a contrast issue, and each of the five pairs is at least 5.0:1', () => {
    for (const p of THEME_PRESETS) {
      expect(themeContrastIssues(p.theme), p.id).toEqual([]);
      for (const [fg, bg] of PAIRS) {
        expect(contrastRatio(p.theme[fg], p.theme[bg]), `${p.id}: ${fg}/${bg}`).toBeGreaterThanOrEqual(5.0);
      }
    }
  });

  it('the weakest pair of each preset is the one the design notes list (rounded to two places)', () => {
    const expected: Record<string, number> = {
      'dark-graphite': 7.53,
      'dark-gold': 7.52,
      'dark-neon': 5.08,
      'dark-emerald': 8.4,
      'dark-ice': 7.5,
      'light-graphite': 6.17,
      'light-mint': 5.47,
      'light-rose': 6.07,
      'light-indigo': 5.86,
      'light-sand': 6.06,
    };
    for (const p of THEME_PRESETS) expect(minContrast(p.theme), p.id).toBeCloseTo(expected[p.id] as number, 1);
  });

  it('ids and labels carry no tenant names', () => {
    for (const p of THEME_PRESETS) expect(`${p.id} ${p.label}`).not.toMatch(/noir|vapor|mint-lab|pilot/i);
  });

  it('getPreset and isPresetId', () => {
    expect(getPreset('light-sand')?.label).toBe('Песок');
    expect(getPreset('nope')).toBeUndefined();
    expect(isPresetId('dark-ice')).toBe(true);
    expect(isPresetId('nope')).toBe(false);
    expect(isPresetId(42)).toBe(false);
    expect(isPresetId(null)).toBe(false);
  });
});

describe('themeColorsMatch / isCustomTheme', () => {
  it('equal colours match whatever the letter case, mode and radius', () => {
    const base = preset('dark-graphite');
    const upper = { ...base.theme, background: base.theme.background.toUpperCase(), radius: 0 };
    expect(themeColorsMatch(upper, base.theme)).toBe(true);
    expect(isCustomTheme(upper, base)).toBe(false);
    expect(isCustomTheme({ ...base.theme, mode: 'light' }, base)).toBe(false);
  });

  it('a single changed colour makes the theme custom', () => {
    const base = preset('light-mint');
    expect(isCustomTheme({ ...base.theme, primary: '#0f766f' }, base)).toBe(true);
    expect(themeColorsMatch({ ...base.theme, border: '#000000' }, base.theme)).toBe(false);
  });
});

describe('resolveBasePreset', () => {
  it('the old gold theme is «Тёмное золото»', () => {
    expect(resolveBasePreset(DARK_PREMIUM_THEME).id).toBe('dark-gold');
    expect(resolveBasePreset(DARK_PREMIUM_THEME, null).id).toBe('dark-gold');
  });

  it('a stored base of the same mode wins, even when the colours were edited', () => {
    const edited = { ...preset('dark-neon').theme, primary: '#ff00ff' };
    expect(resolveBasePreset(edited, 'dark-neon').id).toBe('dark-neon');
    expect(resolveBasePreset(DARK_PREMIUM_THEME, 'dark-ice').id).toBe('dark-ice');
  });

  it('a stored base of the other mode is ignored', () => {
    expect(resolveBasePreset(DARK_PREMIUM_THEME, 'light-mint').id).toBe('dark-gold');
    const lightEdited = { ...preset('light-rose').theme, primary: '#123456' };
    expect(resolveBasePreset(lightEdited, 'dark-neon').id).toBe('light-graphite');
  });

  it('an unknown or empty base is ignored', () => {
    expect(resolveBasePreset(DARK_PREMIUM_THEME, 'zzz').id).toBe('dark-gold');
    expect(resolveBasePreset(DARK_PREMIUM_THEME, '').id).toBe('dark-gold');
    expect(resolveBasePreset(preset('light-sand').theme, 'zzz').id).toBe('light-sand');
  });

  it('colours that match no preset give the default of the mode', () => {
    expect(resolveBasePreset({ ...preset('dark-ice').theme, primary: '#010203' }).id).toBe('dark-graphite');
    expect(resolveBasePreset({ ...preset('light-indigo').theme, primary: '#010203' }).id).toBe('light-graphite');
  });

  it('a preset of the other mode is not claimed by a theme that only changed `mode` (the old switch)', () => {
    const oldSwitch: ShopTheme = { ...preset('dark-gold').theme, mode: 'light' };
    expect(resolveBasePreset(oldSwitch).id).toBe('light-graphite');
  });

  it('every preset resolves to itself from its own theme', () => {
    for (const p of THEME_PRESETS) expect(resolveBasePreset(p.theme).id).toBe(p.id);
  });
});

describe('applyPreset / switchMode', () => {
  it('applyPreset takes colours and mode and keeps the radius', () => {
    const current: ShopTheme = { ...preset('dark-graphite').theme, radius: 6 };
    const next = applyPreset(current, preset('light-rose'));
    expect(next).toEqual({ ...preset('light-rose').theme, radius: 6 });
    expect(current.radius).toBe(6);
    expect(current.mode).toBe('dark');
  });

  it('switchMode gives the default palette of the new mode and keeps the radius', () => {
    const gold: ShopTheme = { ...DARK_PREMIUM_THEME, radius: 20 };
    const light = switchMode(gold, 'light');
    expect(light).toEqual({ ...preset('light-graphite').theme, radius: 20 });
    expect(switchMode(light, 'dark')).toEqual({ ...preset('dark-graphite').theme, radius: 20 });
  });

  it('switchMode keeps a sharp (0) radius', () => {
    expect(switchMode({ ...preset('dark-ice').theme, radius: 0 }, 'light').radius).toBe(0);
  });

  it('the same mode returns the same theme object, hand-made colours included', () => {
    const custom: ShopTheme = { ...preset('dark-ice').theme, primary: '#abcdef' };
    expect(switchMode(custom, 'dark')).toBe(custom);
  });

  it('hand-made colours do not travel to the other mode', () => {
    const custom: ShopTheme = { ...preset('dark-ice').theme, primary: '#abcdef' };
    expect(switchMode(custom, 'light')).toEqual(preset('light-graphite').theme);
  });

  it('does not change its input', () => {
    const input: ShopTheme = { ...DARK_PREMIUM_THEME };
    switchMode(input, 'light');
    applyPreset(input, preset('light-sand'));
    expect(input).toEqual(DARK_PREMIUM_THEME);
  });
});

describe('radius rules', () => {
  it('0 is sharp, anything above is rounded', () => {
    expect(radiusStyle(0)).toBe('sharp');
    expect(radiusStyle(6)).toBe('rounded');
    expect(radiusStyle(28)).toBe('rounded');
  });

  it('the quick steps are 6, 10, 14, 20, 28 and the default rounded radius is 14', () => {
    expect(RADIUS_STEPS).toEqual([6, 10, 14, 20, 28]);
    expect(defaultRoundedRadius).toBe(14);
  });

  it('toSharp sets 0 and leaves the rest', () => {
    const t = preset('dark-ice').theme;
    expect(toSharp(t)).toEqual({ ...t, radius: 0 });
    expect(t.radius).toBe(14);
  });

  it('toRounded returns to the last non-zero radius, else 14', () => {
    const sharp = toSharp(preset('light-sand').theme);
    expect(toRounded(sharp, 20).radius).toBe(20);
    expect(toRounded(sharp).radius).toBe(14);
    expect(toRounded(sharp, 0).radius).toBe(14);
    expect(toRounded(sharp, -3).radius).toBe(14);
    expect(toRounded(sharp, 20)).toEqual({ ...sharp, radius: 20 });
  });
});
