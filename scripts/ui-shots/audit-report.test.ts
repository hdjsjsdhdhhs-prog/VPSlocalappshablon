import { describe, expect, it } from 'vitest';
import type { AuditDomResult } from './audit-dom.ts';
import {
  aggregate,
  auditShotName,
  buildAuditMarkdown,
  findingsOf,
  frameName,
  isResumable,
  mergeRecords,
  needsClip,
  screenFingerprint,
  setHash,
  sheetCaptions,
  sheetName,
  type AuditRecord,
} from './audit-report.ts';
import type { AuditScreen } from './audit-set.ts';

const emptyDom = (patch: Partial<AuditDomResult> = {}): AuditDomResult => ({
  scrollWidth: 360,
  innerWidth: 360,
  innerHeight: 740,
  scrollHeight: 900,
  smallTargets: { total: 0, storefront: 0, samples: [] },
  smallMenuTargets: { total: 0, storefront: 0, samples: [] },
  clipped: { total: 0, samples: [] },
  ellipsis: { total: 0, withFullText: 0, samples: [] },
  covered: { total: 0, partial: 0, samples: [] },
  smallInputs: { total: 0, samples: [] },
  h1Count: 1,
  imagesNoAlt: { total: 0, samples: [] },
  noName: { total: 0, samples: [] },
  ...patch,
});

const record = (patch: Partial<AuditRecord> = {}, dom: Partial<AuditDomResult> = {}): AuditRecord => ({
  screen: 'admin-store',
  group: 'builder',
  tier: 1,
  width: 360,
  height: 740,
  theme: null,
  hash: 'h1',
  url: 'http://127.0.0.1:5193/x',
  files: ['shots/admin-store-360.png'],
  clipped: false,
  documentHeight: 900,
  dom: emptyDom(dom),
  consoleErrors: 0,
  consoleErrorSamples: [],
  pageErrors: 0,
  pageErrorSamples: [],
  unmockedRequests: 0,
  unmockedSamples: [],
  externalRequests: 0,
  externalSamples: [],
  notes: [],
  measuredAt: '2026-12-11T00:00:00.000Z',
  ...patch,
});

const sample = (selector: string, w: number, h: number, storefront?: boolean) => ({ selector, width: w, height: h, ...(storefront ? { storefront } : {}) });

describe('findingsOf: замечания кадра', () => {
  it('чистый кадр — ни одного замечания', () => {
    expect(findingsOf(record())).toEqual([]);
  });

  it('горизонтальная прокрутка — «прокрутка 483>360»', () => {
    const f = findingsOf(record({}, { scrollWidth: 483 }));
    expect(f).toEqual([{ category: 'scroll', count: 1, text: 'прокрутка 483>360' }]);
  });

  it('мелкие цели считаются до 768 включительно; на 1024 и 1280 — нет', () => {
    const dom = { smallTargets: { total: 7, storefront: 0, samples: [sample('button «Удалить»', 36, 36)] } };
    expect(findingsOf(record({ width: 768 }, dom)).map((f) => f.text)).toEqual(['мелких целей: 7']);
    expect(findingsOf(record({ width: 1024 }, dom))).toEqual([]);
  });

  it('цели витрины — отдельная категория «область нажатия», а не нарушение админки', () => {
    const dom = { smallTargets: { total: 3, storefront: 3, samples: [sample('button «Очистить»', 80, 32, true)] } };
    const f = findingsOf(record({ screen: 'storefront-cart', width: 360 }, dom));
    expect(f.map((x) => x.category)).toEqual(['small-targets-storefront']);
    expect(f[0]!.sample).toContain('Очистить');
  });

  it('смесь: свои и витринные цели считаются раздельно', () => {
    const dom = { smallTargets: { total: 5, storefront: 2, samples: [sample('a', 10, 10, true), sample('b', 20, 20)] } };
    const f = findingsOf(record({}, dom));
    expect(f.find((x) => x.category === 'small-targets')?.count).toBe(3);
    expect(f.find((x) => x.category === 'small-targets-storefront')?.count).toBe(2);
    expect(f.find((x) => x.category === 'small-targets')?.sample).toContain('b');
  });

  it('шрифт полей < 16 считается на телефонных ширинах (≤ 430), на 768 — нет', () => {
    const dom = { smallInputs: { total: 2, samples: [sample('input#q', 200, 40)] } };
    expect(findingsOf(record({ width: 390 }, dom)).map((f) => f.category)).toEqual(['small-inputs']);
    expect(findingsOf(record({ width: 768 }, dom))).toEqual([]);
  });

  it('обрезано, перекрыто, alt, имена, консоль, сеть, подготовка — каждое своей категорией', () => {
    const f = findingsOf(
      record(
        { consoleErrors: 1, consoleErrorSamples: ['boom'], unmockedRequests: 2, unmockedSamples: ['GET /x'], notes: ['осталась «Загрузка…»'] },
        {
          clipped: { total: 1, samples: [sample('span', 40, 20)] },
          covered: { total: 2, partial: 1, samples: [sample('button', 100, 44)] },
          imagesNoAlt: { total: 1, samples: [sample('img', 10, 10)] },
          noName: { total: 3, samples: [sample('button', 10, 10)] },
        },
      ),
    );
    expect(f.map((x) => x.category)).toEqual(['clipped', 'covered', 'img-alt', 'no-name', 'console', 'network', 'notes']);
    expect(f.find((x) => x.category === 'covered')?.count).toBe(2);
  });

  it('многоточие и число h1 — замечания, не дефекты; h1: ровно один — тишина, ноль или два — запись', () => {
    const f = findingsOf(record({}, { ellipsis: { total: 4, withFullText: 1, samples: [] }, h1Count: 0 }));
    expect(f.map((x) => x.text)).toEqual(['с многоточием: 4 (полный текст у 1)', 'h1: 0']);
    expect(findingsOf(record({}, { h1Count: 2 })).map((x) => x.text)).toEqual(['h1: 2']);
  });
});

