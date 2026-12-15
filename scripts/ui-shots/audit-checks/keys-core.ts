// Модуль `keys`, чистая часть и функции, которые выполняются внутри страницы (`page.evaluate`): индикатор фокуса, перекрытие, порядок Tab.
// Функции для страницы самодостаточны (как `measureAuditDom`): Playwright передаёт в страницу только их текст.
import { shorten } from './types.ts';

/** Версия правил модуля: смена порогов или логики меняет хеш, и `--resume` пересчитывает экраны. */
export const KEYS_RULES_VERSION = 'k5';
/** Сколько раз нажимать Tab за один проход. */
export const MAX_TAB_STOPS = 80;
/** Допуск по вертикали при сравнении «визуального порядка» (px). */
export const ROW_TOLERANCE = 8;

export interface StyleSnap {
  outlineStyle: string;
  outlineWidth: string;
  outlineColor: string;
  boxShadow: string;
  borderColor: string;
  backgroundColor: string;
  /** Только у снимков «родни» (`FOCUS_PROBE_SCRIPT`): оверлей кольца включается через `display: none → block`, стили кольца при этом не меняются. */
  display?: string;
  visibility?: string;
}

export interface FocusRaw {
  id: number;
  tag: string;
  selector: string;
  name: string;
  role: string;
  tabindex: number | null;
  rect: { x: number; y: number; w: number; h: number };
  /** Вертикальная координата для сравнения порядка: у `fixed` — в окне, у остальных — в документе. */
  docY: number;
  before: StyleSnap | null;
  after: StyleSnap;
  /** Центр и четыре угла видимой части: чем закрыт (селектор залипающей/фиксированной панели) или null. */
  covered: Array<string | null>;
  /** Элемент целиком вне окна после прокрутки браузера. */
  offscreen: boolean;
  /** Элемент 1×1 и меньше (sr-only): индикатор у него увидеть нельзя. */
  tiny: boolean;
  inDialog: boolean;
  /** `true`, если активный элемент — поле ввода текста: стрелки и пробел ему не навигация. */
  textField: boolean;
  /**
   * Предки (до 3 уровней), потомки (до 30) и соседи (до 4 с каждой стороны), у которых стили кольца изменились после фокуса.
   * `sibling` — сосед по родителю: у скрытого 1×1 `input type=file` кольцо рисует следующая за ним кнопка (`peer-focus-visible`).
   * `overlay` — сосед-оверлей: `aria-hidden`, вынут из потока (`absolute`/`fixed`) и лежит поверх элемента (не меньше половины его площади):
   * у галереи кольцо рисует такой `span`, а не сама прокручиваемая область (`peer-focus-visible:block`).
   */
  relatedChanges: Array<{ before: StyleSnap; after: StyleSnap; ancestor: boolean; sibling?: boolean; overlay?: boolean }>;
}

// ---- чистая часть --------------------------------------------------------------------------------------------

const isTransparent = (color: string): boolean => /^(transparent|rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0(\.0+)?\s*\))$/i.test(color.trim());

