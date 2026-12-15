// Чистые функции аудита `pnpm ui:audit`: запись на кадр, замечания, хеш для `--resume`, имена файлов, подписи листов, сводка `_audit.md`.
// Браузера здесь нет: всё проверяется тестами `audit-report.test.ts`.
import { createHash } from 'node:crypto';
import type { ThemeMode } from './args.ts';
import type { AuditDomResult, AuditSample } from './audit-dom.ts';
import { DIALOGS_WITHOUT_SCREEN, type AuditScreen, type AuditTier } from './audit-set.ts';

/** Версия правил измерений: смена числа/порога меняет хеш, и `--resume` пересчитывает все экраны. */
export const AUDIT_VERSION = 'v2';

/** Ширины, на которых цели нажатия считаются нарушением (на них у харнесса включён `hasTouch`); выше — только число. */
export const TOUCH_MAX_WIDTH = 768;
/** Ширины, на которых шрифт поля < 16 px считается нарушением (iOS приближает страницу при фокусе). */
export const PHONE_MAX_WIDTH = 430;
export const MAX_SHEET_BYTES = 400 * 1024;
export const MAX_FULLPAGE_HEIGHT = 2400;

export interface AuditRecord {
  screen: string;
  group: string;
  tier: AuditTier;
  width: number;
  height: number;
  /** null — админка (тема не применяется). */
  theme: ThemeMode | null;
  /** Хеш определения экрана, ширин и версии правил (см. `setHash`). */
  hash: string;
  url: string;
  /** Снимки (пути от каталога аудита), пусто у уровня 2. */
  files: string[];
  /** Кадр видимой области для листа (путь от каталога аудита). */
  frame?: string;
  /** Полностраничный кадр длиннее `MAX_FULLPAGE_HEIGHT` режется до него. */
  clipped: boolean;
  documentHeight: number;
  dom: AuditDomResult;
  consoleErrors: number;
  consoleErrorSamples: string[];
  pageErrors: number;
  pageErrorSamples: string[];
  unmockedRequests: number;
  unmockedSamples: string[];
  externalRequests: number;
  externalSamples: string[];
  notes: string[];
  measuredAt: string;
}

export interface FailedJob {
  screen: string;
  width: number;
  theme: ThemeMode | null;
  reason: string;
}

export type Severity = 'defect' | 'note';

export type CategoryId =
  | 'scroll'
  | 'small-targets'
  | 'small-menu'
  | 'clipped'
  | 'covered'
  | 'small-inputs'
  | 'img-alt'
  | 'no-name'
  | 'console'
  | 'network'
  | 'notes'
  | 'small-targets-storefront'
  | 'small-menu-storefront'
  | 'ellipsis'
  | 'h1';

export interface Category {
  id: CategoryId;
  title: string;
  severity: Severity;
  rule: string;
}

