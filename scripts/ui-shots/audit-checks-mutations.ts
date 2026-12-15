// pnpm exec tsx scripts/ui-shots/audit-checks-mutations.ts — проверка «модули axe/keys/motion/texts ловят дефект» в настоящем Chromium (0059, 0060).
// Страница-образец отдаётся по поддельному адресу (page.route), чтобы сработал init-скрипт журнала фокуса; продукт не трогается.
// Для каждой мутации печатаются числа «чистая страница → испорченная». Код выхода 1 — какая-то мутация не поймана.
import type { Browser, Page } from '@playwright/test';
import { log, run } from '../lib/cli.ts';
import { classifyAxe, runAxe } from './audit-checks/axe.ts';
import { checkDialog, walkTab } from './audit-checks/keys.ts';
import { FOCUS_PROBE_SCRIPT, summarizeStops } from './audit-checks/keys-core.ts';
import { runMotion, violationsOf } from './audit-checks/motion.ts';
import { runTexts } from './audit-checks/texts.ts';
import { buildTextsRecord, classifyText, TEXT_TOO_LONG } from './audit-checks/texts-core.ts';
import { launchBrowser } from './harness-core.ts';

const ORIGIN = 'http://mutation.test/';

const head = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Образец</title><meta name="viewport" content="width=device-width, initial-scale=1"><style>
  body{margin:0;font:16px sans-serif} main{padding:8px} button{min-width:44px;min-height:44px}
  @keyframes spin{to{transform:rotate(360deg)}}
</style></head><body>`;

const CLEAN = `${head}<main><h1>Образец</h1><button id="b1">Сохранить</button><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Логотип"></main></body></html>`;

/** Кнопки в самом низу длинной страницы: браузер прокрутит сфокусированную к нижнему краю окна. */
const TALL = `${head}<main><h1>Образец</h1><div style="height:1400px"></div><button id="low">Внизу</button></main></body></html>`;

/** Окно с ловушкой Tab (как у Radix) и кнопка вне окна. `window.__removeTrap()` ломает ловушку. */
const DIALOG = `${head}<main><h1>Образец</h1><button id="outside">Вне окна</button></main>
<div role="dialog" aria-modal="true" aria-label="Окно" style="position:fixed;left:20px;right:20px;top:80px;padding:12px;background:white;border:1px solid black">
  <button id="d1">Первая</button><button id="d2">Вторая</button></div>
<script>
  const dlg = document.querySelector('[role=dialog]');
  const trap = (e) => {
    if (e.key !== 'Tab') return;
    const items = [...dlg.querySelectorAll('button')];
    const i = items.indexOf(document.activeElement);
    e.preventDefault();
    items[(i + (e.shiftKey ? items.length - 1 : 1)) % items.length].focus();
  };
  document.addEventListener('keydown', trap, true);
  window.__removeTrap = () => document.removeEventListener('keydown', trap, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dlg.remove(); });
  document.getElementById('d1').focus();
</script></body></html>`;

/**
 * Скрытое поле выбора файла (1×1, как `input.peer.sr-only` у `ImagePicker`) и кнопка рядом: пока в фокусе поле, кольцо рисует кнопка
 * (`peer-focus-visible`). Правило `#peer` — это кольцо; мутация убирает его.
 */
const FILE_PICKER = `${head}<main><h1>Образец</h1><button id="before">До</button><div>
  <input id="f" type="file" class="sr-only" aria-label="Логотип: выбрать файл"><button id="pick" class="pick">Загрузить</button></div>
<style>.sr-only{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;padding:0}
.pick{outline:none}</style>
<style id="own">.pick:focus-visible{box-shadow:0 0 0 3px #36f}</style>
<style id="peer">input.sr-only:focus-visible + .pick{box-shadow:0 0 0 3px #36f}</style></main></body></html>`;

/**
 * Окно, в котором поле уже в фокусе при открытии (как поле «Название магазина»): в начале прохода у него нет вида «без фокуса».
 * У поля всегда есть тень (как `shadow-xs` у `Input`), кольцо при фокусе — правило `#ring`; мутация убирает его.
 */
