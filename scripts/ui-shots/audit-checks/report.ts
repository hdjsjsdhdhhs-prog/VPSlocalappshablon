// Чистая часть отчёта модулей проверок: замечания по записям, сводка `_checks.md`, слияние записей для `--resume`.
// Браузера здесь нет: всё проверяется `audit-checks.test.ts`.
import type { ThemeMode } from '../args.ts';
import type { AxeRecord } from './axe.ts';
import { AXE_RULES_VERSION, AXE_TAGS, KNOWN_NOISE } from './axe.ts';
import type { KeysRecord } from './keys.ts';
import { KEYS_RULES_VERSION, MAX_TAB_STOPS, ROW_TOLERANCE, summarizeStops, visualOrderViolations } from './keys-core.ts';
import type { MotionRecord, StaticMotionScan } from './motion.ts';
import { COLOR_TRANSITION_MAX, MOTION_MIN_SECONDS, MOTION_RULES_VERSION, violationsOf } from './motion.ts';
import { checkKeyOf, type CheckKey, type CheckModule } from './types.ts';

export const CHECKS_FORMAT = 'c1';

export type CheckSeverity = 'defect' | 'note';

export interface CheckFinding {
  /** Для axe — `axe:<id правила>`; для остальных — идентификатор из `CATEGORIES`. */
  category: string;
  severity: CheckSeverity;
  count: number;
  text: string;
  sample?: string;
}

export interface CheckFailed {
  module: CheckModule;
  screen: string;
  width: number;
  theme: ThemeMode | null;
  reason: string;
}

export interface FocusShot {
  type: 'no-indicator' | 'obscured';
  file: string;
  screen: string;
  width: number;
  theme: ThemeMode | null;
  stop: string;
}

export interface ChecksFile {
  format: string;
  generatedAt: string;
  browser?: { name: string; version: string; via: string };
  axe: AxeRecord[];
  keys: KeysRecord[];
  motion: MotionRecord[];
  failed: CheckFailed[];
  timings: Record<string, number>;
  staticMotion?: StaticMotionScan;
  focusShots: FocusShot[];
}

export const emptyChecksFile = (): ChecksFile => ({ format: CHECKS_FORMAT, generatedAt: '', axe: [], keys: [], motion: [], failed: [], timings: {}, focusShots: [] });

interface CategoryDef {
  id: string;
  module: CheckModule;
  title: string;
  severity: CheckSeverity;
  rule: string;
}