export const CATEGORIES: readonly Category[] = [
  { id: 'scroll', title: 'Горизонтальная прокрутка страницы', severity: 'defect', rule: '`scrollWidth > innerWidth` на любой ширине' },
  { id: 'small-targets', title: 'Мелкие цели нажатия (админка)', severity: 'defect', rule: `a, button, [role=button], input, select, textarea меньше 44×44; считается на ширинах ≤ ${TOUCH_MAX_WIDTH}; переключатель внутри подписи высотой ≥ 44 не в счёте` },
  { id: 'small-menu', title: 'Мелкие пункты меню, списков и вкладок (админка)', severity: 'defect', rule: `[role=option|menuitem|tab|radio] меньше 44×44 на ширинах ≤ ${TOUCH_MAX_WIDTH}; видны только в открытом состоянии` },
  { id: 'clipped', title: 'Текст обрезан без многоточия', severity: 'defect', rule: '`overflow-x` hidden/clip, `scrollWidth > clientWidth + 1`, `text-overflow` не `ellipsis`; считается самый вложенный элемент' },
  { id: 'covered', title: 'Элемент закрыт залипающей панелью', severity: 'defect', rule: 'в центре элемента `elementsFromPoint` отдаёт потомка `fixed`/`sticky`-блока, внутри которого элемента нет; панель внизу — в конце прокрутки, вверху — в начале (иначе страницу можно прокрутить)' },
  { id: 'small-inputs', title: 'Шрифт поля ввода меньше 16 px', severity: 'defect', rule: `input/textarea/select (кроме флажков, радио, кнопок); считается на ширинах ≤ ${PHONE_MAX_WIDTH}` },
  { id: 'img-alt', title: 'Картинка без атрибута alt', severity: 'defect', rule: '`img:not([alt])`; пустой `alt=""` допустим' },
  { id: 'no-name', title: 'Кнопка, ссылка или поле без доступного имени', severity: 'defect', rule: 'нет aria-label, aria-labelledby, подписи `label`, title, placeholder, текста и alt вложенной картинки (грубая проверка; полную даёт axe в 0059)' },
  { id: 'console', title: 'Ошибки консоли и страницы', severity: 'defect', rule: '`console.error` и `pageerror`, кроме ожидаемых сценарием' },
  { id: 'network', title: 'Неподменённые и внешние запросы', severity: 'defect', rule: 'запрос к поддельному Supabase без подмены или на чужой адрес' },
  { id: 'notes', title: 'Замечания подготовки экрана', severity: 'defect', rule: 'не появился ожидаемый элемент, осталась «Загрузка…», не прошла встроенная проверка экрана, шрифты, превышен размер файла' },
  { id: 'small-targets-storefront', title: 'Мелкие цели нажатия (витрина: область нажатия)', severity: 'note', rule: 'то же правило внутри `.storefront-scene`; витрина исправляется невидимой областью нажатия, нарушением «ни пикселя» не считается' },
  { id: 'small-menu-storefront', title: 'Мелкие пункты меню и вкладки (витрина: область нажатия)', severity: 'note', rule: 'то же внутри `.storefront-scene`' },
  { id: 'ellipsis', title: 'Текст обрезан с многоточием', severity: 'note', rule: '`text-overflow: ellipsis` и `scrollWidth > clientWidth + 1`; в скобках — у скольких есть полный текст в `title`/`aria-label` у элемента или предка' },
  { id: 'h1', title: 'Число h1 на странице не равно одному', severity: 'note', rule: 'видимые `h1`; 0 допустим у вспомогательных кадров (окна, состояния)' },
];

export interface Finding {
  category: CategoryId;
  count: number;
  /** Короткая подпись для листа и списков. */
  text: string;
  sample?: string;
}

const sampleText = (s: AuditSample | undefined): string | undefined => (s ? `${s.selector} ${s.width}×${s.height}${s.detail ? ` (${s.detail})` : ''}` : undefined);

