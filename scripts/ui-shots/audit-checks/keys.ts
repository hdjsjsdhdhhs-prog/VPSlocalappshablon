// Модуль `keys`: клавиатурный проход настоящими нажатиями `page.keyboard` (не `.focus()`, кроме подготовки точки старта):
// общий обход Tab, окна, оболочка админки, панель сохранения, группы вариантов конструктора, Enter на витрине.
import type { Page } from '@playwright/test';
import {
  MAX_TAB_STOPS,
  escClosedDialog,
  isTrap,
  pageTabInventory,
  readFocusState,
  resetFocusToTop,
  returnedKind,
  snapshotFocusables,
  toStop,
  type StopLite,
  type WalkEnd,
  type WalkResult,
} from './keys-core.ts';
import type { CheckRecordBase } from './types.ts';

export const DIALOG_SELECTOR = '[role=dialog], [role=alertdialog]';

// ---- результаты сценариев ------------------------------------------------------------------------------------------

export interface DialogResult {
  title: string;
  /** После открытия фокус внутри окна. */
  focusInside: boolean;
  /** Сколько из 20 нажатий Tab вывели фокус за окно. */
  tabEscapes: number;
  /** То же для Shift+Tab. */
  shiftTabEscapes: number;
  /** Esc закрыл окно. */
  escCloses: boolean;
  /** Куда вернулся фокус после закрытия. */
  returned: 'opener' | 'other' | 'body' | 'not-closed';
  returnedTo: string;
  /** Найден ли элемент, открывший окно (по журналу фокуса); без него «вернулся на открывшего» проверить нельзя. */
  openerKnown: boolean;
  /** Описание этого элемента (тег, id, начало подписи) — чтобы читатель отчёта мог проверить, что «открывший» определён верно. */
  openerText: string;
}

export interface ShellResult {
  /** Первая остановка Tab — «Перейти к содержимому». */
  skipLinkFirst: boolean;
  skipLinkName: string;
  /** Enter по ссылке перевёл фокус в основное содержимое. */
  skipMovesToMain: boolean;
  /** Сколько элементов навигации с `aria-current="page"` в боковой панели / нижней панели. */
  ariaCurrent: number;
  /** 1280: боковая панель свернулась с клавиатуры. */
  sidebarToggle: { reached: boolean; collapsedByEnter: boolean; widthBefore: number; widthAfter: number } | null;
  /** 390: лист «Ещё». */
  more: {
    reached: boolean;
    enterOpens: boolean;
    spaceOpens: boolean;
    focusInside: boolean;
    escCloses: boolean;
    focusBackOnTrigger: boolean;
  } | null;
}

export interface SaveBarResult {
  /** Сколько нажатий Tab от начала страницы до «Сохранить» / «Отменить» (−1 — не достигнуто за 80). */
  tabsToSave: number;
  tabsToReset: number;
  /** Страница не была прокручена в момент, когда фокус дошёл до кнопки. */
  reachedWithoutScroll: boolean;
  /** Ctrl+S: сколько запросов PATCH ушло и что показала панель. */
  hotkey: { patches: number; statusAfter: string; initiated: boolean };
  /** Состояние ошибки: кнопка «К ошибке» (есть с 640) переводит фокус к ошибке или к полю. */
  gotoError: { present: boolean; focusedAfter: string; ok: boolean } | null;
}

export interface RadioGroupResult {
  label: string;
  /** Группа видна и до неё удалось поставить фокус; иначе стрелки не проверялись (скрыта на этой ширине), а не «не работают». */
  tested: boolean;
  radios: number;
  tabStops: number;
  /** Стрелка двигает фокус внутри группы. */
  arrowMovesFocus: boolean;
  /** Стрелка сразу выбирает (автоматическая активация). */
  arrowSelects: boolean;
  homeEnd: boolean;
  spaceSelects: boolean;
  enterSelects: boolean;
}