/** Категории `keys` и `motion` (у `axe` категория — само правило axe). */
export const CATEGORIES: readonly CategoryDef[] = [
  { id: 'no-indicator', module: 'keys', title: 'Нет видимого индикатора фокуса (2.4.7)', severity: 'defect', rule: 'вычисленные `outline`, `box-shadow`, рамка и фон элемента, его потомков (до 30) и предков (до 3 уровней; у предков фон не считается) до и после фокуса не отличаются; элемент 1×1 — тоже' },
  { id: 'obscured-full', module: 'keys', title: 'Сфокусированный элемент перекрыт целиком (2.4.11)', severity: 'defect', rule: 'после прокрутки браузера центр и четыре точки у углов видимой части (отступ 20 %, чтобы скругления не давали ложных срабатываний) закрыты `fixed`/`sticky`-блоком' },
  { id: 'obscured-partial', module: 'keys', title: 'Сфокусированный элемент перекрыт частично (2.4.11)', severity: 'defect', rule: 'закрыт центр или хотя бы одна из четырёх точек у углов видимой части' },
  { id: 'offscreen', module: 'keys', title: 'Фокус вне окна браузера', severity: 'defect', rule: 'после Tab элемент целиком вне видимой области' },
  { id: 'tabindex-positive', module: 'keys', title: 'Элемент с `tabindex` больше 0', severity: 'defect', rule: 'любой элемент страницы с положительным `tabindex`' },
  { id: 'trap', module: 'keys', title: 'Ловушка Tab (2.1.2)', severity: 'defect', rule: `Tab замкнулся на уже посещённом элементе вне окна, не дойдя до начала; проход до ${MAX_TAB_STOPS} остановок без повторов — не ловушка` },
  { id: 'tab-order', module: 'keys', title: 'Порядок Tab отличается от визуального', severity: 'note', rule: `переход выше предыдущей остановки больше чем на ${ROW_TOLERANCE} px или левее на той же строке; в тексте — число переходов и первая пара` },
  { id: 'unreachable', module: 'keys', title: 'Видимые элементы, до которых Tab не дошёл', severity: 'note', rule: 'считается, только если проход закончился кругом (не лимитом 80)' },
  { id: 'dialog-focus', module: 'keys', title: 'Окно: фокус не внутри после открытия', severity: 'defect', rule: 'у открытого `[role=dialog]` активный элемент вне окна' },
  { id: 'dialog-escape', module: 'keys', title: 'Окно: Tab или Shift+Tab вывел фокус за окно', severity: 'defect', rule: 'из 20 нажатий хотя бы одно оставило фокус вне окна' },
  { id: 'dialog-esc', module: 'keys', title: 'Окно: Esc не закрыл окно', severity: 'defect', rule: 'через 1,5 с после Esc число открытых окон не уменьшилось (при подтверждении поверх окна Esc закрывает только верхнее; если закрытие запрещено сценарием, это видно в тексте окна)' },
  { id: 'dialog-return', module: 'keys', title: 'Окно: после закрытия фокус не вернулся к открывшему элементу', severity: 'defect', rule: 'открывший элемент известен (журнал фокуса), но фокус на `body` или другом элементе' },
  { id: 'shell', module: 'keys', title: 'Оболочка: клавиатура не проходит сценарий', severity: 'defect', rule: 'пропуск к содержимому, `aria-current="page"`, сворачивание боковой панели, лист «Ещё»' },
  { id: 'savebar', module: 'keys', title: 'Панель сохранения: клавиатура не проходит сценарий', severity: 'defect', rule: '«Сохранить» и «Отменить» достижимы Tab, Ctrl+S запускает сохранение, «К ошибке» ведёт к ошибке' },
  { id: 'builder-arrows', module: 'keys', title: 'Конструктор: у группы `role=radio` нет стрелочной навигации', severity: 'defect', rule: 'стрелка не двигает ни фокус, ни выбор' },
  { id: 'builder-keys', module: 'keys', title: 'Конструктор: Space/Enter не выбирают вариант или несколько Tab-остановок', severity: 'note', rule: 'у группы переключателей ожидается одна Tab-остановка и выбор по Space/Enter' },
  { id: 'enter', module: 'keys', title: 'Enter на элементе витрины ничего не меняет', severity: 'defect', rule: 'после Enter не изменились адрес, число окон, `aria-pressed` и текст страницы' },
  { id: 'motion-animation', module: 'motion', title: 'Движение не отключается: анимация при `reduce`', severity: 'defect', rule: `\`animation-name\` не \`none\` и длительность > ${MOTION_MIN_SECONDS} с у элемента при \`prefers-reduced-motion: reduce\`` },
  { id: 'motion-infinite', module: 'motion', title: 'Движение не отключается: бесконечная анимация при `reduce`', severity: 'defect', rule: '`animation-iteration-count: infinite` вне индикаторов загрузки' },
  { id: 'motion-transition', module: 'motion', title: 'Движение не отключается: переход при `reduce`', severity: 'defect', rule: `\`transition\` длиннее ${MOTION_MIN_SECONDS} с, кроме цвета/фона/рамки/прозрачности/тени короче ${COLOR_TRANSITION_MAX} с` },
  { id: 'motion-spinner', module: 'motion', title: 'Индикатор загрузки анимируется при `reduce`', severity: 'note', rule: '`animate-spin`, `role=status`, `aria-busy` — допустимо, если это единственное движение; отмечается отдельно' },
];

// ---- замечания по записям -------------------------------------------------------------------------------------------

const f = (category: string, severity: CheckSeverity, count: number, text: string, sample?: string): CheckFinding => ({ category, severity, count, text, ...(sample ? { sample } : {}) });

export function axeFindings(rec: AxeRecord): CheckFinding[] {
  return rec.rules.map((r) => f(`axe:${r.id}`, r.kind === 'defect' ? 'defect' : 'note', r.nodes, `${r.id} (${r.impact}${r.kind === 'best-practice' ? ', best-practice' : ''}): ${r.nodes}`, r.samples[0] ? `${r.samples[0].target} — ${r.samples[0].html}` : undefined));
}