/** Замечания одного кадра по правилам `CATEGORIES`. */
export function findingsOf(rec: AuditRecord): Finding[] {
  const out: Finding[] = [];
  const d = rec.dom;
  const w = rec.width;
  if (d.scrollWidth > d.innerWidth) out.push({ category: 'scroll', count: 1, text: `прокрутка ${d.scrollWidth}>${d.innerWidth}` });
  if (w <= TOUCH_MAX_WIDTH) {
    const own = d.smallTargets.total - d.smallTargets.storefront;
    if (own > 0) out.push({ category: 'small-targets', count: own, text: `мелких целей: ${own}`, sample: sampleText(d.smallTargets.samples.find((s) => !s.storefront)) });
    if (d.smallTargets.storefront > 0) {
      out.push({ category: 'small-targets-storefront', count: d.smallTargets.storefront, text: `мелких целей (витрина): ${d.smallTargets.storefront}`, sample: sampleText(d.smallTargets.samples.find((s) => s.storefront)) });
    }
    const ownMenu = d.smallMenuTargets.total - d.smallMenuTargets.storefront;
    if (ownMenu > 0) out.push({ category: 'small-menu', count: ownMenu, text: `мелких пунктов: ${ownMenu}`, sample: sampleText(d.smallMenuTargets.samples.find((s) => !s.storefront)) });
    if (d.smallMenuTargets.storefront > 0) {
      out.push({ category: 'small-menu-storefront', count: d.smallMenuTargets.storefront, text: `мелких пунктов (витрина): ${d.smallMenuTargets.storefront}`, sample: sampleText(d.smallMenuTargets.samples.find((s) => s.storefront)) });
    }
  }
  if (d.clipped.total > 0) out.push({ category: 'clipped', count: d.clipped.total, text: `обрезано: ${d.clipped.total}`, sample: sampleText(d.clipped.samples[0]) });
  if (d.covered.total > 0) out.push({ category: 'covered', count: d.covered.total, text: `перекрыто: ${d.covered.total}`, sample: sampleText(d.covered.samples[0]) });
  if (w <= PHONE_MAX_WIDTH && d.smallInputs.total > 0) out.push({ category: 'small-inputs', count: d.smallInputs.total, text: `шрифт полей < 16: ${d.smallInputs.total}`, sample: sampleText(d.smallInputs.samples[0]) });
  if (d.imagesNoAlt.total > 0) out.push({ category: 'img-alt', count: d.imagesNoAlt.total, text: `img без alt: ${d.imagesNoAlt.total}`, sample: sampleText(d.imagesNoAlt.samples[0]) });
  if (d.noName.total > 0) out.push({ category: 'no-name', count: d.noName.total, text: `без имени: ${d.noName.total}`, sample: sampleText(d.noName.samples[0]) });
  const errors = rec.consoleErrors + rec.pageErrors;
  if (errors > 0) out.push({ category: 'console', count: errors, text: `ошибок консоли: ${errors}`, sample: rec.consoleErrorSamples[0] ?? rec.pageErrorSamples[0] });
  const net = rec.unmockedRequests + rec.externalRequests;
  if (net > 0) out.push({ category: 'network', count: net, text: `запросов вне подмены: ${net}`, sample: rec.unmockedSamples[0] ?? rec.externalSamples[0] });
  if (rec.notes.length > 0) out.push({ category: 'notes', count: rec.notes.length, text: `замечаний подготовки: ${rec.notes.length}`, sample: rec.notes[0] });
  if (d.ellipsis.total > 0) out.push({ category: 'ellipsis', count: d.ellipsis.total, text: `с многоточием: ${d.ellipsis.total} (полный текст у ${d.ellipsis.withFullText})`, sample: sampleText(d.ellipsis.samples[0]) });
  if (d.h1Count !== 1) out.push({ category: 'h1', count: 1, text: `h1: ${d.h1Count}` });
  return out;
}

/** Подписи в углу кадра листа: только то, что видно глазу (прокрутка, мелкие цели, обрезка, перекрытие). */
export function sheetCaptions(rec: AuditRecord): string[] {
  const keep: CategoryId[] = ['scroll', 'small-targets', 'small-targets-storefront', 'small-menu', 'clipped', 'covered'];
  return findingsOf(rec)
    .filter((f) => keep.includes(f.category))
    .map((f) => f.text);
}

// ---- хеш и возобновление -----------------------------------------------------------------------------------

/** Описание экрана, которое влияет на кадр: все поля реестра, функции — их текстом. */
export function screenFingerprint(screen: Record<string, unknown>): string {
  return JSON.stringify(screen, (_key, value: unknown) => {
    if (typeof value === 'function') return `fn:${String(value)}`;
    if (value instanceof RegExp) return `re:${String(value)}`;
    return value;
  });
}

/** Хеш «набора»: определение экрана + ширины + темы + версия правил + хеш данных харнесса. Изменился — экран пересчитывается. */
export function setHash(parts: { fingerprint: string; widths: readonly number[]; themes: readonly string[]; tier: AuditTier; dataHash: string }): string {
  return createHash('sha256')
    .update(AUDIT_VERSION)
    .update('\n')
    .update(parts.fingerprint)
    .update('\n')
    .update(`${parts.tier}|${[...parts.widths].join(',')}|${[...parts.themes].join(',')}|${parts.dataHash}`)
    .digest('hex')
    .slice(0, 16);
}

export const recordKey = (r: Pick<AuditRecord, 'screen' | 'width' | 'theme'>): string => `${r.screen}|${r.width}|${r.theme ?? '-'}`;

/** `--resume`: кадр готов, если запись есть, хеш тот же, не было сбоя и все файлы на месте. */
export function isResumable(existing: AuditRecord | undefined, hash: string, wantFiles: boolean, fileExists: (relative: string) => boolean): boolean {
  if (!existing || existing.hash !== hash) return false;
  if (!wantFiles) return true;
  return existing.files.length > 0 && existing.files.every(fileExists) && (existing.frame === undefined || fileExists(existing.frame));
}