export interface BuilderResult {
  radioGroups: RadioGroupResult[];
  /** Кнопки с `aria-pressed` вне групп `radiogroup`: сколько кнопок и групп-соседей. */
  pressedButtons: number;
  pressedGroups: number;
  /** Словесное описание «как устроено» для `_checks.md`. */
  structure: string;
}

export interface EffectResult {
  target: string;
  found: boolean;
  /** Enter изменил что-то видимое: адрес, число окон, `aria-pressed`, текст страницы. */
  effect: boolean;
  detail: string;
}

export interface KeysRecord extends CheckRecordBase {
  walk: WalkResult | null;
  dialog: DialogResult | null;
  shell: ShellResult | null;
  savebar: SaveBarResult | null;
  builder: BuilderResult | null;
  effects: EffectResult[];
}

// ---- функции внутри страницы ---------------------------------------------------------------------------------------

interface DialogProbe {
  count: number;
  title: string;
  activeInside: boolean;
  openerKnown: boolean;
  openerText: string;
}

/** Выполняется в браузере: видимые окна, находится ли в них фокус, кто открыл окно (по журналу фокуса). */
export function dialogProbe(selector: string): DialogProbe {
  const P = (window as unknown as { __auditFocus?: { log: Array<WeakRef<Element>>; opener: Element | null } }).__auditFocus;
  const visible = [...document.querySelectorAll(selector)].filter((d) => {
    const r = d.getBoundingClientRect();
    const s = getComputedStyle(d);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none';
  });
  const active = document.activeElement;
  const activeInside = visible.some((d) => active !== null && d.contains(active));
  let title = '';
  const first = visible[0];
  if (first) {
    const labelled = first.getAttribute('aria-labelledby');
    title = (labelled ? (document.getElementById(labelled)?.textContent ?? '') : (first.getAttribute('aria-label') ?? first.querySelector('h1, h2, h3, [data-slot=dialog-title]')?.textContent ?? '')).replace(/\s+/g, ' ').trim();
  }
  let openerKnown = false;
  if (P && P.opener === null && visible.length > 0) {
    for (let i = P.log.length - 1; i >= 0; i -= 1) {
      const el = P.log[i]!.deref();
      if (!el || !el.isConnected || el === document.body) continue;
      if (visible.some((d) => d.contains(el))) continue;
      P.opener = el;
      break;
    }
  }
  let openerText = '';
  if (P?.opener?.isConnected) {
    openerKnown = true;
    const o = P.opener;
    const label = (o.getAttribute('aria-label') ?? o.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);
    openerText = `${o.tagName.toLowerCase()}${o.id ? `#${o.id}` : ''}${label ? ` «${label}»` : ''}`;
  }
  return { count: visible.length, title, activeInside, openerKnown, openerText };
}

/** Выполняется в браузере: куда попал фокус; открывший окно элемент берётся из `__auditFocus.opener`. */
export function focusLanding(selector: string): { isOpener: boolean; isBody: boolean; inRemainingDialog: boolean; text: string } {
  const P = (window as unknown as { __auditFocus?: { opener: Element | null } }).__auditFocus;
  const el = document.activeElement;
  const isBody = !el || el === document.body || el === document.documentElement;
  const label = el ? (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 30) : '';
  const text = isBody ? 'body' : `${el!.tagName.toLowerCase()}${el!.id ? `#${el!.id}` : ''}${label ? ` «${label}»` : ''}`;
  const inRemainingDialog = !isBody && [...document.querySelectorAll(selector)].some((d) => {
    const r = d.getBoundingClientRect();
    const s = getComputedStyle(d);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && d.contains(el);
  });
  return { isOpener: !!P?.opener && P.opener === el, isBody, inRemainingDialog, text };
}

/** Выполняется в браузере: активный элемент соответствует селектору и/или шаблону имени. */
export function activeMatches(arg: { selector: string | null; name: string | null }): boolean {
  const el = document.activeElement;
  if (!el || el === document.body) return false;
  if (arg.selector && !el.matches(arg.selector)) return false;
  if (arg.name) {
    const label = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!new RegExp(arg.name).test(label)) return false;
  }
  return true;
}

