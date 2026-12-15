// Сводка _summary.json: запись на каждый снимок, слияние запусков и итоги. Чистые функции.
import type { ThemeMode } from './args.ts';

export interface SmallTarget {
  selector: string;
  width: number;
  height: number;
}

export interface SummaryEntry {
  file: string;
  screen: string;
  width: number;
  height: number;
  theme: ThemeMode | null;
  /** Снимок видимой области (файл с суффиксом -vp). */
  viewportOnly: boolean;
  url: string;
  format: 'png' | 'jpg';
  bytes: number;
  /** document.documentElement.scrollWidth и window.innerWidth на момент снимка. */
  scrollWidth: number;
  innerWidth: number;
  horizontalScroll: boolean;
  consoleErrors: number;
  consoleErrorSamples: string[];
  pageErrors: number;
  pageErrorSamples: string[];
  /** Запросы к поддельному Supabase, которых нет в подмене. */
  unmockedRequests: number;
  unmockedSamples: string[];
  /** Запросы на чужие адреса (заблокированы). */
  externalRequests: number;
  externalSamples: string[];
  /** Элементы a/button/[role=button]/input/select/textarea с видимой областью < 44×44 (только ширины ≤ 768; не ошибка). */
  smallTargets: number;
  smallTargetSamples: SmallTarget[];
  /** Сколько `nav aria-label="Разделы магазина"` в дереве на странице магазина (нужна ровно одна); null — не страница магазина. */
  shellNavCount?: number | null;
  /** Зазор (px) между концом содержимого и верхом нижней панели при прокрутке до конца; < 0 — панель закрывает содержимое. null — панели нет. */
  bottomNavGapPx?: number | null;
  /** Элементы оболочки (нижняя панель, шапка, лист «Ещё») меньше 44×44 на ширинах < 1024; null — не проверялось. */
  shellSmallTargets?: number | null;
  /** Подписи нижней панели, которые обрезаны; null — нижней панели нет (ширина ≥ 1024 или открыт лист). */
  bottomNavTruncatedLabels?: number | null;
  /** Плитки хаба ниже своего `min-h`; null — на странице нет хаба. */
  hubTilesTooShort?: number | null;
  /** Имена файлов шрифтов (woff2/woff/otf/ttf), которые страница реально запросила, по порядку и без повторов. У витрины с шрифтом по умолчанию — только Benzin (otf). */
  fontRequests?: string[];
  /** Фото категорий (`…/category-….jpg` в публичном Storage), которые страница реально запросила. У вида «чипы» их быть не должно. */
  categoryImageRequests?: string[];
  /** Что пошло не так при подготовке (не появился ожидаемый элемент, осталась «Загрузка…», превышен размер файла). */
  notes: string[];
  ok: boolean;
}

/** Числа об оболочке админки магазина, снятые в браузере (`measureShell` в run.ts). */
export interface ShellMetrics {
  navCount: number;
  /** Зазор между концом содержимого и верхом нижней панели; null — панели нет или открыт диалог. */
  bottomNavGap: number | null;
  smallTargets: number;
  /** Подписи нижней панели, которые не поместились (`scrollWidth > clientWidth`); не должно быть ни одной. */
  truncatedLabels?: number;
  /** Плитки хаба ниже своего `min-h` (168 у «Заказов» и «Товаров», 132 у остальных); null — на странице нет хаба. */
  hubTilesTooShort?: number | null;
}

/** Замечания по оболочке: не одна `nav`, нижняя панель закрывает конец страницы, мелкие цели на узких экранах. */
export function shellNotes(m: ShellMetrics, width: number): string[] {
  const notes: string[] = [];
  if (m.navCount !== 1) notes.push(`в дереве ${m.navCount} nav «Разделы магазина», нужна ровно одна`);
  if (m.bottomNavGap !== null && m.bottomNavGap < 0) notes.push(`нижняя панель закрывает конец содержимого на ${Math.round(-m.bottomNavGap)} px`);
  if (width < 1024 && m.smallTargets > 0) notes.push(`у оболочки ${m.smallTargets} целей меньше 44×44`);
  if (m.truncatedLabels) notes.push(`подписей нижней панели обрезано: ${m.truncatedLabels}`);
  if (m.hubTilesTooShort) notes.push(`плиток хаба ниже своего min-h: ${m.hubTilesTooShort}`);
  return notes;
}

const FONT_FILE = /\.(woff2?|otf|ttf)$/i;