describe('sheetCaptions: подписи на листе', () => {
  it('только то, что видно глазу', () => {
    const r = record({}, { scrollWidth: 483, smallTargets: { total: 7, storefront: 0, samples: [] }, h1Count: 0, ellipsis: { total: 2, withFullText: 0, samples: [] } });
    expect(sheetCaptions(r)).toEqual(['прокрутка 483>360', 'мелких целей: 7']);
  });
  it('чистый кадр — подписей нет', () => {
    expect(sheetCaptions(record())).toEqual([]);
  });
});

describe('--resume: хеш набора и готовность записи', () => {
  const base = { fingerprint: screenFingerprint({ name: 'a', path: '/x' }), widths: [360, 768], themes: ['dark'], tier: 1 as const, dataHash: 'd1' };

  it('хеш стабилен и меняется при смене пути, ширин, тем, уровня, данных и функции prepare', () => {
    const h = setHash(base);
    expect(setHash({ ...base })).toBe(h);
    expect(setHash({ ...base, fingerprint: screenFingerprint({ name: 'a', path: '/y' }) })).not.toBe(h);
    expect(setHash({ ...base, widths: [360] })).not.toBe(h);
    expect(setHash({ ...base, themes: ['dark', 'light'] })).not.toBe(h);
    expect(setHash({ ...base, tier: 2 })).not.toBe(h);
    expect(setHash({ ...base, dataHash: 'd2' })).not.toBe(h);
    const withFn = (body: () => void) => screenFingerprint({ name: 'a', prepare: body });
    expect(withFn(() => undefined)).not.toBe(withFn(() => null));
  });

  const exists = (...present: string[]) => (f: string) => present.includes(f);

  it('готова: тот же хеш, файлы на месте; чужой хеш, нет записи, нет файла — не готова', () => {
    const r = record({ frame: 'frames/a.jpg' });
    expect(isResumable(r, 'h1', true, exists('shots/admin-store-360.png', 'frames/a.jpg'))).toBe(true);
    expect(isResumable(r, 'h2', true, exists('shots/admin-store-360.png', 'frames/a.jpg'))).toBe(false);
    expect(isResumable(undefined, 'h1', true, exists())).toBe(false);
    expect(isResumable(r, 'h1', true, exists('frames/a.jpg'))).toBe(false);
    expect(isResumable(r, 'h1', true, exists('shots/admin-store-360.png'))).toBe(false);
  });

  it('кадр без снимка (уровень 2) готов по одному хешу', () => {
    expect(isResumable(record({ files: [] }), 'h1', false, exists())).toBe(true);
  });

  it('слияние: свежая запись заменяет прежнюю с тем же ключом, остальные сохраняются', () => {
    const a = record({ width: 360 });
    const b = record({ width: 768 });
    const merged = mergeRecords([a, b], [record({ width: 360, hash: 'h9' })]);
    expect(merged.map((r) => `${r.width}:${r.hash}`)).toEqual(['360:h9', '768:h1']);
  });
});

