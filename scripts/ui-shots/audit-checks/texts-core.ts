// Модуль `texts` (задача 0060): дамп и механический линт текстов интерфейса по правилам `unslop-ui` и `UI-BRIEF.md` §2.
// Здесь только чистая часть (без браузера): нормализация строк, правила линта, агрегация, дамп, сводка `_texts.md`.
// Браузерная часть (обход DOM) — `texts.ts`. Правила применяются при построении отчёта, а не при съёмке: `_texts.json` хранит сырые строки.
import type { ThemeMode } from '../args.ts';
import { checkKeyOf, type CheckRecordBase } from './types.ts';

/** Версия сбора и правил: смена меняет хеш `--resume` (экраны снимаются заново). */
export const TEXTS_RULES_VERSION = 't3';
export const TEXTS_FORMAT = 't1';

/** Длина строки, после которой запись обрезается. */
export const TEXT_MAX_LEN = 200;
/** Подпись/название кнопки длиннее этого (знаков) — `too-long-label`. */
export const TEXT_TOO_LONG = 80;
/** Размер дампа, выше которого он делится по группам (КБ). */
export const DUMP_MAX_KB = 150;

/** Виды строк. `text` — видимый текстовый узел; `sr` — доступный чтению, но визуально скрытый; остальные — атрибуты и значения. */
export const TEXT_KINDS = ['text', 'sr', 'aria-label', 'title', 'placeholder', 'alt', 'value', 'option', 'button-text'] as const;
export type TextKind = (typeof TEXT_KINDS)[number];

/** Сырая строка из браузера (до нормализации). `tag` — ближайший смысловой элемент-хозяин (button, a, label, th, option, h1…). */
export interface RawText {
  k: TextKind;
  t: string;
  tag: string;
}

/** Кнопка кадра: видимый текст и `aria-label` (для `dup-label`). */
export interface RawButton {
  text: string;
  label: string;
}

export interface TextsMeasure {
  items: RawText[];
  buttons: RawButton[];
}

/** Строка в записи кадра: после нормализации, со счётчиком повторов на кадре. */
export interface TextItem {
  k: TextKind;
  t: string;
  tag: string;
  n: number;
  /** В строке есть неразрывный пробел (U+00A0): сохранён как есть, в дампе показан символом `⍽`. */
  nb?: 1;
  /**
   * Только у `aria-label` кнопки, который начинается с её видимого текста и разделителя (` — `, `: `): сам видимый текст.
   * Остаток подписи — данные (название товара, адрес витрины), его длину `too-long-label` не считает.
   */
  own?: string;
}

export interface DupLabel {
  /** Видимый текст, общий у нескольких кнопок. */
  text: string;
  labels: string[];
}

export interface TextsRecord extends CheckRecordBase {
  items: TextItem[];
  dups: DupLabel[];
  /** Сколько строк собрано на кадре (с повторами). */
  total: number;
}

// ---- нормализация ------------------------------------------------------------------------------------------------------

/** `\s+` → один пробел, но неразрывный пробел остаётся; обрезка до `TEXT_MAX_LEN` с многоточием. */
export function normalizeText(raw: string): { text: string; nbsp: boolean } {
  const flat = raw.replace(/[^\S\u00a0]+/g, ' ').replace(/ ?\u00a0 ?/g, '\u00a0');
  const trimmed = flat.replace(/^[ ]+|[ ]+$/g, '');
  const nbsp = trimmed.includes('\u00a0');
  const text = [...trimmed].length > TEXT_MAX_LEN ? `${[...trimmed].slice(0, TEXT_MAX_LEN - 1).join('')}…` : trimmed;
  return { text, nbsp };
}

/** Числа, цены, время и проценты не собираются: это данные, а не тексты. */
export const NUMERIC_ONLY = /^[\d\s\u00a0.,:/₽%-]+$/;

export function buildItems(raw: readonly RawText[]): TextItem[] {
  const map = new Map<string, TextItem>();
  for (const r of raw) {
    const { text, nbsp } = normalizeText(r.t);
    if (text === '' || NUMERIC_ONLY.test(text)) continue;
    const key = `${r.k}\u0000${r.tag}\u0000${text}`;
    const have = map.get(key);
    if (have) have.n += 1;
    else map.set(key, { k: r.k, t: text, tag: r.tag, n: 1, ...(nbsp ? { nb: 1 as const } : {}) });
  }
  return [...map.values()].sort((a, b) => a.k.localeCompare(b.k) || a.t.localeCompare(b.t, 'ru'));
}

/**
 * Кнопки с одинаковым видимым текстом, но разными непустыми `aria-label` (для чтения с экрана это разные «одинаковые» кнопки).
 * Не считается, если **все** подписи начинаются с видимого текста («В корзину» → «В корзину — Мёд»): так читатель слышит то, что
 * видит, и уточнение — именно то, чем кнопки различаются (WCAG 2.5.3). Дефект — подпись, которая видимого текста не содержит.
 */