const px = (value: string): number => {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

export interface IndicatorVerdict {
  present: boolean;
  how: 'outline' | 'ring' | 'border' | 'background' | 'none';
}

export type StopIndicator = IndicatorVerdict['how'] | 'related';

/**
 * Закрыл ли Esc окно: число открытых окон стало меньше. Одно окно — «ни одного»; когда поверх окна открыто подтверждение
 * (удаление склада из окна «Склад»), один Esc закрывает только верхнее, нижнее остаётся — это верное поведение, не дефект.
 * Окно, которое не отреагировало на Esc, число не меняет — это и есть дефект.
 */
export function escClosedDialog(before: number, after: number): boolean {
  return after < before;
}

/**
 * Куда вернулся фокус после Esc. Обычно это элемент, открывший окно. Если закрылось только верхнее окно (подтверждение поверх окна
 * «Склад»), то открывший его элемент — кнопка внутри нижнего окна, оно осталось открытым; фокус в нём — верный возврат.
 * Фокус на `body` или вне оставшихся окон по-прежнему «не к открывшему» (дефект).
 */
export function returnedKind(landing: { isOpener: boolean; isBody: boolean; inRemainingDialog: boolean }, remaining: number): 'opener' | 'body' | 'other' {
  if (landing.isOpener) return 'opener';
  if (remaining > 0 && landing.inRemainingDialog) return 'opener';
  return landing.isBody ? 'body' : 'other';
}

/**
 * Рисует ли оверлей кольцо при фокусе: после фокуса он показан (`display` не `none`, `visibility` не `hidden`), у него есть контур
 * или тень, и это новое: оверлей был скрыт (`display: none`) или его контур/тень изменились. Оверлей без кольца (затемнение, рамка
 * без тени и контура) кольцом не считается. Решает только вычисленный стиль, имена классов не читаются.
 */
export function overlayRing(before: StyleSnap, after: StyleSnap): boolean {
  const shown = (s: StyleSnap) => s.display !== 'none' && s.visibility !== 'hidden';
  if (!shown(after)) return false;
  const outlineOn = after.outlineStyle !== 'none' && after.outlineStyle !== 'hidden' && (after.outlineStyle === 'auto' || px(after.outlineWidth) > 0) && !isTransparent(after.outlineColor);
  const shadowOn = after.boxShadow !== '' && after.boxShadow !== 'none';
  if (!outlineOn && !shadowOn) return false;
  return !shown(before) || focusIndicator(before, after).present;
}

/**
 * Индикатор у «родни» элемента: кольцо рисует обёртка (`:has(:focus-visible)`, `focus-within`) или вложенный элемент.
 * У предков фон не считается (иначе любая подсветка секции давала бы «индикатор» всем элементам внутри).
 */
export function relatedIndicator(changes: FocusRaw['relatedChanges'], tiny = false): boolean {
  return changes.some((c) => {
    // Сосед-оверлей, лежащий поверх элемента, — это его кольцо (галерея): считаем по вычисленным стилям соседа при фокусе.
    if (c.overlay && overlayRing(c.before, c.after)) return true;
    // Обычного соседа считаем только у скрытого 1×1 элемента: у видимого кольцо соседней кнопки к его фокусу не относится.
    if (c.sibling && !tiny) return false;
    const v = focusIndicator(c.before, c.after);
    return v.present && !((c.ancestor || c.sibling) && v.how === 'background');
  });
}

/**
 * Виден ли индикатор фокуса: сравнение вычисленных стилей элемента **до** и **после** фокуса.
 * Контур (`outline`, в т. ч. `auto` браузера), изменившаяся тень (кольцо Tailwind — `box-shadow`), рамка или фон — индикатор есть.
 * Нет `before` (элемент появился уже сфокусированным): признаётся только контур и не нулевая тень.
 */
export function focusIndicator(before: StyleSnap | null, after: StyleSnap): IndicatorVerdict {
  const outlineOn = (s: StyleSnap) => s.outlineStyle !== 'none' && s.outlineStyle !== 'hidden' && (s.outlineStyle === 'auto' || px(s.outlineWidth) > 0) && !isTransparent(s.outlineColor);
  const outlineChanged = !before || before.outlineStyle !== after.outlineStyle || before.outlineWidth !== after.outlineWidth || before.outlineColor !== after.outlineColor;
  if (outlineOn(after) && outlineChanged) return { present: true, how: 'outline' };
  const shadowOn = after.boxShadow !== '' && after.boxShadow !== 'none';
  if (shadowOn && (!before || before.boxShadow !== after.boxShadow)) return { present: true, how: 'ring' };
  if (before && before.borderColor !== after.borderColor) return { present: true, how: 'border' };
  if (before && before.backgroundColor !== after.backgroundColor) return { present: true, how: 'background' };
  return { present: false, how: 'none' };
}

export type Obscured = 'none' | 'partial' | 'full';

/** Центр и четыре угла видимой части: все закрыты — «целиком», хоть одна закрыта — «частично». Пустой список (нет видимой части) — `none`. */
export function classifyObscured(points: ReadonlyArray<string | null>): Obscured {
  if (points.length === 0) return 'none';
  const hidden = points.filter((p) => p !== null).length;
  if (hidden === 0) return 'none';
  return hidden === points.length ? 'full' : 'partial';
}

export interface StopLite {
  /** Порядковый номер остановки (с 1). */
  n: number;
  /** Селектор элемента. */
  s: string;
  /** Доступное имя. */
  name: string;
  /** Индикатор фокуса виден. */
  ind: boolean;
  how: StopIndicator;
  obscured: Obscured;
  by?: string;
  offscreen: boolean;
  tiny: boolean;
  tabindex: number | null;
  inDialog: boolean;
  x: number;
  y: number;
}

export function toStop(n: number, raw: FocusRaw): StopLite {
  const verdict = focusIndicator(raw.before, raw.after);
  const changes = raw.relatedChanges ?? [];
  // Элемент 1×1 индикатор показать не может: ни свой, ни у предка (кольцо вокруг невидимого ничего не показывает). Единственный
  // способ — кольцо у соседа-метки (`peer-focus-visible` у кнопки рядом со скрытым `input type=file`).
  const tinyNeighbour = raw.tiny && relatedIndicator(changes.filter((c) => c.sibling), true);
  const related = !raw.tiny && !verdict.present && relatedIndicator(changes);
  const obscured = classifyObscured(raw.covered);
  const by = raw.covered.find((c) => c !== null) ?? undefined;
  return {
    n,
    s: shorten(raw.selector, 80),
    name: shorten(raw.name, 40),
    ind: raw.tiny ? tinyNeighbour : verdict.present || related,
    how: raw.tiny ? (tinyNeighbour ? 'related' : 'none') : verdict.present ? verdict.how : related ? 'related' : 'none',
    obscured,
    ...(by ? { by: shorten(by, 60) } : {}),
    offscreen: raw.offscreen,
    tiny: raw.tiny,
    tabindex: raw.tabindex,
    inDialog: raw.inDialog,
    x: Math.round(raw.rect.x),
    y: Math.round(raw.docY),
  };
}

export interface OrderViolation {
  from: number;
  to: number;
  text: string;
}

/**
 * «Визуальный порядок» — сверху вниз, слева направо с допуском `tolerance` по вертикали. Нарушение — переход, который идёт выше
 * предыдущей остановки (больше чем на допуск) или левее на той же строке. Возвращает все нарушения; в отчёт идёт число и первая пара.
 */
export function visualOrderViolations(stops: ReadonlyArray<Pick<StopLite, 'n' | 's' | 'x' | 'y'>>, tolerance: number = ROW_TOLERANCE): OrderViolation[] {
  const out: OrderViolation[] = [];
  for (let i = 1; i < stops.length; i += 1) {
    const prev = stops[i - 1]!;
    const next = stops[i]!;
    const dy = next.y - prev.y;
    const above = dy < -tolerance;
    const leftOnSameRow = Math.abs(dy) <= tolerance && next.x < prev.x - tolerance;
    if (above || leftOnSameRow) {
      out.push({ from: prev.n, to: next.n, text: `${prev.n}. ${prev.s} (${prev.x},${prev.y}) → ${next.n}. ${next.s} (${next.x},${next.y})` });
    }
  }
  return out;
}

export interface WalkSummary {
  noIndicator: StopLite[];
  obscured: StopLite[];
  offscreen: StopLite[];
  positiveTabindex: StopLite[];
}

/** Разбор остановок: у кого нет индикатора, кто перекрыт панелью, кто вне окна, у кого `tabindex > 0`. */
export function summarizeStops(stops: readonly StopLite[]): WalkSummary {
  return {
    noIndicator: stops.filter((s) => !s.ind),
    obscured: stops.filter((s) => s.obscured !== 'none'),
    offscreen: stops.filter((s) => s.offscreen),
    positiveTabindex: stops.filter((s) => (s.tabindex ?? 0) > 0),
  };
}

export type WalkEnd = 'wrapped' | 'left-document' | 'loop' | 'limit' | 'empty';

export interface WalkResult {
  stops: StopLite[];
  end: WalkEnd;
  /** Все остановки внутри окна (`[role=dialog]`): замкнутый круг — норма, а не ловушка. */
  inDialogOnly: boolean;
  /** Ловушка Tab (2.1.2): круг замкнулся, не обойдя страницу, и не внутри окна. */
  trap: boolean;
  /** Видимые доступные для Tab элементы, до которых проход не дошёл (и до 5 образцов). */
  unreachable: { count: number; samples: string[] };
  /** Все элементы страницы с `tabindex > 0`, а не только достигнутые. */
  positiveTabindexOnPage: number;
}

/** Правило ловушки: круг замкнулся на элементе, который не был первым, вне окна. Лимит 80 без повторов — не ловушка, а «проход обрезан». */
export function isTrap(end: WalkEnd, inDialogOnly: boolean): boolean {
  return end === 'loop' && !inDialogOnly;
}

// ---- функции внутри страницы -----------------------------------------------------------------------------------

/** Скрипт-инициализатор контекста: счётчик id элементов, снимки стилей «до фокуса» и журнал фокуса (для поиска элемента, открывшего окно). */
export const FOCUS_PROBE_SCRIPT = `(() => {
  window.__name = window.__name || ((f) => f);
  if (window.__auditFocus) return;
  const state = { ids: new WeakMap(), next: 1, before: new WeakMap(), log: [], opener: null };
  window.__auditFocus = state;
  // Снимок стилей, по которым видно кольцо фокуса; «родня» — сам элемент, до 3 предков и до 30 потомков (кольцо часто рисует обёртка).
  state.snap = (e) => {
    const c = getComputedStyle(e);
    return { outlineStyle: c.outlineStyle, outlineWidth: c.outlineWidth, outlineColor: c.outlineColor, boxShadow: c.boxShadow, borderColor: c.borderColor, backgroundColor: c.backgroundColor, display: c.display, visibility: c.visibility };
  };
  state.related = (el) => {
    const out = [el];
    let p = el.parentElement;
    for (let i = 0; i < 3 && p && p !== document.body && p !== document.documentElement; i += 1) {
      out.push(p);
      p = p.parentElement;
    }
    const d = el.querySelectorAll('*');
    for (let i = 0; i < Math.min(d.length, 30); i += 1) out.push(d[i]);
    // Соседи: кольцо у скрытого 1×1 input type=file рисует кнопка рядом (peer-focus-visible).
    for (let n = el.previousElementSibling, i = 0; n && i < 4; n = n.previousElementSibling, i += 1) out.push(n);
    for (let n = el.nextElementSibling, i = 0; n && i < 4; n = n.nextElementSibling, i += 1) out.push(n);
    return out;
  };
  state.done = new WeakSet();
  state.remember = (el, skipSelf) => {
    if (state.done.has(el)) return;
    state.done.add(el);
    // Стиль «до фокуса» нельзя снимать у элемента, который сам в фокусе или содержит его: это уже стиль «после».
    const active = document.activeElement;
    for (const e of state.related(el)) {
      if (skipSelf && e === el) continue;
      if (active && active !== document.body && e.contains(active)) continue;
      if (!state.before.has(e)) state.before.set(e, state.snap(e));
    }
  };
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    state.log.push(new WeakRef(t));
    if (state.log.length > 40) state.log.shift();
  }, true);
})();`;

/**
 * Выполняется в браузере: запоминает стили всех кандидатов на фокус, которых ещё нет в снимках («до фокуса»).
 * Элемент, который в фокусе уже в начале прохода (поле окна, `autoFocus`, выбранный пункт открытого списка), ни разу не был виден
 * без фокуса: его снимаем с фокуса, ждём окончания переходов, запоминаем стили «до» и возвращаем фокус (иначе «до» совпало бы с «после»
 * и поле с кольцом числилось бы «без индикатора»).
 */
export async function snapshotFocusables(): Promise<number> {
  const P = (window as unknown as { __auditFocus?: { before: WeakMap<Element, unknown>; remember: (el: Element, skipSelf: boolean) => void } }).__auditFocus;
  if (!P) return 0;
  const frames = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  // Перед проходом фокус только что сняли (`resetFocusToTop`) или перенесли окно: стиль, прочитанный сразу, ещё «с кольцом» —
  // переход к состоянию без фокуса идёт по кадрам. Без этого ожидания у поля с ошибкой «до» совпадало с «после».
  await frames();
  const current = document.activeElement as HTMLElement | null;
  const held = current && current !== document.body && current !== document.documentElement && !P.before.has(current) && typeof current.blur === 'function' ? current : null;
  if (held) {
    held.blur();
    await frames();
  }
  let added = 0;
  for (const el of document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable=""], [contenteditable="true"], [role=button], [role=radio], [role=tab], [role=switch], [role=checkbox]')) {
    P.remember(el, false);
    added += 1;
  }
  if (held && held.isConnected) {
    held.focus({ preventScroll: true });
    await frames();
  }
  return added;
}

