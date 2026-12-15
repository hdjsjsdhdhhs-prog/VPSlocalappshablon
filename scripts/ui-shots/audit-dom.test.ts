// Измерения аудита на мини-разметке в jsdom. Размеры и порядок слоёв в jsdom нулевые — подменяются руками (`place`, `sizes`, `stack`).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { measureAuditDom, type AuditDomResult } from './audit-dom.ts';

const overrides = new Map<Element, Record<string, string>>();
const realComputedStyle = window.getComputedStyle.bind(window);
/** Элементы в порядке «снизу вверх» — так подменяется `elementsFromPoint`. */
let layers: HTMLElement[] = [];

function define(target: object, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, configurable: true });
}

function setViewport(width: number, height: number, documentHeight = height): void {
  define(window, 'innerWidth', width);
  define(window, 'innerHeight', height);
  define(document.documentElement, 'scrollWidth', width);
  define(document.documentElement, 'scrollHeight', documentHeight);
}

function add(html: string, parent: Element = document.body): HTMLElement {
  const tpl = document.createElement('template');
  tpl.innerHTML = html.trim();
  const node = tpl.content.firstElementChild as HTMLElement;
  parent.appendChild(node);
  return node;
}

function place(el: Element, x: number, y: number, w: number, h: number): void {
  define(el, 'getBoundingClientRect', () => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y, toJSON: () => ({}) }));
  layers.push(el as HTMLElement);
}

function style(el: Element, css: Record<string, string>): void {
  overrides.set(el, { ...(overrides.get(el) ?? {}), ...css });
}

function sizes(el: Element, scrollWidth: number, clientWidth: number): void {
  define(el, 'scrollWidth', scrollWidth);
  define(el, 'clientWidth', clientWidth);
}

const run = (): AuditDomResult => measureAuditDom({ maxSamples: 8 });

