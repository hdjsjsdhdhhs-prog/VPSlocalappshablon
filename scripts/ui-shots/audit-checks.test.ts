import { describe, expect, it } from 'vitest';
import { parseAuditArgs } from './audit-args.ts';
import type { AuditScreen } from './audit-set.ts';
import { classifyAxe, KNOWN_NOISE, kindOf, type AxeRawResults, type AxeRecord } from './audit-checks/axe.ts';
import { classifyObscured, escClosedDialog, focusIndicator, isTrap, overlayRing, relatedIndicator, returnedKind, summarizeStops, toStop, visualOrderViolations, type FocusRaw, type StopLite, type StyleSnap } from './audit-checks/keys-core.ts';
import type { KeysRecord } from './audit-checks/keys.ts';
import { classifyMotion, findGlobalReduceRule, violationsOf, type MotionMeasure, type MotionRecord } from './audit-checks/motion.ts';
import { checkHash, isCheckResumable, planChecks } from './audit-checks/plan.ts';
import { axeFindings, buildChecksMarkdown, emptyChecksFile, keysFindings, mergeCheckRecords, motionFindings, type ChecksFile } from './audit-checks/report.ts';
import { parseChecks } from './audit-checks/types.ts';

const rawRule = (id: string, impact: string | null, tags: string[], nodes = 1) => ({
  id,
  impact,
  help: `help ${id}`,
  tags,
  nodes: Array.from({ length: nodes }, (_, i) => ({ target: [`#n${i}`], html: `<button id="n${i}"></button>`, failureSummary: 'Fix any of the following' })),
});

describe('parseChecks', () => {
  it('разбирает список, all и порядок запуска axe → motion → texts → keys', () => {
    expect(parseChecks('keys,axe')).toEqual(['axe', 'keys']);
    expect(parseChecks('all')).toEqual(['axe', 'motion', 'texts', 'keys']);
    expect(parseChecks('motion,motion')).toEqual(['motion']);
    expect(parseChecks('keys,texts')).toEqual(['texts', 'keys']);
  });
  it('`axe,keys,motion` не включает texts (поведение 0059)', () => {
    expect(parseChecks('axe,keys,motion')).toEqual(['axe', 'motion', 'keys']);
    expect(parseChecks('axe,keys,motion')).not.toContain('texts');
  });
  it('отвергает пустое и неизвестное', () => {
    expect(() => parseChecks('')).toThrow(/укажите модули/);
    expect(() => parseChecks('axe,speed')).toThrow(/неизвестный модуль «speed»/);
  });
  it('--checks читается раннером, а без флага `checks` пуст (поведение 0058)', () => {
    expect(parseAuditArgs([]).checks).toEqual([]);
    expect(parseAuditArgs(['--checks', 'axe,motion', '--group', 'products']).checks).toEqual(['axe', 'motion']);
    expect(() => parseAuditArgs(['--checks', 'zzz'])).toThrow();
  });
});

