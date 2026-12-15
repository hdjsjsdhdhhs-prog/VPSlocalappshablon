import { describe, expect, it } from 'vitest';
import {
  blankTokenBlocks,
  buildStaticMarkdown,
  buildStaticReport,
  COLOR_DATA_FILES,
  finalizeSaveButtons,
  isScannedSource,
  pickSamples,
  radiusDir,
  radiusTable,
  ruleAriaLabelNav,
  ruleArbitraryValue,
  ruleColorLiteral,
  ruleEmojiInSource,
  ruleFixedLayers,
  ruleHoverOnly,
  ruleNativeDialogs,
  ruleOldNav,
  ruleOutlineNone,
  ruleRadiusCensus,
  ruleSaveButtons,
  ruleScrollPadding,
  ruleTinyText,
  ruleViewportUnits,
  ruleZIndex,
  runStaticRules,
  STATIC_RULES,
  stripComments,
  summarizeRule,
  titleOnlyIconButtons,
  type Hit,
} from './audit-static-rules.ts';

const values = (hits: Hit[]) => hits.map((h) => h.value);

describe('static: комментарии и блоки токенов', () => {
  it('stripComments сохраняет длину и строки, не трогает `//` внутри строк', () => {
    const src = "const a = 'http://x.test'; // #fff\n/* rgb(1,2,3)\n   #000 */ const b = 1;\n";
    const out = stripComments(src, 'ts');
    expect(out).toHaveLength(src.length);
    expect(out.split('\n')).toHaveLength(src.split('\n').length);
    expect(out).toContain("'http://x.test'");
    expect(out).not.toContain('#fff');
    expect(out).not.toContain('rgb(');
    expect(out).toContain('const b = 1;');
  });
  it('blankTokenBlocks гасит тело блоков токенов, остальное оставляет', () => {
    const css = ':root { --a: #fff; }\n.admin-theme.dark { --b: oklch(0.2 0 0); }\n@theme inline { --c: rgb(1 2 3); }\n.card { color: #123456; }\n@media (x) { .storefront-scene { --d: #abc; } .other { color: red; } }';
    const out = blankTokenBlocks(css);
    expect(out).not.toMatch(/#fff|oklch|rgb\(|#abc/);
    expect(out).toContain('#123456');
    expect(out).toContain('color: red');
  });
});

describe('static: 1 color-literal', () => {
  it('находит hex, rgb(a), hsl, oklch в ts/tsx', () => {
    const src = ['<div className="bg-[#0e1621] text-[#fff]" />', "const x = 'rgba(0,0,0,.5)';", "const y = 'hsl(10 20% 30%)';", "const z = 'oklch(0.2 0 0)';", "const w = '#12345678';"].join('\n');
    expect(values(ruleColorLiteral('src/x.tsx', src))).toEqual(['#0e1621', '#fff', 'rgba(', 'hsl(', 'oklch(', '#12345678']);
  });
  it('не принимает якоря, сущности и комментарии', () => {
    const src = ['<a href="#main">x</a>', "const e = '&#39;';", '// color: #fff', '/* rgb(0,0,0) */', "const id = '#root-node';"].join('\n');
    expect(ruleColorLiteral('src/x.tsx', src)).toEqual([]);
  });
  it('в css: токены не считаются, вне токенов — считаются', () => {
    const css = ':root { --a: #fff; }\n.dark { --b: #000; }\n.btn { color: #fff; }\n.storefront-scene::before { background: rgba(0,0,0,.4); }';
    const hits = ruleColorLiteral('src/styles/index.css', css);
    expect(hits.map((h) => [h.line, h.value])).toEqual([[3, '#fff'], [4, 'rgba(']]);
  });
  it('файлы-данные подавляются с причиной, но остаются в попаданиях', () => {
    const hit = ruleColorLiteral('src/domain/theme-presets.ts', "export const p = { bg: '#0e0e1a' };")[0]!;
    expect(hit.value).toBe('#0e0e1a');
    expect(hit.suppressed).toBe(COLOR_DATA_FILES.find((f) => f.match.test('src/domain/theme-presets.ts'))!.reason);
    expect(ruleColorLiteral('src/features/x/Page.tsx', "const c = '#0e0e1a';")[0]!.suppressed).toBeUndefined();
    expect(COLOR_DATA_FILES.every((f) => f.reason.length > 0)).toBe(true);
  });
});

describe('static: 2 arbitrary-value', () => {
  it('находит значения с вариантами и отрицательные, группирует по виду', () => {
    const src = '<div className="min-h-[44px] sm:p-[13px] -mt-[3px] grid-cols-[repeat(2,1fr)] bg-[#fff]" />';
    const hits = ruleArbitraryValue('src/x.tsx', src);
    expect(values(hits)).toEqual(['min-h-[44px]', 'p-[13px]', 'mt-[3px]', 'grid-cols-[repeat(2,1fr)]', 'bg-[#fff]']);
    expect(hits.map((h) => h.note)).toEqual(['min-h', 'p', 'mt', 'grid-cols', 'bg']);
  });
  it('не считает вариантные префиксы и css', () => {
    const src = '<div className="has-[a:focus-visible]:ring-2 data-[state=open]:flex group-data-[orientation=vertical]/tabs:flex-col [&_p]:mt-2 min-h-11" />';
    expect(ruleArbitraryValue('src/x.tsx', src)).toEqual([]);
    expect(ruleArbitraryValue('src/styles/index.css', '.a { width: calc(1px) } min-h-[44px]')).toEqual([]);
  });
});

describe('static: 3 tiny-text', () => {
  it('мельче 12 px: классы, font-size, fontSize', () => {
    expect(values(ruleTinyText('src/x.tsx', '<i className="text-[11px] text-[0.7rem] text-[12px] text-[0.75rem] text-[13px]" />'))).toEqual(['text-[11px]', 'text-[0.7rem]']);
    expect(values(ruleTinyText('src/s.css', '.a { font-size: 10px; } .b { font-size: 0.8rem; } .c { font-size: 0.6rem }'))).toEqual(['font-size: 10px', 'font-size: 0.6rem']);
    expect(values(ruleTinyText('src/x.tsx', "const s = { fontSize: 10 }; const t = { fontSize: '14px' };"))).toEqual(['fontSize: 10']);
  });
});

describe('static: 4 radius-census', () => {
  it('размер, сторона, голый rounded, произвольное значение', () => {
    const hits = ruleRadiusCensus('src/features/admin/x.tsx', '<i className="rounded-lg rounded-t-xl rounded rounded-[2px] rounded-full unrounded border-rounded" />');
    expect(hits.map((h) => [h.value, h.note])).toEqual([['lg', ''], ['xl', 't'], ['default', ''], ['arbitrary', ''], ['full', '']]);
  });
  it('каталоги и таблица, файлы админки с нестандартным радиусом', () => {
    expect(radiusDir('src/features/admin/pages/A.tsx')).toBe('features/admin');
    expect(radiusDir('src/components/ui/button.tsx')).toBe('components/ui');
    expect(radiusDir('src/components/state-views.tsx')).toBe('components');
    expect(radiusDir('src/app/router.tsx')).toBe('app');
    const table = radiusTable([
      ...ruleRadiusCensus('src/features/admin/a.tsx', '"rounded-lg rounded-full rounded-xl"'),
      ...ruleRadiusCensus('src/components/ui/b.tsx', '"rounded-md rounded-t-lg"'),
    ]);
    expect(table.columns).toEqual(['md', 'lg', 'xl', 'full']);
    expect(table.rows.find((r) => r.dir === 'features/admin')).toMatchObject({ total: 3, sided: 0 });
    expect(table.rows.find((r) => r.dir === 'components/ui')).toMatchObject({ total: 2, sided: 1 });
    expect(table.oddAdmin).toEqual([{ file: 'src/features/admin/a.tsx', counts: { full: 1, xl: 1 } }]);
  });
});

describe('static: 5 viewport-units', () => {
  it('vh и screen — да, dvh — нет', () => {
    expect(values(ruleViewportUnits('src/x.tsx', '<div className="h-screen min-h-screen max-h-screen" style={{ height: "100vh" }} />, "100svh", "100lvh"'))).toEqual(['h-screen', 'min-h-screen', 'max-h-screen', '100vh', '100svh', '100lvh']);
    expect(ruleViewportUnits('src/x.tsx', '<div className="min-h-dvh h-[100dvh] h-screenshot" />')).toEqual([]);
    expect(values(ruleViewportUnits('src/s.css', '.a { min-height: 100vh; }'))).toEqual(['100vh']);
  });
});

describe('static: 6 hover-only', () => {
  it('group-hover без фокусного аналога — попадание; с ним — нет', () => {
    expect(values(ruleHoverOnly('src/x.tsx', '<i className="opacity-0 group-hover:opacity-100" />'))).toEqual(['group-hover:opacity-100']);
    expect(ruleHoverOnly('src/x.tsx', '<i className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />')).toEqual([]);
    expect(ruleHoverOnly('src/x.tsx', '<i className="invisible group-hover:visible focus-within:visible" />')).toEqual([]);
  });
  it('hover:opacity-100 — только на скрытом элементе без фокуса', () => {
    expect(ruleHoverOnly('src/x.tsx', '<i className="opacity-0 hover:opacity-100" />')[0]!.note).toBe('hover-opacity');
    expect(ruleHoverOnly('src/x.tsx', '<i className="opacity-60 hover:opacity-100" />')).toEqual([]);
    expect(ruleHoverOnly('src/x.tsx', '<i className="opacity-0 hover:opacity-100 focus-visible:opacity-100" />')).toEqual([]);
  });
  it('onMouse* без onFocus/onBlur рядом', () => {
    expect(ruleHoverOnly('src/x.tsx', '<i onMouseEnter={open} />')[0]!.note).toBe('mouse-handler');
    expect(ruleHoverOnly('src/x.tsx', '<i onMouseEnter={open}\n onFocus={open} />')).toEqual([]);
    expect(ruleHoverOnly('src/x.tsx', '<i onMouseDownCapture={x} />')).toEqual([]);
  });
  it('кнопка-иконка с title без aria-label — попадание; с подписью или текстом — нет', () => {
    const iconOnly = '<Button title="Закрыть" onClick={() => setOpen(false)} />';
    expect(titleOnlyIconButtons(iconOnly)).toHaveLength(1);
    expect(titleOnlyIconButtons('<Button title="Закрыть" variant="ghost"><XIcon /></Button>')).toHaveLength(1);
    expect(titleOnlyIconButtons('<button type="button" title="Закрыть" aria-label="Закрыть"><XIcon /></button>')).toHaveLength(0);
    expect(titleOnlyIconButtons('<Button title="Сохранить">Сохранить</Button>')).toHaveLength(0);
    expect(titleOnlyIconButtons('<Button onClick={() => x()}><XIcon /></Button>')).toHaveLength(0);
    expect(ruleHoverOnly('src/x.tsx', iconOnly)[0]!.note).toBe('title-only');
  });
});

describe('static: 7 outline-none', () => {
  it('без замены — попадание; с кольцом/рамкой/has-focus — нет; ui помечен', () => {
    expect(values(ruleOutlineNone('src/x.tsx', '<a className="block outline-none" />'))).toEqual(['outline-none']);
    expect(ruleOutlineNone('src/x.tsx', '<a className="outline-none focus-visible:ring-2" />')).toEqual([]);
    expect(ruleOutlineNone('src/x.tsx', '<a className="focus-visible:outline-none focus-visible:ring-2" />')).toEqual([]);
    expect(ruleOutlineNone('src/x.tsx', '<a className="outline-none has-[a:focus-visible]:ring-2" />')).toEqual([]);
    expect(ruleOutlineNone('src/x.tsx', '<a className="outline-none\n  focus-visible:border-ring" />')).toEqual([]);
    expect(ruleOutlineNone('src/x.tsx', '<a className="outline-hidden" />')).toEqual([]);
    expect(ruleOutlineNone('src/components/ui/tabs.tsx', '<a className="outline-none" />')[0]!.note).toBe('ui');
    expect(ruleOutlineNone('src/x.tsx', '<a className="outline-none" />')[0]!.note).toBe('');
  });
});

describe('static: 8 save-buttons', () => {
  const page = (body: string) => runStaticRules([{ path: 'src/features/admin/pages/P.tsx', text: body }], STATIC_RULES.filter((r) => r.id === 'save-buttons'))[0]!.hits;
  it('подпись, форма и submit в файле без панели', () => {
    const hits = page('<form onSubmit={go}>\n<Button type="submit">\n  Сохранить\n</Button></form>');
    expect(hits.map((h) => [h.note, h.line])).toEqual([['label', 3], ['form', 1], ['submit', 2]]);
  });
  it('в файле с useSaveBar/SaveBar попадания гасятся, остаётся пометка «uses»', () => {
    const hits = page("const bar = useSaveBar();\n<Button>Сохранить</Button><form />");
    expect(hits.map((h) => h.note)).toEqual(['uses']);
  });
  it('строковые литералы; другие слова и чужие каталоги не считаются', () => {
    expect(page("const label = 'Создать товар';").map((h) => h.note)).toEqual(['label']);
    expect(page('<p>Сохранённые данные</p>')).toEqual([]);
    expect(ruleSaveButtons('src/features/storefront/X.tsx', '<Button>Сохранить</Button>')).toEqual([]);
    expect(finalizeSaveButtons([{ file: 'a', line: 1, text: '', note: 'label' }, { file: 'b', line: 1, text: '', note: 'uses' }, { file: 'b', line: 2, text: '', note: 'label' }]).map((h) => h.file)).toEqual(['a', 'b']);
  });
});

describe('static: 9 old-nav', () => {
  it('вкладки в админке, AdminTopBar, NAV вне shell', () => {
    const src = "import { Tabs, TabsList } from '@/components/ui/tabs';\n<TabsList>x</TabsList>\nimport { AdminTopBar } from './AdminTopBar';\nconst NAV = [];\n";
    expect(ruleOldNav('src/features/admin/pages/P.tsx', src).map((h) => h.note)).toEqual(['tabs-import', 'tabs-list', 'top-bar', 'top-bar', 'nav-const']);
  });
  it('shell и чужие каталоги: NAV в shell и вкладки вне админки не считаются', () => {
    expect(ruleOldNav('src/features/admin/shell/nav.ts', 'export const NAV = [];')).toEqual([]);
    expect(ruleOldNav('src/features/storefront/X.tsx', "import { Tabs } from '@/components/ui/tabs';")).toEqual([]);
    expect(ruleOldNav('src/features/admin/pages/P.tsx', 'const NAVIGATION = 1; const name = "NAV";')).toEqual([]);
  });
});

describe('static: 10 native-dialogs', () => {
  it('window.confirm/alert/prompt и голые вызовы', () => {
    expect(values(ruleNativeDialogs('src/x.tsx', "if (window.confirm('x')) a();\nalert('y');\nconst n = prompt('z');"))).toEqual(["window.confirm(", 'alert(', 'prompt(']);
  });
  it('onConfirm, методы объектов и свой confirm() — не системные окна', () => {
    expect(ruleNativeDialogs('src/x.tsx', 'onConfirm(); dialog.confirm(); handleConfirm();')).toEqual([]);
    expect(ruleNativeDialogs('src/x.tsx', 'const confirm = () => 1;\nonClick={() => void confirm()}')).toEqual([]);
    expect(values(ruleNativeDialogs('src/x.tsx', 'const confirm = () => 1;\nwindow.confirm("x");'))).toEqual(['window.confirm(']);
  });
});

describe('static: 11 z-index', () => {
  it('классы, произвольные, отрицательные, zIndex и css', () => {
    expect(values(ruleZIndex('src/x.tsx', '<i className="z-50 lg:z-40 -z-10 z-[60] z-auto" style={{ zIndex: 5 }} />'))).toEqual(['50', '40', '-10', '[60]', 'auto', '5']);
    expect(values(ruleZIndex('src/s.css', '.a { z-index: -1; } .b { z-index: 10; }'))).toEqual(['-1', '10']);
    expect(ruleZIndex('src/x.tsx', '<i className="size-z-1 zoom-in" />')).toEqual([]);
  });
});

describe('static: 12 emoji-in-source', () => {
  it('эмодзи в строках и JSX — да; в комментариях — нет', () => {
    expect(values(ruleEmojiInSource('src/x.tsx', '<p>Горячо 🔥</p>\nconst p = "🙂";'))).toEqual(['🔥', '🙂']);
    expect(ruleEmojiInSource('src/x.tsx', '// 🔥\n/* 🙂 */ const a = 1;')).toEqual([]);
  });
});

describe('static: 13 fixed-layers', () => {
  it('fixed/sticky в классах и position; тип скидки «fixed» — нет', () => {
    expect(values(ruleFixedLayers('src/x.tsx', '<nav className="fixed inset-x-0 lg:sticky" style={{ position: \'fixed\' }} />'))).toEqual(['fixed', 'sticky', 'fixed']);
    expect(ruleFixedLayers('src/x.tsx', "const type = 'fixed';")).toEqual([]);
    expect(values(ruleFixedLayers('src/x.tsx', "const cls = cn('fixed');\nconst cls2 = className ? 'sticky' : '';"))).toEqual(['fixed', 'sticky']);
    expect(ruleFixedLayers('src/x.tsx', '<i className="prefixed unfixed" />')).toEqual([]);
  });
});

describe('static: 14 scroll-padding', () => {
  it('классы, css и свойства', () => {
    expect(values(ruleScrollPadding('src/x.tsx', '<div className="scroll-pt-16 scroll-px-4 overscroll-contain scroll-smooth" style={{ scrollMarginTop: 8 }} />'))).toEqual(['scroll-pt-16', 'scroll-px-4', 'scrollMarginTop']);
    expect(values(ruleScrollPadding('src/s.css', 'html { scroll-padding-bottom: 4rem; scroll-margin-top: 1rem; }'))).toEqual(['scroll-padding-bottom', 'scroll-margin-top']);
  });
});

describe('static: 15 aria-label-nav', () => {
  const src = '<nav aria-label="Разделы магазина"><a aria-label={collapsed ? \'Мои магазины\' : undefined} /><b aria-label={t(`x`)} /></nav>';
  it('строки и выражения целиком, только в shell и BottomNav', () => {
    expect(values(ruleAriaLabelNav('src/features/admin/shell/AdminSidebar.tsx', src))).toEqual(['"Разделы магазина"', "{collapsed ? 'Мои магазины' : undefined}", '{t(`x`)}']);
    expect(ruleAriaLabelNav('src/features/storefront/components/BottomNav.tsx', '<nav aria-label="Основная навигация" />')).toHaveLength(1);
    expect(ruleAriaLabelNav('src/features/admin/pages/P.tsx', src)).toEqual([]);
  });
});

describe('static: сводка и отчёт', () => {
  const hit = (file: string, line: number, extra: Partial<Hit> = {}): Hit => ({ file, line, text: 'x', ...extra });
  const def = STATIC_RULES[0]!;

  it('в наборе ровно 15 правил из задачи', () => {
    expect(STATIC_RULES.map((r) => r.id)).toEqual(['color-literal', 'arbitrary-value', 'tiny-text', 'radius-census', 'viewport-units', 'hover-only', 'outline-none', 'save-buttons', 'old-nav', 'native-dialogs', 'z-index', 'emoji-in-source', 'fixed-layers', 'scroll-padding', 'aria-label-nav']);
    expect(STATIC_RULES.every((r) => r.description.length > 10)).toBe(true);
  });

  it('образцы берутся по одному из файла, затем остальные', () => {
    const picked = pickSamples([hit('a', 1), hit('a', 2), hit('a', 3), hit('b', 1), hit('c', 1)], 4);
    expect(picked.map((h) => `${h.file}:${h.line}`)).toEqual(['a:1', 'b:1', 'c:1', 'a:2']);
  });

  it('подавленные не входят в число вхождений, но показаны отдельно; топ файлов по убыванию', () => {
    const r = summarizeRule(def, [hit('a', 1), hit('a', 2), hit('b', 1), hit('d', 1, { suppressed: 'данные' }), hit('d', 2, { suppressed: 'данные' })]);
    expect(r.occurrences).toBe(3);
    expect(r.files).toBe(2);
    expect(r.suppressed).toBe(2);
    expect(r.suppressedFiles).toEqual([{ file: 'd', count: 2, reason: 'данные' }]);
    expect(r.topFiles).toEqual([{ file: 'a', count: 2 }, { file: 'b', count: 1 }]);
    expect(r.samples.length).toBeLessThanOrEqual(10);
  });

  it('какие файлы читает опись', () => {
    expect(isScannedSource('src/features/admin/pages/P.tsx')).toBe(true);
    expect(isScannedSource('src/styles/index.css')).toBe(true);
    expect(isScannedSource('src/features/admin/pages/P.test.tsx')).toBe(false);
    expect(isScannedSource('src/test/setup.ts')).toBe(false);
    expect(isScannedSource('src/assets/fonts/x.ts')).toBe(false);
    expect(isScannedSource('src/lib/database.types.ts')).toBe(false);
    expect(isScannedSource('supabase/functions/x.ts')).toBe(false);
    expect(isScannedSource('src/README.md')).toBe(false);
  });

  it('отчёт из пустых данных: у каждого из 15 правил есть число (ноль) и описание', () => {
    const report = buildStaticReport(runStaticRules([]), 0, '2026-12-11T00:00:00Z');
    const md = buildStaticMarkdown(report);
    expect(report.rules).toHaveLength(15);
    expect(report.rules.every((r) => r.occurrences === 0 && r.suppressed === 0)).toBe(true);
    STATIC_RULES.forEach((r, i) => {
      expect(md).toContain(`## ${i + 1}. \`${r.id}\``);
      expect(md).toContain(r.description);
    });
    expect(md).toContain('Вхождений: **0**');
  });

  it('отчёт с данными: подавленное показано с причиной, таблицы радиусов и слоёв заполнены', () => {
    const files = [
      { path: 'src/features/admin/pages/P.tsx', text: '<div className="rounded-full z-40 fixed bg-[#fff] min-h-[44px]">Сохранить</div>\n' },
      { path: 'src/domain/theme-presets.ts', text: "const p = '#0e0e1a';" },
      { path: 'src/features/admin/shell/AdminSidebar.tsx', text: '<nav aria-label="Разделы магазина" />' },
    ];
    const results = runStaticRules(files);
    const report = buildStaticReport(results, files.length, '2026-12-11T00:00:00Z');
    const md = buildStaticMarkdown(report, new Map(results.map((r) => [r.def.id, r.hits])));
    expect(report.rules.find((r) => r.id === 'color-literal')).toMatchObject({ occurrences: 1, suppressed: 1 });
    expect(md).toContain('Подавлено (данные, не стилизация):');
    expect(md).toContain('данные готовых тем');
    expect(report.extras.radius.rows[0]).toMatchObject({ dir: 'features/admin', total: 1 });
    expect(report.extras.zIndex).toEqual([{ value: '40', count: 1, files: ['features/admin/pages/P.tsx 1'] }]);
    expect(report.extras.fixedByArea).toEqual([{ area: 'админка', count: 1, files: 1 }]);
    expect(md).toContain('`min-h-[44px]`');
    expect(md).toContain('"Разделы магазина"');
  });
});