export function keysFindings(rec: KeysRecord): CheckFinding[] {
  const out: CheckFinding[] = [];
  const w = rec.walk;
  if (w) {
    const s = summarizeStops(w.stops);
    if (s.noIndicator.length > 0) out.push(f('no-indicator', 'defect', s.noIndicator.length, `нет индикатора фокуса: ${s.noIndicator.length}`, `${s.noIndicator[0]!.n}. ${s.noIndicator[0]!.s} «${s.noIndicator[0]!.name}»${s.noIndicator[0]!.tiny ? ' (1×1)' : ''}`));
    const full = s.obscured.filter((o) => o.obscured === 'full');
    const partial = s.obscured.filter((o) => o.obscured === 'partial');
    if (full.length > 0) out.push(f('obscured-full', 'defect', full.length, `фокус перекрыт целиком: ${full.length}`, `${full[0]!.n}. ${full[0]!.s} «${full[0]!.name}» под ${full[0]!.by ?? '?'}`));
    if (partial.length > 0) out.push(f('obscured-partial', 'defect', partial.length, `фокус перекрыт частично: ${partial.length}`, `${partial[0]!.n}. ${partial[0]!.s} «${partial[0]!.name}» под ${partial[0]!.by ?? '?'}`));
    if (s.offscreen.length > 0) out.push(f('offscreen', 'defect', s.offscreen.length, `фокус вне окна: ${s.offscreen.length}`, `${s.offscreen[0]!.n}. ${s.offscreen[0]!.s} «${s.offscreen[0]!.name}»`));
    if (w.positiveTabindexOnPage > 0) out.push(f('tabindex-positive', 'defect', w.positiveTabindexOnPage, `tabindex > 0: ${w.positiveTabindexOnPage}`));
    if (w.trap) out.push(f('trap', 'defect', 1, `ловушка Tab: круг из ${w.stops.length} остановок`, w.stops.at(-1) ? `${w.stops.at(-1)!.n}. ${w.stops.at(-1)!.s}` : undefined));
    const order = visualOrderViolations(w.stops);
    if (order.length > 0) out.push(f('tab-order', 'note', order.length, `порядок Tab ≠ визуальному: ${order.length}`, order[0]!.text));
    if (w.end !== 'limit' && w.end !== 'empty' && w.unreachable.count > 0) out.push(f('unreachable', 'note', w.unreachable.count, `не достигнуто Tab: ${w.unreachable.count}`, w.unreachable.samples[0]));
  }
  const d = rec.dialog;
  if (d) {
    const title = d.title || 'без названия';
    if (!d.focusInside) out.push(f('dialog-focus', 'defect', 1, `окно «${title}»: фокус не внутри после открытия`));
    if (d.tabEscapes + d.shiftTabEscapes > 0) out.push(f('dialog-escape', 'defect', d.tabEscapes + d.shiftTabEscapes, `окно «${title}»: Tab вышел ${d.tabEscapes}, Shift+Tab вышел ${d.shiftTabEscapes} из 20`));
    if (!d.escCloses) out.push(f('dialog-esc', 'defect', 1, `окно «${title}»: Esc не закрыл`));
    if (d.escCloses && d.openerKnown && d.returned !== 'opener') out.push(f('dialog-return', 'defect', 1, `окно «${title}»: фокус после закрытия — ${d.returnedTo}`));
  }
  const sh = rec.shell;
  if (sh) {
    if (!sh.skipLinkFirst) out.push(f('shell', 'defect', 1, `первая остановка Tab — не «Перейти к содержимому»: ${sh.skipLinkName}`));
    if (!sh.skipMovesToMain) out.push(f('shell', 'defect', 1, 'Enter по «Перейти к содержимому» не переводит фокус в основное содержимое'));
    if (sh.ariaCurrent < 1) out.push(f('shell', 'defect', 1, 'нет `aria-current="page"` в навигации'));
    if (sh.sidebarToggle && (!sh.sidebarToggle.reached || !sh.sidebarToggle.collapsedByEnter)) out.push(f('shell', 'defect', 1, sh.sidebarToggle.reached ? `Enter не сворачивает боковую панель (${sh.sidebarToggle.widthBefore}→${sh.sidebarToggle.widthAfter})` : 'кнопка сворачивания боковой панели не достигнута Tab'));
    if (sh.more) {
      const m = sh.more;
      if (!m.reached) out.push(f('shell', 'defect', 1, '«Ещё» не достигнута Tab'));
      else {
        if (!m.enterOpens) out.push(f('shell', 'defect', 1, 'Enter на «Ещё» не открывает лист'));
        if (!m.spaceOpens) out.push(f('shell', 'defect', 1, 'Space на «Ещё» не открывает лист'));
        if (m.enterOpens && !m.focusInside) out.push(f('shell', 'defect', 1, 'после открытия листа «Ещё» фокус не внутри'));
        if (m.enterOpens && !m.escCloses) out.push(f('shell', 'defect', 1, 'Esc не закрывает лист «Ещё»'));
        if (m.escCloses && !m.focusBackOnTrigger) out.push(f('shell', 'defect', 1, 'после закрытия листа фокус не вернулся на «Ещё»'));
      }
    }
  }
  const sb = rec.savebar;
  if (sb) {
    if (sb.tabsToSave < 0) out.push(f('savebar', 'defect', 1, '«Сохранить» не достигнута Tab'));
    else if (!sb.reachedWithoutScroll) out.push(f('savebar', 'defect', 1, `«Сохранить» достигнута только после прокрутки страницы (${sb.tabsToSave} Tab)`));
    if (sb.tabsToReset < 0) out.push(f('savebar', 'defect', 1, '«Отменить» не достигнута Tab'));
    if (!sb.hotkey.initiated) out.push(f('savebar', 'defect', 1, `Ctrl+S не запустил сохранение (PATCH ${sb.hotkey.patches}, статус «${sb.hotkey.statusAfter}»)`));
    if (sb.gotoError && sb.gotoError.present && !sb.gotoError.ok) out.push(f('savebar', 'defect', 1, `«К ошибке» не привела к ошибке: фокус — ${sb.gotoError.focusedAfter}`));
  }
  const b = rec.builder;
  if (b) {
    for (const g of b.radioGroups) {
      if (!g.tested) continue;
      const name = g.label || 'без имени';
      if (g.radios > 1 && !g.arrowMovesFocus && !g.arrowSelects) out.push(f('builder-arrows', 'defect', 1, `группа «${name}»: стрелки не работают`));
      if (g.radios > 1 && g.tabStops !== 1) out.push(f('builder-keys', 'note', 1, `группа «${name}»: Tab-остановок ${g.tabStops}`));
      if (g.radios > 1 && (!g.spaceSelects || !g.enterSelects)) out.push(f('builder-keys', 'note', 1, `группа «${name}»: Space ${g.spaceSelects ? 'выбирает' : 'нет'}, Enter ${g.enterSelects ? 'выбирает' : 'нет'}`));
    }
  }
  for (const e of rec.effects) if (e.found && !e.effect) out.push(f('enter', 'defect', 1, `Enter: ${e.target} — ${e.detail}`));
  return out;
}