/** Выполняется в браузере: описание активного элемента и признаки места (основное содержимое, навигация). */
export function activeInfo(): { text: string; inMain: boolean; isMain: boolean; scrollY: number; selector: string } {
  const el = document.activeElement;
  const label = el ? (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  const tag = el ? el.tagName.toLowerCase() : 'none';
  return {
    text: `${tag}${el?.id ? `#${el.id}` : ''}${label ? ` «${label}»` : ''}`,
    inMain: !!el && el.closest('main') !== null,
    isMain: !!el && el.tagName === 'MAIN',
    scrollY: window.scrollY,
    selector: el ? `${tag}${el.id ? `#${el.id}` : ''}${el.getAttribute('data-testid') ? `[data-testid=${el.getAttribute('data-testid')}]` : ''}` : '',
  };
}

interface RadioGroupProbe {
  label: string;
  visible: boolean;
  radios: number;
  tabStops: number;
  focusIndex: number;
  checkedIndex: number;
}

/** Выполняется в браузере: группы переключателей и кнопки `aria-pressed`. `focusFirstStop` ставит фокус на единственную Tab-остановку группы `index`. */
export function inspectChoices(arg: { index: number | null }): { groups: RadioGroupProbe[]; pressed: number; pressedGroups: number } {
  const isChecked = (e: Element) => e.getAttribute('aria-checked') === 'true' || (e as HTMLInputElement).checked === true;
  const groups = [...document.querySelectorAll('[role=radiogroup]')].map((g) => {
    const radios = [...g.querySelectorAll('[role=radio], input[type=radio]')];
    const box = g.getBoundingClientRect();
    return {
      label: (g.getAttribute('aria-label') ?? g.getAttribute('aria-labelledby') ?? '').slice(0, 60),
      visible: box.width > 1 && box.height > 1 && getComputedStyle(g).visibility !== 'hidden' && !g.closest('[inert], [hidden]'),
      radios: radios.length,
      tabStops: radios.filter((r) => (r as HTMLElement).tabIndex === 0).length,
      focusIndex: radios.indexOf(document.activeElement as Element),
      checkedIndex: radios.findIndex(isChecked),
    };
  });
  if (arg.index !== null) {
    const g = document.querySelectorAll('[role=radiogroup]')[arg.index];
    const radios = g ? [...g.querySelectorAll('[role=radio], input[type=radio]')] : [];
    const stop = (radios.find((r) => (r as HTMLElement).tabIndex === 0) ?? radios[0]) as HTMLElement | undefined;
    stop?.focus();
  }
  const pressed = [...document.querySelectorAll('button[aria-pressed]')].filter((b) => !b.closest('[role=radiogroup]'));
  const parents = new Set(pressed.map((b) => b.parentElement));
  return { groups, pressed: pressed.length, pressedGroups: parents.size };
}

/** Выполняется в браузере: индекс и выбор в группе `index` после нажатия клавиши. */
export function groupState(index: number): { focusIndex: number; checkedIndex: number } {
  const g = document.querySelectorAll('[role=radiogroup]')[index];
  const radios = g ? [...g.querySelectorAll('[role=radio], input[type=radio]')] : [];
  return {
    focusIndex: radios.indexOf(document.activeElement as Element),
    checkedIndex: radios.findIndex((e) => e.getAttribute('aria-checked') === 'true' || (e as HTMLInputElement).checked === true),
  };
}

/** Выполняется в браузере: вес страницы «до/после» Enter (адрес, окна, aria-pressed активного, длина текста). */
export function effectProbe(selector: string): { url: string; dialogs: number; pressed: string; textLength: number; found: boolean } {
  const el = document.activeElement;
  void selector;
  const dialogs = [...document.querySelectorAll('[role=dialog], [role=alertdialog]')].filter((d) => {
    const r = d.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  }).length;
  return { url: location.href, dialogs, pressed: el?.getAttribute('aria-pressed') ?? '', textLength: document.body.innerText.length, found: !!el };
}

/** Выполняется в браузере: поставить фокус на первый элемент по селектору и/или имени; вернуть описание или null. */
export function focusTarget(arg: { selector: string; name: string | null }): string | null {
  const re = arg.name ? new RegExp(arg.name) : null;
  for (const el of document.querySelectorAll<HTMLElement>(arg.selector)) {
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    const label = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (re && !re.test(label)) continue;
    el.focus();
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} «${label.slice(0, 30)}»`;
  }
  return null;
}

/** Выполняется в браузере: ширина боковой панели и признак «aria-current=page» в навигации. */
export function shellProbe(): { sidebarWidth: number; ariaCurrentSidebar: number; ariaCurrentBottom: number } {
  const sidebar = document.querySelector('[data-testid="admin-sidebar"]');
  const bottom = document.querySelector('[data-testid="admin-bottom-nav"]');
  return {
    sidebarWidth: sidebar ? Math.round(sidebar.getBoundingClientRect().width) : 0,
    ariaCurrentSidebar: sidebar ? sidebar.querySelectorAll('[aria-current="page"]').length : 0,
    ariaCurrentBottom: bottom ? bottom.querySelectorAll('[aria-current="page"]').length : 0,
  };
}

/** Выполняется в браузере: текст статуса панели сохранения. */
export function saveBarStatus(): string {
  return (document.querySelector('[data-testid="save-bar-status"]')?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

// ---- сценарии -----------------------------------------------------------------------------------------------------

const tick = (page: Page, ms = 60) => page.waitForTimeout(ms);

/** Общий проход Tab: до 80 нажатий или до возврата к началу. */
export async function walkTab(page: Page, fromTop: boolean, onStop?: (stop: StopLite) => Promise<void>): Promise<WalkResult> {
  if (fromTop) await page.evaluate(resetFocusToTop);
  await page.evaluate(snapshotFocusables);
  const stops: StopLite[] = [];
  const ids = new Set<number>();
  let first: number | null = null;
  let end: WalkEnd = 'limit';
  for (let i = 1; i <= MAX_TAB_STOPS; i += 1) {
    await page.keyboard.press('Tab');
    const raw = await page.evaluate(readFocusState);
    if (!raw) {
      end = stops.length === 0 ? 'empty' : 'left-document';
      break;
    }
    if (first === null) first = raw.id;
    else if (raw.id === first) {
      end = 'wrapped';
      break;
    }
    if (ids.has(raw.id)) {
      end = 'loop';
      break;
    }
    ids.add(raw.id);
    const stop = toStop(stops.length + 1, raw);
    stops.push(stop);
    // Фокус сейчас на этом элементе: единственный момент, когда можно снять кадр с индикатором (или его отсутствием).
    if (onStop) await onStop(stop);
  }
  const inventory = await page.evaluate(pageTabInventory, [...ids]);
  const inDialogOnly = stops.length > 0 && stops.every((s) => s.inDialog);
  return {
    stops,
    end,
    inDialogOnly,
    trap: isTrap(end, inDialogOnly),
    unreachable: { count: inventory.unreachable, samples: inventory.samples },
    positiveTabindexOnPage: inventory.positiveTabindex,
  };
}

/** Окно: фокус внутри, Tab/Shift+Tab ×20, Esc, куда вернулся фокус. `null` — на странице нет видимого окна. */
export async function checkDialog(page: Page): Promise<DialogResult | null> {
  const probe = await page.evaluate(dialogProbe, DIALOG_SELECTOR);
  if (probe.count === 0) return null;
  const inside = async () => (await page.evaluate(dialogProbe, DIALOG_SELECTOR)).activeInside;
  let tabEscapes = 0;
  let shiftTabEscapes = 0;
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press('Tab');
    if (!(await inside())) tabEscapes += 1;
  }
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press('Shift+Tab');
    if (!(await inside())) shiftTabEscapes += 1;
  }
  await page.keyboard.press('Escape');
  // Окно закрывается с анимацией выхода: ждём до 1,5 с, а не фиксированные 450 мс (иначе медленный кадр даёт «Esc не закрыл»).
  let after = await page.evaluate(dialogProbe, DIALOG_SELECTOR);
  for (let waited = 0; !escClosedDialog(probe.count, after.count) && waited < 1500; waited += 100) {
    await tick(page, 100);
    after = await page.evaluate(dialogProbe, DIALOG_SELECTOR);
  }
  await tick(page, 150);
  const landing = await page.evaluate(focusLanding, DIALOG_SELECTOR);
  const closed = escClosedDialog(probe.count, after.count);
  return {
    title: probe.title,
    focusInside: probe.activeInside,
    tabEscapes,
    shiftTabEscapes,
    escCloses: closed,
    returned: !closed ? 'not-closed' : returnedKind(landing, after.count),
    returnedTo: landing.text,
    openerKnown: probe.openerKnown,
    openerText: probe.openerText,
  };
}

async function tabUntil(page: Page, match: { selector: string | null; name: string | null }, max = MAX_TAB_STOPS): Promise<number> {
  for (let i = 1; i <= max; i += 1) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(activeMatches, match)) return i;
  }
  return -1;
}

/** Оболочка админки: пропуск к содержимому, `aria-current`, сворачивание боковой панели (≥ 1024) или лист «Ещё» (< 1024). */
export async function checkShell(page: Page, width: number): Promise<ShellResult> {
  await page.evaluate(resetFocusToTop);
  await page.keyboard.press('Tab');
  const first = await page.evaluate(activeInfo);
  const skipLinkFirst = /Перейти к содержимому/.test(first.text);
  await page.keyboard.press('Enter');
  await tick(page);
  const afterSkip = await page.evaluate(activeInfo);
  const probe = await page.evaluate(shellProbe);
  const result: ShellResult = {
    skipLinkFirst,
    skipLinkName: first.text,
    skipMovesToMain: afterSkip.isMain || afterSkip.inMain,
    ariaCurrent: width >= 1024 ? probe.ariaCurrentSidebar : probe.ariaCurrentBottom,
    sidebarToggle: null,
    more: null,
  };
  if (width >= 1024) {
    await page.evaluate(resetFocusToTop);
    const steps = await tabUntil(page, { selector: '[data-testid="sidebar-toggle"]', name: null });
    if (steps < 0) result.sidebarToggle = { reached: false, collapsedByEnter: false, widthBefore: probe.sidebarWidth, widthAfter: probe.sidebarWidth };
    else {
      await page.keyboard.press('Enter');
      await tick(page, 500);
      const after = await page.evaluate(shellProbe);
      result.sidebarToggle = { reached: true, collapsedByEnter: after.sidebarWidth < probe.sidebarWidth - 20, widthBefore: probe.sidebarWidth, widthAfter: after.sidebarWidth };
    }
  } else {
    const moreMatch = { selector: '[data-testid="admin-bottom-nav"] button', name: '^Ещё' };
    await page.evaluate(resetFocusToTop);
    const steps = await tabUntil(page, moreMatch);
    if (steps < 0) {
      result.more = { reached: false, enterOpens: false, spaceOpens: false, focusInside: false, escCloses: false, focusBackOnTrigger: false };
    } else {
      await page.keyboard.press('Enter');
      await tick(page, 500);
      const opened = await page.evaluate(dialogProbe, DIALOG_SELECTOR);
      await page.keyboard.press('Escape');
      await tick(page, 500);
      const closed = await page.evaluate(dialogProbe, DIALOG_SELECTOR);
      const back = await page.evaluate(activeMatches, moreMatch);
      // Тот же путь через Space.
      await page.keyboard.press('Space');
      await tick(page, 500);
      const reopened = await page.evaluate(dialogProbe, DIALOG_SELECTOR);
      result.more = {
        reached: true,
        enterOpens: opened.count > 0,
        spaceOpens: reopened.count > 0,
        focusInside: opened.activeInside,
        escCloses: opened.count > 0 && closed.count === 0,
        focusBackOnTrigger: back,
      };
    }
  }
  return result;
}

/** Панель сохранения: достижимость кнопок, Ctrl+S, «К ошибке». */
export async function checkSaveBar(page: Page, patchCount: () => number): Promise<SaveBarResult> {
  await page.evaluate(resetFocusToTop);
  const save = await (async () => {
    const steps = await tabUntil(page, { selector: '[data-testid="save-bar-save"]', name: null });
    const info = steps > 0 ? await page.evaluate(activeInfo) : null;
    return { steps, scrollY: info?.scrollY ?? -1 };
  })();
  await page.evaluate(resetFocusToTop);
  const reset = await tabUntil(page, { selector: '[data-testid="save-bar-reset"]', name: null });
  const gotoPresent = (await page.locator('[data-testid="save-bar-goto-error"]').count()) > 0 && (await page.locator('[data-testid="save-bar-goto-error"]').first().isVisible());
  let gotoError: SaveBarResult['gotoError'] = null;
  if (gotoPresent) {
    await page.evaluate(resetFocusToTop);
    const steps = await tabUntil(page, { selector: '[data-testid="save-bar-goto-error"]', name: null });
    if (steps > 0) {
      await page.keyboard.press('Enter');
      await tick(page, 200);
      const landed = await page.evaluate(activeInfo);
      const ok = /save-bar-error/.test(landed.selector) || /^(input|select|textarea)/.test(landed.selector) || (await page.evaluate(() => document.activeElement?.getAttribute('aria-invalid') === 'true'));
      gotoError = { present: true, focusedAfter: landed.text, ok };
    } else gotoError = { present: true, focusedAfter: 'кнопка не достигнута Tab', ok: false };
  } else if ((await page.locator('[data-testid="save-bar-error"]').count()) > 0) gotoError = { present: false, focusedAfter: '', ok: true };
  // Ctrl+S с фокусом на странице (не в поле).
  await page.evaluate(resetFocusToTop);
  const before = patchCount();
  await page.keyboard.press('Control+s');
  await tick(page, 700);
  const statusAfter = await page.evaluate(saveBarStatus);
  const patches = patchCount() - before;
  const initiated = patches > 0 || /Сохраняем|Сохранено/.test(statusAfter);
  return {
    tabsToSave: save.steps,
    tabsToReset: reset,
    reachedWithoutScroll: save.steps > 0 && save.scrollY === 0,
    hotkey: { patches, statusAfter, initiated },
    gotoError,
  };
}

/** Конструктор: как устроены группы вариантов и работают ли стрелки/Space/Enter. */
export async function checkBuilder(page: Page): Promise<BuilderResult> {
  const inventory = await page.evaluate(inspectChoices, { index: null });
  const groups: RadioGroupResult[] = [];
  for (let index = 0; index < Math.min(inventory.groups.length, 8); index += 1) {
    const g = inventory.groups[index]!;
    const out: RadioGroupResult = { label: g.label, tested: false, radios: g.radios, tabStops: g.tabStops, arrowMovesFocus: false, arrowSelects: false, homeEnd: false, spaceSelects: false, enterSelects: false };
    groups.push(out);
    if (g.radios < 2 || !g.visible) continue;
    await page.evaluate(inspectChoices, { index });
    const s0 = await page.evaluate(groupState, index);
    if (s0.focusIndex < 0) continue;
    out.tested = true;
    await page.keyboard.press('ArrowRight');
    await tick(page, 40);
    const s1 = await page.evaluate(groupState, index);
    out.arrowMovesFocus = s1.focusIndex !== s0.focusIndex && s1.focusIndex >= 0;
    out.arrowSelects = s1.checkedIndex !== s0.checkedIndex;
    await page.keyboard.press('Home');
    await tick(page, 40);
    const sHome = await page.evaluate(groupState, index);
    await page.keyboard.press('End');
    await tick(page, 40);
    const sEnd = await page.evaluate(groupState, index);
    out.homeEnd = sHome.focusIndex === 0 && sEnd.focusIndex === g.radios - 1;
    // Space на соседе слева от последнего, Enter — ещё на один выше: выбор виден по aria-checked.
    await page.keyboard.press('ArrowLeft');
    await tick(page, 40);
    const target = await page.evaluate(groupState, index);
    await page.keyboard.press('Space');
    await tick(page, 80);
    out.spaceSelects = (await page.evaluate(groupState, index)).checkedIndex === target.focusIndex;
    await page.keyboard.press('ArrowLeft');
    await tick(page, 40);
    const target2 = await page.evaluate(groupState, index);
    await page.keyboard.press('Enter');
    await tick(page, 80);
    out.enterSelects = (await page.evaluate(groupState, index)).checkedIndex === target2.focusIndex;
  }
  const radioText = groups.map((g) => (!g.tested ? `«${g.label || 'без имени'}» — ${g.radios} шт., не проверена (скрыта на этой ширине или < 2 вариантов)` : `«${g.label || 'без имени'}» — ${g.radios} шт., Tab-остановок ${g.tabStops}, стрелки ${g.arrowMovesFocus ? (g.arrowSelects ? 'двигают и выбирают' : 'двигают фокус') : 'не работают'}, Home/End ${g.homeEnd ? 'да' : 'нет'}, Space ${g.spaceSelects ? 'выбирает' : 'нет'}, Enter ${g.enterSelects ? 'выбирает' : 'нет'}`));
  const structure = `${groups.length} групп \`role=radiogroup\`${radioText.length ? `: ${radioText.join('; ')}` : ''}; кнопок \`aria-pressed\` вне групп: ${inventory.pressed} (соседних групп: ${inventory.pressedGroups}).`;
  return { radioGroups: groups, pressedButtons: inventory.pressed, pressedGroups: inventory.pressedGroups, structure };
}

/** Enter на элементе: плитка категории, «В корзину» и т. п. */
export async function checkEnter(page: Page, targets: ReadonlyArray<{ label: string; selector: string; name: string | null }>): Promise<EffectResult[]> {
  const out: EffectResult[] = [];
  for (const t of targets) {
    await page.evaluate(resetFocusToTop);
    const found = await page.evaluate(focusTarget, { selector: t.selector, name: t.name });
    if (!found) {
      out.push({ target: t.label, found: false, effect: false, detail: 'элемент не найден на экране' });
      continue;
    }
    const before = await page.evaluate(effectProbe, t.selector);
    await page.keyboard.press('Enter');
    await tick(page, 500);
    const after = await page.evaluate(effectProbe, t.selector);
    const changes: string[] = [];
    if (after.url !== before.url) changes.push('адрес');
    if (after.dialogs !== before.dialogs) changes.push(`окон ${before.dialogs}→${after.dialogs}`);
    if (after.pressed !== before.pressed) changes.push(`aria-pressed ${before.pressed || '—'}→${after.pressed || '—'}`);
    if (Math.abs(after.textLength - before.textLength) > 0) changes.push(`текст ${before.textLength}→${after.textLength}`);
    out.push({ target: `${t.label}: ${found}`, found: true, effect: changes.length > 0, detail: changes.length > 0 ? changes.join(', ') : 'ничего не изменилось' });
    // Если открылось окно — закрываем, чтобы не мешать следующей цели.
    if (after.dialogs > before.dialogs) {
      await page.keyboard.press('Escape');
      await tick(page, 300);
    }
  }
  return out;
}