describe('axe: классификация влияния', () => {
  it('WCAG-правило: critical/serious — дефект, moderate/minor — замечание; без WCAG-тега — best-practice', () => {
    expect(kindOf(['wcag2a'], 'critical')).toBe('defect');
    expect(kindOf(['wcag21aa'], 'serious')).toBe('defect');
    expect(kindOf(['wcag22aa'], 'moderate')).toBe('note');
    expect(kindOf(['wcag2aa'], 'minor')).toBe('note');
    expect(kindOf(['best-practice'], 'critical')).toBe('best-practice');
  });

  it('разбирает нарушения и incomplete отдельно, образцы ≤ 5 и обрезаны', () => {
    const raw: AxeRawResults = {
      violations: [rawRule('region', 'moderate', ['best-practice'], 8), rawRule('button-name', 'critical', ['wcag2a', 'wcag412'], 7)],
      incomplete: [rawRule('color-contrast', 'serious', ['wcag2aa'], 3)],
    };
    raw.violations[1]!.nodes[0]!.html = `<button>${'x'.repeat(300)}</button>`;
    const out = classifyAxe(raw, []);
    expect(out.rules.map((r) => [r.id, r.kind, r.nodes, r.samples.length])).toEqual([
      ['button-name', 'defect', 7, 5],
      ['region', 'best-practice', 8, 5],
    ]);
    expect(out.rules[0]!.samples[0]!.html.length).toBeLessThanOrEqual(120);
    expect(out.incomplete).toEqual([{ id: 'color-contrast', help: 'help color-contrast', nodes: 3, samples: expect.any(Array) }]);
    expect(out.rules.some((r) => r.id === 'color-contrast')).toBe(false);
  });

  it('пустой результат — пустые списки', () => {
    expect(classifyAxe({ violations: [], incomplete: [] }, [])).toEqual({ rules: [], incomplete: [], suppressed: [] });
  });

  it('KNOWN_NOISE подавляет узлы с причиной и числом; неподавленное остаётся', () => {
    const raw: AxeRawResults = { violations: [rawRule('image-alt', 'critical', ['wcag2a'], 3)], incomplete: [] };
    raw.violations[0]!.nodes[0]!.target = ['img.fake'];
    raw.violations[0]!.nodes[1]!.target = ['img.fake'];
    const out = classifyAxe(raw, [{ rule: 'image-alt', target: 'img\\.fake', reason: 'фиктивные картинки харнесса' }]);
    expect(out.suppressed).toEqual([{ rule: 'image-alt', reason: 'фиктивные картинки харнесса', nodes: 2 }]);
    expect(out.rules[0]!.nodes).toBe(1);
    const all = classifyAxe({ violations: [rawRule('image-alt', 'critical', ['wcag2a'], 2)], incomplete: [] }, [{ rule: 'image-alt', reason: 'причина' }]);
    expect(all.rules).toEqual([]);
    expect(all.suppressed[0]!.nodes).toBe(2);
  });

  it('список шума в коде пуст или каждая запись с причиной', () => {
    for (const n of KNOWN_NOISE) expect(n.reason.length).toBeGreaterThan(5);
  });

  describe('исключение «aria-hidden-focus под открытым Select (Radix)» (0062)', () => {
    const rule = (html: string, id = 'aria-hidden-focus') => ({
      id,
      impact: 'serious',
      help: `help ${id}`,
      tags: ['wcag2a'],
      nodes: [{ target: ['header'], html, failureSummary: 'Fix all of the following' }],
    });
    const run = (html: string, id?: string) => classifyAxe({ violations: [rule(html, id)], incomplete: [] });

    it('узел с маркером библиотеки aria-hidden (data-aria-hidden="true") подавлен, причина и число видны', () => {
      const out = run('<header data-testid="admin-header" data-aria-hidden="true" aria-hidden="true">');
      expect(out.rules).toEqual([]);
      expect(out.suppressed).toHaveLength(1);
      expect(out.suppressed[0]).toMatchObject({ rule: 'aria-hidden-focus', nodes: 1 });
      expect(out.suppressed[0]!.reason).toMatch(/Select/);
    });

    it('обычный aria-hidden без маркера — по-прежнему дефект: исключение не стало шире', () => {
      const out = run('<a href="/x" aria-hidden="true">Ссылка</a>');
      expect(out.rules.map((r) => [r.id, r.nodes])).toEqual([['aria-hidden-focus', 1]]);
      expect(out.suppressed).toEqual([]);
    });

    it('маркер на узле другого правила ничего не подавляет: исключение не стало шире по правилам', () => {
      const out = run('<a data-aria-hidden="true" aria-hidden="true" href="/x">x</a>', 'link-name');
      expect(out.rules.map((r) => r.id)).toEqual(['link-name']);
      expect(out.suppressed).toEqual([]);
    });

    it('«data-aria-hidden="false"» и похожие имена атрибутов не считаются маркером', () => {
      expect(run('<div data-aria-hidden="false" aria-hidden="true"><a href="/x">x</a></div>').rules).toHaveLength(1);
      expect(run('<div data-x-aria-hidden="true" aria-hidden="true"><a href="/x">x</a></div>').rules).toHaveLength(1);
    });

    it('в списке ровно одна запись, и она привязана к правилу и к маркеру', () => {
      expect(KNOWN_NOISE.map((n) => [n.rule, n.html !== undefined, n.target])).toEqual([['aria-hidden-focus', true, undefined]]);
    });
  });
});

const snap = (patch: Partial<StyleSnap> = {}): StyleSnap => ({
  outlineStyle: 'none',
  outlineWidth: '0px',
  outlineColor: 'rgb(0, 0, 0)',
  boxShadow: 'none',
  borderColor: 'rgb(0, 0, 0)',
  backgroundColor: 'rgba(0, 0, 0, 0)',
  ...patch,
});