export function findDupLabels(buttons: readonly RawButton[]): DupLabel[] {
  const byText = new Map<string, Set<string>>();
  const counts = new Map<string, number>();
  for (const b of buttons) {
    const text = normalizeText(b.text).text;
    if (text === '') continue;
    counts.set(text, (counts.get(text) ?? 0) + 1);
    const labels = byText.get(text) ?? new Set<string>();
    const label = normalizeText(b.label).text;
    if (label !== '') labels.add(label);
    byText.set(text, labels);
  }
  const out: DupLabel[] = [];
  for (const [text, labels] of byText) {
    if ((counts.get(text) ?? 0) < 2 || labels.size < 2) continue;
    if ([...labels].every((l) => l.startsWith(text))) continue;
    out.push({ text, labels: [...labels].sort((a, b) => a.localeCompare(b, 'ru')).slice(0, 6) });
  }
  return out.sort((a, b) => a.text.localeCompare(b.text, 'ru'));
}

/** Результат браузерной части → запись кадра. */
export function buildTextsRecord(base: Omit<TextsRecord, 'items' | 'dups' | 'total'>, measure: TextsMeasure): TextsRecord {
  const raw = [...measure.items];
  // Длинные названия кнопок собираются отдельным видом: `button-text` (иначе длина видна только у узлов-кусков).
  for (const b of measure.buttons) {
    if ([...normalizeText(b.text).text].length > TEXT_TOO_LONG) raw.push({ k: 'button-text', t: b.text, tag: 'button' });
  }
  // Подпись кнопки «видимый текст — остаток»: остаток (название товара, адрес) — данные; запоминаем видимый текст для `too-long-label`.
  const own = new Map<string, string>();
  for (const b of measure.buttons) {
    const text = normalizeText(b.text).text;
    const label = normalizeText(b.label).text;
    if (text !== '' && ENTITY_SEPARATORS.some((sep) => label.startsWith(text + sep) && label.length > text.length + sep.length)) own.set(label, text);
  }
  const items = buildItems(raw).map((it) => (it.k === 'aria-label' && own.has(it.t) ? { ...it, own: own.get(it.t)! } : it));
  return { ...base, items, dups: findDupLabels(measure.buttons), total: raw.length };
}

/** Разделители между действием и названием предмета в подписи кнопки: «В корзину — Мёд», «Ссылка: адрес». */
export const ENTITY_SEPARATORS: readonly string[] = [' — ', ': '];

// ---- правила линта -----------------------------------------------------------------------------------------------------

export type TextSeverity = 'defect' | 'note';

export interface TextRule {
  id: string;
  severity: TextSeverity;
  title: string;
  /** Как срабатывает (для раздела «Правила и пороги»). */
  rule: string;
}

/** Список расширять можно, сужать нельзя (задача 0060). */
export const TEXT_RULES: readonly TextRule[] = [
  { id: 'exclaim', severity: 'defect', title: 'Восклицательный знак', rule: '«!» в строке интерфейса, кроме строки целиком из спецсимволов' },
  { id: 'filler', severity: 'defect', title: 'Штампы и вода', rule: 'совпадение со списком `FILLER` (Добро пожаловать, Вы можете, Пожалуйста, успешно, Что-то пошло не так, Упс, К сожалению, данный …)' },
  { id: 'emoji', severity: 'defect', title: 'Эмодзи в тексте', rule: 'символ `\\p{Extended_Pictographic}`: эмодзи вместо иконок запрещены (`UI-BRIEF.md` §2); строки из `MESSAGE_EXAMPLES` — пример текста Telegram-сообщения, который пишет владелец, — в «Подавлено» как «пример сообщения»' },
  { id: 'ascii-quotes', severity: 'defect', title: 'Прямые кавычки "…" в русском тексте', rule: '`"` в строке с кириллицей вместо «ёлочек»' },
  { id: 'three-dots', severity: 'defect', title: 'Три точки вместо «…»', rule: '`...` в строке' },
  { id: 'hyphen-dash', severity: 'defect', title: 'Дефис вместо тире', rule: '` - ` (пробел, дефис, пробел) вместо « — »' },
  { id: 'latin-leak', severity: 'defect', title: 'Латиница вместо русского', rule: `строка без кириллицы, где ≥ 2 слов или ≥ 8 латинских букв; после вычета токенов из \`LATIN_ALLOWED\`` },
  { id: 'tech-leak', severity: 'defect', title: 'Технические следы', rule: '`undefined`, `null`, `NaN`, `[object`, `{{`, `}}`, `Error:`, UUID, snake_case, `http://localhost`, `127.0.0.1`' },
  { id: 'title-case', severity: 'defect', title: 'Два слова с заглавной подряд', rule: 'в середине русского предложения два и более слов подряд с заглавной буквы (кроме `PROPER_NAMES`)' },
  { id: 'trailing-dot-short', severity: 'defect', title: 'Точка в конце короткой подписи', rule: 'подпись, кнопка, метка, заголовок h1–h4, option короче 4 слов с точкой на конце' },
  { id: 'too-long-label', severity: 'defect', title: 'Слишком длинная подпись', rule: `\`aria-label\`, \`title\` или название кнопки длиннее ${TEXT_TOO_LONG} знаков (кроме \`LONG_LABEL_ALLOWED\`); длина считается без частей в «…» и без остатка после видимого текста кнопки и разделителя (« — », «: ») — это данные (названия), а не текст интерфейса; подавленное видно в «Подавлено»` },
  { id: 'dup-label', severity: 'note', title: 'Одинаковый текст у кнопок с разными aria-label', rule: 'на одном экране две и более кнопки с одним видимым текстом и ≥ 2 разными `aria-label`, из которых хотя бы одна не начинается с видимого текста (если все начинаются — подпись лишь уточняет кнопку, это не замечание)' },
];