const FIELD_IN_DIALOG = `${head}<main><h1>Образец</h1><button id="outside">Вне окна</button></main>
<div role="dialog" aria-modal="true" aria-label="Окно" style="position:fixed;left:20px;right:20px;top:80px;padding:12px;background:white;border:1px solid black">
  <input id="d1" aria-label="Название" style="box-shadow:0 1px 2px rgba(0,0,0,.05);outline:none;transition:box-shadow 80ms"><button id="d2">Создать</button></div>
<style id="ring">#d1:focus-visible{box-shadow:0 0 0 3px #36f !important}</style>
<script>
  const dlg = document.querySelector('[role=dialog]');
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const items = [...dlg.querySelectorAll('input, button')];
    const i = items.indexOf(document.activeElement);
    e.preventDefault();
    items[(i + (e.shiftKey ? items.length - 1 : 1)) % items.length].focus();
  }, true);
  document.getElementById('d1').focus();
</script></body></html>`;

/**
 * Прокручиваемая область в фокусе без своего кольца (как галерея витрины) и `aria-hidden` оверлей поверх неё: он скрыт
 * (`display: none`) и показывается правилом `#overlay` при фокусе области. Мутация убирает оверлей.
 */
const GALLERY = `${head}<main><h1>Образец</h1><div style="position:relative;width:300px">
  <div id="scroller" tabindex="0" role="group" aria-label="Фото" style="display:flex;overflow-x:auto;outline:none"><div style="width:300px;height:120px;flex:none">1</div><div style="width:300px;height:120px;flex:none">2</div></div>
  <span id="overlay" aria-hidden="true" style="position:absolute;inset:0;pointer-events:none;display:none;box-shadow:inset 0 0 0 3px #36f"></span></div>
<style id="rule">#scroller:focus-visible + #overlay{display:block !important}</style></main></body></html>`;

async function open(browser: Browser, html: string, reduce: boolean): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ viewport: { width: 390, height: 600 }, reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await context.addInitScript(FOCUS_PROBE_SCRIPT);
  await context.route(`${ORIGIN}**`, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
  const page = await context.newPage();
  await page.goto(ORIGIN);
  return { page, close: () => context.close() };
}

interface Mutation {
  name: string;
  /** Мерит число «нарушений» для страницы; apply — порча страницы. */
  clean: string;
  reduce?: boolean;
  apply: string;
  measure: (page: Page) => Promise<number>;
  describe: string;
}

const axeDefects = async (page: Page): Promise<number> => {
  const c = classifyAxe(await runAxe(page));
  return c.rules.filter((r) => r.kind === 'defect').reduce((n, r) => n + r.nodes, 0);
};

const MUTATIONS: Mutation[] = [
  {
    name: 'а) `<button></button>` без имени и `<img>` без alt → axe',
    clean: CLEAN,
    apply: `document.querySelector('main').insertAdjacentHTML('beforeend','<button id="nameless"></button><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">')`,
    measure: axeDefects,
    describe: 'узлов-дефектов axe (critical/serious)',
  },
  {
    name: 'б) `button:focus { outline: none }` без замены → keys: нет индикатора',
    clean: CLEAN,
    apply: `document.head.insertAdjacentHTML('beforeend','<style>button:focus,button:focus-visible{outline:none}</style>')`,
    measure: async (page) => summarizeStops((await walkTab(page, true)).stops).noIndicator.length,
    describe: 'остановок без индикатора',
  },
  {
    name: 'в) `position:fixed` панель поверх сфокусированной кнопки внизу → keys: фокус перекрыт',
    clean: TALL,
    apply: `document.body.insertAdjacentHTML('beforeend','<div id="bar" style="position:fixed;left:0;right:0;bottom:0;height:300px;background:silver"></div>')`,
    measure: async (page) => summarizeStops((await walkTab(page, true)).stops).obscured.length,
    describe: 'остановок под панелью',
  },
  {
    name: 'г) окно без ловушки Tab (кнопка вне окна достижима) → keys: фокус вышел из окна',
    clean: DIALOG,
    apply: `window.__removeTrap()`,
    measure: async (page) => {
      const r = await checkDialog(page);
      return r ? r.tabEscapes + r.shiftTabEscapes : -1;
    },
    describe: 'нажатий из 40, вывевших фокус за окно',
  },
  {
    name: 'д) `*{animation:spin 1s infinite}` при reduce → motion',
    clean: CLEAN,
    reduce: true,
    apply: `document.head.insertAdjacentHTML('beforeend','<style>*{animation:spin 1s infinite}</style>')`,
    measure: async (page) => violationsOf((await runMotion(page)).reduce),
    describe: 'нарушений при reduce',
  },
  {
    name: 'е) у скрытого `input type=file` убрано кольцо кнопки-соседа (`peer-focus-visible`) → keys: нет индикатора',
    clean: FILE_PICKER,
    apply: `document.getElementById('peer').remove()`,
    measure: async (page) => summarizeStops((await walkTab(page, true)).stops).noIndicator.length,
    describe: 'остановок без индикатора',
  },
  {
    name: 'ж) поле в окне, уже стоявшее в фокусе при открытии, потеряло кольцо фокуса → keys: нет индикатора',
    clean: FIELD_IN_DIALOG,
    apply: `document.getElementById('ring').remove()`,
    measure: async (page) => summarizeStops((await walkTab(page, false)).stops).noIndicator.length,
    describe: 'остановок без индикатора (поле — вторая остановка круга: «до» снимается с него без фокуса)',
  },
  {
    name: 'з) у галереи убран оверлей, который рисует кольцо при фокусе прокручиваемой области (`peer-focus-visible`) → keys: нет индикатора',
    clean: GALLERY,
    apply: `document.getElementById('overlay').remove()`,
    measure: async (page) => summarizeStops((await walkTab(page, true)).stops).noIndicator.length,
    describe: 'остановок без индикатора',
  },
];