describe('keys: индикатор фокуса по двум наборам стилей', () => {
  it('нет отличий до/после — индикатора нет', () => {
    expect(focusIndicator(snap(), snap())).toEqual({ present: false, how: 'none' });
  });
  it('контур появился', () => {
    expect(focusIndicator(snap(), snap({ outlineStyle: 'auto', outlineWidth: '1px', outlineColor: 'rgb(16, 16, 16)' })).how).toBe('outline');
  });
  it('кольцо Tailwind (box-shadow) появилось', () => {
    expect(focusIndicator(snap(), snap({ boxShadow: 'rgb(59, 130, 246) 0px 0px 0px 3px' }))).toEqual({ present: true, how: 'ring' });
  });
  it('сменился цвет рамки или фон', () => {
    expect(focusIndicator(snap(), snap({ borderColor: 'rgb(255, 0, 0)' })).how).toBe('border');
    expect(focusIndicator(snap(), snap({ backgroundColor: 'rgb(0, 0, 255)' })).how).toBe('background');
  });
  it('контур был и до фокуса (постоянная рамка) — это не индикатор', () => {
    const o = snap({ outlineStyle: 'solid', outlineWidth: '2px' });
    expect(focusIndicator(o, o).present).toBe(false);
  });
  it('прозрачный контур и нулевая ширина — нет', () => {
    expect(focusIndicator(snap(), snap({ outlineStyle: 'solid', outlineWidth: '2px', outlineColor: 'rgba(0, 0, 0, 0)' })).present).toBe(false);
    expect(focusIndicator(snap(), snap({ outlineStyle: 'solid', outlineWidth: '0px' })).present).toBe(false);
  });
  it('без снимка «до»: признаётся контур и ненулевая тень', () => {
    expect(focusIndicator(null, snap({ outlineStyle: 'solid', outlineWidth: '2px' })).present).toBe(true);
    expect(focusIndicator(null, snap()).present).toBe(false);
  });
});

describe('keys: индикатор у предка или потомка', () => {
  const raw = (patch: Partial<FocusRaw> = {}): FocusRaw => ({
    id: 1,
    tag: 'a',
    selector: 'a.card',
    name: 'Карточка',
    role: '',
    tabindex: null,
    rect: { x: 0, y: 0, w: 100, h: 40 },
    docY: 0,
    before: snap(),
    after: snap(),
    covered: [null, null, null, null, null],
    offscreen: false,
    tiny: false,
    inDialog: false,
    textField: false,
    relatedChanges: [],
    ...patch,
  });
  const ring = snap({ boxShadow: 'rgb(59, 130, 246) 0px 0px 0px 3px' });

  it('собственный индикатор у элемента не меняется: `toStop` берёт его', () => {
    expect(toStop(1, raw({ after: ring })).how).toBe('ring');
  });
  it('кольцо нарисовала обёртка или потомок — индикатор есть (how=related)', () => {
    const stopA = toStop(1, raw({ relatedChanges: [{ before: snap(), after: ring, ancestor: true }] }));
    expect(stopA).toMatchObject({ ind: true, how: 'related' });
    expect(toStop(2, raw({ relatedChanges: [{ before: snap(), after: ring, ancestor: false }] })).ind).toBe(true);
  });
  it('у предка фон не считается индикатором, у потомка — считается', () => {
    const bg = snap({ backgroundColor: 'rgb(10, 10, 10)' });
    expect(relatedIndicator([{ before: snap(), after: bg, ancestor: true }])).toBe(false);
    expect(relatedIndicator([{ before: snap(), after: bg, ancestor: false }])).toBe(true);
  });
  it('нет ни у кого — «нет индикатора»; 1×1 индикатора не имеет даже с кольцом родни', () => {
    expect(toStop(1, raw()).ind).toBe(false);
    expect(toStop(1, raw({ tiny: true, relatedChanges: [{ before: snap(), after: ring, ancestor: true }] })).ind).toBe(false);
  });
  it('скрытый 1×1 `input type=file`: кольцо кнопки-соседа (`peer-focus-visible`) — индикатор; без кольца у соседа — нет', () => {
    const file = { tiny: true, selector: 'input.sr-only', name: 'Логотип: выбрать файл', rect: { x: 0, y: 0, w: 1, h: 1 } };
    expect(toStop(1, raw({ ...file, relatedChanges: [{ before: snap(), after: ring, ancestor: false, sibling: true }] }))).toMatchObject({ ind: true, how: 'related', tiny: true });
    expect(toStop(1, raw({ ...file, relatedChanges: [] })).ind).toBe(false);
    // Фон соседа (наведение, выбранное состояние) не считается кольцом.
    const bg = snap({ backgroundColor: 'rgb(10, 10, 10)' });
    expect(toStop(1, raw({ ...file, relatedChanges: [{ before: snap(), after: bg, ancestor: false, sibling: true }] })).ind).toBe(false);
  });
  it('у видимого элемента кольцо соседней кнопки к его фокусу не относится', () => {
    expect(relatedIndicator([{ before: snap(), after: ring, ancestor: false, sibling: true }])).toBe(false);
    expect(relatedIndicator([{ before: snap(), after: ring, ancestor: false, sibling: true }], true)).toBe(true);
    expect(toStop(1, raw({ relatedChanges: [{ before: snap(), after: ring, ancestor: false, sibling: true }] })).ind).toBe(false);
  });

  // Галерея витрины (Q1, 0067): прокручиваемая область в фокусе, кольцо рисует `aria-hidden` оверлей рядом: он был `display: none`,
  // стили кольца у него те же до и после, меняется только показ.
  const hiddenRing = snap({ boxShadow: 'rgb(59, 130, 246) 0px 0px 0px 2px inset', display: 'none' });
  const shownRing = snap({ boxShadow: 'rgb(59, 130, 246) 0px 0px 0px 2px inset', display: 'block' });
  const scroller = { selector: 'div.peer[role=group]', name: 'Фото: Чай', role: 'group', tabindex: 0, rect: { x: 0, y: 0, w: 390, h: 390 } };

  it('Q1, ложное срабатывание уходит: оверлей поверх элемента показал кольцо — индикатор есть (how=related)', () => {
    const stop = toStop(1, raw({ ...scroller, relatedChanges: [{ before: hiddenRing, after: shownRing, ancestor: false, sibling: true, overlay: true }] }));
    expect(stop).toMatchObject({ ind: true, how: 'related', tiny: false });
    expect(overlayRing(hiddenRing, shownRing)).toBe(true);
    // Кольцо было и до фокуса, а при фокусе стало другим (оверлей всегда показан): тоже кольцо.
    expect(overlayRing(snap({ boxShadow: 'rgb(0, 0, 0) 0px 0px 0px 1px inset', display: 'block' }), shownRing)).toBe(true);
  });
  it('Q1, настоящий дефект ловится: нет оверлея, оверлей без кольца, оверлей остался скрытым или это не оверлей — «нет индикатора»', () => {
    // Оверлей убрали из разметки: у области нет ни своего кольца, ни соседа.
    expect(toStop(1, raw({ ...scroller, relatedChanges: [] })).ind).toBe(false);
    // Оверлей есть, но кольца у него нет (затемнение без тени и контура): это не индикатор.
    const dim = snap({ backgroundColor: 'rgba(0, 0, 0, 0.3)', display: 'block' });
    expect(overlayRing(snap({ display: 'none' }), dim)).toBe(false);
    expect(toStop(1, raw({ ...scroller, relatedChanges: [{ before: snap({ display: 'none' }), after: dim, ancestor: false, sibling: true, overlay: true }] })).ind).toBe(false);
    // Кольцо описано, но при фокусе оверлей не показался (`peer-focus-visible` не сработал).
    expect(overlayRing(hiddenRing, hiddenRing)).toBe(false);
    expect(toStop(1, raw({ ...scroller, relatedChanges: [{ before: hiddenRing, after: snap({ ...hiddenRing, boxShadow: 'rgb(0, 0, 0) 0px 0px 0px 1px inset' }), ancestor: false, sibling: true, overlay: true }] })).ind).toBe(false);
    // Сосед с кольцом, но не оверлей (обычная кнопка рядом): у видимого элемента к его фокусу не относится — как и раньше.
    expect(toStop(1, raw({ ...scroller, relatedChanges: [{ before: hiddenRing, after: shownRing, ancestor: false, sibling: true }] })).ind).toBe(false);
  });
});