/**
 * Выполняется в браузере. Описание активного элемента после нажатия Tab; `null`, если фокус на `body`/документе (ушёл с страницы).
 * После описания снимает «до фокуса» у новых кандидатов (следующий Tab уже увидит их незафокусированными).
 */
export async function readFocusState(): Promise<FocusRaw | null> {
  const P = (
    window as unknown as {
      __auditFocus?: {
        ids: WeakMap<Element, number>;
        next: number;
        before: WeakMap<Element, StyleSnap>;
        snap: (e: Element) => StyleSnap;
        related: (e: Element) => Element[];
        remember: (e: Element, skipSelf: boolean) => void;
      };
    }
  ).__auditFocus;
  if (!P) throw new Error('нет окружения проверки фокуса (init-скрипт не подключён)');
  // Две отрисовки: браузер успел прокрутить сфокусированный элемент в область видимости.
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) {
    return null;
  }
  let id = P.ids.get(el);
  if (id === undefined) {
    id = P.next;
    P.next += 1;
    P.ids.set(el, id);
  }
  const text = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
  const nameOf = (e: Element): string => {
    const labelledBy = e.getAttribute('aria-labelledby');
    if (labelledBy) {
      const t = text(
        labelledBy
          .split(/\s+/)
          .map((i) => document.getElementById(i)?.textContent ?? '')
          .join(' '),
      );
      if (t) return t;
    }
    const aria = text(e.getAttribute('aria-label'));
    if (aria) return aria;
    const labels = (e as HTMLInputElement).labels;
    if (labels && labels.length > 0) {
      const t = text([...labels].map((l) => l.textContent).join(' '));
      if (t) return t;
    }
    const own = text(e.textContent);
    if (own) return own;
    const alt = text(e.querySelector('img[alt]')?.getAttribute('alt'));
    if (alt) return alt;
    return text(e.getAttribute('title')) || text(e.getAttribute('placeholder')) || text((e as HTMLInputElement).value);
  };
  const describe = (e: Element): string => {
    const cls = typeof e.className === 'string' ? e.className.split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c}`).join('') : '';
    return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : cls}${e.getAttribute('role') ? `[role=${e.getAttribute('role')}]` : ''}`;
  };
  const cs = getComputedStyle(el);
  const after: StyleSnap = {
    outlineStyle: cs.outlineStyle,
    outlineWidth: cs.outlineWidth,
    outlineColor: cs.outlineColor,
    boxShadow: cs.boxShadow,
    borderColor: cs.borderColor,
    backgroundColor: cs.backgroundColor,
  };
  const rect = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const l = Math.max(rect.left, 0);
  const r = Math.min(rect.right, vw);
  const t = Math.max(rect.top, 0);
  const b = Math.min(rect.bottom, vh);
  const visible = r > l && b > t;
  // Точки «у углов» — с отступом 20 % (не меньше 1 px): у скруглённых элементов `elementsFromPoint` в самом углу попадает мимо элемента.
  const ix = Math.max(1, (r - l) * 0.2);
  const iy = Math.max(1, (b - t) * 0.2);
  const points: Array<[number, number]> = visible
    ? [
        [(l + r) / 2, (t + b) / 2],
        [l + ix, t + iy],
        [r - ix, t + iy],
        [l + ix, b - iy],
        [r - ix, b - iy],
      ]
    : [];
  const holderOf = (a: Element): Element | null => {
    for (let n: Element | null = a; n && n !== document.documentElement; n = n.parentElement) {
      const pos = getComputedStyle(n).position;
      if ((pos === 'fixed' || pos === 'sticky') && !n.contains(el)) return n;
    }
    return null;
  };
  const covered = points.map(([x, y]) => {
    for (const a of document.elementsFromPoint(x, y)) {
      if (a === el || el.contains(a) || a.contains(el)) return null;
      const holder = holderOf(a);
      if (holder) return describe(holder);
    }
    return null;
  });
  const ti = el.getAttribute('tabindex');
  const tabindex = ti === null || ti.trim() === '' || Number.isNaN(Number(ti)) ? null : Number(ti);
  const isFixed = (() => {
    for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) if (getComputedStyle(n).position === 'fixed') return true;
    return false;
  })();
  const textField = (el instanceof HTMLInputElement && !/^(checkbox|radio|button|submit|reset|file|range|color|image)$/i.test(el.type)) || el instanceof HTMLTextAreaElement || (el as HTMLElement).isContentEditable;
  // Кольцо часто рисует обёртка (`:has(:focus-visible)`, `focus-within`) или вложенный элемент: сравниваем «родню» до/после фокуса.
  const relatedChanges: FocusRaw['relatedChanges'] = [];
  for (const rel of P.related(el)) {
    if (rel === el) continue;
    const was = P.before.get(rel);
    if (!was) continue;
    const now = P.snap(rel);
    if (JSON.stringify(was) !== JSON.stringify(now)) {
      const ancestor = rel.contains(el);
      const sibling = !ancestor && rel.parentElement === el.parentElement;
      // Сосед-оверлей: декоративный (`aria-hidden`), вынут из потока и закрывает не меньше половины площади элемента.
      let overlay = false;
      if (sibling && rel.getAttribute('aria-hidden') === 'true' && /^(absolute|fixed)$/.test(getComputedStyle(rel).position)) {
        const o = rel.getBoundingClientRect();
        const w = Math.min(o.right, rect.right) - Math.max(o.left, rect.left);
        const h = Math.min(o.bottom, rect.bottom) - Math.max(o.top, rect.top);
        overlay = rect.width * rect.height > 0 && w > 0 && h > 0 && w * h >= 0.5 * rect.width * rect.height;
      }
      relatedChanges.push({ before: was, after: now, ancestor, ...(sibling ? { sibling: true } : {}), ...(overlay ? { overlay: true } : {}) });
    }
  }
  const raw: FocusRaw = {
    id,
    tag: el.tagName.toLowerCase(),
    selector: `${describe(el)}`,
    name: nameOf(el),
    role: el.getAttribute('role') ?? '',
    tabindex,
    rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
    docY: isFixed ? rect.y : rect.y + window.scrollY,
    before: P.before.get(el) ?? null,
    after,
    covered,
    offscreen: !visible && rect.width > 1 && rect.height > 1,
    tiny: rect.width <= 1 || rect.height <= 1,
    inDialog: el.closest('[role=dialog], [role=alertdialog]') !== null,
    textField,
    relatedChanges,
  };
  // Кандидаты, которых ещё не видели, запоминаются сразу: следующий Tab найдёт их «до фокуса».
  for (const cand of document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [role=button], [role=radio], [role=tab], [role=switch], [role=checkbox]')) {
    P.remember(cand, cand === el);
  }
  return raw;
}