// ---- модуль `texts` (0060) -------------------------------------------------------------------------------------------

interface TextMutation {
  name: string;
  /** Порча страницы: вставка элемента с текстом. */
  apply: string;
  /** Правила, которые обязаны сработать после порчи (до — ноль у каждого). */
  rules: string[];
  /** Отрицательный пример: строка не должна быть собрана вовсе (после порчи — по-прежнему ноль). */
  negative?: boolean;
}

const insert = (html: string): string => `document.querySelector('main').insertAdjacentHTML('beforeend', ${JSON.stringify(html)})`;

const TEXT_MUTATIONS: TextMutation[] = [
  { name: 'а) «Добро пожаловать!» → filler + exclaim', apply: insert('<p>Добро пожаловать!</p>'), rules: ['filler', 'exclaim'] },
  { name: 'б) «Click here to continue» → latin-leak', apply: insert('<p>Click here to continue</p>'), rules: ['latin-leak'] },
  { name: 'в) «Ошибка: undefined» → tech-leak', apply: insert('<p>Ошибка: undefined</p>'), rules: ['tech-leak'] },
  { name: 'г) «Сохранить 😊» → emoji', apply: insert('<button>Сохранить 😊</button>'), rules: ['emoji'] },
  { name: `д) <button aria-label="…${TEXT_TOO_LONG + 1} знак…"> → too-long-label`, apply: insert(`<button aria-label="${'а'.repeat(TEXT_TOO_LONG + 1)}">Дальше</button>`), rules: ['too-long-label'] },
  { name: 'е) Нажмите "ОК"... → ascii-quotes + three-dots', apply: insert('<p>Нажмите "ОК"...</p>'), rules: ['ascii-quotes', 'three-dots'] },
  {
    name: 'ж) скрытый текст (display:none, visibility:hidden) не собирается',
    apply: insert('<p style="display:none">Добро пожаловать!</p><p style="visibility:hidden">Ошибка: undefined</p><div hidden aria-label="Click here to continue">x</div>'),
    rules: ['filler', 'exclaim', 'tech-leak', 'latin-leak'],
    negative: true,
  },
  {
    name: 'з) две кнопки «В корзину» с подписями «В корзину — Кофе» и «В корзину — <название на 100 знаков>» → dup-label и too-long-label не срабатывают (0067, Q3)',
    apply: insert(`<button aria-label="В корзину — Кофе">В корзину</button><button aria-label="В корзину — ${'в'.repeat(100)}">В корзину</button>`),
    rules: ['dup-label', 'too-long-label'],
    negative: true,
  },
  {
    name: 'и) две кнопки «Удалить» с подписями «Склад А» и «Склад Б» (видимого текста в подписи нет) → dup-label (0067, Q3: настоящее ловится)',
    apply: insert('<button aria-label="Склад А">Удалить</button><button aria-label="Склад Б">Удалить</button>'),
    rules: ['dup-label'],
  },
  {
    name: `к) подпись ${TEXT_TOO_LONG + 1} знаков вне «…» при короткой части в «…» → too-long-label (0067, Q3: настоящее ловится)`,
    apply: insert(`<button aria-label="${'а'.repeat(TEXT_TOO_LONG + 1)} «Склад»">Дальше</button>`),
    rules: ['too-long-label'],
  },
  {
    name: 'л) «Например: новые поступления уже в каталоге 🔥» (пример сообщения) не считается эмодзи (0067, Q4)',
    apply: insert('<textarea placeholder="Например: новые поступления уже в каталоге 🔥"></textarea><input placeholder="🔥">'),
    rules: ['emoji'],
    negative: true,
  },
  {
    name: 'м) пример сообщения и чужой эмодзи в одной строке: «Например: новые поступления уже в каталоге 🔥 😊» → emoji (0067, Q4: настоящее ловится)',
    apply: insert('<p>Например: новые поступления уже в каталоге 🔥 😊</p>'),
    rules: ['emoji'],
  },
];

