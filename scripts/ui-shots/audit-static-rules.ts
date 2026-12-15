// Статическая опись кода интерфейса (задача 0060, часть B): правила над строкой исходника и сводка. Чистые функции — без файловой
// системы и браузера (чтение `src/**` и запись отчёта — в `audit-static.ts`). Правила — эвристики: образцы смотрит человек.

export const STATIC_FORMAT = 's1';

export interface Hit {
  file: string;
  line: number;
  /** Фрагмент строки исходника (≤ 100 знаков). */
  text: string;
  /** Что именно найдено (значение, класс, имя), если у правила есть что группировать. */
  value?: string;
  /** Подвид внутри правила (например, `ui` для `components/ui`, `label`/`form`/`submit` у `save-buttons`). */
  note?: string;
  /** Причина, по которой попадание не считается нарушением (`COLOR_DATA_FILES`): показывается отдельно. */
  suppressed?: string;
}

export interface RuleDef {
  id: string;
  title: string;
  description: string;
  run: (file: string, text: string) => Hit[];
  /** Постобработка по всем файлам сразу (например, `save-buttons` смотрит, есть ли в файле `useSaveBar`). */
  finalize?: (hits: Hit[]) => Hit[];
}

// ---- вспомогательное ---------------------------------------------------------------------------------------------------

const isCss = (file: string): boolean => file.endsWith('.css');

/** Заменяет комментарии пробелами, сохраняя переводы строк и длину (номера строк и столбцы не сдвигаются). */
export function stripComments(src: string, lang: 'ts' | 'css'): string {
  const out = src.split('');
  const blank = (from: number, to: number) => {
    for (let k = from; k < to; k += 1) if (out[k] !== '\n') out[k] = ' ';
  };
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i]!;
    const d = src[i + 1];
    if (c === '/' && d === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      blank(i, stop);
      i = stop;
    } else if (lang === 'ts' && c === '/' && d === '/') {
      let end = src.indexOf('\n', i);
      if (end === -1) end = n;
      blank(i, end);
      i = end;
    } else if (lang === 'ts' && (c === "'" || c === '"')) {
      // Строка в кавычках не бывает многострочной: при сбое (апостроф в тексте JSX) состояние сбрасывается на конце строки.
      let k = i + 1;
      while (k < n && src[k] !== c && src[k] !== '\n') k += src[k] === '\\' ? 2 : 1;
      i = k + 1;
    } else if (lang === 'ts' && c === '`') {
      let k = i + 1;
      while (k < n && src[k] !== '`') k += src[k] === '\\' ? 2 : 1;
      i = k + 1;
    } else i += 1;
  }
  return out.join('');
}

const TOKEN_BLOCK = /(^|[\s,>+~])(?::root|\.admin-theme|\.dark|\.storefront-scene|@theme)(?![\w-])/;

/** Для CSS: тело блоков объявления токенов (`:root`, `.admin-theme`, `.dark`, `.storefront-scene`, `@theme`) заменяется пробелами. */
export function blankTokenBlocks(css: string): string {
  const out = css.split('');
  const stack: boolean[] = [];
  let boundary = 0;
  for (let i = 0; i < css.length; i += 1) {
    const c = css[i]!;
    if (c === '{') {
      const prelude = css.slice(boundary, i).trim();
      const own = TOKEN_BLOCK.test(prelude) && !prelude.includes('::');
      stack.push(own || stack.some(Boolean));
      boundary = i + 1;
    } else if (c === '}') {
      stack.pop();
      boundary = i + 1;
    } else if (c === ';') boundary = i + 1;
    if (stack.some(Boolean) && c !== '\n' && c !== '{' && c !== '}') out[i] = ' ';
  }
  return out.join('');
}

const lineStarts = (text: string): number[] => {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text[i] === '\n') starts.push(i + 1);
  return starts;
};

const lineOf = (starts: readonly number[], index: number): number => {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= index) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
};

/** Фрагмент исходной строки ≤ 100 знаков вокруг столбца `col`. */
export function fragment(line: string, col: number): string {
  const flat = line.replace(/\s+/g, ' ').trim();
  const lead = line.length - line.trimStart().length;
  const at = Math.max(0, col - lead);
  if (flat.length <= 100) return flat;
  const from = Math.max(0, Math.min(at - 30, flat.length - 100));
  return `${from > 0 ? '…' : ''}${flat.slice(from, from + 98)}${from + 98 < flat.length ? '…' : ''}`;
}

interface Scan {
  /** Исходные строки файла. */
  lines: string[];
  /** Текст без комментариев (та же длина). */
  code: string;
  starts: number[];
  file: string;
}

function scan(file: string, text: string, forCss?: (code: string) => string): Scan {
  const code0 = stripComments(text, isCss(file) ? 'css' : 'ts');
  const code = forCss && isCss(file) ? forCss(code0) : code0;
  return { lines: text.split('\n'), code, starts: lineStarts(text), file };
}

