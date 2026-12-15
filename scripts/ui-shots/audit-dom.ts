// Измерения DOM для аудита `pnpm ui:audit`: одна самодостаточная функция, которая выполняется в браузере (`page.evaluate`) и в jsdom-тесте.
// Внутри нет обращений к модулям и внешним переменным: Playwright передаёт в страницу только текст функции.
// Числа, а не взгляд: прокрутка вбок, мелкие цели, обрезанный текст, перекрытие залипающими панелями, шрифт полей < 16 px, h1, alt, имена.

export interface AuditSample {
  /** Тег, id или первые классы и видимая подпись (≤ 30 знаков). */
  selector: string;
  width: number;
  height: number;
  /** Цель лежит внутри `.storefront-scene` (витрина): её размер исправляется областью нажатия. */
  storefront?: boolean;
  /** Дополнительное число: размер шрифта поля, есть ли полный текст и т. п. */
  detail?: string;
}

export interface CountWithSamples {
  total: number;
  samples: AuditSample[];
}

export interface AuditDomOptions {
  /** Сколько образцов хранить на категорию. */
  maxSamples: number;
}

export interface AuditDomResult {
  scrollWidth: number;
  innerWidth: number;
  innerHeight: number;
  /** Высота документа: нужна, чтобы отличить прокручиваемую страницу от целиком влезающей. */
  scrollHeight: number;
  /** a, button, [role=button], input, select, textarea меньше 44×44 — то же правило, что у `pnpm ui:shots`. */
  smallTargets: CountWithSamples & { storefront: number };
  /** Пункты меню и списков, вкладки, радио (`[role=option|menuitem|tab|radio]`) меньше 44×44 — отдельно, правило `ui:shots` их не считало. */
  smallMenuTargets: CountWithSamples & { storefront: number };
  /** Молча обрезанный текст: `overflow` скрыт, `scrollWidth > clientWidth + 1`, многоточия нет. */
  clipped: CountWithSamples;
  /** Обрезано с многоточием; `withFullText` — у элемента или предка есть `title`/`aria-label`. */
  ellipsis: CountWithSamples & { withFullText: number };
  /** Интерактивные элементы под залипающей/фиксированной панелью: `total` — закрыт центр, `partial` — только угол. */
  covered: CountWithSamples & { partial: number };
  /** Поля ввода с шрифтом < 16 px. */
  smallInputs: CountWithSamples;
  h1Count: number;
  /** `img` без атрибута `alt` (пустой `alt=""` — допустим, это декоративная картинка). */
  imagesNoAlt: CountWithSamples;
  /** Кнопки, ссылки и поля без доступного имени (грубая проверка по DOM). */
  noName: CountWithSamples;
}

