// Разбор аргументов `pnpm ui:shots` и сборка имён файлов. Чистые функции: браузер и Vite здесь не запускаются.
import { CliError } from '../lib/cli.ts';

export const DEFAULT_WIDTHS = [360, 390, 768, 1280] as const;
/** Высоты окна по ширинам (UI-BRIEF §10); для нестандартной ширины — 800. */
const HEIGHT_BY_WIDTH: Record<number, number> = { 320: 640, 360: 740, 390: 844, 768: 1024, 1280: 800 };
export const FALLBACK_HEIGHT = 800;

export type ThemeChoice = 'dark' | 'light' | 'both';
export type ThemeMode = 'dark' | 'light';

export interface CliOptions {
  /** Номер задачи NNNN: каталог agent-bridge/reports/shots/NNNN/. */
  task: string;
  /** Имена экранов; пусто допустимо только при `list`. */
  screens: string[];
  widths: number[];
  theme: ThemeChoice;
  /** Дополнительно снять видимую область (без fullPage) для всех выбранных экранов. */
  viewport: boolean;
  list: boolean;
}

export function heightForWidth(width: number): number {
  return HEIGHT_BY_WIDTH[width] ?? FALLBACK_HEIGHT;
}

const VALUE_FLAGS = new Set(['task', 'screens', 'widths', 'theme']);
const BOOLEAN_FLAGS = new Set(['list', 'viewport']);

function splitList(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Параметры: --task NNNN --screens a,b,c [--widths 360,390] [--theme dark|light|both] [--viewport] [--list].
 * Допускается и форма `--flag=value`. Неизвестный флаг — ошибка (опечатка не должна молча менять набор снимков).
 */
export function parseCliArgs(argv: readonly string[], allScreens: readonly string[] = []): CliOptions {
  const values = new Map<string, string>();
  const bools = new Set<string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (!arg.startsWith('--')) throw new CliError(`Неожиданный аргумент «${arg}». Формат: --флаг значение`);
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);
    if (BOOLEAN_FLAGS.has(name)) {
      if (inline !== undefined && inline !== 'true') throw new CliError(`Флаг --${name} не принимает значение`);
      bools.add(name);
    } else if (VALUE_FLAGS.has(name)) {
      const value = inline ?? argv[i + 1];
      if (value === undefined || (inline === undefined && value.startsWith('--'))) throw new CliError(`Укажите значение: --${name} <значение>`);
      if (inline === undefined) i += 1;
      values.set(name, value);
    } else {
      throw new CliError(`Неизвестный флаг --${name}. Допустимо: --task, --screens, --widths, --theme, --viewport, --list`);
    }
  }

  const list = bools.has('list');
  const task = values.get('task')?.trim() ?? '';
  if (!list) {
    if (!task) throw new CliError('Укажите --task NNNN (номер задачи: файлы пойдут в agent-bridge/reports/shots/NNNN/)');
    if (!/^\d{4}$/.test(task)) throw new CliError(`--task: четыре цифры, например 0013 (получено «${task}»)`);
  }

  const rawScreens = splitList(values.get('screens') ?? '');
  if (!list && rawScreens.length === 0) throw new CliError('Укажите --screens a,b,c (или --screens all; список — --list)');
  const screens = rawScreens.length === 1 && rawScreens[0] === 'all' ? [...allScreens] : rawScreens;

  const rawWidths = values.get('widths');
  const widths = rawWidths === undefined ? [...DEFAULT_WIDTHS] : splitList(rawWidths).map((w) => Number(w));
  if (widths.length === 0 || widths.some((w) => !Number.isInteger(w) || w < 280 || w > 3840)) {
    throw new CliError(`--widths: целые числа от 280 до 3840 через запятую (получено «${rawWidths ?? ''}»)`);
  }

  const theme = (values.get('theme') ?? 'dark') as ThemeChoice;
  if (theme !== 'dark' && theme !== 'light' && theme !== 'both') throw new CliError(`--theme: dark, light или both (получено «${theme}»)`);

  return { task, screens, widths: [...new Set(widths)], theme, viewport: bools.has('viewport'), list };
}

export function themesFor(choice: ThemeChoice): ThemeMode[] {
  return choice === 'both' ? ['dark', 'light'] : [choice];
}

export interface FileNameParts {
  screen: string;
  width: number;
  /** null для экранов без темы (админка всегда графитовая). */
  theme: ThemeMode | null;
  /** Снимок видимой области вместо всей страницы. */
  viewport: boolean;
  ext: 'png' | 'jpg';
}

/** экран-ширина[-тема][-vp].png, например admin-dashboard-360.png, storefront-home-390-light.png. */
export function buildFileName({ screen, width, theme, viewport, ext }: FileNameParts): string {
  return `${screen}-${width}${theme ? `-${theme}` : ''}${viewport ? '-vp' : ''}.${ext}`;
}