export const RULE_IDS: readonly string[] = TEXT_RULES.map((r) => r.id);

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const CYRILLIC = /[\u0400-\u04FF]/;
const WB = '[\\p{L}\\p{N}_]';
const wordRe = (src: string): RegExp => new RegExp(`(?<!${WB})(?:${src})(?!${WB})`, 'iu');

/** Штампы: `unslop-ui` (U4, U8) и `UI-BRIEF.md` §2; слова ищутся целиком, без учёта регистра. */
export const FILLER: ReadonlyArray<{ id: string; re: RegExp }> = [
  { id: 'добро пожаловать', re: wordRe('добро\\s+пожаловать') },
  { id: 'здесь вы можете', re: wordRe('здесь\\s+вы\\s+можете') },
  { id: 'вы можете', re: wordRe('вы\\s+можете') },
  { id: 'пожалуйста', re: wordRe('пожалуйста') },
  { id: 'нажмите кнопку', re: wordRe('нажмите\\s+кнопку') },
  { id: 'с помощью', re: wordRe('с\\s+помощью') },
  { id: 'успешно', re: wordRe('успешно') },
  { id: 'что-то пошло не так', re: wordRe('что-то\\s+пошло\\s+не\\s+так') },
  { id: 'произошла ошибка', re: wordRe('произошла\\s+ошибка') },
  { id: 'упс', re: wordRe('упс') },
  { id: 'ура', re: wordRe('ура') },
  { id: 'не волнуйтесь', re: wordRe('не\\s+волнуйтесь') },
  { id: 'к сожалению', re: wordRe('к\\s+сожалению') },
  { id: 'в данный момент', re: wordRe('в\\s+данный\\s+момент') },
  { id: 'осуществить', re: wordRe('осуществ\\p{L}*') },
  // Только формы единственного числа: «данные/данных/данным» — это существительное «данные» (data), а не канцелярит.
  { id: 'данный', re: wordRe('данн(?:ый|ая|ое|ого|ой|ому|ом|ую)') },
];

/** Латинские токены, которые допустимы в русском интерфейсе. Подавленное видно в `_texts.md` с причиной. */
export interface LatinAllowed {
  id: string;
  /** Глобальное выражение: что вычесть из строки до проверки. */
  re: RegExp;
  reason: string;
}

export const LATIN_ALLOWED: readonly LatinAllowed[] = [
  { id: 'telegram', re: /\b(?:Telegram|BotFather|Mini\s+App)\b/g, reason: 'название платформы или её раздела; по-русски не пишется' },
  { id: 'demo', re: /\bDEMO\b/g, reason: 'название режима в продукте («DEMO-магазин»)' },
  { id: 'acronyms', re: /\b(?:TOTP|OK|ID|SKU|QR|API|URL|HTTPS?|PDF|CSV|SMS|SMTP|VPN|MFA|2FA)\b/g, reason: 'общепринятые сокращения без русского аналога' },
  { id: 'email', re: /\b(?:E-?mail|Email)\b/gi, reason: 'принятое слово: подпись поля «Email»' },
  { id: 'formats', re: /\b(?:PNG|JPE?G|WEBP|GIF|SVG|HEIC|MP4)\b/gi, reason: 'названия форматов файлов' },
  { id: 'units', re: /\b\d*\s?(?:px|kg|g|ml|cm|mm|MB|KB|GB)\b/g, reason: 'единицы измерения' },
  { id: 'keys', re: /\b(?:Ctrl|Cmd|Enter|Esc|Shift|Tab|Alt|Space)\b/g, reason: 'названия клавиш в подсказках' },
  { id: 'premium-emoji', re: /\bPremium\s+Emoji\b/g, reason: 'название функции Telegram' },
  { id: 'email-address', re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, reason: 'адрес почты: данные пользователя' },
  { id: 'handle', re: /@[A-Za-z0-9_]{3,}/g, reason: 'имя бота или канала: данные пользователя, не текст интерфейса' },
  { id: 'url', re: /https?:\/\/\S+|[\w-]+(?:\.[\w-]+)+(?::\d+)?(?:\/\S*)?/g, reason: 'адрес или домен: данные, не текст интерфейса' },
  { id: 'shop-path', re: /\/s\/[\w-]+\/?/g, reason: 'адрес витрины `/s/<slug>/`: данные магазина' },
  { id: 'slug', re: /\b[a-z0-9]+(?:-[a-z0-9]+)+\b/g, reason: 'slug магазина (латиница через дефис): данные, а не текст интерфейса' },
  { id: 'fonts', re: /\b(?:Manrope|Oswald|Playfair\s+Display|Unbounded|Benzin|Inter|Roboto|Montserrat)\b/g, reason: 'название шрифта в выборе шрифта: собственное имя гарнитуры' },
  { id: 'tg-markup', re: /<\/?tg-emoji[^>]*>/g, reason: 'пример разметки Telegram в подсказке (`<tg-emoji …>`): синтаксис платформы' },
];