/** Выполняется в браузере. Не вызывает ничего, кроме DOM API; не меняет страницу (прокрутка возвращается на место). */
export function measureAuditDom(options: AuditDomOptions): AuditDomResult {
  const max = options.maxSamples;
  const SCENE = '.storefront-scene';

  const visibleRect = (el: Element): DOMRect | null => {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return null;
    const r = el.getBoundingClientRect();
    return r.width <= 1 || r.height <= 1 ? null : r; // sr-only и скрытые «пузырьки» Radix
  };
  const inert = (el: Element): boolean => el.closest('[aria-hidden="true"], [inert]') !== null;
  const describe = (el: Element, r: DOMRect | null, detail?: string): AuditSample => {
    const label = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
    const cls = typeof el.className === 'string' ? el.className.split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c}`).join('') : '';
    const sample: AuditSample = {
      selector: `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : cls}${label ? ` «${label}»` : ''}`,
      width: r ? Math.round(r.width) : 0,
      height: r ? Math.round(r.height) : 0,
    };
    if (el.closest(SCENE)) sample.storefront = true;
    if (detail) sample.detail = detail;
    return sample;
  };
  const bucket = (): CountWithSamples => ({ total: 0, samples: [] });
  const add = (b: CountWithSamples, sample: AuditSample) => {
    b.total += 1;
    if (b.samples.length < max) b.samples.push(sample);
  };

  // 1. мелкие цели ----------------------------------------------------------------------------------------------
  const smallTargets = { ...bucket(), storefront: 0 };
  for (const el of document.querySelectorAll<HTMLElement>('a, button, [role=button], input, select, textarea')) {
    if (el instanceof HTMLInputElement && el.type === 'hidden') continue;
    const r = visibleRect(el);
    if (!r) continue;
    // Переключатель/флажок внутри `label` высотой ≥ 44: целью служит вся подпись, а не трек 32×18 (правило `ui:shots`).
    if (el.matches('[role=switch], [role=checkbox], input[type=checkbox]')) {
      const label = el.closest('label');
      if (label && label.getBoundingClientRect().height >= 44) continue;
    }
    if (r.width < 44 || r.height < 44) {
      const sample = describe(el, r);
      add(smallTargets, sample);
      if (sample.storefront) smallTargets.storefront += 1;
    }
  }
  const smallMenuTargets = { ...bucket(), storefront: 0 };
  for (const el of document.querySelectorAll<HTMLElement>('[role=option], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=tab], [role=radio]')) {
    const r = visibleRect(el);
    if (!r || inert(el)) continue;
    if (r.width < 44 || r.height < 44) {
      const sample = describe(el, r);
      add(smallMenuTargets, sample);
      if (sample.storefront) smallMenuTargets.storefront += 1;
    }
  }

  // 2. обрезанный текст -----------------------------------------------------------------------------------------
  const flagged: HTMLElement[] = [];
  for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
    if (/^(svg|path|img|script|style|canvas|video)$/i.test(el.tagName) || el.closest('svg')) continue;
    if (el.clientWidth <= 1 || el.scrollWidth <= el.clientWidth + 1) continue;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    // Прокручиваемые контейнеры (ленты чипов) — намеренно шире рамки; `visible` ничего не режет.
    if (style.overflowX === 'visible' || style.overflowX === 'auto' || style.overflowX === 'scroll') continue;
    if ((el.textContent ?? '').trim() === '') continue;
    // `line-clamp`: «…», который движок дописывает к центрированной подписи, выступает за рамку на пару пикселей (scrollWidth 74 > 72) —
    // это не обрезка. Снимаем ограничение строк и меряем снова: остаётся переполнение — слово шире рамки, настоящая обрезка.
    const clamp = (style as unknown as { webkitLineClamp?: string }).webkitLineClamp;
    if (clamp && clamp !== 'none') {
      const had = el.style.getPropertyValue('-webkit-line-clamp');
      const priority = el.style.getPropertyPriority('-webkit-line-clamp');
      el.style.setProperty('-webkit-line-clamp', 'none', 'important');
      const stillWider = el.scrollWidth > el.clientWidth + 1;
      if (had) el.style.setProperty('-webkit-line-clamp', had, priority);
      else el.style.removeProperty('-webkit-line-clamp');
      if (!stillWider) continue;
    }
    flagged.push(el);
  }
  // Считаем самый вложенный: родитель, обрезающий из-за ребёнка, — тот же дефект.
  const innermost = flagged.filter((el) => !flagged.some((other) => other !== el && el.contains(other)));
  const clipped = bucket();
  const ellipsis = { ...bucket(), withFullText: 0 };
  for (const el of innermost) {
    const r = el.getBoundingClientRect();
    if (getComputedStyle(el).textOverflow === 'ellipsis') {
      const full = el.closest('[title], [aria-label]') !== null;
      add(ellipsis, describe(el, r, full ? 'есть title/aria-label' : 'полного текста в атрибутах нет'));
      if (full) ellipsis.withFullText += 1;
    } else {
      add(clipped, describe(el, r, `${el.scrollWidth}>${el.clientWidth}`));
    }
  }

  // 3. перекрытие залипающими панелями -----------------------------------------------------------------------------
  const fixedAncestor = (el: Element): Element | null => {
    for (let node: Element | null = el; node; node = node.parentElement) {
      const position = getComputedStyle(node).position;
      if (position === 'fixed' || position === 'sticky') return node;
    }
    return null;
  };
  const interactive = [...document.querySelectorAll<HTMLElement>('a[href], button, [role=button], input:not([type=hidden]), select, textarea, [role=option], [role=menuitem], [role=tab]')];
  const coveredCenter = new Map<Element, AuditSample>();
  const coveredCorner = new Map<Element, AuditSample>();
  const scrollable = document.documentElement.scrollHeight > window.innerHeight + 1;
  const probe = (pass: 'top' | 'end' | 'only') => {
    const half = window.innerHeight / 2;
    for (const el of interactive) {
      if (inert(el) || coveredCenter.has(el)) continue;
      const r = visibleRect(el);
      if (!r) continue;
      let x0 = Math.max(0, r.left);
      let y0 = Math.max(0, r.top);
      let x1 = Math.min(window.innerWidth, r.right);
      let y1 = Math.min(window.innerHeight, r.bottom);
      // Часть элемента, спрятанная своим прокручиваемым или обрезающим предком (содержимое окна с прокруткой), не «закрыта панелью»:
      // под этой точкой лежит затемнение, а не элемент. У `fixed`-элемента предки не обрезают.
      for (let node: Element | null = el; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
        const cs = getComputedStyle(node);
        if (node !== el) {
          const box = node.getBoundingClientRect();
          if (/^(hidden|auto|scroll|clip)$/.test(cs.overflowX)) {
            x0 = Math.max(x0, box.left);
            x1 = Math.min(x1, box.right);
          }
          if (/^(hidden|auto|scroll|clip)$/.test(cs.overflowY)) {
            y0 = Math.max(y0, box.top);
            y1 = Math.min(y1, box.bottom);
          }
        }
        if (cs.position === 'fixed') break;
      }
      if (x1 - x0 < 2 || y1 - y0 < 2) continue;
      const inset = Math.min(3, (x1 - x0) / 2, (y1 - y0) / 2);
      const points: Array<['center' | 'corner', number, number]> = [
        ['center', (x0 + x1) / 2, (y0 + y1) / 2],
        ['corner', x0 + inset, y0 + inset],
        ['corner', x1 - inset, y0 + inset],
        ['corner', x0 + inset, y1 - inset],
        ['corner', x1 - inset, y1 - inset],
      ];
      for (const [kind, x, y] of points) {
        let panel: Element | null = null;
        for (const top of document.elementsFromPoint(x, y)) {
          if (top === el || el.contains(top) || top.contains(el)) break;
          const fixed = fixedAncestor(top);
          if (fixed && !fixed.contains(el)) panel = fixed;
          break;
        }
        if (!panel) continue;
        // Панель внизу мешает только в конце страницы (выше её можно прокрутить), панель вверху — только в начале.
        const pr = panel.getBoundingClientRect();
        const lower = (pr.top + pr.bottom) / 2 >= half;
        if (pass === 'top' && lower) continue;
        if (pass === 'end' && !lower) continue;
        const sample = describe(el, r, `под ${describe(panel, null).selector}`);
        if (kind === 'center') {
          coveredCenter.set(el, sample);
          coveredCorner.delete(el);
        } else if (!coveredCorner.has(el)) coveredCorner.set(el, sample);
      }
    }
  };
  const savedX = window.scrollX;
  const savedY = window.scrollY;
  if (scrollable) {
    window.scrollTo(0, 0);
    probe('top');
    window.scrollTo(0, document.documentElement.scrollHeight);
    probe('end');
    window.scrollTo(savedX, savedY);
  } else probe('only');
  const covered = { ...bucket(), partial: coveredCorner.size };
  for (const sample of coveredCenter.values()) add(covered, sample);

  // 4. шрифт полей ввода --------------------------------------------------------------------------------------------
  const smallInputs = bucket();
  for (const el of document.querySelectorAll<HTMLElement>('input, textarea, select')) {
    if (el instanceof HTMLInputElement && /^(hidden|checkbox|radio|range|color|file|submit|button|image|reset)$/.test(el.type)) continue;
    const r = visibleRect(el);
    if (!r) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 16) add(smallInputs, describe(el, r, `${size} px`));
  }

  // 5. h1, alt, доступные имена ---------------------------------------------------------------------------------------
  const h1Count = [...document.querySelectorAll('h1')].filter((h) => getComputedStyle(h).display !== 'none' && !inert(h)).length;
  const imagesNoAlt = bucket();
  for (const img of document.querySelectorAll('img:not([alt])')) {
    if (inert(img) || img.matches('[role=presentation], [role=none]')) continue;
    add(imagesNoAlt, describe(img, img.getBoundingClientRect()));
  }
  const textOfIds = (ids: string | null): string =>
    (ids ?? '')
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
      .trim();
  const noName = bucket();
  for (const el of document.querySelectorAll<HTMLElement>('a[href], button, [role=button], [role=link], input:not([type=hidden]), select, textarea')) {
    const r = visibleRect(el);
    if (!r || inert(el)) continue;
    const field = el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
    // `labels` есть у всех «подписываемых» элементов: полей и кнопок (переключатель Radix — это `button` с `<label for>`).
    const labelsOf = (el as HTMLInputElement).labels;
    const hasLabels = labelsOf != null && [...labelsOf].some((l) => (l.textContent ?? '').trim() !== '');
    const name =
      (el.getAttribute('aria-label') ?? '').trim() ||
      textOfIds(el.getAttribute('aria-labelledby')) ||
      (hasLabels ? 'label' : '') ||
      (el.getAttribute('title') ?? '').trim() ||
      (field ? (el.getAttribute('placeholder') ?? '').trim() : '') ||
      (el instanceof HTMLInputElement && /^(submit|button|reset)$/.test(el.type) ? el.value.trim() : '') ||
      (field ? '' : (el.textContent ?? '').trim()) ||
      [...el.querySelectorAll('img[alt], svg title')].map((n) => n.getAttribute('alt') ?? n.textContent ?? '').join('').trim();
    if (!name) add(noName, describe(el, r));
  }

  return {
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    scrollHeight: document.documentElement.scrollHeight,
    smallTargets,
    smallMenuTargets,
    clipped,
    ellipsis,
    covered,
    smallInputs,
    h1Count,
    imagesNoAlt,
    noName,
  };
}