describe('keys: перекрытие, ловушка, порядок', () => {
  it('classifyObscured: все точки закрыты — целиком, часть — частично, пусто — нет', () => {
    expect(classifyObscured([])).toBe('none');
    expect(classifyObscured([null, null, null, null, null])).toBe('none');
    expect(classifyObscured(['div#bar', null, null, null, null])).toBe('partial');
    expect(classifyObscured(['a', 'b', 'c', 'd', 'e'])).toBe('full');
  });

  it('ловушка — только повтор элемента вне окна; внутри окна круг — норма', () => {
    expect(isTrap('loop', false)).toBe(true);
    expect(isTrap('loop', true)).toBe(false);
    expect(isTrap('wrapped', false)).toBe(false);
    expect(isTrap('limit', false)).toBe(false);
  });

  const stop = (n: number, x: number, y: number, patch: Partial<StopLite> = {}): StopLite => ({ n, s: `a#s${n}`, name: `s${n}`, ind: true, how: 'outline', obscured: 'none', offscreen: false, tiny: false, tabindex: null, inDialog: false, x, y, ...patch });

  it('порядок: сверху вниз и слева направо нарушений не даёт, допуск 8 px по вертикали', () => {
    expect(visualOrderViolations([stop(1, 0, 0), stop(2, 100, 4), stop(3, 0, 60), stop(4, 90, 60)])).toEqual([]);
    expect(visualOrderViolations([stop(1, 0, 100), stop(2, 100, 94)])).toEqual([]);
  });
  it('порядок: переход вверх и влево на той же строке — нарушения, первая пара в тексте', () => {
    const v = visualOrderViolations([stop(1, 0, 0), stop(2, 0, 200), stop(3, 0, 50), stop(4, 200, 50), stop(5, 10, 50)]);
    expect(v.map((x) => [x.from, x.to])).toEqual([[2, 3], [4, 5]]);
    expect(v[0]!.text).toContain('2. a#s2 (0,200) → 3. a#s3 (0,50)');
  });

  it('summarizeStops собирает дефектные остановки', () => {
    const s = summarizeStops([stop(1, 0, 0), stop(2, 0, 10, { ind: false }), stop(3, 0, 20, { obscured: 'partial', by: 'div#bar' }), stop(4, 0, 30, { offscreen: true }), stop(5, 0, 40, { tabindex: 3 })]);
    expect([s.noIndicator.length, s.obscured.length, s.offscreen.length, s.positiveTabindex.length]).toEqual([1, 1, 1, 1]);
  });
});