/** Что вычитается из строки до проверки `tech-leak` (подавленное видно в отчёте с причиной). */
export const TECH_ALLOWED: ReadonlyArray<{ id: string; re: RegExp; reason: string }> = [
  { id: 'handle', re: /@[A-Za-z0-9_]{3,}/g, reason: 'имя бота или канала в Telegram (`@имя_бота`): данные пользователя, а не идентификатор из кода' },
  { id: 'telegram-link', re: /https:\/\/t\.me\/\S+/g, reason: 'пример ссылки на канал в подсказке поля (`https://t.me/имя_канала`): адрес, а не идентификатор из кода' },
  { id: 'harness-origin', re: /https?:\/\/127\.0\.0\.1:5193\/?\S*/g, reason: 'адрес самого харнесса (Vite 127.0.0.1:5193): ссылка на витрину строится от адреса страницы, в работе там домен платформы' },
];

/** Сокращения, после которых точка нормальна (`trailing-dot-short`): месяцы, адрес, единицы. Подавленное видно в отчёте. */
export const ABBREVIATIONS: ReadonlyArray<{ id: string; re: RegExp; reason: string }> = [
  { id: 'месяц', re: /^(?:янв|февр?|март|апр|июн|июл|авг|сент?|окт|нояб?|дек)\.$/i, reason: 'сокращённое название месяца' },
  { id: 'адрес-и-единицы', re: /^(?:ул|д|кв|стр|корп|г|обл|пр|пер|тел|руб|шт|кг|мл|мин|сек|т\. ?д|т\. ?п)\.$/i, reason: 'принятое сокращение (адрес, единицы, «и т. д.»)' },
];

/** Собственные имена из тестовых данных, которые пишутся с заглавной подряд (не `title-case`). */
export interface ProperName {
  name: string;
  reason: string;
}

export const PROPER_NAMES: readonly ProperName[] = [
  { name: 'Александра-Екатерина Константиновна-Вознесенская', reason: 'тестовое длинное ФИО покупателя из данных харнесса (проверка переноса): собственное имя' },
];

/** Названия, которым разрешено быть длиннее порога (`too-long-label`). */
export const LONG_LABEL_ALLOWED: readonly string[] = [];

/**
 * Примеры текста Telegram-сообщения (решение T8, `design/05-audit-findings.md`): эмодзи здесь — образец того, что владелец напишет в
 * сообщении, а не значок интерфейса (запрет `UI-BRIEF.md` §2 — на эмодзи **вместо иконок**). Строка совпадает **целиком** (любой
 * лишний эмодзи вокруг — снова дефект). `file` и `needle` — где строка живёт в исходниках: защитный тест сверяет список с файлами,
 * чтобы он не разрастался молча и не устарел.
 */
export interface MessageExample {
  id: string;
  re: RegExp;
  file: string;
  needle: string;
  reason: string;
}

export const MESSAGE_EXAMPLES: readonly MessageExample[] = [
  {
    id: 'tg-emoji-tag',
    re: /^<tg-emoji emoji-id="ID">🙂<\/tg-emoji>$/,
    file: 'src/features/admin/components/PremiumEmoji.tsx',
    needle: 'tg-emoji emoji-id="ID"',
    reason: 'пример сообщения: тег Premium Emoji в подсказке — так владелец пишет эмодзи в тексте Telegram-сообщения',
  },
  {
    id: 'emoji-field-sample',
    re: /^🔥$/,
    file: 'src/features/admin/components/PremiumEmoji.tsx',
    needle: 'placeholder="🔥"',
    reason: 'пример сообщения: образец в поле «эмодзи» (ввод владельца), а не значок интерфейса',
  },
  {
    id: 'broadcast-hint',
    re: /^Например: новые поступления уже в каталоге 🔥$/,
    file: 'src/features/admin/pages/BroadcastPage.tsx',
    needle: 'Например: новые поступления уже в каталоге 🔥',
    reason: 'пример сообщения: подсказка поля текста рассылки',
  },
  {
    id: 'broadcast-sample-text',
    re: /^Новинки недели уже в каталоге .+\. Загляните за подарками к празднику и успейте забрать их со скидкой 🔥$/,
    file: 'scripts/ui-shots/screens.ts',
    needle: 'Новинки недели уже в каталоге {название_магазина}',
    reason: 'пример сообщения: текст рассылки из данных харнесса, показанный в предпросмотре (пишет владелец)',
  },
];

export interface TextContext {
  tag?: string;
  /** Видимый текст кнопки, с которого начинается этот `aria-label` («В корзину» у «В корзину — Мёд»): остаток — данные. */
  own?: string;
}

export interface Suppressed {
  rule: string;
  /** Идентификатор записи из `LATIN_ALLOWED`/`PROPER_NAMES`. */
  id: string;
  reason: string;
}

export interface ClassifiedText {
  rules: string[];
  suppressed: Suppressed[];
}

const SHORT_TAGS = new Set(['button', 'label', 'th', 'a', 'option', 'h1', 'h2', 'h3', 'h4']);
const SHORT_KINDS = new Set<TextKind>(['aria-label', 'title', 'option', 'value', 'button-text']);
const LONG_KINDS = new Set<TextKind>(['aria-label', 'title', 'button-text']);
const wordsOf = (s: string): string[] => s.split(/\s+/).filter((w) => LETTER_OR_DIGIT.test(w));