export function motionFindings(rec: MotionRecord): CheckFinding[] {
  const out: CheckFinding[] = [];
  const c = rec.reduce.counts;
  const sample = (kind: string) => {
    const s = rec.reduce.samples.find((x) => x.kind === kind);
    return s ? `${s.selector} — ${s.detail}` : undefined;
  };
  if (c.animation > 0) out.push(f('motion-animation', 'defect', c.animation, `анимаций при reduce: ${c.animation}`, sample('animation')));
  if (c.infinite > 0) out.push(f('motion-infinite', 'defect', c.infinite, `бесконечных при reduce: ${c.infinite}`, sample('infinite')));
  if (c.transition > 0) out.push(f('motion-transition', 'defect', c.transition, `переходов при reduce: ${c.transition}`, sample('transition')));
  if (c.spinner > 0) out.push(f('motion-spinner', 'note', c.spinner, `индикаторов загрузки при reduce: ${c.spinner}`, sample('spinner')));
  return out;
}

// ---- слияние и возобновление -----------------------------------------------------------------------------------------

export function mergeCheckRecords<T extends CheckKey & { group: string }>(existing: readonly T[], fresh: readonly T[]): T[] {
  const map = new Map(existing.map((r) => [checkKeyOf(r), r] as const));
  for (const r of fresh) map.set(checkKeyOf(r), r);
  return [...map.values()].sort((a, b) => a.group.localeCompare(b.group) || a.screen.localeCompare(b.screen) || (a.theme ?? '').localeCompare(b.theme ?? '') || a.width - b.width);
}

// ---- сводка _checks.md ----------------------------------------------------------------------------------------------

export interface ChecksReportInput {
  file: ChecksFile;
  generatedAt: string;
  /** Для раздела «Не измерено»: что должно было быть снято (экраны × модули) по плану этого прогона. */
  planned?: ReadonlyArray<{ module: CheckModule; screen: string; width: number; theme: ThemeMode | null }>;
}

const cell = (text: string): string => text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const label = (screen: string, theme: ThemeMode | null) => (theme ? `${screen} (${theme})` : screen);

interface Agg {
  screens: Map<string, number>;
  frames: number;
  instances: number;
}

function aggregateFindings(items: ReadonlyArray<{ screen: string; theme: ThemeMode | null; findings: CheckFinding[] }>): Map<string, Agg & { severity: CheckSeverity }> {
  const out = new Map<string, Agg & { severity: CheckSeverity }>();
  for (const item of items) {
    for (const fi of item.findings) {
      const agg = out.get(fi.category) ?? { screens: new Map<string, number>(), frames: 0, instances: 0, severity: fi.severity };
      const key = label(item.screen, item.theme);
      agg.screens.set(key, (agg.screens.get(key) ?? 0) + fi.count);
      agg.frames += 1;
      agg.instances += fi.count;
      out.set(fi.category, agg);
    }
  }
  return out;
}

const top = (agg: Agg, n: number): string =>
  [...agg.screens.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([name, count]) => `${name} ${count}`)
    .join(', ');

const sev = (s: CheckSeverity) => (s === 'defect' ? 'дефект' : 'замечание');

function groupLines<T extends { screen: string; theme: ThemeMode | null; width: number; group: string }>(records: readonly T[], findingsOf: (r: T) => CheckFinding[], moduleName: string): Map<string, string[]> {
  const lines = new Map<string, { group: string; screen: string; theme: ThemeMode | null; widths: number[]; text: string; sample?: string }>();
  for (const rec of records) {
    for (const fi of findingsOf(rec)) {
      if (fi.severity !== 'defect') continue;
      const key = `${rec.group}|${rec.screen}|${rec.theme ?? '-'}|${fi.category}|${fi.text}`;
      const line = lines.get(key) ?? { group: rec.group, screen: rec.screen, theme: rec.theme, widths: [], text: fi.text, sample: fi.sample };
      line.widths.push(rec.width);
      lines.set(key, line);
    }
  }
  const byGroup = new Map<string, string[]>();
  for (const l of [...lines.values()].sort((a, b) => a.screen.localeCompare(b.screen) || (a.theme ?? '').localeCompare(b.theme ?? '') || a.text.localeCompare(b.text))) {
    const arr = byGroup.get(l.group) ?? [];
    arr.push(`- [${moduleName}] \`${l.screen}${l.theme ? ` ${l.theme}` : ''}\` · ${[...new Set(l.widths)].sort((a, b) => a - b).join(', ')} · ${cell(l.text)}${l.sample ? ` · образец: ${cell(l.sample)}` : ''}`);
    byGroup.set(l.group, arr);
  }
  return byGroup;
}

