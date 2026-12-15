// Модуль `texts`, браузерная часть: обход DOM и сбор строк интерфейса. Нормализация, правила и отчёт — в `texts-core.ts`.
import type { Page } from '@playwright/test';
import type { RawButton, RawText, TextsMeasure } from './texts-core.ts';

/**
 * Выполняется в браузере (самодостаточная функция, без внешних ссылок): видимые текстовые узлы, визуально скрытый текст для
 * чтения с экрана, `aria-label`, `title`, `placeholder`, `alt`, `value` кнопок, `option`, а также список кнопок для `dup-label`.
 * В `iframe` не заходит: `TreeWalker` работает в пределах одного документа.
 */
export function measureTexts(): TextsMeasure {
  const items: RawText[] = [];
  const buttons: RawButton[] = [];
  // Сырая строка режется до нормализации в Node: абзацы не должны раздувать передачу.
  const cap = (s: string): string => (s.length > 2000 ? s.slice(0, 2000) : s);
  const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
  const HOST = 'button,a,label,th,td,option,h1,h2,h3,h4,h5,h6,legend,summary,li,p,dt,dd,figcaption,[role=button],[role=tab],[role=menuitem],[role=link],[role=option]';

  const hostTag = (el: Element | null): string => {
    if (!el) return 'div';
    const host = el.closest(HOST) ?? el;
    const role = host.getAttribute('role');
    if (role === 'button' || role === 'tab' || role === 'menuitem') return 'button';
    if (role === 'link') return 'a';
    if (role === 'option') return 'option';
    return host.tagName.toLowerCase();
  };

  const hiddenCache = new Map<Element, boolean>();
  const visuallyHidden = (el: Element | null): boolean => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const cached = hiddenCache.get(e);
      if (cached !== undefined) {
        if (cached) return true;
        continue;
      }
      let hidden = e.classList.contains('sr-only');
      if (!hidden) {
        const cs = getComputedStyle(e);
        const clipped = cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.clipPath === 'inset(50%)';
        const rect = e.getBoundingClientRect();
        const tiny = cs.position === 'absolute' && cs.overflow === 'hidden' && rect.width <= 1 && rect.height <= 1;
        hidden = clipped || tiny;
      }
      hiddenCache.set(e, hidden);
      if (hidden) return true;
    }
    return false;
  };

  const shown = (el: Element): boolean => {
    const anyEl = el as Element & { checkVisibility?: (o?: { checkVisibilityCSS?: boolean }) => boolean };
    if (typeof anyEl.checkVisibility === 'function') return anyEl.checkVisibility({ checkVisibilityCSS: true });
    return el.getClientRects().length > 0;
  };

  // 1. Текстовые узлы.
  // Соседние текстовые узлы одного родителя склеиваются: React отдаёт «Показано {n} из {m}» тремя узлами, а читатель видит одну строку.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let lastNode: Node | null = null;
  let lastItem: RawText | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue ?? '';
    if (text.trim() === '') {
      // Пробел между соседними узлами остаётся в склеенной строке.
      if (lastNode && lastItem && lastNode.nextSibling === node) {
        lastItem.t += text;
        lastNode = node;
      }
      continue;
    }
    const parent = node.parentElement;
    if (!parent || skipTags.has(parent.tagName) || parent.closest('script,style,noscript,template,option')) continue;
    const cs = getComputedStyle(parent);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) continue;
    if (lastNode && lastItem && lastNode.nextSibling === node) {
      lastItem.t = cap(lastItem.t + text);
    } else {
      lastItem = { k: visuallyHidden(parent) ? 'sr' : 'text', t: cap(text), tag: hostTag(parent) };
      items.push(lastItem);
    }
    lastNode = node;
  }

  // 2. Атрибуты и значения.
  const attrs: Array<[string, RawText['k']]> = [
    ['aria-label', 'aria-label'],
    ['title', 'title'],
    ['placeholder', 'placeholder'],
  ];
  for (const [attr, kind] of attrs) {
    for (const el of document.querySelectorAll(`[${attr}]`)) {
      if (skipTags.has(el.tagName) || !shown(el)) continue;
      const value = el.getAttribute(attr) ?? '';
      if (value.trim() !== '') items.push({ k: kind, t: cap(value), tag: hostTag(el) });
    }
  }
  for (const el of document.querySelectorAll('img[alt],area[alt]')) {
    const value = el.getAttribute('alt') ?? '';
    if (value.trim() !== '' && shown(el)) items.push({ k: 'alt', t: cap(value), tag: 'img' });
  }
  for (const el of document.querySelectorAll('input[type=button],input[type=submit],input[type=reset]')) {
    const value = (el as HTMLInputElement).value ?? '';
    if (value.trim() !== '' && shown(el)) items.push({ k: 'value', t: cap(value), tag: 'button' });
  }
  for (const el of document.querySelectorAll('select')) {
    if (!shown(el)) continue;
    for (const opt of el.querySelectorAll('option')) {
      const label = opt.label || opt.textContent || '';
      if (label.trim() !== '') items.push({ k: 'option', t: cap(label), tag: 'option' });
    }
  }
  if (document.title.trim() !== '') items.push({ k: 'title', t: cap(document.title), tag: 'title' });

  // 3. Кнопки (для `dup-label` и `too-long-label`).
  for (const el of document.querySelectorAll('button,[role=button],input[type=button],input[type=submit]')) {
    if (!shown(el)) continue;
    const text = el instanceof HTMLInputElement ? el.value : (el.textContent ?? '');
    buttons.push({ text: cap(text), label: el.getAttribute('aria-label') ?? '' });
  }
  return { items, buttons };
}

export async function runTexts(page: Page): Promise<TextsMeasure> {
  return page.evaluate(measureTexts);
}