const TECH_PATTERNS: readonly RegExp[] = [
  new RegExp(`(?<!${WB})(?:undefined|null|NaN)(?!${WB})`, 'u'),
  /\[object/,
  /\{\{/,
  /\}\}/,
  /Error:/,
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  new RegExp(`(?<!${WB})[a-z][a-z0-9]*(?:_[a-z0-9]+)+(?!${WB})`, 'u'),
  /http:\/\/localhost/i,
  /127\.0\.0\.1/,
];

/** Латиница, которая считается «утечкой»: ≥ 2 слов или ≥ 8 латинских букв в строке без кириллицы. */
function latinLeaks(s: string): boolean {
  if (CYRILLIC.test(s)) return false;
  const letters = (s.match(/[A-Za-z]/g) ?? []).length;
  if (letters === 0) return false;
  const words = s.split(/[^A-Za-z]+/).filter((w) => w.length > 0).length;
  return words >= 2 || letters >= 8;
}

const CAPITAL_WORD = /^[А-ЯЁ][а-яё]+(?:-[а-яёА-ЯЁ]+)*$/;
const SENTENCE_END = /[.!?…:]$/;

/** Два слова подряд с заглавной в середине предложения; вторая позиция и далее (первое слово строки — начало предложения). */
function titleCaseHit(s: string): boolean {
  if (!CYRILLIC.test(s)) return false;
  const tokens = s.split(/\s+/).filter(Boolean);
  const isCap = (t: string) => CAPITAL_WORD.test(t.replace(/[,;:.!?…»)]+$/, '').replace(/^[«(]+/, ''));
  for (let j = 1; j + 1 < tokens.length; j += 1) {
    // Предыдущее слово заканчивает предложение (j — начало нового) или j само заканчивает предложение (j + 1 — начало следующего).
    if (SENTENCE_END.test(tokens[j - 1]!) || SENTENCE_END.test(tokens[j]!)) continue;
    if (isCap(tokens[j]!) && isCap(tokens[j + 1]!)) return true;
  }
  return false;
}

/** Правила линта для одной строки. `tag` — элемент-хозяин (нужен `trailing-dot-short`). Возвращает и подавленное (с причиной). */
export function classifyTextDetailed(s: string, kind: TextKind, ctx: TextContext = {}): ClassifiedText {
  const rules: string[] = [];
  const suppressed: Suppressed[] = [];
  const tag = ctx.tag ?? '';

  if (s.includes('!') && LETTER_OR_DIGIT.test(s)) rules.push('exclaim');
  if (FILLER.some((f) => f.re.test(s))) rules.push('filler');
  if (/\p{Extended_Pictographic}/u.test(s)) {
    const example = MESSAGE_EXAMPLES.find((e) => e.re.test(s));
    if (example) suppressed.push({ rule: 'emoji', id: example.id, reason: example.reason });
    else rules.push('emoji');
  }
  if (s.includes('"') && CYRILLIC.test(s)) rules.push('ascii-quotes');
  if (s.includes('...')) rules.push('three-dots');
  if (/(?<=\S)\s-\s(?=\S)/.test(s)) rules.push('hyphen-dash');

  if (latinLeaks(s)) {
    let rest = s;
    const used: LatinAllowed[] = [];
    for (const a of LATIN_ALLOWED) {
      const next = rest.replace(new RegExp(a.re.source, a.re.flags), ' ');
      if (next !== rest) used.push(a);
      rest = next;
    }
    if (latinLeaks(rest.replace(/\s+/g, ' ').trim())) rules.push('latin-leak');
    else for (const a of used) suppressed.push({ rule: 'latin-leak', id: a.id, reason: a.reason });
  }

  if (TECH_PATTERNS.some((re) => re.test(s))) {
    let rest = s;
    const used: Array<{ id: string; reason: string }> = [];
    for (const a of TECH_ALLOWED) {
      const next = rest.replace(new RegExp(a.re.source, a.re.flags), ' ');
      if (next !== rest) used.push(a);
      rest = next;
    }
    if (TECH_PATTERNS.some((re) => re.test(rest))) rules.push('tech-leak');
    else for (const a of used) suppressed.push({ rule: 'tech-leak', id: a.id, reason: a.reason });
  }

  if (titleCaseHit(s)) {
    let rest = s;
    const used: ProperName[] = [];
    for (const p of PROPER_NAMES) {
      if (rest.includes(p.name)) {
        used.push(p);
        rest = rest.split(p.name).join('_');
      }
    }
    if (used.length > 0 && !titleCaseHit(rest)) for (const p of used) suppressed.push({ rule: 'title-case', id: p.name, reason: p.reason });
    else rules.push('title-case');
  }

  const short = wordsOf(s).length < 4;
  if (short && /(?<!\.)\.$/.test(s) && !s.endsWith('…') && (SHORT_TAGS.has(tag) || SHORT_KINDS.has(kind))) {
    const last = s.trim().split(/\s+/).pop() ?? '';
    const abbr = ABBREVIATIONS.find((a) => a.re.test(last));
    if (abbr) suppressed.push({ rule: 'trailing-dot-short', id: abbr.id, reason: abbr.reason });
    else rules.push('trailing-dot-short');
  }

  if (LONG_KINDS.has(kind) && [...s].length > TEXT_TOO_LONG && !LONG_LABEL_ALLOWED.includes(s)) {
    const part = labelWithoutData(s, ctx.own);
    if ([...part.text].length > TEXT_TOO_LONG) rules.push('too-long-label');
    else suppressed.push({ rule: 'too-long-label', id: part.id, reason: part.reason });
  }

  return { rules, suppressed };
}

/**
 * Подпись без данных: сначала остаток после видимого текста кнопки и разделителя (название товара, адрес), иначе части в «…»
 * (названия складов, магазинов). Длинное название предмета — не дефект интерфейса, длину задают данные.
 */
function labelWithoutData(s: string, own?: string): { text: string; id: string; reason: string } {
  if (own) {
    const sep = ENTITY_SEPARATORS.find((x) => s.startsWith(own + x));
    if (sep) return { text: own + sep, id: 'entity-name', reason: 'остаток подписи после видимого текста кнопки — название предмета (товар, адрес): данные, а не текст интерфейса' };
  }
  return { text: s.replace(/«[^»]*»/g, ''), id: 'quoted-data', reason: 'часть подписи в «…» — название предмета (склад, магазин, товар): данные, а не текст интерфейса' };
}

/** Идентификаторы правил для строки (без подавленного). */
export const classifyText = (s: string, kind: TextKind, ctx: TextContext = {}): string[] => classifyTextDetailed(s, kind, ctx).rules;

// ---- агрегация -------------------------------------------------------------------------------------------------------

const frameLabel = (screen: string, theme: ThemeMode | null) => (theme ? `${screen} (${theme})` : screen);

export interface TextAgg {
  text: string;
  kinds: TextKind[];
  /** Различные экраны (без учёта ширины и темы). */
  screens: string[];
  frames: number;
  rules: string[];
}

export interface DumpEntry {
  kind: TextKind;
  text: string;
  screens: number;
  nbsp: boolean;
}

interface Walked {
  byText: Map<string, { kinds: Set<TextKind>; screens: Set<string>; frames: number; rules: Set<string> }>;
  byKindText: Map<string, { kind: TextKind; text: string; screens: Set<string>; nbsp: boolean }>;
  suppressed: Map<string, { rule: string; id: string; reason: string; strings: Set<string> }>;
}

function walk(records: readonly TextsRecord[]): Walked {
  const byText: Walked['byText'] = new Map();
  const byKindText: Walked['byKindText'] = new Map();
  const suppressed: Walked['suppressed'] = new Map();
  const cache = new Map<string, ClassifiedText>();
  for (const rec of records) {
    for (const it of rec.items) {
      const ck = `${it.k}\u0000${it.tag}\u0000${it.t}\u0000${it.own ?? ''}`;
      let cls = cache.get(ck);
      if (!cls) {
        cls = classifyTextDetailed(it.t, it.k, { tag: it.tag, ...(it.own ? { own: it.own } : {}) });
        cache.set(ck, cls);
      }
      const agg = byText.get(it.t) ?? { kinds: new Set<TextKind>(), screens: new Set<string>(), frames: 0, rules: new Set<string>() };
      agg.kinds.add(it.k);
      agg.screens.add(rec.screen);
      agg.frames += 1;
      for (const r of cls.rules) agg.rules.add(r);
      byText.set(it.t, agg);
      const kk = `${it.k}\u0000${it.t}`;
      const ent = byKindText.get(kk) ?? { kind: it.k, text: it.t, screens: new Set<string>(), nbsp: Boolean(it.nb) };
      ent.screens.add(rec.screen);
      byKindText.set(kk, ent);
      for (const sp of cls.suppressed) {
        const sk = `${sp.rule}\u0000${sp.id}`;
        const e = suppressed.get(sk) ?? { rule: sp.rule, id: sp.id, reason: sp.reason, strings: new Set<string>() };
        e.strings.add(it.t);
        suppressed.set(sk, e);
      }
    }
  }
  return { byText, byKindText, suppressed };
}

/** Уникальная строка → виды, число экранов, правила. Сортировка: по убыванию экранов, затем по алфавиту. */
export function aggregateTexts(records: readonly TextsRecord[]): TextAgg[] {
  const { byText } = walk(records);
  return [...byText.entries()]
    .map(([text, a]) => ({ text, kinds: [...a.kinds].sort(), screens: [...a.screens].sort(), frames: a.frames, rules: RULE_IDS.filter((r) => a.rules.has(r)) }))
    .sort((x, y) => y.screens.length - x.screens.length || x.text.localeCompare(y.text, 'ru'));
}

/** Строки дампа: `<вид>\t<число экранов>\t<строка>`, по виду, затем по алфавиту. */
export function dumpEntries(records: readonly TextsRecord[]): DumpEntry[] {
  const { byKindText } = walk(records);
  return [...byKindText.values()]
    .map((e) => ({ kind: e.kind, text: e.text, screens: e.screens.size, nbsp: e.nbsp }))
    .sort((a, b) => TEXT_KINDS.indexOf(a.kind) - TEXT_KINDS.indexOf(b.kind) || a.text.localeCompare(b.text, 'ru'));
}

export const showNbsp = (s: string): string => s.replace(/\u00a0/g, '⍽');

export const dumpText = (entries: readonly DumpEntry[]): string => (entries.length === 0 ? '' : `${entries.map((e) => `${e.kind}\t${e.screens}\t${showNbsp(e.text)}`).join('\n')}\n`);

export interface DumpFile {
  name: string;
  content: string;
}

/** Один файл `_texts-dump.txt`, а если он больше `maxKb` — по файлу на группу (`_texts-dump-<группа>.txt`). */
export function buildDumps(records: readonly TextsRecord[], maxKb = DUMP_MAX_KB): DumpFile[] {
  const whole = dumpText(dumpEntries(records));
  if (Buffer.byteLength(whole, 'utf8') <= maxKb * 1024) return [{ name: '_texts-dump.txt', content: whole }];
  const groups = [...new Set(records.map((r) => r.group))].sort();
  return groups.map((g) => ({ name: `_texts-dump-${g}.txt`, content: dumpText(dumpEntries(records.filter((r) => r.group === g))) }));
}

// ---- сводка по правилам ------------------------------------------------------------------------------------------------

export interface RuleSummary {
  rule: TextRule;
  strings: number;
  screens: number;
  top: Array<{ text: string; screens: string[]; kinds: TextKind[] }>;
}

export function summarizeRules(records: readonly TextsRecord[], dupScreens: ReadonlyMap<string, DupLabel[]> = dupsByScreen(records)): RuleSummary[] {
  const aggs = aggregateTexts(records);
  return TEXT_RULES.map((rule) => {
    if (rule.id === 'dup-label') {
      const rows = [...dupScreens.entries()].flatMap(([screen, dups]) => dups.map((d) => ({ text: d.text, screen, labels: d.labels })));
      const byText = new Map<string, Set<string>>();
      for (const r of rows) byText.set(r.text, (byText.get(r.text) ?? new Set<string>()).add(r.screen));
      const top = [...byText.entries()].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0], 'ru')).slice(0, 10).map(([text, screens]) => ({ text, screens: [...screens].sort(), kinds: ['button-text' as TextKind] }));
      return { rule, strings: byText.size, screens: new Set(rows.map((r) => r.screen)).size, top };
    }
    const hit = aggs.filter((a) => a.rules.includes(rule.id));
    return { rule, strings: hit.length, screens: new Set(hit.flatMap((a) => a.screens)).size, top: hit.slice(0, 10).map((a) => ({ text: a.text, screens: a.screens, kinds: a.kinds })) };
  });
}