describe('motion', () => {
  const measure = (entries: MotionMeasure['entries']): MotionMeasure => ({ entries, running: entries.length, elements: 10 });
  const anim = (patch: Partial<MotionMeasure['entries'][number]> = {}) => ({ selector: 'div.a', kind: 'animation' as const, name: 'spin', seconds: 1, infinite: false, spinner: false, ...patch });
  const tr = (patch: Partial<MotionMeasure['entries'][number]> = {}) => ({ selector: 'div.t', kind: 'transition' as const, name: 'transform', seconds: 0.3, infinite: false, spinner: false, ...patch });

  it('считает анимации, бесконечные, переходы; индикатор загрузки — отдельно', () => {
    const pass = classifyMotion(measure([anim(), anim({ infinite: true }), anim({ infinite: true, spinner: true, selector: 'svg.animate-spin' }), tr()]));
    expect(pass.counts).toEqual({ animation: 1, infinite: 1, transition: 1, spinner: 1 });
    expect(violationsOf(pass)).toBe(3);
    expect(pass.samples.find((s) => s.kind === 'spinner')!.selector).toBe('svg.animate-spin');
  });
  it('короткое и цветовое допустимо: ≤ 0,05 с; цвет/фон/тень короче 0,2 с', () => {
    const pass = classifyMotion(measure([anim({ seconds: 0.01 }), tr({ seconds: 0.04 }), tr({ name: 'background-color', seconds: 0.15 }), tr({ name: 'box-shadow', seconds: 0.19 })]));
    expect(violationsOf(pass)).toBe(0);
  });
  it('цветовой переход длиннее 0,2 с и любой «движущий» переход — нарушение', () => {
    expect(violationsOf(classifyMotion(measure([tr({ name: 'background-color', seconds: 0.3 })])))).toBe(1);
    expect(violationsOf(classifyMotion(measure([tr({ name: 'transform', seconds: 0.1 })])))).toBe(1);
  });
  it('пустой набор — нули', () => {
    expect(violationsOf(classifyMotion(measure([])))).toBe(0);
  });
  it('находит глобальное правило reduce только с обнулением длительностей', () => {
    expect(findGlobalReduceRule('@media (prefers-reduced-motion: reduce) { *, ::before { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }').found).toBe(true);
    expect(findGlobalReduceRule('@media (prefers-reduced-motion: reduce) { .x { color: red; } }').found).toBe(false);
    expect(findGlobalReduceRule('.a { animation: spin 1s; }').found).toBe(false);
  });
});