function hitsOf(s: Scan, re: RegExp, make?: (m: RegExpExecArray) => Partial<Hit> | null): Hit[] {
  const out: Hit[] = [];
  const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`;
  const g = new RegExp(re.source, flags);
  for (let m = g.exec(s.code); m; m = g.exec(s.code)) {
    if (m[0] === '') {
      g.lastIndex += 1;
      continue;
    }
    const extra = make ? make(m) : {};
    if (extra === null) continue;
    const line = lineOf(s.starts, m.index);
    const col = m.index - s.starts[line - 1]!;
    out.push({ file: s.file, line, text: fragment(s.lines[line - 1] ?? '', col), ...extra });
  }
  return out;
}

/** Строки вокруг `line` (с `before` до `after`), склеенные: окно, в котором ищутся «спасающие» классы. */
const windowAround = (s: Scan, line: number, before: number, after: number): string => s.lines.slice(Math.max(0, line - 1 - before), line + after).join('\n');

const CLASS_BOUNDARY_BEFORE = '(?<![\\w-])';
const CLASS_BOUNDARY_AFTER = '(?![\\w-])';

// ---- 1. color-literal ---------------------------------------------------------------------------------------------------

/** Файлы, где цвета — данные (темы, образцы), а не стилизация. Подавленное показывается отдельной строкой с причиной. */
export const COLOR_DATA_FILES: ReadonlyArray<{ match: RegExp; reason: string }> = [
  { match: /^src\/domain\/theme-presets\.ts$/, reason: 'данные готовых тем (цвета — содержимое пресетов)' },
  { match: /^src\/domain\/theme\.ts$/, reason: 'значения темы по умолчанию и разбор цветов' },
  { match: /^src\/domain\/appearance[\w.-]*\.ts$/, reason: 'данные оформления витрины' },
  { match: /^src\/domain\/tenant-config\.ts$/, reason: 'конфигурация магазина (цвета — значения настроек)' },
  { match: /ThemeSwatch\.tsx$/, reason: 'образец цвета темы: цвет приходит из данных' },
  { match: /design\/ColorsSection\.tsx$/, reason: 'раздел «цвета» конструктора: показывает значения' },
  { match: /TelegramPreview\.tsx$/, reason: 'имитация интерфейса Telegram: цвета самого Telegram, а не токены продукта' },
];

const COLOR_RE = /(?<![\w&#-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![\w-])|(?<![\w-])(?:rgba?|hsla?|oklch)\(/g;

export function ruleColorLiteral(file: string, text: string): Hit[] {
  const s = scan(file, text, blankTokenBlocks);
  const reason = COLOR_DATA_FILES.find((f) => f.match.test(file))?.reason;
  return hitsOf(s, COLOR_RE, (m) => ({ value: m[0], ...(reason ? { suppressed: reason } : {}) }));
}

// ---- 2. arbitrary-value -------------------------------------------------------------------------------------------------

const ARBITRARY_RE = /(?<![\w\]-])-?([a-z][a-z0-9]*(?:-[a-z0-9]+)*)-\[([^\]\s]+)\](?!(?:\/[\w-]+)?:)/g;

/** Произвольные значения Tailwind (`bg-[`, `min-h-[44px]` …): вариантные префиксы (`has-[…]:`, `data-[…]:`) не считаются. */
export function ruleArbitraryValue(file: string, text: string): Hit[] {
  if (isCss(file)) return [];
  const s = scan(file, text);
  return hitsOf(s, ARBITRARY_RE, (m) => ({ value: `${m[1]}-[${m[2]}]`, note: m[1]! }));
}

// ---- 3. tiny-text -------------------------------------------------------------------------------------------------------

export const TINY_PX = 12;

export function ruleTinyText(file: string, text: string): Hit[] {
  const s = scan(file, text);
  const out: Hit[] = [];
  const check = (value: number, unit: string): boolean => (unit === 'rem' ? value * 16 < TINY_PX : value < TINY_PX);
  out.push(
    ...hitsOf(s, /(?<![\w-])text-\[(\d*\.?\d+)(px|rem)\]/g, (m) => (check(Number(m[1]), m[2]!) ? { value: m[0] } : null)),
    ...hitsOf(s, /font-size:\s*(\d*\.?\d+)(px|rem)/g, (m) => (check(Number(m[1]), m[2]!) ? { value: m[0].replace(/\s+/g, ' ') } : null)),
    ...hitsOf(s, /fontSize:\s*['"]?(\d*\.?\d+)(px|rem)?['"]?/g, (m) => (check(Number(m[1]), m[2] ?? 'px') ? { value: m[0].replace(/\s+/g, ' ') } : null)),
  );
  return out.sort((a, b) => a.line - b.line);
}

// ---- 4. radius-census ---------------------------------------------------------------------------------------------------

const RADIUS_RE = new RegExp(`${CLASS_BOUNDARY_BEFORE}rounded(?:-(t|b|l|r|s|e|tl|tr|bl|br|ss|se|ee|es))?(?:-(none|xs|sm|md|lg|xl|2xl|3xl|4xl|full|\\[[^\\]\\s]+\\]))?${CLASS_BOUNDARY_AFTER}`, 'g');

/** Класс радиуса: `value` — размер (`lg`, `full`, `[…]`, `default` у голого `rounded`), `note` — сторона (`t`, `bl` …) или пусто. */
export function ruleRadiusCensus(file: string, text: string): Hit[] {
  if (isCss(file)) return [];
  const s = scan(file, text);
  return hitsOf(s, RADIUS_RE, (m) => ({ value: m[2] ? (m[2].startsWith('[') ? 'arbitrary' : m[2]) : 'default', note: m[1] ?? '' }));
}

/** Каталог для таблицы `radius-census`: `features/<x>`, `components/ui`, иначе первый каталог `src/`. */
export function radiusDir(file: string): string {
  const parts = file.replace(/^src\//, '').split('/');
  if (parts[0] === 'features' && parts[1]) return `features/${parts[1]}`;
  if (parts[0] === 'components' && parts.length > 2) return `components/${parts[1]}`;
  return parts.length > 1 ? parts[0]! : '(корень src)';
}

export const ADMIN_ROUNDED_ODD = new Set(['xl', '2xl', '3xl', 'full', 'arbitrary']);

// ---- 5. viewport-units --------------------------------------------------------------------------------------------------

export function ruleViewportUnits(file: string, text: string): Hit[] {
  const s = scan(file, text);
  return hitsOf(s, new RegExp(`${CLASS_BOUNDARY_BEFORE}(?:min-h-screen|max-h-screen|h-screen)${CLASS_BOUNDARY_AFTER}|(?<![\\w.])100(?:vh|svh|lvh)(?![\\w])`, 'g'), (m) => ({ value: m[0] }));
}

// ---- 6. hover-only ------------------------------------------------------------------------------------------------------

const FOCUS_TOKENS = /focus-within:|focus-visible:|group-focus|peer-focus|:focus-visible|:focus-within/;
const GROUP_HOVER_SHOW = /group-hover:(?:opacity-100|visible|block|flex|inline-flex|grid|translate-[\w[\]./-]+)/g;
const HIDDEN_TOKENS = /(?<![\w-])(?:opacity-0|invisible|hidden|sr-only)(?![\w-])/;

/** Находит открывающий тег `<Button …>`/`<button …>` целиком (учитывая `{…}` и кавычки) и возвращает его атрибуты и индекс конца. */
function openingTag(code: string, from: number): { attrs: string; end: number; selfClosing: boolean } | null {
  let depth = 0;
  let quote: string | null = null;
  for (let i = from; i < code.length; i += 1) {
    const c = code[i]!;
    if (quote) {
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth += 1;
    else if (c === '}') depth -= 1;
    else if (c === '>' && depth === 0) return { attrs: code.slice(from, i), end: i + 1, selfClosing: code[i - 1] === '/' };
  }
  return null;
}

/** `<Button title=…>` без `aria-label` и без текста внутри: подпись есть только у подсказки. */
export function titleOnlyIconButtons(code: string): Array<{ index: number }> {
  const out: Array<{ index: number }> = [];
  const re = /<(Button|button)(?=[\s>/])/g;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    const tag = openingTag(code, m.index + m[0].length);
    if (!tag) continue;
    if (!/(^|\s)title=/.test(tag.attrs) || /aria-label(?:ledby)?=/.test(tag.attrs)) continue;
    let hasText = false;
    if (!tag.selfClosing) {
      const close = code.indexOf(`</${m[1]}>`, tag.end);
      const children = close === -1 ? '' : code.slice(tag.end, close);
      const stripped = children.replace(/<[^<>]*>/g, ' ');
      hasText = /[\p{L}{]/u.test(stripped);
    }
    if (!hasText) out.push({ index: m.index });
  }
  return out;
}

export function ruleHoverOnly(file: string, text: string): Hit[] {
  if (isCss(file)) return [];
  const s = scan(file, text);
  const out: Hit[] = [];
  out.push(
    ...hitsOf(s, GROUP_HOVER_SHOW, (m) => {
      const line = lineOf(s.starts, m.index);
      return FOCUS_TOKENS.test(windowAround(s, line, 1, 1)) ? null : { value: m[0], note: 'group-hover' };
    }),
    ...hitsOf(s, /(?<![\w-])hover:opacity-100/g, (m) => {
      const line = lineOf(s.starts, m.index);
      const win = windowAround(s, line, 1, 1);
      return HIDDEN_TOKENS.test(win) && !FOCUS_TOKENS.test(win) ? { value: m[0], note: 'hover-opacity' } : null;
    }),
    ...hitsOf(s, /\bonMouse(?:Enter|Over|Leave)\b/g, (m) => {
      const line = lineOf(s.starts, m.index);
      return /\bon(?:Focus|Blur)\b/.test(windowAround(s, line, 6, 6)) ? null : { value: m[0], note: 'mouse-handler' };
    }),
  );
  for (const b of titleOnlyIconButtons(s.code)) {
    const line = lineOf(s.starts, b.index);
    out.push({ file, line, text: fragment(s.lines[line - 1] ?? '', b.index - s.starts[line - 1]!), value: 'title без aria-label', note: 'title-only' });
  }
  return out.sort((a, b) => a.line - b.line);
}

// ---- 7. outline-none ----------------------------------------------------------------------------------------------------

const FOCUS_REPLACEMENT = /focus-visible:(?:ring|outline|border|shadow)|focus:(?:ring|border|shadow)|focus-within:(?:ring|border|shadow)|has-\[[^\]]*:focus-visible\]|group-focus|peer-focus/;

/** `outline-none` без замены индикатора в том же `className` (окно ±2 строки). `components/ui/*` помечены `ui` и показываются отдельно. */
export function ruleOutlineNone(file: string, text: string): Hit[] {
  if (isCss(file)) return [];
  const s = scan(file, text);
  return hitsOf(s, new RegExp(`${CLASS_BOUNDARY_BEFORE}(?:[a-z0-9-]+:)*outline-none${CLASS_BOUNDARY_AFTER}`, 'g'), (m) => {
    const line = lineOf(s.starts, m.index);
    if (FOCUS_REPLACEMENT.test(windowAround(s, line, 2, 2))) return null;
    return { value: m[0], note: file.startsWith('src/components/ui/') ? 'ui' : '' };
  });
}

// ---- 8. save-buttons ----------------------------------------------------------------------------------------------------

const SAVE_WORDS = /(?<![\p{L}])(?:Сохранить|Создать|Применить|Отправить)(?![\p{L}])/u;

/** Только `src/features/admin/**`: подписи «Сохранить/Создать/…», `<form`, `type="submit"` и признак `useSaveBar`/`SaveBar` в файле. */
export function ruleSaveButtons(file: string, text: string): Hit[] {
  if (!file.startsWith('src/features/admin/') || isCss(file)) return [];
  const s = scan(file, text);
  const out: Hit[] = [];
  const uses = hitsOf(s, /\buseSaveBar\b|\bSaveBar\b/g, (m) => ({ value: m[0], note: 'uses' }));
  if (uses.length > 0) out.push(uses[0]!);
  // Подписи: текст JSX между `>` и `<` (может занимать несколько строк) и строковые литералы. Строка попадания — строка самого слова.
  const patterns = [new RegExp(`>[^<>{}]*${SAVE_WORDS.source}[^<>{}]*<`, 'gu'), new RegExp(`(['"\`])[^'"\`\\n]*${SAVE_WORDS.source}[^'"\`\\n]*\\1`, 'gu')];
  const seenLines = new Set<number>();
  for (const re of patterns) {
    for (let m = re.exec(s.code); m; m = re.exec(s.code)) {
      const word = SAVE_WORDS.exec(m[0]);
      const at = m.index + (word ? word.index : 0);
      const line = lineOf(s.starts, at);
      if (seenLines.has(line)) continue;
      seenLines.add(line);
      out.push({ file, line, text: fragment(s.lines[line - 1] ?? '', at - s.starts[line - 1]!), value: word ? word[0] : '', note: 'label' });
    }
  }
  out.push(...hitsOf(s, /<form\b/g, () => ({ value: '<form', note: 'form' })));
  out.push(...hitsOf(s, /type=(?:"submit"|\{'submit'\}|'submit')/g, (m) => ({ value: m[0], note: 'submit' })));
  return out;
}

/** Нижние кнопки: подписи/формы/submit в файлах без `useSaveBar`; сами «uses» остаются для перечня страниц с панелью. */
export function finalizeSaveButtons(hits: Hit[]): Hit[] {
  const uses = new Set(hits.filter((h) => h.note === 'uses').map((h) => h.file));
  return hits.filter((h) => h.note === 'uses' || !uses.has(h.file));
}

// ---- 9. old-nav ---------------------------------------------------------------------------------------------------------

export function ruleOldNav(file: string, text: string): Hit[] {
  if (isCss(file)) return [];
  const s = scan(file, text);
  const out: Hit[] = [];
  const admin = file.startsWith('src/features/admin/');
  if (admin) {
    out.push(...hitsOf(s, /from\s+['"][^'"]*ui\/tabs['"]/g, (m) => ({ value: m[0], note: 'tabs-import' })));
    out.push(...hitsOf(s, /<TabsList\b/g, () => ({ value: '<TabsList', note: 'tabs-list' })));
  }
  out.push(...hitsOf(s, /\bAdminTopBar\b/g, () => ({ value: 'AdminTopBar', note: 'top-bar' })));
  if (!file.includes('/shell/')) out.push(...hitsOf(s, /(?<![\w.])NAV\s*[=:]/g, (m) => ({ value: m[0], note: 'nav-const' })));
  return out;
}

// ---- 10. native-dialogs -------------------------------------------------------------------------------------------------

export function ruleNativeDialogs(file: string, text: string): Hit[] {
  if (isCss(file)) return [];
  const s = scan(file, text);
  // Свой `confirm()` (объявлен в этом же файле функцией или константой) — не системное окно.
  const declared = new Set((s.code.match(/(?:function|const|let|var)\s+(confirm|alert|prompt)\b/g) ?? []).map((d) => d.split(/\s+/)[1]!));
  return hitsOf(s, /window\.(?:confirm|alert|prompt)\s*\(|(?<![\w.$])(?:confirm|alert|prompt)\s*\(/g, (m) => {
    const name = /(confirm|alert|prompt)/.exec(m[0])![1]!;
    if (!m[0].startsWith('window.') && declared.has(name)) return null;
    return { value: m[0].replace(/\s+/g, '') };
  });
}

// ---- 11. z-index --------------------------------------------------------------------------------------------------------

export function ruleZIndex(file: string, text: string): Hit[] {
  const s = scan(file, text);
  const out: Hit[] = [];
  if (!isCss(file)) out.push(...hitsOf(s, new RegExp(`${CLASS_BOUNDARY_BEFORE}-?z-(\\d+|\\[[^\\]\\s]+\\]|auto)${CLASS_BOUNDARY_AFTER}`, 'g'), (m) => ({ value: m[0].startsWith('-') ? `-${m[1]}` : m[1]! })));
  out.push(...hitsOf(s, /zIndex:\s*(-?\d+)/g, (m) => ({ value: m[1]! })));
  out.push(...hitsOf(s, /z-index:\s*(-?\d+|var\([^)]*\)|auto)/g, (m) => ({ value: m[1]! })));
  return out.sort((a, b) => a.line - b.line);
}

// ---- 12. emoji-in-source ------------------------------------------------------------------------------------------------

export function ruleEmojiInSource(file: string, text: string): Hit[] {
  const s = scan(file, text);
  return hitsOf(s, /\p{Extended_Pictographic}/gu, (m) => ({ value: m[0] }));
}

// ---- 13. fixed-layers ---------------------------------------------------------------------------------------------------

export function ruleFixedLayers(file: string, text: string): Hit[] {
  if (isCss(file)) return [];
  const s = scan(file, text);
  return hitsOf(s, /(?<=[\s'"`:])(?:fixed|sticky)(?=[\s'"`])|position:\s*['"](?:fixed|sticky)['"]/g, (m) => {
    // Одинокая строка 'fixed' (тип скидки и т. п.) — не класс: считаем её слоем, только если на строке есть className/cn/cva/clsx.
    const before = s.code[m.index - 1];
    const after = s.code[m.index + m[0].length];
    const bare = (before === "'" || before === '"' || before === '`') && before === after;
    if (bare && !/className|\bcn\(|\bcva\(|\bclsx\(/.test(s.lines[lineOf(s.starts, m.index) - 1] ?? '')) return null;
    return { value: /fixed/.test(m[0]) ? 'fixed' : 'sticky' };
  });
}

// ---- 14. scroll-padding -------------------------------------------------------------------------------------------------

export function ruleScrollPadding(file: string, text: string): Hit[] {
  const s = scan(file, text);
  return hitsOf(s, /(?<![\w-])scroll-[pm][trblxyse]?-[\w[\].%/-]+|scroll-(?:padding|margin)[\w-]*|scroll(?:Padding|Margin)\w*/g, (m) => ({ value: m[0] }));
}

// ---- 15. aria-label-nav -------------------------------------------------------------------------------------------------

const ARIA_NAV_FILES = (file: string): boolean => file.startsWith('src/features/admin/shell/') || file === 'src/features/storefront/components/BottomNav.tsx';

/** Все `aria-label=` в оболочке админки и нижней панели витрины: выражение целиком (для `label-content-name-mismatch`). */
export function ruleAriaLabelNav(file: string, text: string): Hit[] {
  if (!ARIA_NAV_FILES(file) || isCss(file)) return [];
  const s = scan(file, text);
  const out: Hit[] = [];
  const re = /aria-label=/g;
  for (let m = re.exec(s.code); m; m = re.exec(s.code)) {
    const start = m.index + m[0].length;
    let end = start;
    const first = s.code[start];
    if (first === '"' || first === "'") end = s.code.indexOf(first, start + 1) + 1;
    else if (first === '{') {
      let depth = 0;
      for (let i = start; i < s.code.length; i += 1) {
        if (s.code[i] === '{') depth += 1;
        else if (s.code[i] === '}') {
          depth -= 1;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
    }
    const expr = end > start ? s.code.slice(start, end).replace(/\s+/g, ' ') : '?';
    const line = lineOf(s.starts, m.index);
    out.push({ file, line, text: fragment(s.lines[line - 1] ?? '', m.index - s.starts[line - 1]!), value: expr.length > 120 ? `${expr.slice(0, 119)}…` : expr });
  }
  return out;
}

// ---- реестр -------------------------------------------------------------------------------------------------------------

export const STATIC_RULES: readonly RuleDef[] = [
  { id: 'color-literal', title: 'Цвета литералами', description: '`#rgb/#rrggbb/#rrggbbaa`, `rgb(`, `rgba(`, `hsl(`, `oklch(` в `.ts/.tsx` и в `.css` вне блоков токенов (`:root`, `.admin-theme`, `.dark`, `.storefront-scene`, `@theme`); файлы-данные из `COLOR_DATA_FILES` показаны отдельно', run: ruleColorLiteral },
  { id: 'arbitrary-value', title: 'Произвольные значения Tailwind', description: '`bg-[…]`, `min-h-[44px]`, `rounded-[…]` и т. п. (вариантные префиксы `has-[…]:`, `data-[…]:` не считаются); группировка по виду, 15 частых значений', run: ruleArbitraryValue },
  { id: 'tiny-text', title: 'Шрифт мельче 12 px', description: '`text-[8..11px]`, `text-[<0.75rem]`, `font-size` и `fontSize` меньше 12 px', run: ruleTinyText },
  { id: 'radius-census', title: 'Перепись радиусов', description: 'частота `rounded-*` (в том числе боковых и произвольных) по каталогам; файлы админки с `rounded-xl/2xl/3xl/full/[…]`', run: ruleRadiusCensus },
  { id: 'viewport-units', title: 'Единицы vh вместо dvh', description: '`100vh`, `h-screen`, `min-h-screen`, `max-h-screen`, `100svh`, `100lvh` (ожидаем `dvh`)', run: ruleViewportUnits },
  { id: 'hover-only', title: 'Только по наведению', description: '`group-hover:`-показ и `hover:opacity-100` на скрытом элементе без `focus-within:`/`focus-visible:`; `onMouse*` без `onFocus/onBlur`; кнопка-иконка с `title` без `aria-label` (эвристика)', run: ruleHoverOnly },
  { id: 'outline-none', title: 'outline-none без замены', description: '`outline-none` без `focus-visible:ring|outline|border|shadow` (и `focus:ring|border`) в окне ±2 строки; `components/ui` — отдельно', run: ruleOutlineNone },
  { id: 'save-buttons', title: 'Нижние кнопки вместо панели сохранения', description: 'в `src/features/admin/**` подписи «Сохранить/Создать/Применить/Отправить», `<form`, `type="submit"` в файлах без `useSaveBar`/`SaveBar`; рядом — страницы с панелью', run: ruleSaveButtons, finalize: finalizeSaveButtons },
  { id: 'old-nav', title: 'Осиротевшая навигация', description: 'импорт `components/ui/tabs` и `<TabsList` в админке, `AdminTopBar`, `NAV =`/`NAV:` вне `shell/`', run: ruleOldNav },
  { id: 'native-dialogs', title: 'Системные окна', description: '`window.confirm/alert/prompt`, `confirm(`, `alert(`, `prompt(`', run: ruleNativeDialogs },
  { id: 'z-index', title: 'Слои (z-index)', description: 'классы `z-N`, `z-[N]`, `zIndex:` и CSS `z-index:` — таблица значений', run: ruleZIndex },
  { id: 'emoji-in-source', title: 'Эмодзи в исходниках', description: '`\\p{Extended_Pictographic}` вне комментариев (без тестов)', run: ruleEmojiInSource },
  { id: 'fixed-layers', title: 'Фиксированные и залипающие слои', description: '`fixed`/`sticky` в классах и `position: fixed|sticky` (для сопоставления с «фокус перекрыт»)', run: ruleFixedLayers },
  { id: 'scroll-padding', title: 'scroll-padding / scroll-margin', description: 'есть ли отступы прокрутки под нижнюю навигацию', run: ruleScrollPadding },
  { id: 'aria-label-nav', title: 'aria-label в навигации', description: 'все `aria-label=` в `shell/**` и `BottomNav.tsx` (для `label-content-name-mismatch`)', run: ruleAriaLabelNav },
];

// ---- сводка -------------------------------------------------------------------------------------------------------------

export interface RuleResult {
  id: string;
  title: string;
  description: string;
  /** Нарушений (без подавленных). */
  occurrences: number;
  files: number;
  /** Подавленные (`COLOR_DATA_FILES`) — отдельно. */
  suppressed: number;
  suppressedFiles: Array<{ file: string; count: number; reason: string }>;
  topFiles: Array<{ file: string; count: number }>;
  samples: Hit[];
  /** Все попадания (для небольших правил) — в JSON; для больших — пусто. */
  hits: Hit[];
}

export const SAMPLE_COUNT = 10;
export const TOP_FILES = 15;
const HITS_IN_JSON_MAX = 300;

const byFileThenLine = (a: Hit, b: Hit): number => a.file.localeCompare(b.file) || a.line - b.line;

/** Образцы: по одному из каждого файла по кругу, чтобы десять образцов не были из одного файла. */
export function pickSamples(hits: readonly Hit[], n = SAMPLE_COUNT): Hit[] {
  const sorted = [...hits].sort(byFileThenLine);
  const seen = new Set<string>();
  const first: Hit[] = [];
  const rest: Hit[] = [];
  for (const h of sorted) {
    if (seen.has(h.file)) rest.push(h);
    else {
      seen.add(h.file);
      first.push(h);
    }
  }
  return [...first, ...rest].slice(0, n);
}

export function summarizeRule(def: RuleDef, hits: readonly Hit[]): RuleResult {
  const real = hits.filter((h) => !h.suppressed && h.note !== 'uses');
  const sup = hits.filter((h) => h.suppressed);
  const count = (list: readonly Hit[]): Array<{ file: string; count: number }> => {
    const m = new Map<string, number>();
    for (const h of list) m.set(h.file, (m.get(h.file) ?? 0) + 1);
    return [...m.entries()].map(([file, c]) => ({ file, count: c })).sort((a, b) => b.count - a.count || a.file.localeCompare(b.file));
  };
  const perFile = count(real);
  const supPerFile = count(sup).map((s) => ({ ...s, reason: sup.find((h) => h.file === s.file)?.suppressed ?? '' }));
  return {
    id: def.id,
    title: def.title,
    description: def.description,
    occurrences: real.length,
    files: perFile.length,
    suppressed: sup.length,
    suppressedFiles: supPerFile,
    topFiles: perFile.slice(0, TOP_FILES),
    samples: pickSamples(real),
    hits: hits.length <= HITS_IN_JSON_MAX ? [...hits].sort(byFileThenLine) : [],
  };
}

export interface FileInput {
  path: string;
  text: string;
}

/** Исходники, которые читает опись (`src/**` без тестов, `src/test/`, `src/assets/`, `database.types.ts`). */
export function isScannedSource(path: string): boolean {
  if (!/^src\/.+\.(?:ts|tsx|css)$/.test(path)) return false;
  if (/\.test\.[tj]sx?$/.test(path) || path.startsWith('src/test/') || path.startsWith('src/assets/')) return false;
  return path !== 'src/lib/database.types.ts';
}

/** Запуск всех правил над набором файлов. */
export function runStaticRules(files: readonly FileInput[], rules: readonly RuleDef[] = STATIC_RULES): Array<{ def: RuleDef; hits: Hit[] }> {
  return rules.map((def) => {
    let hits: Hit[] = [];
    for (const f of files) hits.push(...def.run(f.path, f.text));
    if (def.finalize) hits = def.finalize(hits);
    return { def, hits };
  });
}

// ---- дополнительные таблицы ---------------------------------------------------------------------------------------------

export interface RadiusTable {
  columns: string[];
  rows: Array<{ dir: string; counts: Record<string, number>; total: number; sided: number }>;
  oddAdmin: Array<{ file: string; counts: Record<string, number> }>;
}

const RADIUS_ORDER = ['none', 'xs', 'sm', 'default', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', 'full', 'arbitrary'];

export function radiusTable(hits: readonly Hit[]): RadiusTable {
  const dirs = new Map<string, { counts: Record<string, number>; sided: number }>();
  const present = new Set<string>();
  const odd = new Map<string, Record<string, number>>();
  for (const h of hits) {
    const size = h.value ?? 'default';
    present.add(size);
    const dir = radiusDir(h.file);
    const d = dirs.get(dir) ?? { counts: {}, sided: 0 };
    d.counts[size] = (d.counts[size] ?? 0) + 1;
    if (h.note) d.sided += 1;
    dirs.set(dir, d);
    if (h.file.startsWith('src/features/admin/') && ADMIN_ROUNDED_ODD.has(size)) {
      const o = odd.get(h.file) ?? {};
      o[size] = (o[size] ?? 0) + 1;
      odd.set(h.file, o);
    }
  }
  const columns = RADIUS_ORDER.filter((c) => present.has(c));
  const rows = [...dirs.entries()]
    .map(([dir, d]) => ({ dir, counts: d.counts, total: Object.values(d.counts).reduce((a, b) => a + b, 0), sided: d.sided }))
    .sort((a, b) => b.total - a.total || a.dir.localeCompare(b.dir));
  const oddAdmin = [...odd.entries()].map(([file, counts]) => ({ file, counts })).sort((a, b) => Object.values(b.counts).reduce((x, y) => x + y, 0) - Object.values(a.counts).reduce((x, y) => x + y, 0) || a.file.localeCompare(b.file));
  return { columns, rows, oddAdmin };
}

export function valueTable(hits: readonly Hit[], limit = 15): Array<{ value: string; count: number; files: number }> {
  const m = new Map<string, { count: number; files: Set<string> }>();
  for (const h of hits) {
    if (h.suppressed || h.value === undefined) continue;
    const e = m.get(h.value) ?? { count: 0, files: new Set<string>() };
    e.count += 1;
    e.files.add(h.file);
    m.set(h.value, e);
  }
  return [...m.entries()].map(([value, e]) => ({ value, count: e.count, files: e.files.size })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)).slice(0, limit);
}

export function zIndexTable(hits: readonly Hit[]): Array<{ value: string; count: number; files: string[] }> {
  const m = new Map<string, Map<string, number>>();
  for (const h of hits) {
    const v = h.value ?? '?';
    const files = m.get(v) ?? new Map<string, number>();
    files.set(h.file, (files.get(h.file) ?? 0) + 1);
    m.set(v, files);
  }
  const num = (v: string): number => (/^-?\d+$/.test(v) ? Number(v) : Number.POSITIVE_INFINITY);
  return [...m.entries()]
    .map(([value, files]) => ({ value, count: [...files.values()].reduce((a, b) => a + b, 0), files: [...files.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f, c]) => `${f.replace(/^src\//, '')} ${c}`) }))
    .sort((a, b) => num(a.value) - num(b.value) || a.value.localeCompare(b.value));
}

/** Область для `fixed-layers`: админка, витрина, прочее. */
export const layerArea = (file: string): string => (file.startsWith('src/features/admin/') ? 'админка' : file.startsWith('src/features/storefront/') || file.startsWith('src/features/cart/') ? 'витрина' : 'прочее');

// ---- отчёт --------------------------------------------------------------------------------------------------------------

export interface StaticReport {
  format: string;
  generatedAt: string;
  filesScanned: number;
  rules: RuleResult[];
  extras: {
    arbitraryByKind: Array<{ kind: string; count: number; top: Array<{ value: string; count: number }> }>;
    arbitraryTop: Array<{ value: string; count: number; files: number }>;
    radius: RadiusTable;
    zIndex: ReturnType<typeof zIndexTable>;
    fixedByArea: Array<{ area: string; count: number; files: number }>;
    saveBarFiles: string[];
    outlineUi: number;
  };
}

export function buildStaticReport(results: ReadonlyArray<{ def: RuleDef; hits: Hit[] }>, filesScanned: number, generatedAt: string): StaticReport {
  const rules = results.map((r) => summarizeRule(r.def, r.hits));
  const hitsOf = (id: string): Hit[] => results.find((r) => r.def.id === id)?.hits ?? [];
  const arb = hitsOf('arbitrary-value');
  const kinds = new Map<string, Hit[]>();
  for (const h of arb) kinds.set(h.note ?? '?', [...(kinds.get(h.note ?? '?') ?? []), h]);
  const fixed = hitsOf('fixed-layers');
  const areas = new Map<string, { count: number; files: Set<string> }>();
  for (const h of fixed) {
    const a = layerArea(h.file);
    const e = areas.get(a) ?? { count: 0, files: new Set<string>() };
    e.count += 1;
    e.files.add(h.file);
    areas.set(a, e);
  }
  return {
    format: STATIC_FORMAT,
    generatedAt,
    filesScanned,
    rules,
    extras: {
      arbitraryByKind: [...kinds.entries()].map(([kind, list]) => ({ kind, count: list.length, top: valueTable(list, 5).map(({ value, count }) => ({ value, count })) })).sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind)),
      arbitraryTop: valueTable(arb, 15),
      radius: radiusTable(hitsOf('radius-census')),
      zIndex: zIndexTable(hitsOf('z-index')),
      fixedByArea: [...areas.entries()].map(([area, e]) => ({ area, count: e.count, files: e.files.size })).sort((a, b) => b.count - a.count),
      saveBarFiles: [...new Set(hitsOf('save-buttons').filter((h) => h.note === 'uses').map((h) => h.file))].sort(),
      outlineUi: hitsOf('outline-none').filter((h) => h.note === 'ui').length,
    },
  };
}

const cell = (s: string): string => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export function buildStaticMarkdown(report: StaticReport, hitsById: ReadonlyMap<string, readonly Hit[]> = new Map()): string {
  const out: string[] = [];
  out.push('# Статическая опись кода интерфейса (`pnpm exec tsx scripts/ui-shots/audit-static.ts`)', '');
  out.push(`Сформировано: ${report.generatedAt}. Прочитано файлов: ${report.filesScanned} (\`src/**\` без тестов, \`src/test/\`, \`src/assets/\`, \`database.types.ts\`). Правила — эвристики: образцы смотрит человек.`, '');
  out.push('| № | Правило | Вхождений | Файлов | Подавлено |', '| ---: | --- | ---: | ---: | ---: |');
  report.rules.forEach((r, i) => out.push(`| ${i + 1} | \`${r.id}\` — ${cell(r.title)} | ${r.occurrences} | ${r.files} | ${r.suppressed} |`));
  out.push('');

  report.rules.forEach((r, i) => {
    out.push(`## ${i + 1}. \`${r.id}\` — ${r.title}`, '');
    out.push(r.description, '');
    out.push(`Вхождений: **${r.occurrences}**, файлов: **${r.files}**${r.suppressed > 0 ? `, подавлено: ${r.suppressed}` : ''}.`, '');
    extraFor(r, report, out, hitsById.get(r.id) ?? r.hits);
    if (r.topFiles.length > 0) out.push(`Топ-${Math.min(TOP_FILES, r.topFiles.length)} файлов: ${r.topFiles.map((f) => `\`${f.file.replace(/^src\//, '')}\` ${f.count}`).join(', ')}.`, '');
    if (r.samples.length > 0) {
      out.push('Образцы:');
      for (const h of r.samples) out.push(`- \`${h.file}:${h.line}\` — ${cell(h.text)}`);
      out.push('');
    }
    if (r.suppressedFiles.length > 0) {
      out.push('Подавлено (данные, не стилизация):');
      for (const s of r.suppressedFiles) out.push(`- \`${s.file}\` ×${s.count} — ${s.reason}`);
      out.push('');
    }
  });
  return out.join('\n');
}

function extraFor(r: RuleResult, report: StaticReport, out: string[], hits: readonly Hit[]): void {
  const x = report.extras;
  if (r.id === 'arbitrary-value') {
    out.push('Частые значения:', '', '| Значение | Вхождений | Файлов |', '| --- | ---: | ---: |');
    for (const v of x.arbitraryTop) out.push(`| \`${cell(v.value)}\` | ${v.count} | ${v.files} |`);
    out.push('', 'По видам: ' + x.arbitraryByKind.slice(0, 20).map((k) => `\`${k.kind}\` ${k.count}`).join(', ') + '.', '');
  } else if (r.id === 'radius-census') {
    const t = x.radius;
    out.push(`| Каталог | ${t.columns.join(' | ')} | всего | из них боковых |`, `| --- | ${t.columns.map(() => '---:').join(' | ')} | ---: | ---: |`);
    for (const row of t.rows) out.push(`| \`${row.dir}\` | ${t.columns.map((c) => row.counts[c] ?? 0).join(' | ')} | ${row.total} | ${row.sided} |`);
    out.push('');
    out.push(`Файлов админки с \`rounded-xl|2xl|3xl|full|[…]\`: **${t.oddAdmin.length}**.`);
    for (const f of t.oddAdmin.slice(0, 25)) out.push(`- \`${f.file}\` — ${Object.entries(f.counts).map(([k, c]) => `${k} ${c}`).join(', ')}`);
    if (t.oddAdmin.length > 25) out.push(`- … ещё ${t.oddAdmin.length - 25} (полный список — \`_static.json\`)`);
    out.push('');
  } else if (r.id === 'z-index') {
    out.push('| Значение | Вхождений | Файлы (топ-5) |', '| --- | ---: | --- |');
    for (const z of x.zIndex) out.push(`| \`${z.value}\` | ${z.count} | ${z.files.map((f) => `\`${f}\``).join(', ')} |`);
    out.push('');
  } else if (r.id === 'fixed-layers') {
    out.push('| Область | Вхождений | Файлов |', '| --- | ---: | ---: |');
    for (const a of x.fixedByArea) out.push(`| ${a.area} | ${a.count} | ${a.files} |`);
    out.push('');
  } else if (r.id === 'outline-none') {
    out.push(`Из них в \`components/ui/*\`: **${x.outlineUi}** (показаны отдельно: \`note=ui\` в \`_static.json\`).`, '');
    const ui = hits.filter((h) => h.note === 'ui');
    for (const h of ui.slice(0, 5)) out.push(`- (ui) \`${h.file}:${h.line}\` — ${cell(h.text)}`);
    if (ui.length > 0) out.push('');
  } else if (r.id === 'save-buttons') {
    const byNote = (note: string) => [...new Set(hits.filter((h) => h.note === note).map((h) => `${h.file}:${h.line}`))];
    for (const [note, label] of [['label', 'подписи «Сохранить/Создать/Применить/Отправить» в файлах без панели'], ['form', '`<form` в файлах без панели'], ['submit', '`type="submit"` в файлах без панели']] as const) {
      const list = byNote(note);
      out.push(`- ${label}: **${list.length}**${list.length > 0 ? ` — ${list.slice(0, 20).map((s) => `\`${s.replace(/^src\/features\/admin\//, '')}\``).join(', ')}${list.length > 20 ? ', …' : ''}` : ''}`);
    }
    out.push('', `Страницы и компоненты с \`useSaveBar\`/\`SaveBar\` (${x.saveBarFiles.length}): ${x.saveBarFiles.map((f) => `\`${f.replace(/^src\/features\/admin\//, '')}\``).join(', ') || '—'}.`, '');
  } else if (r.id === 'aria-label-nav' || r.id === 'scroll-padding' || r.id === 'old-nav') {
    const all = hits.filter((h) => !h.suppressed);
    if (all.length > 0) {
      out.push('Все вхождения:');
      for (const h of all.slice(0, 60)) out.push(`- \`${h.file}:${h.line}\` — ${cell(h.value ?? h.text)}`);
      if (all.length > 60) out.push(`- … ещё ${all.length - 60} (см. \`_static.json\`)`);
      out.push('');
    }
  }
}