export function dupsByScreen(records: readonly TextsRecord[]): Map<string, DupLabel[]> {
  const out = new Map<string, DupLabel[]>();
  for (const r of records) {
    if (r.dups.length === 0) continue;
    const have = out.get(r.screen) ?? [];
    for (const d of r.dups) if (!have.some((h) => h.text === d.text)) have.push(d);
    out.set(r.screen, have);
  }
  return out;
}

// ---- файл результата и отчёт -------------------------------------------------------------------------------------------

export interface TextsFailed {
  screen: string;
  width: number;
  theme: ThemeMode | null;
  reason: string;
}

export interface TextsFile {
  format: string;
  generatedAt: string;
  browser?: { name: string; version: string; via: string };
  records: TextsRecord[];
  failed: TextsFailed[];
  timings: Record<string, number>;
}

export const emptyTextsFile = (): TextsFile => ({ format: TEXTS_FORMAT, generatedAt: '', records: [], failed: [], timings: {} });

export interface TextsReportInput {
  file: TextsFile;
  generatedAt: string;
  /** Что должно было быть снято по плану этого прогона (для «Не измерено»). */
  planned?: ReadonlyArray<{ screen: string; width: number; theme: ThemeMode | null }>;
  dumpFiles?: readonly string[];
}

const cellText = (text: string): string => showNbsp(text).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const quote = (text: string): string => `«${cellText(text)}»`;