describe('план, хеш и --resume', () => {
  const set: AuditScreen[] = [
    { name: 'admin-dashboard', group: 'shell-hub', tier: 1, themes: ['dark'] },
    { name: 'storefront-home', group: 'storefront', tier: 1, themes: ['dark', 'light'] },
    { name: 'admin-other', group: 'other-admin', tier: 2, themes: ['dark'] },
  ];
  const limits = (name: string) => ({ themed: name.startsWith('storefront') });

  it('axe: только уровень 1, 360 и 1280, обе темы у витрины', () => {
    const cells = planChecks(set, ['axe'], limits);
    expect(cells.map((c) => `${c.aud.name}|${c.width}|${c.recTheme ?? '-'}`).sort()).toEqual(['admin-dashboard|1280|-', 'admin-dashboard|360|-', 'storefront-home|1280|dark', 'storefront-home|1280|light', 'storefront-home|360|dark', 'storefront-home|360|light']);
  });
  it('keys: 390 и 1280; motion — только экраны набора, любого уровня; модули одной ячейки объединяются', () => {
    const cells = planChecks(set, ['axe', 'motion', 'keys'], limits);
    const dash390 = cells.find((c) => c.aud.name === 'admin-dashboard' && c.width === 390)!;
    expect(dash390.modules).toEqual(['motion', 'keys']);
    expect(cells.find((c) => c.aud.name === 'admin-dashboard' && c.width === 360)!.modules).toEqual(['axe']);
    expect(cells.some((c) => c.aud.name === 'admin-other')).toBe(false);
  });
  it('--widths сужает ширины', () => {
    expect(planChecks(set, ['axe', 'keys'], limits, [1280]).every((c) => c.width === 1280)).toBe(true);
  });

  it('хеш зависит от версии модуля, экрана, данных, ширины и темы; resume — только при равном хеше', () => {
    const parts = { fingerprint: 'fp', dataHash: 'dh', width: 390, theme: null };
    const base = checkHash('keys', parts);
    expect(checkHash('keys', parts)).toBe(base);
    expect(checkHash('axe', parts)).not.toBe(base);
    expect(checkHash('keys', { ...parts, fingerprint: 'fp2' })).not.toBe(base);
    expect(checkHash('keys', { ...parts, dataHash: 'x' })).not.toBe(base);
    expect(checkHash('keys', { ...parts, width: 1280 })).not.toBe(base);
    expect(checkHash('keys', { ...parts, theme: 'dark' })).not.toBe(base);
    expect(isCheckResumable({ hash: base }, base)).toBe(true);
    expect(isCheckResumable({ hash: 'old' }, base)).toBe(false);
    expect(isCheckResumable(undefined, base)).toBe(false);
  });

  it('слияние записей: новая заменяет старую по ключу «экран|ширина|тема», порядок стабилен', () => {
    const rec = (screen: string, width: number, hash: string) => ({ screen, group: 'g', width, theme: null, hash });
    const merged = mergeCheckRecords([rec('b', 390, 'old'), rec('a', 390, 'x')], [rec('b', 390, 'new'), rec('c', 390, 'y')]);
    expect(merged.map((r) => `${r.screen}:${r.hash}`)).toEqual(['a:x', 'b:new', 'c:y']);
  });
});

// ---- сводка _checks.md --------------------------------------------------------------------------------------------------

const baseRec = { group: 'shell-hub', hash: 'h', notes: [], measuredAt: '2026-12-11T00:00:00Z' };
const axeRec = (patch: Partial<AxeRecord> = {}): AxeRecord => ({ ...baseRec, screen: 'admin-dashboard', width: 360, theme: null, rules: [], incomplete: [], suppressed: [], ...patch });
const stopOf = (n: number, patch: Partial<StopLite> = {}): StopLite => ({ n, s: `button#b${n}`, name: `Кнопка ${n}`, ind: true, how: 'outline', obscured: 'none', offscreen: false, tiny: false, tabindex: null, inDialog: false, x: 0, y: n * 40, ...patch });
const keysRec = (patch: Partial<KeysRecord> = {}): KeysRecord => ({
  ...baseRec,
  screen: 'admin-dashboard',
  width: 390,
  theme: null,
  walk: { stops: [stopOf(1), stopOf(2)], end: 'wrapped', inDialogOnly: false, trap: false, unreachable: { count: 0, samples: [] }, positiveTabindexOnPage: 0 },
  dialog: null,
  shell: null,
  savebar: null,
  builder: null,
  effects: [],
  ...patch,
});
const motionPass = (counts: Partial<MotionRecord['reduce']['counts']> = {}, running = 0): MotionRecord['reduce'] => ({ counts: { animation: 0, infinite: 0, transition: 0, spinner: 0, ...counts }, samples: [], running, elements: 5 });
const motionRec = (patch: Partial<MotionRecord> = {}): MotionRecord => ({ ...baseRec, screen: 'storefront-home', group: 'storefront', width: 390, theme: 'dark', reduce: motionPass(), noPreference: motionPass({ animation: 2 }, 2), ...patch });