export function mergeRecords(existing: readonly AuditRecord[], fresh: readonly AuditRecord[]): AuditRecord[] {
  const map = new Map(existing.map((r) => [recordKey(r), r] as const));
  for (const r of fresh) map.set(recordKey(r), r);
  return [...map.values()].sort((a, b) => a.group.localeCompare(b.group) || a.screen.localeCompare(b.screen) || (a.theme ?? '').localeCompare(b.theme ?? '') || a.width - b.width);
}

// ---- имена файлов -----------------------------------------------------------------------------------------

export interface ShotNameParts {
  screen: string;
  width: number;
  theme: ThemeMode | null;
  viewport: boolean;
  clipped: boolean;
  ext: 'png' | 'jpg';
}

/** `<экран>-<ширина>[-<тема>][-vp][-clip].png|jpg`. */
export function auditShotName({ screen, width, theme, viewport, clipped, ext }: ShotNameParts): string {
  return `${screen}-${width}${theme ? `-${theme}` : ''}${viewport ? '-vp' : ''}${clipped ? '-clip' : ''}.${ext}`;
}

export const frameName = (screen: string, width: number, theme: ThemeMode | null): string => `${screen}-${width}${theme ? `-${theme}` : ''}.jpg`;

export const sheetName = (screen: string, theme: ThemeMode | null, kind: 'mobile' | 'desktop'): string => `${screen}${theme ? `-${theme}` : ''}.${kind}.jpg`;

/** Нужна ли обрезка полностраничного кадра. */
export const needsClip = (documentHeight: number): boolean => documentHeight > MAX_FULLPAGE_HEIGHT;

// ---- сводка _audit.md -------------------------------------------------------------------------------------

export interface AuditReportInput {
  records: readonly AuditRecord[];
  failed: readonly FailedJob[];
  sheets: readonly string[];
  /** Группа → секунды работы последнего прогона. */
  timings: Readonly<Record<string, number>>;
  /** Набор, по которому судим о «не измерено». */
  set: readonly AuditScreen[];
  generatedAt: string;
  /** Окна без экрана; по умолчанию — `DIALOGS_WITHOUT_SCREEN` (с 0067 пусто). Параметр нужен тесту формата строки. */
  dialogsWithoutScreen?: ReadonlyArray<{ where: string; reason: string }>;
}

interface Aggregate {
  screens: Map<string, number>;
  frames: number;
  instances: number;
}

export function aggregate(records: readonly AuditRecord[]): Map<CategoryId, Aggregate> {
  const out = new Map<CategoryId, Aggregate>();
  for (const rec of records) {
    for (const f of findingsOf(rec)) {
      const agg = out.get(f.category) ?? { screens: new Map<string, number>(), frames: 0, instances: 0 };
      const label = rec.theme ? `${rec.screen} (${rec.theme})` : rec.screen;
      agg.screens.set(label, (agg.screens.get(label) ?? 0) + f.count);
      agg.frames += 1;
      agg.instances += f.count;
      out.set(f.category, agg);
    }
  }
  return out;
}

const topScreens = (agg: Aggregate, n: number): string =>
  [...agg.screens.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([name, count]) => `${name} ${count}`)
    .join(', ');

const cell = (text: string): string => text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

/** Строки по группе: экран × тема × категория, ширины с одинаковым текстом склеены. */
function groupLines(records: readonly AuditRecord[]): string[] {
  const lines = new Map<string, { screen: string; theme: ThemeMode | null; widths: number[]; text: string; sample?: string }>();
  for (const rec of records) {
    for (const f of findingsOf(rec)) {
      const category = CATEGORIES.find((c) => c.id === f.category)!;
      if (category.severity !== 'defect') continue;
      const key = `${rec.screen}|${rec.theme ?? '-'}|${f.category}|${f.text}`;
      const line = lines.get(key) ?? { screen: rec.screen, theme: rec.theme, widths: [], text: f.text, sample: f.sample };
      line.widths.push(rec.width);
      lines.set(key, line);
    }
  }
  return [...lines.values()]
    .sort((a, b) => a.screen.localeCompare(b.screen) || (a.theme ?? '').localeCompare(b.theme ?? '') || a.text.localeCompare(b.text))
    .map((l) => `- \`${l.screen}${l.theme ? ` ${l.theme}` : ''}\` · ${[...new Set(l.widths)].sort((a, b) => a - b).join(', ')} · ${l.text}${l.sample ? ` · образец: ${l.sample}` : ''}`);
}