/** Выполняется в браузере: поставить «точку отсчёта» Tab в начало документа (как при свежей загрузке) и прокрутить наверх. */
export function resetFocusToTop(): void {
  const active = document.activeElement as HTMLElement | null;
  active?.blur?.();
  window.scrollTo(0, 0);
  const marker = document.createElement('span');
  marker.tabIndex = -1;
  document.body.insertBefore(marker, document.body.firstChild);
  marker.focus();
  marker.remove();
}

/**
 * Выполняется в браузере: сколько видимых, доступных Tab элементов страницы осталось не посещёнными; сколько элементов с `tabindex > 0`.
 * `visitedIds` — идентификаторы, выданные `readFocusState`.
 */
export function pageTabInventory(visitedIds: number[]): { unreachable: number; samples: string[]; positiveTabindex: number } {
  const P = (window as unknown as { __auditFocus?: { ids: WeakMap<Element, number> } }).__auditFocus;
  const visited = new Set(visitedIds);
  const samples: string[] = [];
  let unreachable = 0;
  let positive = 0;
  for (const el of document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable=""], [contenteditable="true"]')) {
    const ti = el.getAttribute('tabindex');
    if (ti !== null && Number(ti) > 0) positive += 1;
    if (ti !== null && Number(ti) < 0) continue;
    if ((el as HTMLButtonElement).disabled || el.closest('[inert], [aria-hidden="true"]')) continue;
    if (el instanceof HTMLInputElement && el.type === 'hidden') continue;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) continue;
    const id = P?.ids.get(el);
    if (id !== undefined && visited.has(id)) continue;
    unreachable += 1;
    if (samples.length < 5) {
      const label = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
      samples.push(`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${label ? ` «${label}»` : ''}`);
    }
  }
  return { unreachable, samples, positiveTabindex: positive };
}