describe('_checks.md', () => {
  const build = (file: ChecksFile) => buildChecksMarkdown({ file, generatedAt: '2026-12-11T00:00:00Z' });

  it('пустой файл: все разделы на месте, нули, без падения', () => {
    const md = build(emptyChecksFile());
    for (const h of ['## axe', '## keys (клавиатурный проход)', '## motion', '## Дефекты по группам', '## Не измерено', '## Правила и пороги', '### Окна']) expect(md).toContain(h);
    expect(md).toContain('Записей нет.');
    expect(md).toContain('Окон в прогоне нет.');
    expect(md).toContain('Кадров, которые не удалось снять: нет.');
    expect(md).toContain('не найден (остановок проверено: 0)');
  });

  it('с дефектами обоих типов: строки таблицы, образцы, группы, подавленное и «не определено»', () => {
    const file = emptyChecksFile();
    file.axe = [
      axeRec({
        rules: [
          { id: 'button-name', impact: 'critical', kind: 'defect', help: 'Buttons must have discernible text', nodes: 2, samples: [{ target: '#x', html: '<button id="x"></button>', summary: 'Fix' }] },
          { id: 'region', impact: 'moderate', kind: 'best-practice', help: 'Landmarks', nodes: 4, samples: [] },
        ],
        incomplete: [{ id: 'color-contrast', help: 'Contrast', nodes: 3, samples: [] }],
        suppressed: [{ rule: 'image-alt', reason: 'фиктивные картинки', nodes: 5 }],
      }),
    ];
    file.keys = [
      keysRec({
        walk: { stops: [stopOf(1), stopOf(2, { ind: false }), stopOf(3, { obscured: 'full', by: 'div.fixed' })], end: 'limit', inDialogOnly: false, trap: false, unreachable: { count: 0, samples: [] }, positiveTabindexOnPage: 0 },
        dialog: { title: 'Удалить товар?', focusInside: true, tabEscapes: 0, shiftTabEscapes: 0, escCloses: true, returned: 'opener', returnedTo: 'button «Удалить»', openerKnown: true, openerText: 'button «Удалить»' },
      }),
    ];
    file.motion = [motionRec({ reduce: motionPass({ infinite: 1, transition: 2 }, 3) })];
    file.failed = [{ module: 'keys', screen: 'admin-x', width: 390, theme: null, reason: 'таймаут' }];
    const md = build(file);
    expect(md).toContain('`button-name` — Buttons must have discernible text | critical | дефект | 1 | 1 | 2');
    expect(md).toContain('`region`');
    expect(md).toContain('best-practice');
    expect(md).toContain('| `color-contrast` — Contrast | 1 | 3 |');
    expect(md).toContain('`image-alt`: 5 узлов — фиктивные картинки');
    expect(md).toMatch(/\| Нет видимого индикатора фокуса \(2\.4\.7\) \| дефект \| 1 \| 1 \| 1 \|/);
    expect(md).toMatch(/\| Сфокусированный элемент перекрыт целиком \(2\.4\.11\) \| дефект \| 1 \| 1 \| 1 \|/);
    expect(md).toContain('| `admin-dashboard` | 390 | Удалить товар? | button «Удалить» | да | 0/0 вышло | закрыл | на открывший элемент |');
    expect(md).toContain('Пример «нет индикатора»: `admin-dashboard` · 390 · остановка 2');
    expect(md).toContain('Пример «перекрыт»: `admin-dashboard` · 390 · остановка 3');
    expect(md).toContain('| `storefront-home (dark)` | 390 | 0 / 1 / 2 / 0 | 3 → 2 |');
    expect(md).toContain('[axe] `admin-dashboard`');
    expect(md).toContain('[keys] `admin-dashboard`');
    expect(md).toContain('[motion] `storefront-home dark`');
    expect(md).toContain('Не снято (1)');
    expect(md).toContain('[keys] `admin-x` 390: таймаут');
    expect(md.endsWith('\n')).toBe(true);
  });

  it('запланированный, но не снятый кадр попадает в «Не измерено»', () => {
    const md = buildChecksMarkdown({ file: emptyChecksFile(), generatedAt: 'x', planned: [{ module: 'axe', screen: 'admin-dashboard', width: 360, theme: null }] });
    expect(md).toContain('Запланированных кадров без записи: 1 (axe:admin-dashboard@360)');
  });
});