beforeEach(() => {
  document.body.innerHTML = '';
  overrides.clear();
  layers = [];
  setViewport(360, 740);
  define(window, 'scrollTo', vi.fn());
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
    const real = realComputedStyle(el);
    const patch = overrides.get(el);
    return new Proxy(real, { get: (t, p: string) => (patch && p in patch ? patch[p] : (t as unknown as Record<string, unknown>)[p]) });
  });
  define(document, 'elementsFromPoint', (x: number, y: number) => {
    const hit = [...layers].reverse().filter((el) => {
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
    return [...hit, document.body, document.documentElement];
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('мелкие цели', () => {
  it('меньше 44×44 — в счёт; 44×44, скрытые и переключатель внутри подписи высотой ≥ 44 — нет', () => {
    const small = add('<button aria-label="Удалить">x</button>');
    place(small, 0, 0, 36, 36);
    const ok = add('<button>Сохранить</button>');
    place(ok, 0, 50, 44, 44);
    const hidden = add('<button>скрыта</button>');
    place(hidden, 0, 100, 20, 20);
    style(hidden, { display: 'none' });
    const label = add('<label><input type="checkbox"></label>');
    place(label, 0, 150, 300, 48);
    place(label.querySelector('input')!, 10, 160, 20, 20);
    const r = run();
    expect(r.smallTargets.total).toBe(1);
    expect(r.smallTargets.samples[0]).toMatchObject({ selector: 'button «Удалить»', width: 36, height: 36 });
  });

  it('цель внутри .storefront-scene помечается «витрина» и считается отдельно', () => {
    const scene = add('<div class="storefront-scene"></div>');
    const clear = add('<button>Очистить</button>', scene);
    place(clear, 0, 0, 80, 32);
    const own = add('<button>Своя</button>');
    place(own, 0, 100, 30, 30);
    const r = run();
    expect(r.smallTargets.total).toBe(2);
    expect(r.smallTargets.storefront).toBe(1);
    expect(r.smallTargets.samples.find((s) => s.storefront)?.selector).toContain('Очистить');
  });

  it('пункты меню и вкладки считаются отдельно от целей', () => {
    const option = add('<div role="option">Склад</div>');
    place(option, 0, 0, 200, 32);
    const r = run();
    expect(r.smallMenuTargets.total).toBe(1);
    expect(r.smallTargets.total).toBe(0);
  });
});

describe('обрезанный текст', () => {
  it('overflow скрыт, текст шире рамки, многоточия нет — «обрезано»', () => {
    const el = add('<span>Очень длинное название без пробелов</span>');
    place(el, 0, 0, 40, 20);
    sizes(el, 220, 40);
    style(el, { overflowX: 'hidden', textOverflow: 'clip' });
    const r = run();
    expect(r.clipped.total).toBe(1);
    expect(r.clipped.samples[0]!.detail).toBe('220>40');
    expect(r.ellipsis.total).toBe(0);
  });

  it('с многоточием — отдельная корзина; title у предка считается полным текстом', () => {
    const link = add('<a href="/x" title="Полное название"><span>Длинное название магазина</span></a>');
    const span = link.querySelector('span')!;
    place(span, 0, 0, 40, 20);
    sizes(span, 220, 40);
    style(span, { overflowX: 'hidden', textOverflow: 'ellipsis' });
    const bare = add('<span>Без полного текста</span>');
    place(bare, 0, 40, 40, 20);
    sizes(bare, 220, 40);
    style(bare, { overflowX: 'hidden', textOverflow: 'ellipsis' });
    const r = run();
    expect(r.clipped.total).toBe(0);
    expect(r.ellipsis).toMatchObject({ total: 2, withFullText: 1 });
  });

  it('прокручиваемая лента (auto/scroll) и видимое переполнение — не обрезка; пустой элемент — тоже', () => {
    const rail = add('<div>чип чип чип</div>');
    sizes(rail, 900, 300);
    style(rail, { overflowX: 'auto' });
    const visible = add('<div>текст</div>');
    sizes(visible, 900, 300);
    style(visible, { overflowX: 'visible' });
    const empty = add('<div></div>');
    sizes(empty, 900, 300);
    style(empty, { overflowX: 'hidden' });
    const r = run();
    expect(r.clipped.total + r.ellipsis.total).toBe(0);
  });

  // 0067, Q2: подпись категории — `line-clamp-2`, по центру; «…» выступает за рамку на 2 px (scrollWidth 74 при clientWidth 72).
  /** `scrollWidth` зависит от `-webkit-line-clamp` самого элемента: с ограничением — `withClamp`, при `none` — `withoutClamp`. */
  function clampedCaption(withClamp: number, withoutClamp: number): HTMLElement {
    const el = add('<span>Мёд, варенье и сладости</span>');
    place(el, 0, 0, 72, 30);
    define(el, 'clientWidth', 72);
    Object.defineProperty(el, 'scrollWidth', { configurable: true, get: () => (el.style.getPropertyValue('-webkit-line-clamp') === 'none' ? withoutClamp : withClamp) });
    style(el, { overflowX: 'hidden', textOverflow: 'clip', webkitLineClamp: '2' });
    return el;
  }

  it('Q2, ложное срабатывание уходит: у `line-clamp` выступ многоточия (74 > 72) — не обрезка; ограничение на элементе восстановлено', () => {
    const el = clampedCaption(74, 72);
    el.style.setProperty('-webkit-line-clamp', '2');
    const r = run();
    expect(r.clipped.total).toBe(0);
    expect(r.ellipsis.total).toBe(0);
    expect(el.style.getPropertyValue('-webkit-line-clamp')).toBe('2');
    expect(el.style.getPropertyPriority('-webkit-line-clamp')).toBe('');
  });

  it('Q2, настоящее ловится: слово шире рамки остаётся шире и без ограничения строк — обрезка; без ограничения строк на элементе правило прежнее', () => {
    const word = clampedCaption(100, 100);
    word.textContent = 'Рентгеноэлектрокардиография';
    const r = run();
    expect(r.clipped.total).toBe(1);
    expect(r.clipped.samples[0]!.detail).toBe('100>72');
    expect(word.style.getPropertyValue('-webkit-line-clamp')).toBe('');
    // Нет `line-clamp`: выступ в 2 px считается, как раньше.
    const plain = add('<span>Мёд, варенье и сладости</span>');
    place(plain, 0, 40, 72, 30);
    sizes(plain, 74, 72);
    style(plain, { overflowX: 'hidden', textOverflow: 'clip', webkitLineClamp: 'none' });
    expect(run().clipped.total).toBe(2);
  });

  it('родитель и вложенный элемент оба переполнены — считается один, самый вложенный', () => {
    const outer = add('<div><span>Длинный текст</span></div>');
    const inner = outer.querySelector('span')!;
    sizes(outer, 300, 100);
    sizes(inner, 300, 100);
    style(outer, { overflowX: 'hidden' });
    style(inner, { overflowX: 'hidden' });
    const r = run();
    expect(r.clipped.total).toBe(1);
    expect(r.clipped.samples[0]!.selector).toMatch(/^span/);
  });
});

describe('перекрытие залипающей панелью', () => {
  it('кнопка под нижней fixed-панелью на странице без прокрутки — «перекрыта»; кнопка в самой панели — нет', () => {
    const button = add('<button>Создать</button>');
    place(button, 20, 690, 120, 44);
    const bar = add('<div data-testid="save-bar"><button>Сохранить</button></div>');
    place(bar, 0, 680, 360, 60);
    style(bar, { position: 'fixed' });
    const inBar = bar.querySelector('button')!;
    place(inBar, 250, 690, 100, 44);
    const r = run();
    expect(r.covered.total).toBe(1);
    expect(r.covered.samples[0]).toMatchObject({ selector: 'button «Создать»' });
    expect(r.covered.samples[0]!.detail).toContain('под div');
  });

  it('закрыт только угол — «частично», не «перекрыто»', () => {
    const button = add('<button>Дальше</button>');
    place(button, 20, 640, 120, 50);
    const bar = add('<div></div>');
    place(bar, 0, 685, 360, 55);
    style(bar, { position: 'fixed' });
    const r = run();
    expect(r.covered.total).toBe(0);
    expect(r.covered.partial).toBe(1);
  });

  it('обычный элемент поверх (не fixed/sticky) — не панель', () => {
    const button = add('<button>Дальше</button>');
    place(button, 20, 640, 120, 50);
    const other = add('<div></div>');
    place(other, 0, 600, 360, 140);
    const r = run();
    expect(r.covered.total).toBe(0);
  });

  it('длинная страница: нижняя панель мешает в конце прокрутки (считается), верхняя fixed — в начале; sticky-шапка над контентом — нет', () => {
    setViewport(360, 740, 2400);
    const bottomButton = add('<button>Внизу</button>');
    place(bottomButton, 20, 690, 120, 44);
    const topButton = add('<button>Вверху</button>');
    place(topButton, 20, 10, 120, 44);
    const bottomBar = add('<div></div>');
    place(bottomBar, 0, 680, 360, 60);
    style(bottomBar, { position: 'fixed' });
    const topBar = add('<div></div>');
    place(topBar, 0, 0, 360, 56);
    style(topBar, { position: 'fixed' });
    const r = run();
    expect(r.covered.total).toBe(2);
  });

  it('элемент спрятан своим прокручиваемым предком (содержимое окна с прокруткой): под точкой затемнение, это не «перекрыто»', () => {
    const dialog = add('<div><button>Ниже окна</button></div>');
    place(dialog, 20, 20, 320, 400);
    style(dialog, { overflowY: 'auto', position: 'fixed' });
    const hidden = dialog.querySelector('button')!;
    place(hidden, 40, 500, 200, 44); // ниже нижнего края окна: пока не прокручено
    const overlay = add('<div></div>');
    place(overlay, 0, 0, 360, 740);
    style(overlay, { position: 'fixed' });
    // Затемнение под окном, как в Radix; обрезанная кнопка в точке не попадается (браузер её там не отдаёт).
    layers = [overlay, dialog];
    const r = run();
    expect(r.covered.total).toBe(0);
    expect(r.covered.partial).toBe(0);
  });

  it('открытое окно: содержимое под aria-hidden пропускается', () => {
    const shell = add('<div aria-hidden="true"><button>Фон</button></div>');
    place(shell.querySelector('button')!, 20, 300, 120, 44);
    const overlay = add('<div></div>');
    place(overlay, 0, 0, 360, 740);
    style(overlay, { position: 'fixed' });
    const r = run();
    expect(r.covered.total).toBe(0);
  });

  it('прокрутка возвращается на место', () => {
    setViewport(360, 740, 2400);
    define(window, 'scrollX', 0);
    define(window, 'scrollY', 150);
    const scrollTo = window.scrollTo as unknown as ReturnType<typeof vi.fn>;
    scrollTo.mockClear();
    run();
    expect(scrollTo).toHaveBeenLastCalledWith(0, 150);
  });
});

describe('шрифт полей, h1, alt, имена', () => {
  it('шрифт поля < 16 — в счёт; 16 и флажок — нет', () => {
    const small = add('<input id="q" type="text" aria-label="Поиск">');
    place(small, 0, 0, 200, 40);
    style(small, { fontSize: '14px' });
    const fine = add('<input type="text" aria-label="Имя">');
    place(fine, 0, 50, 200, 40);
    style(fine, { fontSize: '16px' });
    const box = add('<input type="checkbox" aria-label="Флажок">');
    place(box, 0, 100, 20, 20);
    style(box, { fontSize: '12px' });
    const r = run();
    expect(r.smallInputs.total).toBe(1);
    expect(r.smallInputs.samples[0]).toMatchObject({ selector: 'input#q «Поиск»', detail: '14 px' });
  });

  it('считает видимые h1 (скрытые и под aria-hidden — нет)', () => {
    add('<h1>Заголовок</h1>');
    const hidden = add('<h1>Скрытый</h1>');
    style(hidden, { display: 'none' });
    add('<div aria-hidden="true"><h1>Фон</h1></div>');
    expect(run().h1Count).toBe(1);
  });

  it('img без атрибута alt — дефект; alt="" допустим; role=presentation пропускается', () => {
    add('<img src="a.jpg">');
    add('<img src="b.jpg" alt="">');
    add('<img src="c.jpg" role="presentation">');
    expect(run().imagesNoAlt.total).toBe(1);
  });

  it('кнопка и ссылка без имени — дефект; aria-label, текст, title, label у поля, alt вложенной картинки — имя', () => {
    const nameless = add('<button><svg></svg></button>');
    place(nameless, 0, 0, 44, 44);
    const withLabel = add('<button aria-label="Закрыть"><svg></svg></button>');
    place(withLabel, 0, 50, 44, 44);
    const withText = add('<a href="/x">Открыть</a>');
    place(withText, 0, 100, 80, 44);
    const withTitle = add('<button title="Ещё"></button>');
    place(withTitle, 0, 150, 44, 44);
    const withImg = add('<a href="/y"><img src="i.png" alt="Логотип"></a>');
    place(withImg, 0, 200, 80, 44);
    const labelled = add('<div><label for="f1">Телефон</label><input id="f1"></div>');
    place(labelled.querySelector('input')!, 0, 250, 200, 44);
    const bare = add('<input id="f2">');
    place(bare, 0, 300, 200, 44);
    // Переключатель Radix — `button role=switch` с `<label for>`: имя берётся из подписи.
    const sw = add('<div><label for="sw1">Показывать</label><button id="sw1" role="switch"></button></div>');
    place(sw.querySelector('button')!, 0, 350, 32, 18);
    const r = run();
    expect(r.noName.total).toBe(2);
    expect(r.noName.samples.map((s) => s.selector.split(' ')[0])).toEqual(['button', 'input#f2']);
  });
});

describe('результат', () => {
  it('отдаёт размеры окна и документа', () => {
    setViewport(390, 844, 2000);
    const r = run();
    expect(r).toMatchObject({ innerWidth: 390, innerHeight: 844, scrollWidth: 390, scrollHeight: 2000 });
  });
});
