// pnpm exec tsx scripts/ui-shots/audit-mutations.ts — проверка «раннер ловит дефекты» в настоящем Chromium (0058).
// Страница-образец собирается через `page.setContent`; продукт не трогается. Для каждой мутации сравниваются числа «чистой» и «испорченной» разметки.
// Код выхода 1 — какая-то мутация не поймана.
import { log, run } from '../lib/cli.ts';
import { measureAuditDom, type AuditDomResult } from './audit-dom.ts';
import { launchBrowser } from './harness-core.ts';

const CLEAN = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>
  body{margin:0;font:16px sans-serif} .row{display:flex;gap:8px;padding:8px}
  button{min-width:44px;min-height:44px} input{font-size:16px;height:44px}
</style></head><body>
  <h1>Образец</h1>
  <div class="row"><button id="b1">Сохранить</button><input aria-label="Имя"></div>
  <div class="row"><span id="t" style="display:inline-block;width:300px">Короткий текст</span></div>
  <div class="row"><button id="low">Внизу</button></div>
  <div id="host"></div>
</body></html>`;

interface Mutation {
  name: string;
  /** Выполняется в странице; результат (если есть) отдаётся в `caught` и `evidence`. */
  apply: string;
  caught: (before: AuditDomResult, after: AuditDomResult, applied: unknown) => boolean;
  evidence: (before: AuditDomResult, after: AuditDomResult, applied: unknown) => string;
}

/** Подпись категории: `line-clamp-2`, по центру, 72 px — как у иконок категорий витрины; «…» выступает за рамку. */
const CAPTION_STYLE = 'display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;width:72px;font-size:12px;line-height:1.25;text-align:center;';
const naive = `(el) => el.scrollWidth + '>' + el.clientWidth`;

const MUTATIONS: Mutation[] = [
  {
    name: 'а) горизонтальная прокрутка: min-width 500px при окне 360',
    apply: `const d=document.createElement('div');d.style.minWidth='500px';d.style.height='10px';d.textContent='широкий';document.body.appendChild(d);`,
    caught: (b, a) => b.scrollWidth <= b.innerWidth && a.scrollWidth > a.innerWidth,
    evidence: (b, a) => `scrollWidth ${b.scrollWidth}→${a.scrollWidth} при innerWidth ${a.innerWidth}`,
  },
  {
    name: 'б) мелкая цель: кнопка 30×30',
    apply: `const x=document.createElement('button');x.id='tiny';x.setAttribute('aria-label','Мелкая');x.style.cssText='width:30px;height:30px;min-width:0;min-height:0';document.body.appendChild(x);`,
    caught: (b, a) => a.smallTargets.total === b.smallTargets.total + 1 && a.smallTargets.samples.some((s) => s.width === 30 && s.height === 30),
    evidence: (b, a) => `мелких целей ${b.smallTargets.total}→${a.smallTargets.total}; образец ${a.smallTargets.samples.at(-1)?.selector} ${a.smallTargets.samples.at(-1)?.width}×${a.smallTargets.samples.at(-1)?.height}`,
  },
  {
    name: 'в) обрезанный текст без многоточия: overflow:hidden; width:40px; white-space:nowrap',
    apply: `const t=document.getElementById('t');t.style.cssText='display:inline-block;overflow:hidden;width:40px;white-space:nowrap';`,
    caught: (b, a) => a.clipped.total === b.clipped.total + 1 && a.ellipsis.total === b.ellipsis.total,
    evidence: (b, a) => `обрезано ${b.clipped.total}→${a.clipped.total} (${a.clipped.samples[0]?.detail ?? '—'})`,
  },
  {
    name: 'г) залипающая панель поверх кнопки',
    apply: `const p=document.createElement('div');p.id='bar';p.setAttribute('data-testid','bar');p.style.cssText='position:fixed;left:0;right:0;top:0;height:200px;background:silver';document.body.appendChild(p);`,
    caught: (b, a) => a.covered.total > b.covered.total,
    evidence: (b, a) => `перекрыто ${b.covered.total}→${a.covered.total}; образец ${a.covered.samples[0]?.selector} (${a.covered.samples[0]?.detail ?? '—'})`,
  },
  {
    // Ложное срабатывание (0067, Q2): подпись по центру под `line-clamp`; наивный замер `scrollWidth > clientWidth + 1` её отметил бы.
    name: 'д) подпись под line-clamp-2 по центру: «…» выступает за рамку (наивно scrollWidth > clientWidth + 1), но это не обрезка → число «обрезано» не растёт',
    apply: `const c=document.createElement('span');c.id='cap';c.style.cssText=${JSON.stringify(CAPTION_STYLE)};c.textContent='Мёд, варенье и сладости к чаю';document.getElementById('host').appendChild(c);(${naive})(c)`,
    caught: (b, a, x) => {
      const m = /^(\d+)>(\d+)$/.exec(String(x));
      const protrudes = m !== null && Number(m[1]) > Number(m[2]) + 1;
      return protrudes && a.clipped.total === b.clipped.total;
    },
    evidence: (b, a, x) => `наивный замер ${String(x)}; «обрезано» ${b.clipped.total}→${a.clipped.total}`,
  },
  {
    // Настоящий дефект остаётся (0067, Q2): слово шире рамки под тем же `line-clamp`.
    name: 'е) под line-clamp-2 слово шире рамки («Рентгеноэлектрокардиография» при 72 px, без переноса по буквам) → обрезка ловится',
    apply: `const c=document.createElement('span');c.id='cap';c.style.cssText=${JSON.stringify(CAPTION_STYLE)};c.textContent='Рентгеноэлектрокардиография';document.getElementById('host').appendChild(c);(${naive})(c)`,
    caught: (b, a) => a.clipped.total === b.clipped.total + 1 && a.ellipsis.total === b.ellipsis.total,
    evidence: (b, a, x) => `наивный замер ${String(x)}; обрезано ${b.clipped.total}→${a.clipped.total} (${a.clipped.samples[0]?.detail ?? '—'})`,
  },
];

async function main(): Promise<number> {
  const { browser, via } = await launchBrowser();
  log.info(`Браузер: ${browser.version()} — ${via}`);
  let failed = 0;
  try {
    for (const m of MUTATIONS) {
      const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
      await context.addInitScript('window.__name = window.__name || ((f) => f);');
      const page = await context.newPage();
      await page.setContent(CLEAN);
      const before = await page.evaluate(measureAuditDom, { maxSamples: 8 });
      const applied: unknown = await page.evaluate(m.apply);
      const after = await page.evaluate(measureAuditDom, { maxSamples: 8 });
      const ok = m.caught(before, after, applied);
      if (!ok) failed += 1;
      console.log(`${ok ? '✔ поймано' : '✘ НЕ поймано'}: ${m.name}\n    ${m.evidence(before, after, applied)}`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return failed === 0 ? 0 : 1;
}

run(main);