describe('замечания по записям', () => {
  it('axeFindings: дефект и замечание по виду', () => {
    const f = axeFindings(axeRec({ rules: [{ id: 'button-name', impact: 'critical', kind: 'defect', help: 'h', nodes: 2, samples: [] }, { id: 'region', impact: 'moderate', kind: 'best-practice', help: 'h', nodes: 1, samples: [] }] }));
    expect(f.map((x) => [x.category, x.severity, x.count])).toEqual([['axe:button-name', 'defect', 2], ['axe:region', 'note', 1]]);
  });
  it('keysFindings: окно, у которого фокус не вернулся, и Esc не закрыл — дефекты; чистая запись — пусто', () => {
    expect(keysFindings(keysRec())).toEqual([]);
    const f = keysFindings(keysRec({ dialog: { title: 'Окно', focusInside: false, tabEscapes: 2, shiftTabEscapes: 1, escCloses: false, returned: 'not-closed', returnedTo: '—', openerKnown: true, openerText: '' } }));
    expect(f.map((x) => x.category)).toEqual(['dialog-focus', 'dialog-escape', 'dialog-esc']);
  });
  it('keysFindings: группа radio без стрелок — дефект; с одной Tab-остановкой и стрелками — нет замечаний', () => {
    const group = (patch: object) => ({ label: 'Тема', tested: true, radios: 3, tabStops: 1, arrowMovesFocus: true, arrowSelects: true, homeEnd: true, spaceSelects: true, enterSelects: true, ...patch });
    const bad = keysFindings(keysRec({ builder: { radioGroups: [group({ arrowMovesFocus: false, arrowSelects: false })], pressedButtons: 0, pressedGroups: 0, structure: '' } }));
    expect(bad.map((x) => x.category)).toEqual(['builder-arrows']);
    expect(keysFindings(keysRec({ builder: { radioGroups: [group({})], pressedButtons: 0, pressedGroups: 0, structure: '' } }))).toEqual([]);
    // Группа, до которой не дошли (скрыта на этой ширине), — не дефект, а «не проверена».
    expect(keysFindings(keysRec({ builder: { radioGroups: [group({ tested: false, arrowMovesFocus: false, arrowSelects: false })], pressedButtons: 0, pressedGroups: 0, structure: '' } }))).toEqual([]);
  });
  it('motionFindings: spinner — замечание, остальное — дефект', () => {
    const f = motionFindings(motionRec({ reduce: motionPass({ animation: 1, spinner: 2 }) }));
    expect(f.map((x) => [x.category, x.severity])).toEqual([['motion-animation', 'defect'], ['motion-spinner', 'note']]);
    expect(motionFindings(motionRec())).toEqual([]);
  });
  // 0067 (Q5): экран «удаление склада» — два окна подряд (подтверждение поверх окна «Склад»); один Esc закрывает только верхнее.
  it('escClosedDialog: подтверждение поверх окна — Esc закрыл верхнее (2 → 1) и это не дефект; одно окно закрылось (1 → 0)', () => {
    expect(escClosedDialog(2, 1)).toBe(true);
    expect(escClosedDialog(1, 0)).toBe(true);
    expect(keysFindings(keysRec({ dialog: { title: 'Склад', focusInside: true, tabEscapes: 0, shiftTabEscapes: 0, escCloses: escClosedDialog(2, 1), returned: 'opener', returnedTo: 'button «Удалить склад»', openerKnown: true, openerText: 'button «Удалить склад»' } }))).toEqual([]);
  });
  it('escClosedDialog: окно не отреагировало на Esc (1 → 1, 2 → 2) — по-прежнему дефект «Esc не закрыл»', () => {
    expect(escClosedDialog(1, 1)).toBe(false);
    expect(escClosedDialog(2, 2)).toBe(false);
    const f = keysFindings(keysRec({ dialog: { title: 'Окно', focusInside: true, tabEscapes: 0, shiftTabEscapes: 0, escCloses: escClosedDialog(2, 2), returned: 'not-closed', returnedTo: '—', openerKnown: true, openerText: '' } }));
    expect(f.map((x) => x.category)).toEqual(['dialog-esc']);
  });
  // 0067 (Q5): после Esc на подтверждении фокус вернулся на «Удалить склад» внутри нижнего окна — это и есть открывший элемент подтверждения.
  it('returnedKind: закрылось верхнее окно, фокус остался в нижнем (осталось 1) — возврат верный, дефекта «фокус не вернулся» нет', () => {
    const landing = { isOpener: false, isBody: false, inRemainingDialog: true };
    expect(returnedKind(landing, 1)).toBe('opener');
    const f = keysFindings(keysRec({ dialog: { title: 'Склад', focusInside: true, tabEscapes: 0, shiftTabEscapes: 0, escCloses: true, returned: returnedKind(landing, 1), returnedTo: 'button «Удалить склад»', openerKnown: true, openerText: 'button «Изменить «Склад в центре»»' } }));
    expect(f).toEqual([]);
  });
  it('returnedKind: настоящий дефект ловится — фокус ушёл на body или вне оставшегося окна, либо окно закрылось и фокус не на открывшем', () => {
    expect(returnedKind({ isOpener: false, isBody: true, inRemainingDialog: false }, 1)).toBe('body');
    expect(returnedKind({ isOpener: false, isBody: false, inRemainingDialog: false }, 1)).toBe('other');
    // Окон не осталось: «внутри оставшегося окна» не засчитывается, нужен именно открывший элемент.
    expect(returnedKind({ isOpener: false, isBody: false, inRemainingDialog: true }, 0)).toBe('other');
    expect(returnedKind({ isOpener: true, isBody: false, inRemainingDialog: false }, 0)).toBe('opener');
    const f = keysFindings(keysRec({ dialog: { title: 'Склад', focusInside: true, tabEscapes: 0, shiftTabEscapes: 0, escCloses: true, returned: returnedKind({ isOpener: false, isBody: true, inRemainingDialog: false }, 1), returnedTo: 'body', openerKnown: true, openerText: 'button «Удалить склад»' } }));
    expect(f.map((x) => x.category)).toEqual(['dialog-return']);
  });
});
