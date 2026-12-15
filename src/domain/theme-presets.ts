import { THEME_COLOR_KEYS, type ShopTheme } from './theme';

/**
 * The ten ready-made colour themes of the storefront builder: five for each mode. Colours are those of
 * `agent-bridge/design/02-presets-and-variants.md` §2; every pair that `themeContrastIssues` checks is ≥ 5.0:1 (a test repeats it).
 * Nothing here is stored: a shop keeps its colours in `shops.theme_config` as before, a preset is only a way to fill them in.
 */
export type ThemeMode = ShopTheme['mode'];

export interface ThemePreset {
  id: string;
  mode: ThemeMode;
  label: string;
  theme: ShopTheme;
}

/** The radius every preset is drawn with — the one of the current default theme. «Прямой/Скруглённый» is a separate choice. */
const PRESET_RADIUS = 14;

function preset(id: string, mode: ThemeMode, label: string, colors: Omit<ShopTheme, 'mode' | 'radius'>): ThemePreset {
  return { id, mode, label, theme: { mode, radius: PRESET_RADIUS, ...colors } };
}

export const THEME_PRESETS: readonly ThemePreset[] = [
  preset('dark-graphite', 'dark', 'Графит', {
    background: '#0c0c0d',
    foreground: '#f5f5f6',
    card: '#161618',
    cardForeground: '#f5f5f6',
    primary: '#f5f5f6',
    primaryForeground: '#0c0c0d',
    accent: '#242427',
    accentForeground: '#f5f5f6',
    muted: '#1d1d20',
    mutedForeground: '#a0a0a8',
    border: '#2b2b2f',
  }),
  preset('dark-gold', 'dark', 'Тёмное золото', {
    background: '#0e0e10',
    foreground: '#f4f4f5',
    card: '#18181b',
    cardForeground: '#f4f4f5',
    primary: '#d4a24c',
    primaryForeground: '#141414',
    accent: '#2b2b31',
    accentForeground: '#f4f4f5',
    muted: '#232327',
    mutedForeground: '#a1a1aa',
    border: '#2e2e34',
  }),
  preset('dark-neon', 'dark', 'Неон-фиолет', {
    background: '#090610',
    foreground: '#f5f3ff',
    card: '#151020',
    cardForeground: '#f5f3ff',
    primary: '#a855f7',
    primaryForeground: '#090610',
    accent: '#2a1b3d',
    accentForeground: '#f5f3ff',
    muted: '#21152f',
    mutedForeground: '#b8afc9',
    border: '#372747',
  }),
  preset('dark-emerald', 'dark', 'Изумруд', {
    background: '#07100d',
    foreground: '#ecfdf5',
    card: '#0e1b16',
    cardForeground: '#ecfdf5',
    primary: '#34d399',
    primaryForeground: '#04120c',
    accent: '#12281f',
    accentForeground: '#d1fae5',
    muted: '#0f201a',
    mutedForeground: '#8fb3a4',
    border: '#1e3a2f',
  }),
  preset('dark-ice', 'dark', 'Лёд', {
    background: '#070b14',
    foreground: '#eef4ff',
    card: '#0f1626',
    cardForeground: '#eef4ff',
    primary: '#60a5fa',
    primaryForeground: '#06101f',
    accent: '#16223a',
    accentForeground: '#dbe8ff',
    muted: '#111b2e',
    mutedForeground: '#93a4c4',
    border: '#22314f',
  }),
  preset('light-graphite', 'light', 'Белый графит', {
    background: '#f7f7f8',
    foreground: '#111113',
    card: '#ffffff',
    cardForeground: '#111113',
    primary: '#111113',
    primaryForeground: '#ffffff',
    accent: '#ececef',
    accentForeground: '#111113',
    muted: '#f0f0f2',
    mutedForeground: '#5c5c66',
    border: '#e1e1e5',
  }),
  preset('light-mint', 'light', 'Мята', {
    background: '#f6f8f7',
    foreground: '#0f1a17',
    card: '#ffffff',
    cardForeground: '#0f1a17',
    primary: '#0f766e',
    primaryForeground: '#ffffff',
    accent: '#e3f1ee',
    accentForeground: '#0f3d38',
    muted: '#eef3f1',
    mutedForeground: '#4b5b57',
    border: '#dbe4e1',
  }),
  preset('light-rose', 'light', 'Роза', {
    background: '#fbf7f6',
    foreground: '#1f1416',
    card: '#ffffff',
    cardForeground: '#1f1416',
    primary: '#be123c',
    primaryForeground: '#ffffff',
    accent: '#fde8ec',
    accentForeground: '#4c0519',
    muted: '#f5eeee',
    mutedForeground: '#6b5a5e',
    border: '#ecdcdf',
  }),
  preset('light-indigo', 'light', 'Индиго', {
    background: '#f5f7fb',
    foreground: '#0f172a',
    card: '#ffffff',
    cardForeground: '#0f172a',
    primary: '#3730a3',
    primaryForeground: '#ffffff',
    accent: '#e6e9fb',
    accentForeground: '#1e1b4b',
    muted: '#edf0f7',
    mutedForeground: '#55607a',
    border: '#dde2ef',
  }),
  preset('light-sand', 'light', 'Песок', {
    background: '#faf6f0',
    foreground: '#231a12',
    card: '#fffdf9',
    cardForeground: '#231a12',
    primary: '#9a3412',
    primaryForeground: '#ffffff',
    accent: '#f3e7d6',
    accentForeground: '#3b2412',
    muted: '#f1e9dc',
    mutedForeground: '#6b5b4a',
    border: '#e6d9c5',
  }),
];