async function countRules(page: Page, rules: readonly string[]): Promise<Record<string, number>> {
  const record = buildTextsRecord({ screen: 'mutation', group: 'mutation', width: 390, theme: null, hash: '', notes: [], measuredAt: '' }, await runTexts(page));
  const out: Record<string, number> = {};
  for (const id of rules) out[id] = record.items.filter((i) => classifyText(i.t, i.k, { tag: i.tag, ...(i.own ? { own: i.own } : {}) }).includes(id)).length;
  // Правила кадра, а не строки: `dup-label` считается по кнопкам.
  if (rules.includes('dup-label')) out['dup-label'] = record.dups.length;
  return out;
}

async function runTextMutations(browser: Browser): Promise<number> {
  let failed = 0;
  for (const m of TEXT_MUTATIONS) {
    const clean = await open(browser, CLEAN, false);
    const before = await countRules(clean.page, m.rules);
    await clean.close();
    const mutated = await open(browser, CLEAN, false);
    await mutated.page.evaluate(m.apply);
    await mutated.page.waitForTimeout(100);
    const after = await countRules(mutated.page, m.rules);
    await mutated.close();
    const zero = m.rules.every((r) => before[r] === 0);
    const ok = zero && m.rules.every((r) => (m.negative ? after[r] === 0 : after[r]! > 0));
    if (!ok) failed += 1;
    const numbers = m.rules.map((r) => `${r}: ${before[r]} → ${after[r]}`).join('; ');
    console.log(`${ok ? (m.negative ? '✔ не собирается' : '✔ поймано') : m.negative ? '✘ СОБРАНО (должно быть скрыто)' : '✘ НЕ поймано'}: [texts] ${m.name}\n    строк с правилом: ${numbers}`);
  }
  return failed;
}

async function main(): Promise<number> {
  const { browser, via } = await launchBrowser();
  log.info(`Браузер: ${browser.version()} — ${via}`);
  let failed = 0;
  try {
    failed += await runTextMutations(browser);
    for (const m of MUTATIONS) {
      // «До» и «после» — на свежих страницах: сценарии (Esc в окне) меняют страницу.
      const clean = await open(browser, m.clean, m.reduce ?? false);
      const before = await m.measure(clean.page);
      await clean.close();
      const mutated = await open(browser, m.clean, m.reduce ?? false);
      await mutated.page.evaluate(m.apply);
      await mutated.page.waitForTimeout(150);
      const after = await m.measure(mutated.page);
      await mutated.close();
      const ok = before === 0 && after > 0;
      if (!ok) failed += 1;
      console.log(`${ok ? '✔ поймано' : '✘ НЕ поймано'}: ${m.name}\n    ${m.describe}: ${before} → ${after}`);
    }
  } finally {
    await browser.close();
  }
  return failed === 0 ? 0 : 1;
}

run(main);