describe('имена файлов', () => {
  it('снимок: экран-ширина[-тема][-vp][-clip]', () => {
    expect(auditShotName({ screen: 'admin-store', width: 360, theme: null, viewport: false, clipped: false, ext: 'png' })).toBe('admin-store-360.png');
    expect(auditShotName({ screen: 'storefront-home', width: 1280, theme: 'light', viewport: false, clipped: true, ext: 'jpg' })).toBe('storefront-home-1280-light-clip.jpg');
    expect(auditShotName({ screen: 'storefront-home-header-banner', width: 390, theme: 'dark', viewport: true, clipped: false, ext: 'png' })).toBe('storefront-home-header-banner-390-dark-vp.png');
  });
  it('кадр листа и лист', () => {
    expect(frameName('admin-store', 768, null)).toBe('admin-store-768.jpg');
    expect(frameName('storefront-cart', 360, 'dark')).toBe('storefront-cart-360-dark.jpg');
    expect(sheetName('admin-store', null, 'mobile')).toBe('admin-store.mobile.jpg');
    expect(sheetName('storefront-cart', 'light', 'desktop')).toBe('storefront-cart-light.desktop.jpg');
  });
  it('обрезка: только выше 2400 px', () => {
    expect(needsClip(2400)).toBe(false);
    expect(needsClip(2401)).toBe(true);
  });
});

describe('_audit.md', () => {
  const set: AuditScreen[] = [
    { name: 'admin-store', group: 'builder', tier: 1, themes: ['dark'] },
    { name: 'admin-ghost', group: 'builder', tier: 1, themes: ['dark'] },
  ];
  const input = (records: AuditRecord[]) => ({ records, failed: [], sheets: [], timings: {}, set, generatedAt: '2026-12-11T10:00:00.000Z' });

  it('пустой прогон — короткая сводка без таблицы, но с разделами «Не измерено» и правилами', () => {
    const md = buildAuditMarkdown(input([]));
    expect(md).toContain('Записей нет: прогон пуст.');
    expect(md).not.toContain('## Сводка по категориям');
    expect(md).toContain('## Не измерено');
    expect(md).toContain('`admin-store`, `admin-ghost`');
    expect(md).toContain('## Правила и пороги');
  });

  it('дефекты разных категорий: таблица считает экраны, кадры и экземпляры; список группы склеивает ширины', () => {
    const dom = { smallTargets: { total: 15, storefront: 0, samples: [sample('button «Удалить»', 36, 36)] } };
    const records = [record({ width: 360 }, dom), record({ width: 390 }, dom), record({ width: 768 }, { scrollWidth: 900, innerWidth: 768 })];
    const agg = aggregate(records);
    expect(agg.get('small-targets')).toMatchObject({ frames: 2, instances: 30 });
    expect(agg.get('scroll')).toMatchObject({ frames: 1, instances: 1 });
    const md = buildAuditMarkdown(input(records));
    expect(md).toContain('| Мелкие цели нажатия (админка) | дефект | 1 | 2 | 30 | admin-store 30 |');
    expect(md).toContain('- `admin-store` · 360, 390 · мелких целей: 15 · образец: button «Удалить» 36×36');
    expect(md).toContain('- `admin-store` · 768 · прокрутка 900>768');
    expect(md).toContain('Экраны набора без единой записи (1): `admin-ghost`');
  });

  it('не снятые кадры и окна без экрана попадают в «Не измерено» (формат строки — на фикстуре; реальный список с 0067 пуст)', () => {
    const md = buildAuditMarkdown({ ...input([record()]), failed: [{ screen: 'admin-ghost', width: 360, theme: null, reason: 'таймаут' }] });
    expect(md).toContain('`admin-ghost` 360: таймаут');
    // 0067, Q5: у каждого окна есть экран, строк «Окно без экрана» в сводке нет.
    expect(md).not.toContain('Окно без экрана');
    const withDialog = buildAuditMarkdown({ ...input([record()]), dialogsWithoutScreen: [{ where: 'окно X (Y → ConfirmDeleteDialog)', reason: 'нет экрана' }] });
    expect(withDialog).toContain('- Окно без экрана: окно X (Y → ConfirmDeleteDialog) — нет экрана.');
  });

  it('замечания (многоточие, h1, витрина) — в таблице, но не в списках дефектов группы', () => {
    const md = buildAuditMarkdown(input([record({}, { h1Count: 0, ellipsis: { total: 3, withFullText: 3, samples: [] } })]));
    expect(md).toContain('| Число h1 на странице не равно одному | замечание | 1 | 1 | 1 |');
    expect(md).toContain('### builder\n\nДефектов нет.');
  });
});