/** Сводка дефектов для человека. Пустой прогон даёт короткую сводку без таблицы. */
export function buildAuditMarkdown(input: AuditReportInput): string {
  const { records, failed, sheets, timings, set, generatedAt } = input;
  const out: string[] = [];
  const screensSeen = new Set(records.map((r) => (r.theme ? `${r.screen}|${r.theme}` : r.screen)));
  out.push('# Итоговый аудит интерфейса (`pnpm ui:audit`)', '');
  out.push(`Сформировано: ${generatedAt}. Правила измерений: ${AUDIT_VERSION}.`);
  out.push(`Кадров (экран × ширина × тема): ${records.length}; экранов × тем: ${screensSeen.size}; листов-сборок: ${sheets.length}; не снято: ${failed.length}.`, '');

  if (records.length === 0) {
    out.push('Записей нет: прогон пуст.', '');
  } else {
    const agg = aggregate(records);
    out.push('## Сводка по категориям', '');
    out.push('| Категория | Вид | Экранов | Кадров | Экземпляров | Топ-10 экранов |', '| --- | --- | ---: | ---: | ---: | --- |');
    for (const c of CATEGORIES) {
      const a = agg.get(c.id);
      out.push(`| ${cell(c.title)} | ${c.severity === 'defect' ? 'дефект' : 'замечание'} | ${a ? a.screens.size : 0} | ${a ? a.frames : 0} | ${a ? a.instances : 0} | ${a ? cell(topScreens(a, 10)) : '—'} |`);
    }
    out.push('');
    const groups = [...new Set(records.map((r) => r.group))];
    out.push('## Дефекты по группам', '');
    for (const group of groups) {
      const lines = groupLines(records.filter((r) => r.group === group));
      out.push(`### ${group}`, '');
      out.push(...(lines.length > 0 ? lines : ['Дефектов нет.']), '');
    }
    const secs = Object.entries(timings);
    if (secs.length > 0) {
      out.push('## Время прогона по группам', '', ...secs.map(([g, s]) => `- ${g}: ${Math.round(s)} с`), '');
    }
  }

  out.push('## Не измерено', '');
  const measured = new Set(records.map((r) => r.screen));
  const missing = set.filter((s) => !measured.has(s.name)).map((s) => s.name);
  out.push(missing.length === 0 ? '- Экранов набора без единой записи: нет.' : `- Экраны набора без единой записи (${missing.length}): ${missing.map((n) => `\`${n}\``).join(', ')}.`);
  if (failed.length > 0) {
    out.push(`- Не снято (${failed.length}):`, ...failed.map((f) => `  - \`${f.screen}\` ${f.width}${f.theme ? ` ${f.theme}` : ''}: ${f.reason}`));
  } else out.push('- Кадров, которые не удалось снять: нет.');
  out.push(...(input.dialogsWithoutScreen ?? DIALOGS_WITHOUT_SCREEN).map((d) => `- Окно без экрана: ${d.where} — ${d.reason}.`));
  out.push('- Не входит в раннер (даёт 0059): axe, клавиатура, тексты, статическая опись. Нижняя панель/оболочка (`measureShell`) измеряется `pnpm ui:shots`, здесь заменена проверкой «закрыт панелью» в конце прокрутки.', '');

  out.push('## Правила и пороги', '');
  for (const c of CATEGORIES) out.push(`- **${c.title}** (${c.severity === 'defect' ? 'дефект' : 'замечание'}): ${c.rule}.`);
  out.push(
    '- Ширины чисел уровня 1: 360, 390, 640, 768, 1024, 1280 (высота окна 740/844/900/1024/768/800); уровня 2: 360, 768, 1280.',
    `- Полностраничные кадры длиннее ${MAX_FULLPAGE_HEIGHT} px режутся до ${MAX_FULLPAGE_HEIGHT} (\`-clip\` в имени), числа считаются по всей странице.`,
    '- Часы заморожены у экранов с датами, анимации выключены (`reducedMotion`), сеть подменена, внешние запросы блокируются.',
    '',
  );
  return `${out.join('\n')}\n`;
}
