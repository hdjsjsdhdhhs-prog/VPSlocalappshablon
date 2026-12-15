// План прогона модулей проверок: какие экраны × ширины × темы получают какие модули. Чистые данные и функции — без браузера.
import { createHash } from 'node:crypto';
import type { ThemeMode } from '../args.ts';
import type { AuditScreen } from '../audit-set.ts';
import { AXE_RULES_VERSION } from './axe.ts';
import { KEYS_RULES_VERSION } from './keys-core.ts';
import { MOTION_RULES_VERSION } from './motion.ts';
import { TEXTS_RULES_VERSION } from './texts-core.ts';
import type { CheckModule } from './types.ts';

export const AXE_WIDTHS: readonly number[] = [360, 1280];
export const KEYS_WIDTHS: readonly number[] = [390, 1280];
export const TEXTS_WIDTHS: readonly number[] = [390, 1280];
export const MOTION_WIDTHS: readonly number[] = [390, 1280];

/** Экраны модуля `motion` (любого уровня): витрина, оболочка, конструктор, окно, лист «Ещё», панель сохранения до и после. */
export const MOTION_SCREENS: readonly string[] = [
  'storefront-home',
  'storefront-cart',
  'admin-dashboard',
  'admin-settings',
  'admin-product-edit-delete',
  'admin-more-sheet',
  'admin-settings-dirty',
  'admin-settings-saved',
];

export const SHELL_SCREENS: readonly string[] = ['admin-dashboard'];
export const SAVEBAR_SCREENS: readonly string[] = ['admin-settings-dirty', 'admin-store-dirty', 'admin-fulfillment-dirty', 'admin-settings-error'];
export const BUILDER_SCREENS: readonly string[] = ['admin-settings', 'admin-settings-variants'];

export interface EnterTarget {
  label: string;
  selector: string;
  /** Шаблон имени (RegExp в виде текста) или null. */
  name: string | null;
}

/** Enter на витрине: плитка категории и кнопки «В корзину». */
export const ENTER_TARGETS: Readonly<Record<string, readonly EnterTarget[]>> = {
  'storefront-home': [
    { label: 'плитка категории', selector: '[data-testid="category-tile"]', name: null },
    { label: '«В корзину» у карточки', selector: 'button', name: '^В корзину' },
  ],
  'storefront-product': [{ label: '«В корзину» на странице товара', selector: 'button', name: 'орзин' }],
  'storefront-cart': [{ label: 'увеличить количество', selector: 'button', name: '^(Увеличить|Добавить|Ещё одну)' }],
};

export interface CheckCell {
  aud: AuditScreen;
  width: number;
  /** Тема, в которой открывается страница (у админки — `dark`). */
  theme: ThemeMode;
  /** Тема в записи: null у админки. */
  recTheme: ThemeMode | null;
  modules: CheckModule[];
}

export interface ScreenLimits {
  themed: boolean;
  minWidth?: number;
  maxWidth?: number;
}

/** Какие ширины и темы получает экран в модуле; пусто — экран модулю не подходит. */
export function cellsFor(module: CheckModule, aud: AuditScreen, limits: ScreenLimits): Array<{ width: number; theme: ThemeMode; recTheme: ThemeMode | null }> {
  let widths: readonly number[];
  let themes: ThemeMode[];
  if (module === 'axe') {
    if (aud.tier !== 1) return [];
    widths = AXE_WIDTHS;
    themes = limits.themed ? aud.themes : ['dark'];
  } else if (module === 'keys' || module === 'texts') {
    if (aud.tier !== 1) return [];
    widths = module === 'keys' ? KEYS_WIDTHS : TEXTS_WIDTHS;
    themes = limits.themed ? aud.themes : ['dark'];
  } else {
    if (!MOTION_SCREENS.includes(aud.name)) return [];
    widths = MOTION_WIDTHS;
    themes = ['dark'];
  }
  const out: Array<{ width: number; theme: ThemeMode; recTheme: ThemeMode | null }> = [];
  for (const theme of themes) {
    for (const width of widths) {
      if (width < (limits.minWidth ?? 0) || width > (limits.maxWidth ?? Infinity)) continue;
      out.push({ width, theme, recTheme: limits.themed ? theme : null });
    }
  }
  return out;
}

/** План: ячейки «экран × ширина × тема» с набором модулей; порядок — как в наборе аудита. `widths` (пусто — все) сужает ширины. */
export function planChecks(set: readonly AuditScreen[], modules: readonly CheckModule[], limitsOf: (name: string) => ScreenLimits, widths: readonly number[] = []): CheckCell[] {
  const cells: CheckCell[] = [];
  for (const aud of set) {
    const byKey = new Map<string, CheckCell>();
    for (const module of modules) {
      for (const c of cellsFor(module, aud, limitsOf(aud.name))) {
        if (widths.length > 0 && !widths.includes(c.width)) continue;
        const key = `${c.width}|${c.theme}`;
        const cell = byKey.get(key) ?? { aud, width: c.width, theme: c.theme, recTheme: c.recTheme, modules: [] };
        cell.modules.push(module);
        byKey.set(key, cell);
      }
    }
    cells.push(...[...byKey.values()].sort((a, b) => a.theme.localeCompare(b.theme) || b.width - a.width));
  }
  return cells;
}

export const RULES_VERSION: Readonly<Record<CheckModule, string>> = { axe: AXE_RULES_VERSION, keys: KEYS_RULES_VERSION, motion: MOTION_RULES_VERSION, texts: TEXTS_RULES_VERSION };

/** Хеш для `--resume`: версия правил модуля + определение экрана + данные харнесса + ширина и тема. */
export function checkHash(module: CheckModule, parts: { fingerprint: string; dataHash: string; width: number; theme: ThemeMode | null }): string {
  return createHash('sha256')
    .update(`${module}:${RULES_VERSION[module]}`)
    .update('\n')
    .update(parts.fingerprint)
    .update('\n')
    .update(`${parts.width}|${parts.theme ?? '-'}|${parts.dataHash}`)
    .digest('hex')
    .slice(0, 16);
}

/** Запись готова, если она есть и хеш тот же. */
export const isCheckResumable = (existing: { hash: string } | undefined, hash: string): boolean => existing !== undefined && existing.hash === hash;