export function buildTextsMarkdown(input: TextsReportInput): string {
  const { file, generatedAt } = input;
  const records = file.records;
  const out: string[] = [];
  const aggs = aggregateTexts(records);
  const screens = new Set(records.map((r) => r.screen));
  const kindCounts = new Map<TextKind, number>();
  for (const e of dumpEntries(records)) kindCounts.set(e.kind, (kindCounts.get(e.kind) ?? 0) + 1);
  const items = records.reduce((n, r) => n + r.total, 0);

  out.push('# Тексты интерфейса: линт (`pnpm ui:audit --checks texts`)', '');
  out.push(`Сформировано: ${generatedAt}. Правила: texts ${TEXTS_RULES_VERSION}.`);
  out.push(`- кадров: ${records.length}; экранов: ${screens.size}; уникальных строк: ${aggs.length}; строк с повторами: ${items}.`);
  out.push(`- по видам (уникальных пар «вид + строка»): ${TEXT_KINDS.filter((k) => kindCounts.has(k)).map((k) => `${k} ${kindCounts.get(k)}`).join(', ') || 'нет'}.`);
  out.push(`- не снято: ${file.failed.length}.`);
  if (input.dumpFiles && input.dumpFiles.length > 0) out.push(`- полный дамп: ${input.dumpFiles.map((f) => `\`${f}\``).join(', ')} (формат «вид ⇥ число экранов ⇥ строка»).`);
  out.push('');

  const summary = summarizeRules(records);
  out.push('## Правила линта', '', '| Правило | Вид | Строк | Экранов | Топ-10 строк (экраны) |', '| --- | --- | ---: | ---: | --- |');
  for (const s of summary) {
    const top = s.top.map((t) => `${quote(t.text)} (${t.screens.slice(0, 3).join(', ')}${t.screens.length > 3 ? ` +${t.screens.length - 3}` : ''})`).join('; ') || '—';
    out.push(`| \`${s.rule.id}\` — ${cellText(s.rule.title)} | ${s.rule.severity === 'defect' ? 'дефект' : 'замечание'} | ${s.strings} | ${s.screens} | ${top} |`);
  }
  out.push('');

  const { suppressed } = walk(records);
  out.push('### Подавлено (`LATIN_ALLOWED`, `TECH_ALLOWED`, `ABBREVIATIONS`, `PROPER_NAMES`, `MESSAGE_EXAMPLES`, данные в подписях)', '');
  if (suppressed.size === 0) out.push('Ничего не подавлено.');
  else {
    out.push('| Правило | Запись | Причина | Строк | Примеры |', '| --- | --- | --- | ---: | --- |');
    for (const e of [...suppressed.values()].sort((a, b) => a.rule.localeCompare(b.rule) || b.strings.size - a.strings.size || a.id.localeCompare(b.id))) {
      out.push(`| \`${e.rule}\` | \`${cellText(e.id)}\` | ${cellText(e.reason)} | ${e.strings.size} | ${[...e.strings].slice(0, 3).map(quote).join('; ')} |`);
    }
  }
  out.push('');

  const dups = dupsByScreen(records);
  if (dups.size > 0) {
    out.push('### `dup-label` по экранам (замечание)', '');
    for (const [screen, list] of [...dups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      out.push(`- \`${screen}\`: ${list.slice(0, 5).map((d) => `${quote(d.text)} → ${d.labels.slice(0, 3).map(quote).join(', ')}`).join('; ')}${list.length > 5 ? ` (+${list.length - 5})` : ''}`);
    }
    out.push('');
  }

  out.push('## Не измерено', '');
  if (file.failed.length > 0) {
    out.push(`- Не снято (${file.failed.length}):`);
    for (const f of file.failed) out.push(`  - \`${frameLabel(f.screen, f.theme)}\` ${f.width}: ${cellText(f.reason)}`);
  } else out.push('- Не снято: нет.');
  if (input.planned) {
    const have = new Set(records.map((r) => checkKeyOf(r)));
    const missing = input.planned.filter((p) => !have.has(checkKeyOf(p)));
    out.push(missing.length === 0 ? '- Запланированных кадров без записи: нет.' : `- Запланированных кадров без записи: ${missing.length} (${missing.slice(0, 5).map((m) => `${frameLabel(m.screen, m.theme)} ${m.width}`).join(', ')}${missing.length > 5 ? ', …' : ''}).`);
  }
  out.push('- Не заходит в `iframe` (предпросмотр конструктора — это витрина, она снимается отдельными экранами).');
  out.push('- Не видны: текст из CSS (`content` у `::before`/`::after`), текст внутри `canvas`, строки, которые появляются только после действия (наведение, открытие списка, ошибка после отправки), если экран-сценарий их не показывает.');
  out.push('- Видимыми считаются узлы с ненулевым прямоугольником и `visibility` не `hidden`; прозрачные (`opacity: 0`) и вынесенные за край окна тексты собираются как видимые.');
  out.push('- `dup-label` считает только кнопки с видимым текстом; кнопки-иконки без текста в правило не попадают.');
  out.push('');

  out.push('## Правила и пороги', '');
  out.push(
    `- Собираемые виды: ${TEXT_KINDS.map((k) => `\`${k}\``).join(', ')}. Пробелы схлопываются (` +
      '`\\s+` → один), неразрывный пробел сохраняется и показан как `⍽`; ' +
      `строка обрезается до ${TEXT_MAX_LEN} знаков; строки из цифр и ` +
      '`.,:/₽%-` не собираются.',
  );
  for (const r of TEXT_RULES) out.push(`- **\`${r.id}\`** (${r.severity === 'defect' ? 'дефект' : 'замечание'}): ${r.rule}.`);
  out.push(`- \`LATIN_ALLOWED\` (${LATIN_ALLOWED.length}): ${LATIN_ALLOWED.map((a) => `\`${a.id}\` — ${a.reason}`).join('; ')}.`);
  out.push(`- \`TECH_ALLOWED\` (${TECH_ALLOWED.length}): ${TECH_ALLOWED.map((a) => `\`${a.id}\` — ${a.reason}`).join('; ')}.`);
  out.push(`- \`ABBREVIATIONS\` (${ABBREVIATIONS.length}): ${ABBREVIATIONS.map((a) => `\`${a.id}\` — ${a.reason}`).join('; ')}.`);
  out.push(`- \`PROPER_NAMES\` (${PROPER_NAMES.length}): ${PROPER_NAMES.length === 0 ? 'пусто' : PROPER_NAMES.map((p) => `«${p.name}» — ${p.reason}`).join('; ')}.`);
  out.push(`- \`MESSAGE_EXAMPLES\` (${MESSAGE_EXAMPLES.length}): ${MESSAGE_EXAMPLES.map((m) => `\`${m.id}\` (${m.file}) — ${m.reason}`).join('; ')}.`);
  out.push('- Ширины: 390 и 1280; витрина — в обеих темах; весь уровень 1 набора аудита.');
  out.push('');
  return out.join('\n');
}