/** Имя файла шрифта из адреса запроса (`/src/assets/fonts/x.woff2?v=1` → `x.woff2`) или null, если это не шрифт. */
export function fontFileName(url: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return null;
  }
  const name = decodeURIComponent(pathname.slice(pathname.lastIndexOf('/') + 1));
  return FONT_FILE.test(name) ? name : null;
}

/**
 * Проверка woff2-запросов экрана. `allowedPrefixes` — с чего могут начинаться имена запрошенных woff2: `[]` — не должно быть ни одного
 * (витрина с Benzin: он otf, остальные шрифты не нужны), иначе — только свои, и хотя бы один должен быть запрошен. Пусто — всё в порядке.
 */
export function woff2Problem(requested: readonly string[], allowedPrefixes: readonly string[]): string | null {
  const woff2 = [...new Set(requested.filter((f) => /\.woff2$/i.test(f)))];
  if (allowedPrefixes.length === 0) return woff2.length > 0 ? `запрошены woff2, которых быть не должно: ${woff2.join(', ')}` : null;
  const foreign = woff2.filter((f) => !allowedPrefixes.some((p) => f.startsWith(p)));
  if (foreign.length > 0) return `запрошены woff2 чужих шрифтов: ${foreign.join(', ')} (нужны только ${allowedPrefixes.join(', ')}…)`;
  if (woff2.length === 0) return `не запрошен ни один woff2 (ожидались ${allowedPrefixes.join(', ')}…)`;
  return null;
}

/** Имя файла фото категории из адреса запроса к публичному Storage (`…/object/public/shop-media/demo/category-tea.jpg` → `category-tea.jpg`) или null. */
export function categoryImageName(url: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return null;
  }
  if (!pathname.includes('/storage/v1/object/public/')) return null;
  const name = decodeURIComponent(pathname.slice(pathname.lastIndexOf('/') + 1));
  return /^category-/.test(name) ? name : null;
}

export const MAX_SAMPLES = 10;
export const MAX_TARGET_SAMPLES = 40;

/** Снимок без замечаний: нет горизонтальной прокрутки, ошибок консоли/страницы, неподменённых и внешних запросов, заметок. */
export function isOk(e: Omit<SummaryEntry, 'ok'>): boolean {
  return !e.horizontalScroll && e.consoleErrors === 0 && e.pageErrors === 0 && e.unmockedRequests === 0 && e.externalRequests === 0 && e.notes.length === 0;
}

export const entryKey = (e: Pick<SummaryEntry, 'screen' | 'width' | 'theme' | 'viewportOnly'>) => `${e.screen}|${e.width}|${e.theme ?? '-'}|${e.viewportOnly ? 'vp' : 'full'}`;

/** Новые записи заменяют прежние с тем же ключом; остальные сохраняются (несколько запусков в один каталог). */
export function mergeEntries(existing: readonly SummaryEntry[], fresh: readonly SummaryEntry[]): SummaryEntry[] {
  const map = new Map(existing.map((e) => [entryKey(e), e] as const));
  for (const e of fresh) map.set(entryKey(e), e);
  return [...map.values()].sort((a, b) => a.screen.localeCompare(b.screen) || a.width - b.width || (a.theme ?? '').localeCompare(b.theme ?? '') || Number(a.viewportOnly) - Number(b.viewportOnly));
}

export interface SummaryTotals {
  snapshots: number;
  ok: number;
  withFindings: number;
  horizontalScroll: number;
  consoleErrors: number;
  pageErrors: number;
  unmockedRequests: number;
  externalRequests: number;
  oversize: number;
}

export function summarize(entries: readonly SummaryEntry[]): SummaryTotals {
  const count = (pick: (e: SummaryEntry) => boolean) => entries.filter(pick).length;
  return {
    snapshots: entries.length,
    ok: count((e) => e.ok),
    withFindings: count((e) => !e.ok),
    horizontalScroll: count((e) => e.horizontalScroll),
    consoleErrors: entries.reduce((n, e) => n + e.consoleErrors, 0),
    pageErrors: entries.reduce((n, e) => n + e.pageErrors, 0),
    unmockedRequests: entries.reduce((n, e) => n + e.unmockedRequests, 0),
    externalRequests: entries.reduce((n, e) => n + e.externalRequests, 0),
    oversize: count((e) => e.bytes > 400 * 1024),
  };
}

export const unique = (items: readonly string[], max = MAX_SAMPLES): string[] => [...new Set(items)].slice(0, max);