/** Сводка для человека: по модулям — таблицы, затем дефекты по группам, окна, «Не измерено», правила и пороги. */
export function buildChecksMarkdown(input: ChecksReportInput): string {
  const { file, generatedAt } = input;
  const out: string[] = [];
  const stopsTotal = file.keys.reduce((n, r) => n + (r.walk?.stops.length ?? 0), 0);
  const screensOf = (records: ReadonlyArray<{ screen: string; theme: ThemeMode | null }>) => new Set(records.map((r) => label(r.screen, r.theme))).size;
  out.push('# Проверки аудита в браузере (`pnpm ui:audit --checks axe,keys,motion`)', '');
  out.push(`Сформировано: ${generatedAt}. Правила: axe ${AXE_RULES_VERSION}, keys ${KEYS_RULES_VERSION}, motion ${MOTION_RULES_VERSION}.`);
  out.push(`- axe: кадров ${file.axe.length}, экранов × тем ${screensOf(file.axe)}.`);
  out.push(`- keys: кадров ${file.keys.length}, экранов × тем ${screensOf(file.keys)}, остановок фокуса ${stopsTotal}.`);
  out.push(`- motion: кадров ${file.motion.length}, экранов × тем ${screensOf(file.motion)}.`);
  out.push(`- не снято: ${file.failed.length}.`, '');

  // axe -----------------------------------------------------------------------------------------------------------------
  out.push('## axe', '');
  if (file.axe.length === 0) out.push('Записей нет.', '');
  else {
    const rows = new Map<string, { id: string; impact: string; kind: string; help: string; screens: Map<string, number>; frames: number; nodes: number }>();
    for (const rec of file.axe) {
      for (const r of rec.rules) {
        const key = `${r.id}|${r.impact}`;
        const row = rows.get(key) ?? { id: r.id, impact: r.impact, kind: r.kind, help: r.help, screens: new Map<string, number>(), frames: 0, nodes: 0 };
        const lab = label(rec.screen, rec.theme);
        row.screens.set(lab, (row.screens.get(lab) ?? 0) + r.nodes);
        row.frames += 1;
        row.nodes += r.nodes;
        rows.set(key, row);
      }
    }
    const kindOrder = ['defect', 'note', 'best-practice'];
    const impactOrder = ['critical', 'serious', 'moderate', 'minor'];
    const sorted = [...rows.values()].sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) || impactOrder.indexOf(a.impact) - impactOrder.indexOf(b.impact) || b.nodes - a.nodes || a.id.localeCompare(b.id));
    out.push('| Правило | Влияние | Вид | Экранов | Кадров | Узлов | Топ-10 экранов |', '| --- | --- | --- | ---: | ---: | ---: | --- |');
    if (sorted.length === 0) out.push('| — | — | — | 0 | 0 | 0 | нарушений нет |');
    for (const r of sorted) {
      const topList = [...r.screens.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 10)
        .map(([n, c]) => `${n} ${c}`)
        .join(', ');
      out.push(`| \`${r.id}\` — ${cell(r.help)} | ${r.impact} | ${r.kind === 'defect' ? 'дефект' : r.kind === 'note' ? 'замечание' : 'best-practice'} | ${r.screens.size} | ${r.frames} | ${r.nodes} | ${cell(topList)} |`);
    }
    out.push('');
    out.push('### Образцы (первый экран с правилом)', '');
    const shown = new Set<string>();
    for (const r of sorted) {
      if (shown.has(r.id)) continue;
      shown.add(r.id);
      const rec = file.axe.find((x) => x.rules.some((y) => y.id === r.id && y.impact === r.impact))!;
      const rule = rec.rules.find((y) => y.id === r.id && y.impact === r.impact)!;
      out.push(`- \`${r.id}\` · ${label(rec.screen, rec.theme)} · ${rec.width}`);
      for (const s of rule.samples.slice(0, 2)) out.push(`  - \`${cell(s.target)}\` · \`${cell(s.html)}\` · ${cell(s.summary)}`);
    }
    out.push('');
    const incomplete = new Map<string, { help: string; screens: Set<string>; nodes: number }>();
    for (const rec of file.axe) {
      for (const inc of rec.incomplete) {
        const row = incomplete.get(inc.id) ?? { help: inc.help, screens: new Set<string>(), nodes: 0 };
        row.screens.add(label(rec.screen, rec.theme));
        row.nodes += inc.nodes;
        incomplete.set(inc.id, row);
      }
    }
    out.push('### Не определено (`incomplete`, не дефект)', '');
    if (incomplete.size === 0) out.push('Нет.', '');
    else {
      out.push('| Правило | Экранов | Узлов |', '| --- | ---: | ---: |');
      for (const [id, row] of [...incomplete.entries()].sort((a, b) => b[1].nodes - a[1].nodes)) out.push(`| \`${id}\` — ${cell(row.help)} | ${row.screens.size} | ${row.nodes} |`);
      out.push('');
    }
    const suppressed = new Map<string, { reason: string; nodes: number }>();
    for (const rec of file.axe) for (const s of rec.suppressed) suppressed.set(s.rule, { reason: s.reason, nodes: (suppressed.get(s.rule)?.nodes ?? 0) + s.nodes });
    out.push('### Подавлено (`KNOWN_NOISE`)', '');
    if (suppressed.size === 0) out.push(`Ничего не подавлено (в списке ${KNOWN_NOISE.length} правил).`, '');
    else for (const [rule, s] of suppressed) out.push(`- \`${rule}\`: ${s.nodes} узлов — ${s.reason}`);
    out.push('');
  }

  // keys / motion --------------------------------------------------------------------------------------------------------
  const keysAgg = aggregateFindings(file.keys.map((r) => ({ screen: r.screen, theme: r.theme, findings: keysFindings(r) })));
  const motionAgg = aggregateFindings(file.motion.map((r) => ({ screen: r.screen, theme: r.theme, findings: motionFindings(r) })));
  for (const [module, title, agg] of [['keys', 'keys (клавиатурный проход)', keysAgg], ['motion', 'motion (`prefers-reduced-motion`)', motionAgg]] as const) {
    out.push(`## ${title}`, '');
    out.push('| Категория | Вид | Экранов | Кадров | Экземпляров | Топ-10 экранов |', '| --- | --- | ---: | ---: | ---: | --- |');
    for (const c of CATEGORIES.filter((x) => x.module === module)) {
      const a = agg.get(c.id);
      out.push(`| ${cell(c.title)} | ${sev(c.severity)} | ${a ? a.screens.size : 0} | ${a ? a.frames : 0} | ${a ? a.instances : 0} | ${a ? cell(top(a, 10)) : '—'} |`);
    }
    out.push('');
    if (module === 'keys') {
      const walks = file.keys.filter((r) => r.walk);
      const ends = new Map<string, number>();
      for (const r of walks) ends.set(r.walk!.end, (ends.get(r.walk!.end) ?? 0) + 1);
      const names: Record<string, string> = { wrapped: 'круг замкнулся на первом элементе', 'left-document': 'фокус ушёл за страницу', loop: 'повтор элемента', limit: `лимит ${MAX_TAB_STOPS}`, empty: 'нет доступных Tab' };
      out.push(`Проходов Tab: ${walks.length}; остановок: ${stopsTotal}; окончание: ${[...ends.entries()].map(([k, v]) => `${names[k] ?? k} — ${v}`).join('; ') || '—'}.`, '');

      const dialogs = file.keys.filter((r) => r.dialog);
      out.push('### Окна', '');
      if (dialogs.length === 0) out.push('Окон в прогоне нет.', '');
      else {
        out.push('| Экран | Ширина | Окно | Открыл (по журналу фокуса) | Фокус внутри | Ловушка Tab / Shift+Tab (из 20) | Esc | Куда вернулся фокус |', '| --- | ---: | --- | --- | --- | --- | --- | --- |');
        for (const r of dialogs) {
          const d = r.dialog!;
          const returned = d.returned === 'opener' ? 'на открывший элемент' : d.returned === 'not-closed' ? '—' : `${d.returnedTo}${d.openerKnown ? '' : ' (открывший элемент не определён)'}`;
          out.push(`| \`${label(r.screen, r.theme)}\` | ${r.width} | ${cell(d.title || '—')} | ${cell(d.openerText || '—')} | ${d.focusInside ? 'да' : '**нет**'} | ${d.tabEscapes}/${d.shiftTabEscapes} вышло | ${d.escCloses ? 'закрыл' : '**не закрыл**'} | ${cell(returned)} |`);
        }
        out.push('');
      }
      const builders = file.keys.filter((r) => r.builder);
      if (builders.length > 0) {
        out.push('### Конструктор: как устроены группы вариантов', '');
        for (const r of builders) out.push(`- \`${r.screen}\` · ${r.width}: ${cell(r.builder!.structure)}`);
        out.push('');
      }
      const shells = file.keys.filter((r) => r.shell);
      if (shells.length > 0) {
        out.push('### Оболочка', '');
        for (const r of shells) {
          const s = r.shell!;
          const parts = [`первая остановка: ${cell(s.skipLinkName)}`, `Enter → в содержимое: ${s.skipMovesToMain ? 'да' : 'нет'}`, `aria-current: ${s.ariaCurrent}`];
          if (s.sidebarToggle) parts.push(`сворачивание панели: ${s.sidebarToggle.reached ? (s.sidebarToggle.collapsedByEnter ? `да (${s.sidebarToggle.widthBefore}→${s.sidebarToggle.widthAfter} px)` : 'нет') : 'кнопка не достигнута'}`);
          if (s.more) parts.push(`«Ещё»: Enter ${s.more.enterOpens ? 'открывает' : 'нет'}, Space ${s.more.spaceOpens ? 'открывает' : 'нет'}, фокус внутри ${s.more.focusInside ? 'да' : 'нет'}, Esc ${s.more.escCloses ? 'закрывает' : 'нет'}, фокус вернулся на «Ещё» ${s.more.focusBackOnTrigger ? 'да' : 'нет'}`);
          out.push(`- \`${r.screen}\` · ${r.width}: ${parts.join('; ')}.`);
        }
        out.push('');
      }
      const bars = file.keys.filter((r) => r.savebar);
      if (bars.length > 0) {
        out.push('### Панель сохранения', '');
        for (const r of bars) {
          const s = r.savebar!;
          out.push(`- \`${r.screen}\` · ${r.width}: «Сохранить» за ${s.tabsToSave} Tab${s.reachedWithoutScroll ? ' без прокрутки' : ''}, «Отменить» за ${s.tabsToReset} Tab; Ctrl+S: PATCH ${s.hotkey.patches}, статус «${cell(s.hotkey.statusAfter)}»${s.gotoError ? `; «К ошибке»: ${s.gotoError.present ? `фокус → ${cell(s.gotoError.focusedAfter)} (${s.gotoError.ok ? 'ок' : 'не к ошибке'})` : 'кнопки нет (скрыта на телефоне), ошибка — в `role=alert`'}` : ''}.`);
        }
        out.push('');
      }
      const effects = file.keys.flatMap((r) => r.effects.map((e) => ({ r, e })));
      if (effects.length > 0) {
        out.push('### Enter на витрине', '');
        for (const { r, e } of effects) out.push(`- \`${label(r.screen, r.theme)}\` · ${r.width}: ${cell(e.target)} — ${e.found ? (e.effect ? `эффект: ${cell(e.detail)}` : '**нет эффекта**') : cell(e.detail)}.`);
        out.push('');
      }
      if (file.focusShots.length > 0) {
        out.push('### Кадры дефектов фокуса', '');
        for (const s of file.focusShots) out.push(`- ${s.type === 'obscured' ? 'фокус перекрыт' : 'нет индикатора'}: \`${s.file}\` — \`${s.screen}\` · ${s.width}${s.theme ? ` · ${s.theme}` : ''} · ${cell(s.stop)}`);
        out.push('');
      }
      // Примеры «нет индикатора» и «перекрыт» одной строкой, если есть.
      const noInd = file.keys.flatMap((r) => (r.walk ? summarizeStops(r.walk.stops).noIndicator.map((s) => ({ r, s })) : []));
      const obs = file.keys.flatMap((r) => (r.walk ? summarizeStops(r.walk.stops).obscured.map((s) => ({ r, s })) : []));
      out.push(`Пример «нет индикатора»: ${noInd[0] ? `\`${label(noInd[0].r.screen, noInd[0].r.theme)}\` · ${noInd[0].r.width} · остановка ${noInd[0].s.n} ${cell(noInd[0].s.s)} «${cell(noInd[0].s.name)}»` : `не найден (остановок проверено: ${stopsTotal})`}.`);
      out.push(`Пример «перекрыт»: ${obs[0] ? `\`${label(obs[0].r.screen, obs[0].r.theme)}\` · ${obs[0].r.width} · остановка ${obs[0].s.n} ${cell(obs[0].s.s)} «${cell(obs[0].s.name)}» под ${cell(obs[0].s.by ?? '?')} (${obs[0].s.obscured === 'full' ? 'целиком' : 'частично'})` : `не найден (остановок проверено: ${stopsTotal})`}.`, '');
    } else {
      const sum = (pick: (r: MotionRecord) => number) => file.motion.reduce((n, r) => n + pick(r), 0);
      out.push(`Нарушений при \`reduce\`: ${sum((r) => violationsOf(r.reduce))} (по кадрам ${file.motion.filter((r) => violationsOf(r.reduce) > 0).length} из ${file.motion.length}). Для сравнения при \`no-preference\`: ${sum((r) => violationsOf(r.noPreference))} анимаций/переходов, идёт сейчас: ${sum((r) => r.noPreference.running)} (при \`reduce\` — ${sum((r) => r.reduce.running)}).`, '');
      if (file.motion.length > 0) {
        out.push('| Экран | Ширина | reduce: анимаций / бесконечных / переходов / индикаторов | идёт сейчас (reduce → no-preference) |', '| --- | ---: | --- | --- |');
        for (const r of file.motion) out.push(`| \`${label(r.screen, r.theme)}\` | ${r.width} | ${r.reduce.counts.animation} / ${r.reduce.counts.infinite} / ${r.reduce.counts.transition} / ${r.reduce.counts.spinner} | ${r.reduce.running} → ${r.noPreference.running} |`);
        out.push('');
        const seen = new Set<string>();
        out.push('### Образцы нарушений', '');
        for (const r of file.motion) for (const s of r.reduce.samples) {
          const k = `${s.kind}|${s.selector}|${s.detail}`;
          if (seen.has(k) || seen.size >= 15) continue;
          seen.add(k);
          out.push(`- ${s.kind} · \`${cell(s.selector)}\` · ${cell(s.detail)} (${label(r.screen, r.theme)} · ${r.width})`);
        }
        if (seen.size === 0) out.push('Нет.');
        out.push('');
      }
      const st = file.staticMotion;
      out.push('### Статический обзор исходников (`src/`)', '');
      if (!st) out.push('Не выполнялся в этом прогоне.', '');
      else {
        out.push(`Файлов просмотрено: ${st.filesScanned} (без тестов и шрифтов).`, '', '| Шаблон | Вхождений | Файлов | Больше всего |', '| --- | ---: | ---: | --- |');
        for (const p of st.patterns) out.push(`| \`${p.pattern}\` | ${p.total} | ${p.files.length} | ${cell(p.files.slice(0, 4).map((x) => `${x.file} ${x.count}`).join(', ') || '—')} |`);
        out.push('', `Глобальное правило \`@media (prefers-reduced-motion: reduce)\` с обнулением анимаций/переходов: **${st.globalRule.found ? `есть** (${st.globalRule.file}): \`${cell(st.globalRule.excerpt)}\`` : 'нет**'}.`, '');
      }
    }
  }

  // дефекты по группам -----------------------------------------------------------------------------------------------------
  out.push('## Дефекты по группам', '');
  const merged = new Map<string, string[]>();
  for (const part of [groupLines(file.axe, axeFindings, 'axe'), groupLines(file.keys, keysFindings, 'keys'), groupLines(file.motion, motionFindings, 'motion')]) {
    for (const [g, lines] of part) merged.set(g, [...(merged.get(g) ?? []), ...lines]);
  }
  const allGroups = [...new Set([...file.axe, ...file.keys, ...file.motion].map((r) => r.group))];
  for (const g of allGroups) {
    out.push(`### ${g}`, '');
    const lines = merged.get(g) ?? [];
    out.push(...(lines.length > 0 ? lines : ['Дефектов нет.']), '');
  }
  const secs = Object.entries(file.timings);
  if (secs.length > 0) out.push('## Время прогона по группам', '', ...secs.map(([g, s]) => `- ${g}: ${Math.round(s)} с`), '');

  // не измерено -------------------------------------------------------------------------------------------------------------
  out.push('## Не измерено', '');
  if (file.failed.length === 0) out.push('- Кадров, которые не удалось снять: нет.');
  else out.push(`- Не снято (${file.failed.length}):`, ...file.failed.map((x) => `  - [${x.module}] \`${x.screen}\` ${x.width}${x.theme ? ` ${x.theme}` : ''}: ${cell(x.reason)}`));
  if (input.planned) {
    const have = new Set<string>([...file.axe.map((r) => `axe|${checkKeyOf(r)}`), ...file.keys.map((r) => `keys|${checkKeyOf(r)}`), ...file.motion.map((r) => `motion|${checkKeyOf(r)}`)]);
    const missing = input.planned.filter((p) => !have.has(`${p.module}|${checkKeyOf(p)}`));
    out.push(missing.length === 0 ? '- Запланированных кадров без записи: нет.' : `- Запланированных кадров без записи: ${missing.length} (${missing.slice(0, 12).map((m) => `${m.module}:${m.screen}@${m.width}`).join(', ')}${missing.length > 12 ? ', …' : ''}).`);
  }
  out.push('- Контраст на стекле/градиенте и текст поверх фото — в `incomplete` axe (раздел выше), а не в дефектах.');
  out.push('- Не входит в `keys`: экранный диктор, жесты, настоящий фокус-порядок в Safari/Firefox (Chromium).', '');

  // правила -------------------------------------------------------------------------------------------------------------------
  out.push('## Правила и пороги', '');
  out.push(`- **axe**: теги ${AXE_TAGS.join(', ')}; дефект — влияние critical/serious у правила с WCAG-тегом, замечание — moderate/minor; \`best-practice\` — только замечания; \`incomplete\` — отдельно. Ширины 360 и 1280, весь уровень 1 (витрина в обеих темах).`);
  for (const c of CATEGORIES) out.push(`- **${c.title}** (${sev(c.severity)}): ${c.rule}.`);
  out.push('- `keys`: ширины 390 и 1280; настоящие нажатия `page.keyboard`; точка старта Tab — начало документа (на экранах с открытым окном — текущий фокус); индикатор считается по вычисленным стилям самого элемента, его потомков и предков до 3 уровней (кольцо через `:has`/`focus-within` учитывается); кольцо, нарисованное дальше или не через эти стили (например, `::after`/`filter` на соседе), не видно — такое отметит «нет индикатора» ложно, образцы нужно смотреть по кадрам `focus/`.');
  out.push('- `motion`: ширины 390 и 1280; `reduce` — эмуляция `prefers-reduced-motion`, `no-preference` — для сравнения.');
  out.push('');
  return `${out.join('\n')}\n`;
}