/** The preset a shop starts from in each mode: the first of the mode. */
export const DEFAULT_PRESET_ID: Record<ThemeMode, string> = { dark: 'dark-graphite', light: 'light-graphite' };

export function presetsForMode(mode: ThemeMode): readonly ThemePreset[] {
  return THEME_PRESETS.filter((p) => p.mode === mode);
}

/** An unknown id gives `undefined`. */
export function getPreset(id: string): ThemePreset | undefined {
  return THEME_PRESETS.find((p) => p.id === id);
}

export function isPresetId(value: unknown): value is string {
  return typeof value === 'string' && getPreset(value) !== undefined;
}

function defaultPreset(mode: ThemeMode): ThemePreset {
  // The ids above always exist; the lookup cannot fail.
  return getPreset(DEFAULT_PRESET_ID[mode]) as ThemePreset;
}

/** All 11 colours are equal (`#RRGGBB`, letter case ignored). Mode and radius do not take part. */
export function themeColorsMatch(a: ShopTheme, b: ShopTheme): boolean {
  return THEME_COLOR_KEYS.every((key) => a[key].toLowerCase() === b[key].toLowerCase());
}

/**
 * The preset a shop's theme is measured against («Своя» = the colours differ from it, «Вернуть тему» = back to it):
 * the stored `themeBase` if it is a known preset of the theme's mode; otherwise the preset of the theme's mode whose
 * colours are the theme's (so a shop with the old gold theme shows «Тёмное золото»); otherwise the default of the mode.
 * Only presets of the theme's own mode are considered: the old dark-mode switch changed `mode` and kept the colours,
 * and such a pairing must not claim a preset of the other mode.
 */
export function resolveBasePreset(theme: ShopTheme, themeBase?: string | null): ThemePreset {
  const stored = themeBase ? getPreset(themeBase) : undefined;
  if (stored && stored.mode === theme.mode) return stored;
  return presetsForMode(theme.mode).find((p) => themeColorsMatch(theme, p.theme)) ?? defaultPreset(theme.mode);
}

/** «Своя»: the colours are not those of the base preset. Radius and mode do not matter. */
export function isCustomTheme(theme: ShopTheme, base: ThemePreset): boolean {
  return !themeColorsMatch(theme, base.theme);
}

/** The colours and mode of a preset; the radius stays what it was (rounding is a separate choice). */
export function applyPreset(theme: ShopTheme, preset: ThemePreset): ShopTheme {
  return { ...preset.theme, radius: theme.radius };
}

/**
 * «Светлая/Тёмная»: the palette of the default preset of the new mode, the radius stays. Hand-made colours do not travel
 * to the other mode (the «Отменить» of the save bar brings them back). The same mode gives the same theme.
 * The old base does not matter: the default preset of the new mode is used (design/02 §4: no «twin» pairs).
 */
export function switchMode(theme: ShopTheme, mode: ThemeMode): ShopTheme {
  if (theme.mode === mode) return theme;
  return applyPreset(theme, defaultPreset(mode));
}

/** Steps of the quick radius choice of the «Скруглённый интерфейс». */
export const RADIUS_STEPS: readonly number[] = [6, 10, 14, 20, 28];
export const defaultRoundedRadius = 14;

export function radiusStyle(radius: number): 'sharp' | 'rounded' {
  return radius === 0 ? 'sharp' : 'rounded';
}

export function toSharp(theme: ShopTheme): ShopTheme {
  return { ...theme, radius: 0 };
}

/** Back to rounded: the last non-zero radius the screen remembers, else 14. */
export function toRounded(theme: ShopTheme, lastRadius?: number): ShopTheme {
  return { ...theme, radius: lastRadius !== undefined && lastRadius > 0 ? lastRadius : defaultRoundedRadius };
}
