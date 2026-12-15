// Реестр экранов харнесса: имя → путь, нужна ли сессия, тема, подготовка страницы.
// Добавить экран — одна запись в SCREENS. Новые таблицы, RPC и функции, которые экран запрашивает, — в fixtures.ts.
import { deflateSync } from 'node:zlib';
import type { Page } from '@playwright/test';
import { CliError } from '../lib/cli.ts';
import { BROADCAST_NOW, FAKE_SUPABASE_URL, FIXTURE_PRODUCT_ID, LAST_MANY_CATEGORY_SLUG, RICH_PRODUCT_ID, SHOP_SLUG, TEA_CATEGORY_ID, warehouseId, type FixtureOptions } from './fixtures.ts';
import { measureBannerOverlay } from './banner-checks.ts';
import { checkLivePreview, PREVIEW_DEFAULTS, PREVIEW_NO_BLOCKS, PREVIEW_VARIANTS } from './preview-checks.ts';
import { authScreens } from './auth-screens.ts';
import { auditScreens } from './audit-screens.ts';
import { myShopsScreens } from './my-shops-screens.ts';
import { platformScreens } from './platform-screens.ts';
import { ordersMobileScreens } from './orders-mobile-screens.ts';
import { storefrontCartScreens } from './storefront-cart-screens.ts';
import { storefrontCatalogScreens } from './storefront-catalog-screens.ts';
import { storefrontWarehouseScreens } from './storefront-warehouse-screens.ts';
import { checkOrdersLayout, ordersWarehouseScreens } from './orders-screens.ts';
import { productsWarehouseScreens } from './products-screens.ts';
import { newProductStockScreens, stockScreens } from './stock-screens.ts';
import { warehouseScreens } from './warehouse-screens.ts';

export interface ScreenDef {
  name: string;
  area: 'admin' | 'storefront';
  /** Что снимается — одной строкой, для `--list`. */
  title: string;
  /** Путь на самом Vite (без хоста). */
  path: string;
  /** Положить в localStorage тестовую сессию Supabase Auth (экран входа снимается без неё). */
  auth: boolean;
  /** Уровень сессии: `aal2` — администратор платформы после второго фактора (с `aal1` он попадает на /admin/mfa). Без значения — `aal1`. */
  aal?: 'aal2';
  /** Витрина: снимается в тёмной и/или светлой теме магазина. Админка всегда графитовая — тема не применяется. */
  themed: boolean;
  /** Положить в корзину тестовые строки. */
  cart?: boolean;
  /** Дополнительно к полной странице снять видимую область (экраны с фиксированными панелями). */
  alsoViewport?: boolean;
  /** Снимать только видимую область (`-vp`), без полной страницы: экран важен верхом страницы (шапка), остальное не меняется. */
  vpOnly?: boolean;
  /** CSS-селектор того, что должно появиться, прежде чем снимать. Не появилось — снимок помечается замечанием. */
  ready?: string;
  /** Подготовка страницы перед снимком (открыть окно, ввести текст и т. п.). */
  prepare?: (page: Page) => Promise<void>;
  /** Сценарий данных: например, что отвечает «Сохранить» (применить, ошибка 500, задержать ответ). */
  mock?: FixtureOptions;
  /** Не прокручивать страницу наверх перед снимком (экран снимается в той прокрутке, которую выставил `prepare`). */
  keepScroll?: boolean;
  /**
   * Растянуть таймеры с этими задержками (мс) до часа: состояние, которое само проходит через такое время
   * («Сохранено» гаснет через 3 с), остаётся до снимка.
   */
  stretchTimeoutsMs?: number[];
  /** Ожидаемые ошибки консоли (например, 500 от подменённого сервера в сценарии ошибки): в счёт и в сводку не идут. */
  expectedConsoleErrors?: RegExp;
  /** Снимать только на ширинах не уже этой (экран имеет смысл лишь на компьютере: свёрнутая боковая панель). */
  minWidth?: number;
  /** Снимать только на ширинах не шире этой (нижняя панель и лист «Ещё» бывают только на телефоне и планшете). */
  maxWidth?: number;
  /**
   * Какие woff2 может запросить страница (начала имён файлов): `[]` — ни одного (витрина со шрифтом по умолчанию: Benzin — otf);
   * `['manrope-']` — только файлы Manrope и хотя бы один. Нарушение — снимок не удался. Не задано — не проверяется.
   */
  expectWoff2?: readonly string[];
  /** Страница не должна запрашивать фото категорий (вид «чипы»): запрошено хоть одно — снимок не удался. */
  expectNoCategoryImages?: boolean;
  /** Заморозить часы браузера на этом моменте (ISO; таймеры остаются настоящими): экран с датами и окнами «за N часов». */
  fixedTime?: string;
  /** Значения `localStorage`, которые кладутся перед загрузкой страницы (например, выбранный склад витрины `tma-warehouse:<slug>`). */
  storage?: Record<string, string>;
}

const shop = `/admin/shops/${SHOP_SLUG}`;
const front = `/s/${SHOP_SLUG}`;

const NEW_NAME = 'Демо-магазин: чай и кофе';
const NEW_PICKUP = 'Самовывоз: ул. Мира, 1, ежедневно 10:00–20:00';
const saveBarStatus = (page: Page, text: string) => page.getByTestId('save-bar-status').filter({ hasText: text });

/** Панель переходит в «Есть несохранённые изменения». */
const waitDirty = (page: Page) => saveBarStatus(page, 'Есть').waitFor({ timeout: 10_000 });

// ---- Витрина: радиусы следуют токену --radius -------------------------------------------------------

const CORNERS = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'] as const;

/**
 * Радиус 0 («Прямой интерфейс»): у каждого элемента внутри `.storefront-scene` (и у самой сцены), кроме помеченных
 * `[data-round]` (индикаторы-точки, спиннер, аватар — круглые по замыслу), все четыре угла равны 0. Число, не взгляд:
 * падает с первыми 10 нарушителями (тег, класс, углы). Печатает, сколько элементов проверено и сколько исключено.
 */
async function checkSquareStorefront(page: Page): Promise<void> {
  const res = await page.evaluate((corners) => {
    const scene = document.querySelector('.storefront-scene');
    if (!scene) return { checked: 0, skipped: 0, bad: ['нет .storefront-scene'], skippedTags: [] as string[] };
    const bad: string[] = [];
    const skippedTags: string[] = [];
    let checked = 0;
    let skipped = 0;
    for (const el of [scene, ...scene.querySelectorAll('*')]) {
      if (el.closest('[data-round]')) {
        skipped += 1;
        skippedTags.push(`${el.tagName.toLowerCase()}[data-round]`);
        continue;
      }
      checked += 1;
      const cs = getComputedStyle(el);
      const values = corners.map((c) => cs[c]);
      if (values.some((v) => v.split(' ').some((part) => parseFloat(part) !== 0))) {
        const cls = typeof el.className === 'string' ? el.className : '';
        bad.push(`<${el.tagName.toLowerCase()} class="${cls.slice(0, 60)}"> ${values.join(' / ')}`);
      }
    }
    return { checked, skipped, bad, skippedTags };
  }, CORNERS);
  console.log(`  радиус 0: проверено элементов ${res.checked}, исключено [data-round] ${res.skipped} (${[...new Set(res.skippedTags)].join(', ') || '—'})`);
  if (res.bad.length > 0) throw new Error(`при радиусе 0 остались скруглённые углы (${res.bad.length}): ${res.bad.slice(0, 10).join('; ')}`);
}

interface RadiusProbe {
  card: number | null;
  tile: number | null;
  dock: number | null;
  navItem: number | null;
  search: { radius: number; height: number } | null;
}

/** Вычисленные радиусы (px) характерных элементов витрины: карточка товара, плитка категории, нижняя панель, пункт панели, поиск. */
async function probeRadii(page: Page): Promise<RadiusProbe> {
  return page.evaluate(() => {
    // Без вложенных именованных функций: esbuild (tsx) вставляет в них __name, которого нет в браузере.
    const selectors = ['[data-testid="product-card"]', '[data-testid="category-tile"]', '[data-testid="bottom-nav"] ul', '[data-testid="bottom-nav"] li a'];
    const [card, tile, dock, navItem] = selectors.map((sel) => {
      const el = document.querySelector(sel);
      return el ? parseFloat(getComputedStyle(el).borderTopLeftRadius) : null;
    });
    const search = document.querySelector('form[role="search"]');
    return {
      card: card ?? null,
      tile: tile ?? null,
      dock: dock ?? null,
      navItem: navItem ?? null,
      search: search ? { radius: parseFloat(getComputedStyle(search).borderTopLeftRadius), height: search.getBoundingClientRect().height } : null,
    };
  });
}

function expectRadius(label: string, actual: number | null, expected: number): void {
  if (actual === null || Math.abs(actual - expected) > 0.01) throw new Error(`${label}: радиус ${actual} px, ожидалось ${expected} px`);
}

/** Радиус по умолчанию (14): витрина получает ровно прежние значения — карточка и плитка 18, панель 22, пункт панели 16 px, поиск — таблетка. */
async function checkDefaultRadii(page: Page): Promise<void> {
  const r = await probeRadii(page);
  console.log(`  радиус 14: карточка ${r.card}, плитка ${r.tile}, нижняя панель ${r.dock}, пункт панели ${r.navItem}, поиск ${r.search?.radius} (высота ${r.search?.height})`);
  expectRadius('карточка товара', r.card, 18);
  expectRadius('плитка категории', r.tile, 18);
  expectRadius('нижняя панель', r.dock, 22);
  expectRadius('пункт нижней панели', r.navItem, 16);
  if (!r.search || r.search.radius < r.search.height / 2) throw new Error(`поиск не таблетка: ${JSON.stringify(r.search)}`);
}

/** Радиус 28: карточка и плитка 28·9/7 = 36 px, нижняя панель упирается в потолок 26 px, пункт панели — в 18 px, поиск остаётся таблеткой. */
async function checkWideRadii(page: Page): Promise<void> {
  const r = await probeRadii(page);
  console.log(`  радиус 28: карточка ${r.card}, плитка ${r.tile}, нижняя панель ${r.dock}, пункт панели ${r.navItem}, поиск ${r.search?.radius} (высота ${r.search?.height})`);
  expectRadius('карточка товара', r.card, 36);
  expectRadius('плитка категории', r.tile, 36);
  expectRadius('нижняя панель', r.dock, 26);
  expectRadius('пункт нижней панели', r.navItem, 18);
  if (!r.search || r.search.radius < r.search.height / 2) throw new Error(`поиск не таблетка: ${JSON.stringify(r.search)}`);
}

// ---- Витрина: шапка магазина и шрифт названия (0034) ----------------------------------------------------

type Measure = { name: string; actual: number; min?: number; max?: number; expect?: number; tolerance?: number };

/** Печатает измеренные значения и падает, если хоть одно вышло за границы. Числа, не взгляд. */
function assertMeasures(screen: string, measures: Measure[]): void {
  const bad: string[] = [];
  const parts: string[] = [];
  for (const m of measures) {
    parts.push(`${m.name}=${Math.round(m.actual * 10) / 10}`);
    const tol = m.tolerance ?? 0.6;
    if (m.expect !== undefined && Math.abs(m.actual - m.expect) > tol) bad.push(`${m.name}: ${m.actual}, ожидалось ${m.expect}±${tol}`);
    if (m.min !== undefined && m.actual < m.min) bad.push(`${m.name}: ${m.actual} < ${m.min}`);
    if (m.max !== undefined && m.actual > m.max) bad.push(`${m.name}: ${m.actual} > ${m.max}`);
  }
  console.log(`  ${screen}: ${parts.join(', ')}`);
  if (bad.length > 0) throw new Error(`${screen}: ${bad.join('; ')}`);
}

interface HeaderBox {
  scrollWidth: number;
  innerWidth: number;
  centerX: number;
  cover: { h: number; bottom: number } | null;
  row: { h: number } | null;
  logo: { w: number; h: number; top: number; bottom: number; cx: number } | null;
  header: { h: number } | null;
}

/** Геометрия шапки в браузере (без вложенных именованных функций: tsx вставил бы в них `__name`). */
async function readHeaderBox(page: Page): Promise<HeaderBox> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const cover = document.querySelector('[data-testid="shop-header-cover"]')?.getBoundingClientRect() ?? null;
    const row = document.querySelector('[data-testid="shop-header-row"]')?.getBoundingClientRect() ?? null;
    const logo = document.querySelector('[data-testid="shop-header-logo"]')?.getBoundingClientRect() ?? null;
    const header = document.querySelector('[data-testid="shop-header"]')?.getBoundingClientRect() ?? null;
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      centerX: document.documentElement.clientWidth / 2,
      cover: cover ? { h: cover.height, bottom: cover.bottom } : null,
      row: row ? { h: row.height } : null,
      logo: logo ? { w: logo.width, h: logo.height, top: logo.top, bottom: logo.bottom, cx: logo.left + logo.width / 2 } : null,
      header: header ? { h: header.height } : null,
    };
  });
}

/** `centered`: лента 120, логотип 72×72 по центру, нижняя часть логотипа ниже ленты. */
async function checkCenteredHeader(page: Page): Promise<void> {
  const b = await readHeaderBox(page);
  if (!b.cover || !b.logo) throw new Error('centered: нет ленты или логотипа');
  assertMeasures('centered', [
    { name: 'лента, px', actual: b.cover.h, expect: 120 },
    { name: 'логотип ширина', actual: b.logo.w, expect: 72 },
    { name: 'логотип высота', actual: b.logo.h, expect: 72 },
    { name: 'центр логотипа − центр экрана', actual: Math.abs(b.logo.cx - b.centerX), max: 1 },
    { name: 'логотип ниже ленты, px (нижние 2/3 → ≥ 24)', actual: b.logo.bottom - b.cover.bottom, min: 24 },
    { name: 'верх логотипа выше низа ленты, px', actual: b.cover.bottom - b.logo.top, min: 24 },
    { name: 'горизонтальная прокрутка, px', actual: b.scrollWidth - b.innerWidth, max: 0 },
  ]);
}

/** `banner`: с обложкой блок 200, без — строка ≤ 72; логотип 40×40. */
async function checkBannerHeader(page: Page): Promise<void> {
  const b = await readHeaderBox(page);
  if (!b.logo) throw new Error('banner: нет логотипа');
  const measures: Measure[] = [
    { name: 'логотип ширина', actual: b.logo.w, expect: 40 },
    { name: 'логотип высота', actual: b.logo.h, expect: 40 },
    { name: 'горизонтальная прокрутка, px', actual: b.scrollWidth - b.innerWidth, max: 0 },
  ];
  if (b.cover) measures.unshift({ name: 'блок обложки, px', actual: b.cover.h, expect: 200 });
  else if (b.row) measures.unshift({ name: 'строка без обложки, px', actual: b.row.h, max: 72 });
  else throw new Error('banner: нет ни блока обложки, ни строки');
  assertMeasures('banner', measures);
  if (b.cover) await checkBannerOverlay(page);
}

/** Подложка «Баннера» (0039): обложки видно ≥ 110 из 200 px, название читается (≥ 3:1), описание тоже (≥ 4,5:1) — по пикселям снимка. */
const BANNER_MIN_VISIBLE_PX = 110;
const BANNER_TITLE_MIN_CONTRAST = 3;
const BANNER_DESCRIPTION_MIN_CONTRAST = 4.5;

async function checkBannerOverlay(page: Page, minVisible = BANNER_MIN_VISIBLE_PX): Promise<void> {
  const f = await measureBannerOverlay(page);
  const rgb = (c: [number, number, number]) => `(${c.map((v) => Math.round(v)).join(',')})`;
  console.log(
    `  подложка: фон под названием ${rgb(f.title.background)}, текст ${rgb(f.title.text)}` +
      (f.description ? `; под описанием ${rgb(f.description.background)}, текст ${rgb(f.description.text)} (α текста ${Math.round(f.description.alpha * 100) / 100})` : '; описания нет') +
      `; видно обложки при α ≤ 25 %: ${f.visibleQuarter} px`,
  );
  const measures: Measure[] = [
    { name: 'обложка видна (α подложки ≤ 50 %), px из 200', actual: f.visibleHalf, min: minVisible },
    { name: `контраст названия, ${f.title.lines} стр., худшая`, actual: Math.round(f.title.worst * 100) / 100, min: BANNER_TITLE_MIN_CONTRAST },
  ];
  if (f.description) measures.push({ name: `контраст описания, ${f.description.lines} стр., худшая`, actual: Math.round(f.description.worst * 100) / 100, min: BANNER_DESCRIPTION_MIN_CONTRAST });
  assertMeasures('banner-подложка', measures);
}

/** `-long`: название влезает в колонку (≤ 2 строки, без выхода за край), не налезает на логотип и кнопку канала, нет прокрутки. */
async function checkLongTitle(page: Page): Promise<void> {
  const r = await page.evaluate(async () => {
    await document.fonts.ready;
    const title = document.querySelector<HTMLElement>('[data-testid="shop-title"]');
    if (!title) return null;
    const cs = getComputedStyle(title);
    const t = title.getBoundingClientRect();
    const others = [document.querySelector('[data-testid="shop-header-logo"]'), document.querySelector('[data-testid="telegram-channel-link"]')];
    let overlap = 0;
    for (const el of others) {
      if (!el) continue;
      const o = el.getBoundingClientRect();
      const w = Math.min(t.right, o.right) - Math.max(t.left, o.left);
      const h = Math.min(t.bottom, o.bottom) - Math.max(t.top, o.top);
      if (w > 0.5 && h > 0.5) overlap += 1;
    }
    return {
      lines: Math.round(t.height / parseFloat(cs.lineHeight)),
      overflowX: title.scrollWidth - title.clientWidth,
      right: t.right,
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      overlap,
      fontSize: parseFloat(cs.fontSize),
    };
  });
  if (!r) throw new Error('long: нет названия магазина');
  assertMeasures('long', [
    { name: 'строк названия', actual: r.lines, max: 2 },
    { name: 'название шире колонки, px', actual: r.overflowX, max: 0 },
    { name: 'правый край названия внутри экрана, px', actual: r.innerWidth - r.right, min: 0 },
    { name: 'пересечений с логотипом и кнопкой', actual: r.overlap, max: 0 },
    { name: 'горизонтальная прокрутка, px', actual: r.scrollWidth - r.innerWidth, max: 0 },
    { name: 'кегль названия, px', actual: r.fontSize, min: 1 },
  ]);
}

const TITLE_FAMILIES = ['Title Manrope', 'Title Playfair', 'Title Unbounded', 'Title Oswald'];

/** Название набрано нужным шрифтом: `font-family` начинается со служебного семейства, загружены файлы только этого семейства. */
function checkTitleFont(family: string): (page: Page) => Promise<void> {
  return async (page) => {
    const r = await page.evaluate(
      async (args: { family: string; families: string[] }) => {
        await document.fonts.ready;
        const title = document.querySelector<HTMLElement>('[data-testid="shop-title"]');
        const cs = title ? getComputedStyle(title) : null;
        const loaded: string[] = [];
        document.fonts.forEach((f) => {
          if (f.status === 'loaded') loaded.push(f.family.replaceAll('"', ''));
        });
        return {
          attr: title?.getAttribute('data-title-font') ?? null,
          familyList: cs?.fontFamily ?? '',
          weight: cs?.fontWeight ?? '',
          size: cs ? parseFloat(cs.fontSize) : 0,
          loadedOwn: loaded.filter((f) => f === args.family).length,
          loadedForeign: loaded.filter((f) => args.families.includes(f) && f !== args.family),
        };
      },
      { family, families: TITLE_FAMILIES },
    );
    console.log(`  шрифт: font-family=${r.familyList.slice(0, 40)}…, вес ${r.weight}, кегль ${Math.round(r.size * 10) / 10}, загружено файлов «${family}»: ${r.loadedOwn}`);
    if (!r.familyList.replaceAll('"', '').startsWith(family)) throw new Error(`font-family названия «${r.familyList}», ожидалось «${family}…»`);
    if (r.loadedOwn < 1) throw new Error(`ни один файл шрифта «${family}» не загружен (document.fonts)`);
    if (r.loadedForeign.length > 0) throw new Error(`загружены чужие шрифты названия: ${r.loadedForeign.join(', ')}`);
  };
}

/** Прямая шапка: геометрия + ни одного скруглённого угла. */
const sharpAnd = (check: (page: Page) => Promise<void>) => async (page: Page) => {
  await check(page);
  await checkSquareStorefront(page);
};

/** Экраны главной витрины с шапкой и шрифтом названия (`vpOnly`: верх страницы; остальное снимают `storefront-home*`). */
function headerScreens(): ScreenDef[] {
  const base = { area: 'storefront', path: `${front}/`, auth: false, themed: true, vpOnly: true, ready: '[data-testid="shop-title"]' } as const;
  const font = (id: 'manrope' | 'playfair' | 'unbounded' | 'oswald', family: string, prefix: string): ScreenDef => ({
    ...base,
    name: `storefront-home-font-${id}`,
    title: `Витрина: название магазина шрифтом «${family.replace('Title ', '')}» (шапка classic; проверка семейства и загруженных файлов)`,
    mock: { storefront: { titleFont: id } },
    expectWoff2: [prefix],
    prepare: checkTitleFont(family),
  });
  // Самая узкая колонка названия — шапка classic на 320 px (около 186 px): на ней проверяется, что 24-буквенное слово переносится и влезает.
  const fontLong = (id: 'manrope' | 'playfair' | 'unbounded' | 'oswald', family: string, prefix: string): ScreenDef => ({
    ...base,
    name: `storefront-home-font-${id}-long`,
    title: `Витрина: «${family.replace('Title ', '')}», classic, длинное название со словом из 24 букв (замер масштаба на 320)`,
    mock: { storefront: { titleFont: id, longName: true } },
    expectWoff2: [prefix],
    prepare: async (page) => {
      await checkTitleFont(family)(page);
      await checkLongTitle(page);
    },
  });
  return [
    {
      ...base,
      name: 'storefront-home-header-centered',
      title: 'Витрина: шапка «По центру» с обложкой (лента 120, логотип 72 по центру)',
      mock: { storefront: { header: 'centered' } },
      prepare: checkCenteredHeader,
    },
    {
      ...base,
      name: 'storefront-home-header-centered-nocover',
      title: 'Витрина: шапка «По центру» без обложки (градиент card → background)',
      mock: { storefront: { header: 'centered', cover: 'none' } },
      prepare: checkCenteredHeader,
    },
    {
      ...base,
      name: 'storefront-home-header-banner',
      title: 'Витрина: шапка «Баннер» с обложкой (блок 200, логотип 40)',
      mock: { storefront: { header: 'banner' } },
      prepare: checkBannerHeader,
    },
    {
      ...base,
      name: 'storefront-home-header-banner-nocover',
      title: 'Витрина: шапка «Баннер» без обложки (компактная строка ≤ 72)',
      mock: { storefront: { header: 'banner', cover: 'none' } },
      prepare: checkBannerHeader,
    },
    {
      ...base,
      name: 'storefront-home-header-banner-lightcover',
      title: 'Витрина: «Баннер» на почти белой обложке — читаемость названия на подложке',
      mock: { storefront: { header: 'banner', cover: 'light' } },
      prepare: checkBannerHeader,
    },
    {
      ...base,
      name: 'storefront-home-header-banner-darkcover',
      title: 'Витрина: «Баннер» на почти чёрной обложке — читаемость названия на подложке',
      mock: { storefront: { header: 'banner', cover: 'dark' } },
      prepare: checkBannerHeader,
    },
    font('manrope', 'Title Manrope', 'manrope-'),
    font('playfair', 'Title Playfair', 'playfair-display-'),
    font('unbounded', 'Title Unbounded', 'unbounded-'),
    font('oswald', 'Title Oswald', 'oswald-'),
    fontLong('manrope', 'Title Manrope', 'manrope-'),
    fontLong('playfair', 'Title Playfair', 'playfair-display-'),
    fontLong('unbounded', 'Title Unbounded', 'unbounded-'),
    fontLong('oswald', 'Title Oswald', 'oswald-'),
    {
      ...base,
      name: 'storefront-home-header-banner-long',
      title: 'Витрина: «Баннер», шрифт Unbounded, название ~50 знаков со словом из 24 букв, описание на 3+ строки (320/360/390 без прокрутки)',
      mock: { storefront: { header: 'banner', titleFont: 'unbounded', longName: true } },
      expectWoff2: ['unbounded-'],
      prepare: async (page) => {
        await checkBannerHeader(page);
        await checkLongTitle(page);
      },
    },
    {
      ...base,
      name: 'storefront-home-header-centered-sharp',
      title: 'Витрина: «По центру» при радиусе 0 — ни одного скруглённого угла, кроме [data-round]',
      mock: { design: 'sharp', storefront: { header: 'centered' } },
      prepare: sharpAnd(checkCenteredHeader),
    },
    {
      ...base,
      name: 'storefront-home-header-banner-sharp',
      title: 'Витрина: «Баннер» при радиусе 0 — ни одного скруглённого угла, кроме [data-round]',
      mock: { design: 'sharp', storefront: { header: 'banner' } },
      prepare: sharpAnd(checkBannerHeader),
    },
  ];
}

// ---- Витрина: виды категорий «чипы» и «иконки» (0035) ----------------------------------------------------

type RailKind = 'chip' | 'icon';

/** Что видно на ленте категорий (числа, снятые в браузере). Без вложенных именованных функций: tsx вставил бы в них `__name`. */
async function probeRail(page: Page, kind: RailKind) {
  return page.evaluate(async (k: RailKind) => {
    await document.fonts.ready;
    const rail = document.querySelector<HTMLElement>('ul[aria-label="Категории"]');
    if (!rail) return null;
    const items = [...rail.querySelectorAll<HTMLElement>(`[data-testid="category-${k}"]`)];
    const rr = rail.getBoundingClientRect();
    const boxes = items.map((el) => el.getBoundingClientRect());
    const pressed = items.filter((el) => el.getAttribute('aria-pressed') === 'true');
    const pb = pressed[0]?.getBoundingClientRect();
    const pictures = k === 'icon' ? items.map((el) => el.querySelector<HTMLElement>(':scope > span[aria-hidden="true"]')) : [];
    const pictureBoxes = pictures.map((el) => el?.getBoundingClientRect());
    const radii = pictures.map((el) => (el ? parseFloat(getComputedStyle(el).borderTopLeftRadius) : 0));
    const lines = k === 'icon' ? items.map((el) => el.querySelector<HTMLElement>('.line-clamp-2')).map((el) => (el ? Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)) : 0)) : [];
    const cs = getComputedStyle(rail);
    return {
      count: items.length,
      minW: Math.min(...boxes.map((b) => b.width)),
      maxW: Math.max(...boxes.map((b) => b.width)),
      minH: Math.min(...boxes.map((b) => b.height)),
      maxH: Math.max(...boxes.map((b) => b.height)),
      small: boxes.filter((b) => b.width < 44 || b.height < 44).length,
      pressed: pressed.length,
      overflow: rail.scrollWidth - rail.clientWidth,
      scrollLeft: rail.scrollLeft,
      inside: pb ? Math.min(pb.left - rr.left, rr.right - pb.right) : null,
      images: items.reduce((n, el) => n + el.querySelectorAll('img').length, 0),
      requests: performance.getEntriesByType('resource').filter((e) => /\/category-[^/?]*(\?|$)/.test(e.name)).length,
      pictureMinW: Math.min(...pictureBoxes.map((b) => b?.width ?? 0)),
      pictureMaxW: Math.max(...pictureBoxes.map((b) => b?.width ?? 0)),
      pictureMinH: Math.min(...pictureBoxes.map((b) => b?.height ?? 0)),
      pictureMaxH: Math.max(...pictureBoxes.map((b) => b?.height ?? 0)),
      radiusMin: Math.min(...radii),
      radiusMax: Math.max(...radii),
      letters: rail.querySelectorAll('[data-testid="category-icon-letter"]').length,
      maxLines: Math.max(0, ...lines),
      overflowAuto: cs.overflowX === 'auto' ? 1 : 0,
      scrollbarHidden: cs.scrollbarWidth === 'none' ? 1 : 0,
      snapX: cs.scrollSnapType.startsWith('x') ? 1 : 0,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  }, kind);
}

interface RailExpect {
  /** Сколько элементов в ленте (у чипов — вместе с «Все»). */
  count: number;
  /** Много категорий: лента прокручивается внутри себя, выбранный (последний) элемент прокручен в видимую область. */
  many?: boolean;
  /** Сколько элементов нажато (aria-pressed). */
  pressed: number;
  /** Сколько плашек с буквой (иконки без фото). */
  letters?: number;
  /** Радиус 0: фото-иконки квадратные. */
  sharp?: boolean;
}

/** Лента чипов: высота 44, прокрутка только ленты, выбранный чип в видимой области, ни одной картинки, лента не обрезает фокус. */
function checkChips(exp: RailExpect): (page: Page) => Promise<void> {
  return async (page) => {
    const r = await probeRail(page, 'chip');
    if (!r) throw new Error('chips: нет ленты категорий');
    const measures: Measure[] = [
      { name: 'чипов', actual: r.count, expect: exp.count },
      { name: 'высота чипа, min', actual: r.minH, expect: 44 },
      { name: 'высота чипа, max', actual: r.maxH, expect: 44 },
      { name: 'нажатых', actual: r.pressed, expect: exp.pressed },
      { name: 'картинок внутри чипов', actual: r.images, expect: 0 },
      { name: 'запросов фото категорий', actual: r.requests, expect: 0 },
      { name: 'целей меньше 44×44', actual: r.small, expect: 0 },
      { name: 'лента: overflow-x auto', actual: r.overflowAuto, expect: 1 },
      { name: 'лента: полоса прокрутки скрыта', actual: r.scrollbarHidden, expect: 1 },
      { name: 'лента: scroll-snap по x', actual: r.snapX, expect: 1 },
      { name: 'горизонтальная прокрутка страницы, px', actual: r.pageOverflow, max: 0 },
    ];
    if (exp.many) {
      measures.push({ name: 'лента шире своей рамки, px', actual: r.overflow, min: 1 });
      measures.push({ name: 'прокрутка ленты, px', actual: r.scrollLeft, min: 1 });
      measures.push({ name: 'выбранный чип внутри ленты, запас px', actual: r.inside ?? -1, min: 15 });
    }
    assertMeasures('chips', measures);
  };
}

/** Лента иконок: фото 64×64, элемент 72, круг (радиус ≥ 32) или квадрат при радиусе 0, плашки с буквой, подписи ≤ 2 строк. */
function checkIcons(exp: RailExpect): (page: Page) => Promise<void> {
  return async (page) => {
    const r = await probeRail(page, 'icon');
    if (!r) throw new Error('icons: нет ленты категорий');
    const measures: Measure[] = [
      { name: 'иконок', actual: r.count, expect: exp.count },
      { name: 'ширина элемента, min', actual: r.minW, expect: 72 },
      { name: 'ширина элемента, max', actual: r.maxW, expect: 72 },
      { name: 'фото ширина, min', actual: r.pictureMinW, expect: 64 },
      { name: 'фото ширина, max', actual: r.pictureMaxW, expect: 64 },
      { name: 'фото высота, min', actual: r.pictureMinH, expect: 64 },
      { name: 'фото высота, max', actual: r.pictureMaxH, expect: 64 },
      exp.sharp ? { name: 'радиус фото (0 — квадрат), max', actual: r.radiusMax, expect: 0 } : { name: 'радиус фото (круг ≥ 32), min', actual: r.radiusMin, min: 32 },
      { name: 'плашек с буквой', actual: r.letters, expect: exp.letters ?? 0 },
      { name: 'нажатых', actual: r.pressed, expect: exp.pressed },
      { name: 'подпись, строк (≤ 2)', actual: r.maxLines, max: 2 },
      { name: 'целей меньше 44×44', actual: r.small, expect: 0 },
      { name: 'лента: overflow-x auto', actual: r.overflowAuto, expect: 1 },
      { name: 'лента: полоса прокрутки скрыта', actual: r.scrollbarHidden, expect: 1 },
      { name: 'лента: scroll-snap по x', actual: r.snapX, expect: 1 },
      { name: 'горизонтальная прокрутка страницы, px', actual: r.pageOverflow, max: 0 },
    ];
    if (exp.many) {
      measures.push({ name: 'лента шире своей рамки, px', actual: r.overflow, min: 1 });
      measures.push({ name: 'прокрутка ленты, px', actual: r.scrollLeft, min: 1 });
      measures.push({ name: 'выбранная иконка внутри ленты, запас px', actual: r.inside ?? -1, min: 15 });
    }
    assertMeasures('icons', measures);
  };
}

/** Клавиша Tab до первого элемента ленты: фокус виден (`:focus-visible`), лента не обрезает кольцо (запас сверху и снизу ≥ 4 px). */
function tabToFirstItem(kind: RailKind): (page: Page) => Promise<void> {
  return async (page) => {
    let reached = false;
    for (let i = 0; i < 25 && !reached; i += 1) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate((k: RailKind) => document.activeElement?.getAttribute('data-testid') === `category-${k}`, kind);
    }
    if (!reached) throw new Error('Tab не дошёл до ленты категорий за 25 нажатий');
    const f = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const rail = el.closest('ul[aria-label="Категории"]') as HTMLElement;
      const a = el.getBoundingClientRect();
      const b = rail.getBoundingClientRect();
      return { visible: el.matches(':focus-visible') ? 1 : 0, top: a.top - b.top, bottom: b.bottom - a.bottom, left: a.left - b.left };
    });
    assertMeasures('focus', [
      { name: ':focus-visible', actual: f.visible, expect: 1 },
      { name: 'запас сверху до края ленты, px', actual: f.top, min: 4 },
      { name: 'запас снизу до края ленты, px', actual: f.bottom, min: 4 },
      { name: 'отступ слева до края ленты, px', actual: f.left, min: 4 },
    ]);
  };
}

/** Экраны главной витрины с видами категорий (`vpOnly`: верх страницы). Штатные категории: Чай, Кофе, Посуда; «много» — 14. */
function categoryScreens(): ScreenDef[] {
  const base = { area: 'storefront', auth: false, themed: true, vpOnly: true, expectWoff2: [] } as const;
  const chips = { ...base, ready: '[data-testid="category-chip"]', expectNoCategoryImages: true } as const;
  const icons = { ...base, ready: '[data-testid="category-icon"]' } as const;
  const both = (...checks: Array<(page: Page) => Promise<void>>) => async (page: Page) => {
    for (const check of checks) await check(page);
  };
  const MANY = { count: 14, many: true } as const;
  return [
    {
      ...chips,
      name: 'storefront-home-categories-chips',
      title: 'Витрина: категории «чипы» (Все, Чай, Кофе, Посуда), ничего не выбрано — активен «Все»',
      path: `${front}/`,
      mock: { storefront: { categories: 'chips' } },
      prepare: checkChips({ count: 4, pressed: 1 }),
    },
    {
      ...chips,
      name: 'storefront-home-categories-chips-selected',
      title: 'Витрина: «чипы», выбран «Чай» (заливка --primary)',
      path: `${front}/?category=tea`,
      mock: { storefront: { categories: 'chips' } },
      prepare: checkChips({ count: 4, pressed: 1 }),
    },
    {
      ...chips,
      name: 'storefront-home-categories-chips-many',
      title: 'Витрина: «чипы», 15 чипов с длинными названиями; выбрана последняя категория — лента прокручена к ней',
      path: `${front}/?category=${LAST_MANY_CATEGORY_SLUG}`,
      mock: { storefront: { categories: 'chips', manyCategories: true } },
      prepare: checkChips({ count: 15, pressed: 1, many: true }),
    },
    {
      ...chips,
      name: 'storefront-home-categories-chips-sharp',
      title: 'Витрина: «чипы» при радиусе 0 — квадратные чипы, ни одного скруглённого угла, кроме [data-round]',
      path: `${front}/`,
      mock: { design: 'sharp', storefront: { categories: 'chips', manyCategories: true } },
      prepare: both(checkChips({ count: 15, pressed: 1 }), checkSquareStorefront),
    },
    {
      ...chips,
      name: 'storefront-home-categories-chips-focus',
      title: 'Витрина: «чипы», фокус клавишей Tab на первом чипе — кольцо не обрезано лентой',
      path: `${front}/`,
      mock: { storefront: { categories: 'chips' } },
      prepare: both(checkChips({ count: 4, pressed: 1 }), tabToFirstItem('chip')),
    },
    {
      ...icons,
      name: 'storefront-home-categories-icons',
      title: 'Витрина: категории «иконки» (Чай, Кофе, Посуда), ничего не выбрано',
      path: `${front}/`,
      mock: { storefront: { categories: 'icons' } },
      prepare: checkIcons({ count: 3, pressed: 0 }),
    },
    {
      ...icons,
      name: 'storefront-home-categories-icons-selected',
      title: 'Витрина: «иконки», выбран «Кофе» (кольцо 2 px и подпись ярче)',
      path: `${front}/?category=coffee`,
      mock: { storefront: { categories: 'icons' } },
      prepare: checkIcons({ count: 3, pressed: 1 }),
    },
    {
      ...icons,
      name: 'storefront-home-categories-icons-many',
      title: 'Витрина: «иконки», 14 категорий, длинные подписи, одна без фото (плашка с буквой); выбрана последняя — лента прокручена к ней',
      path: `${front}/?category=${LAST_MANY_CATEGORY_SLUG}`,
      mock: { storefront: { categories: 'icons', manyCategories: true } },
      prepare: checkIcons({ ...MANY, pressed: 1, letters: 1 }),
    },
    {
      ...icons,
      name: 'storefront-home-categories-icons-sharp',
      title: 'Витрина: «иконки» при радиусе 0 — квадратные фото и плашка с буквой, ни одного скруглённого угла, кроме [data-round]',
      path: `${front}/`,
      mock: { design: 'sharp', storefront: { categories: 'icons', manyCategories: true } },
      prepare: both(checkIcons({ count: 14, pressed: 0, letters: 1, sharp: true }), checkSquareStorefront),
    },
    {
      ...icons,
      name: 'storefront-home-categories-icons-focus',
      title: 'Витрина: «иконки», фокус клавишей Tab на первой иконке — кольцо не обрезано лентой',
      path: `${front}/`,
      mock: { storefront: { categories: 'icons' } },
      prepare: both(checkIcons({ count: 3, pressed: 0 }), tabToFirstItem('icon')),
    },
  ];
}

// ---- Витрина: виды каталога «список» и «крупные карточки» (0036) --------------------------------------------

/** Что видно в списке товаров (числа, снятые в браузере). Без вложенных именованных функций: tsx вставил бы в них `__name`. */
async function probeCatalog(page: Page) {
  return page.evaluate(async () => {
    await document.fonts.ready;
    const grid = document.querySelector<HTMLElement>('[data-testid="product-grid"]');
    if (!grid) return null;
    const cards = [...grid.querySelectorAll<HTMLElement>('[data-testid="product-card"]')];
    const cardBoxes = cards.map((c) => c.getBoundingClientRect());
    const buttons = cards.map((c) => c.querySelector<HTMLButtonElement>('[data-testid="quick-add"]'));
    const buttonBoxes = buttons.map((b) => b?.getBoundingClientRect());
    const titles = cards.map((c) => c.querySelector<HTMLElement>('h3'));
    const titleBoxes = titles.map((t) => t?.getBoundingClientRect());
    // Миниатюра — само изображение (первый потомок обёртки), а не обёртка: та могла бы растянуться по высоте строки.
    const thumbBoxes = cards.map((c) => c.querySelector('[data-testid="product-card-thumb"]')?.firstElementChild?.getBoundingClientRect());
    const photoBoxes = cards.map((c) => c.querySelector('[data-testid="product-card-photo"]')?.firstElementChild?.getBoundingClientRect());
    // flatMap вместо вспомогательной функции: tsx вставил бы в именованную стрелку вызов `__name`, которого нет в браузере.
    return {
      innerWidth: window.innerWidth,
      count: cards.length,
      kind: grid.getAttribute('data-catalog') ?? 'grid',
      columns: new Set(cardBoxes.map((b) => Math.round(b.left))).size,
      cardMinH: Math.min(...cardBoxes.map((b) => b.height)),
      btnMinW: Math.min(...buttonBoxes.flatMap((b) => (b ? [b.width] : []))),
      btnMinH: Math.min(...buttonBoxes.flatMap((b) => (b ? [b.height] : []))),
      btnMaxH: Math.max(...buttonBoxes.flatMap((b) => (b ? [b.height] : []))),
      // Кнопка заполняет обёртку с полями p-4 (рамка карточки 1 px — не в счёт): ширина обёртки минус 32.
      btnWidthDelta: Math.max(0, ...buttons.flatMap((b) => (b?.parentElement ? [Math.abs(b.getBoundingClientRect().width - (b.parentElement.getBoundingClientRect().width - 32))] : []))),
      thumbMinW: Math.min(...thumbBoxes.flatMap((b) => (b ? [b.width] : []))),
      thumbMaxW: Math.max(...thumbBoxes.flatMap((b) => (b ? [b.width] : []))),
      thumbMinH: Math.min(...thumbBoxes.flatMap((b) => (b ? [b.height] : []))),
      thumbMaxH: Math.max(...thumbBoxes.flatMap((b) => (b ? [b.height] : []))),
      ratioMin: Math.min(...photoBoxes.flatMap((b) => (b ? [b.width / b.height] : []))),
      ratioMax: Math.max(...photoBoxes.flatMap((b) => (b ? [b.width / b.height] : []))),
      maxTitleLines: Math.max(0, ...titles.map((t) => (t ? Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)) : 0))),
      titleOverlapsButton: cards.filter((_, i) => {
        const t = titleBoxes[i];
        const b = buttonBoxes[i];
        if (!t || !b) return false;
        return Math.min(t.right, b.right) - Math.max(t.left, b.left) > 0.5 && Math.min(t.bottom, b.bottom) - Math.max(t.top, b.top) > 0.5;
      }).length,
      disabled: buttons.filter((b) => b?.disabled).length,
      soldOutTexts: grid.querySelectorAll('[data-testid="product-card-soldout"]').length,
      soldOutBadges: grid.querySelectorAll('[data-testid="product-card-photo"] > span').length,
      moreButton: [...document.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Показать ещё') ? 1 : 0,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
}

interface CatalogExpect {
  kind: 'list' | 'large';
  /** Число карточек на странице (первая страница — 20 из 26). */
  count: number;
  /** Много товаров: больше одной страницы — есть «Показать ещё». */
  more?: boolean;
}

/** `list`: миниатюра 88×88, строка ≥ 112, кнопка 44×44 (от 640 — шире), название ≤ 2 строк и не под кнопкой, «Нет в наличии» — отключённая кнопка и строка. */
function checkCatalog(exp: CatalogExpect): (page: Page) => Promise<void> {
  return async (page) => {
    const r = await probeCatalog(page);
    if (!r) throw new Error('catalog: нет контейнера product-grid');
    const common: Measure[] = [
      { name: 'карточек', actual: r.count, expect: exp.count },
      { name: 'вид (data-catalog)', actual: r.kind === exp.kind ? 1 : 0, expect: 1 },
      { name: 'кнопка «В корзину», высота min', actual: r.btnMinH, expect: 44 },
      { name: 'кнопка «В корзину», высота max', actual: r.btnMaxH, expect: 44 },
      { name: 'название, строк (≤ 2)', actual: r.maxTitleLines, max: 2 },
      { name: 'название под кнопкой, карточек', actual: r.titleOverlapsButton, expect: 0 },
      { name: 'отключённых кнопок (товар без наличия)', actual: r.disabled, expect: 1 },
      { name: '«Показать ещё» (1 — есть)', actual: r.moreButton, expect: exp.more ? 1 : 0 },
      { name: 'горизонтальная прокрутка страницы, px', actual: r.pageOverflow, max: 0 },
    ];
    if (exp.kind === 'list') {
      assertMeasures('list', [
        ...common,
        { name: 'миниатюра ширина, min', actual: r.thumbMinW, expect: 88 },
        { name: 'миниатюра ширина, max', actual: r.thumbMaxW, expect: 88 },
        { name: 'миниатюра высота, min', actual: r.thumbMinH, expect: 88 },
        { name: 'миниатюра высота, max', actual: r.thumbMaxH, expect: 88 },
        { name: 'высота строки, min (≥ 112)', actual: r.cardMinH, min: 111.5 },
        { name: 'кнопка, ширина min (≥ 44)', actual: r.btnMinW, min: 43.5 },
        { name: 'строк «Нет в наличии» под названием', actual: r.soldOutTexts, expect: 1 },
        { name: 'плашек «Нет в наличии» на миниатюре', actual: r.soldOutBadges, expect: 0 },
        { name: 'колонок', actual: r.columns, expect: 1 },
      ]);
    } else {
      assertMeasures('large', [
        ...common,
        { name: 'фото 4:3 (ширина/высота), min', actual: r.ratioMin, expect: 4 / 3, tolerance: 0.01 },
        { name: 'фото 4:3 (ширина/высота), max', actual: r.ratioMax, expect: 4 / 3, tolerance: 0.01 },
        { name: 'кнопка уже/шире поля карточки на, px (0 — на всю ширину внутри p-4)', actual: r.btnWidthDelta, max: 1 },
        { name: 'плашек «Нет в наличии» на фото', actual: r.soldOutBadges, expect: 1 },
        { name: 'колонок (1 до 640, 2 от 640)', actual: r.columns, expect: r.innerWidth >= 640 ? 2 : 1 },
      ]);
    }
  };
}

/** Клавиша Tab до ссылки первой карточки: ссылка в фокусе по `:focus-visible`, карточка обведена контуром ≥ 2 px и видна на экране. */
async function tabToFirstCard(page: Page): Promise<void> {
  let reached = false;
  for (let i = 0; i < 40 && !reached; i += 1) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'product-card-link');
  }
  if (!reached) throw new Error('Tab не дошёл до ссылки первой карточки за 40 нажатий');
  const f = await page.evaluate(() => {
    const link = document.activeElement as HTMLElement;
    const card = link.closest<HTMLElement>('[data-testid="product-card"]')!;
    const cs = getComputedStyle(card);
    const box = card.getBoundingClientRect();
    return { visible: link.matches(':focus-visible') ? 1 : 0, outline: cs.outlineStyle === 'none' ? 0 : parseFloat(cs.outlineWidth), top: box.top, bottom: window.innerHeight - box.bottom };
  });
  assertMeasures('focus', [
    { name: ':focus-visible у ссылки', actual: f.visible, expect: 1 },
    { name: 'контур карточки, px (≥ 2)', actual: f.outline, min: 2 },
    { name: 'карточка на экране: верх, px (≥ 0)', actual: f.top, min: 0 },
  ]);
}

/** Экраны главной витрины с видами каталога. Снимок начинается с заголовка списка (`keepScroll`): иначе товары остаются под шапкой и категориями. */
function catalogScreens(): ScreenDef[] {
  const scrollToList = async (page: Page) => {
    await page.evaluate(() => {
      document.getElementById('products-title')?.scrollIntoView({ block: 'start' });
      window.scrollBy(0, -16);
    });
  };
  const base = { area: 'storefront', path: `${front}/`, auth: false, themed: true, vpOnly: true, keepScroll: true, expectWoff2: [], ready: '[data-testid="product-card"]' } as const;
  const run = (exp: CatalogExpect, ...more: Array<(page: Page) => Promise<void>>) => async (page: Page) => {
    await scrollToList(page);
    await checkCatalog(exp)(page);
    for (const step of more) await step(page);
  };
  const LIST = { kind: 'list', count: 10 } as const;
  const LARGE = { kind: 'large', count: 10 } as const;
  return [
    {
      ...base,
      name: 'storefront-home-catalog-list',
      title: 'Витрина: каталог «список» (10 товаров: длинное название со скидкой, без фото, «Нет в наличии», длинные цены со скидкой)',
      mock: { storefront: { catalog: 'list', products: 'varied' } },
      prepare: run(LIST),
    },
    {
      ...base,
      name: 'storefront-home-catalog-large',
      title: 'Витрина: каталог «крупные карточки» (те же 10 товаров)',
      mock: { storefront: { catalog: 'large', products: 'varied' } },
      prepare: run(LARGE),
    },
    {
      ...base,
      name: 'storefront-home-catalog-list-many',
      title: 'Витрина: «список», 26 товаров — на странице 20 и «Показать ещё» (проверяется числом, не прокруткой)',
      mock: { storefront: { catalog: 'list', products: 'many' } },
      prepare: run({ kind: 'list', count: 20, more: true }),
    },
    {
      ...base,
      name: 'storefront-home-catalog-large-many',
      title: 'Витрина: «крупные карточки», 26 товаров — на странице 20 и «Показать ещё»',
      mock: { storefront: { catalog: 'large', products: 'many' } },
      prepare: run({ kind: 'large', count: 20, more: true }),
    },
    {
      ...base,
      name: 'storefront-home-catalog-list-sharp',
      title: 'Витрина: «список» при радиусе 0 — ни одного скруглённого угла, кроме [data-round]',
      mock: { design: 'sharp', storefront: { catalog: 'list', products: 'varied' } },
      prepare: run(LIST, checkSquareStorefront),
    },
    {
      ...base,
      name: 'storefront-home-catalog-large-sharp',
      title: 'Витрина: «крупные карточки» при радиусе 0 — ни одного скруглённого угла, кроме [data-round]',
      mock: { design: 'sharp', storefront: { catalog: 'large', products: 'varied' } },
      prepare: run(LARGE, checkSquareStorefront),
    },
    {
      ...base,
      name: 'storefront-home-catalog-list-focus',
      title: 'Витрина: «список», фокус клавишей Tab на ссылке первой карточки — карточка обведена контуром',
      mock: { storefront: { catalog: 'list', products: 'varied' } },
      prepare: run(LIST, tabToFirstCard),
    },
    {
      ...base,
      name: 'storefront-home-catalog-large-focus',
      title: 'Витрина: «крупные карточки», фокус клавишей Tab на ссылке первой карточки — карточка обведена контуром',
      mock: { storefront: { catalog: 'large', products: 'varied' } },
      prepare: run(LARGE, tabToFirstCard),
    },
  ];
}

// ---- Витрина: сочетания вариантов (0039) -----------------------------------------------------------------------------------

/** Страница без горизонтальной прокрутки. */
async function checkNoHorizontalScroll(page: Page): Promise<void> {
  const r = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
  assertMeasures('страница', [{ name: 'горизонтальная прокрутка, px', actual: r.scrollWidth - r.innerWidth, max: 0 }]);
}

/** Радиус карточки, снятый с токена `--sf-radius-card` через пробный элемент внутри сцены (значение зависит от радиуса темы магазина). */
async function readCardRadiusToken(page: Page): Promise<number> {
  return page.evaluate(() => {
    const scene = document.querySelector('.storefront-scene');
    if (!scene) return -1;
    const probe = document.createElement('div');
    probe.style.borderRadius = 'var(--sf-radius-card)';
    probe.style.width = '10px';
    probe.style.height = '10px';
    scene.appendChild(probe);
    const radius = parseFloat(getComputedStyle(probe).borderTopLeftRadius);
    probe.remove();
    return radius;
  });
}

/**
 * Страницы, которых варианты не касаются (товар, профиль, корзина): шапки магазина на них нет, название не набрано шрифтом названия,
 * файлы шрифтов названия не загружены (`expectWoff2: []` у экрана), радиус карточки — от токена (`radius` px), горизонтальной прокрутки нет.
 */
function checkPageUntouched(radius: number): (page: Page) => Promise<void> {
  return async (page) => {
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const r = await page.evaluate(() => {
      const headings = [...document.querySelectorAll('h1, h2, h3')].map((h) => getComputedStyle(h).fontFamily.replaceAll('"', ''));
      const loaded = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replaceAll('"', ''));
      return {
        header: document.querySelectorAll('[data-testid="shop-header"]').length,
        titleFonts: headings.filter((f) => f.startsWith('Title ')).length,
        headings: headings.length,
        loadedTitleFonts: loaded.filter((f) => f.startsWith('Title ')).length,
      };
    });
    const token = await readCardRadiusToken(page);
    assertMeasures('страница без вариантов', [
      { name: 'шапок магазина', actual: r.header, expect: 0 },
      { name: 'заголовков со шрифтом названия', actual: r.titleFonts, expect: 0 },
      { name: 'загружено шрифтов названия', actual: r.loadedTitleFonts, expect: 0 },
      { name: 'радиус карточки (токен), px', actual: token, expect: radius },
    ]);
    await checkNoHorizontalScroll(page);
  };
}

/** Радиус 28 (`-wide`) на главной со списком: нижняя панель упирается в потолок 26 px, пункт панели — 18, карточка списка — 36, поиск — таблетка. */
async function checkWideCardDockAndSearch(page: Page): Promise<void> {
  const r = await probeRadii(page);
  console.log(`  радиус 28: карточка ${r.card}, нижняя панель ${r.dock}, пункт панели ${r.navItem}, поиск ${r.search?.radius} (высота ${r.search?.height})`);
  expectRadius('карточка товара (токен)', r.card, 36);
  expectRadius('нижняя панель', r.dock, 26);
  expectRadius('пункт нижней панели', r.navItem, 18);
  if (!r.search || r.search.radius < r.search.height / 2) throw new Error(`поиск не таблетка: ${JSON.stringify(r.search)}`);
}

/** Умолчания «плитки» и «сетка»: три плитки, ни одного чипа и ни одной иконки, у списка товаров нет `data-catalog`, две колонки и больше. */
async function checkDefaultTilesAndGrid(page: Page): Promise<void> {
  const r = await page.evaluate(() => {
    const grid = document.querySelector('[data-testid="product-grid"]');
    const style = grid ? getComputedStyle(grid) : null;
    return {
      tiles: document.querySelectorAll('[data-testid="category-tile"]').length,
      foreign: document.querySelectorAll('[data-testid="category-chip"], [data-testid="category-icon"]').length,
      catalogAttr: grid?.hasAttribute('data-catalog') ? 1 : 0,
      columns: style && style.display === 'grid' ? style.gridTemplateColumns.split(' ').filter(Boolean).length : 0,
    };
  });
  assertMeasures('плитки и сетка', [
    { name: 'плиток категорий', actual: r.tiles, expect: 3 },
    { name: 'чипов и иконок', actual: r.foreign, expect: 0 },
    { name: 'data-catalog у списка товаров (0 — нет)', actual: r.catalogAttr, expect: 0 },
    { name: 'колонок сетки', actual: r.columns, min: 2 },
  ]);
}

/** Плашка DEMO: на месте, высота 32, не шире экрана; страница не шире окна. */
async function checkDemoBanner(page: Page): Promise<void> {
  const r = await page.evaluate(() => {
    const banner = document.querySelector('[data-testid="demo-banner"]')?.getBoundingClientRect();
    return { present: banner ? 1 : 0, height: banner?.height ?? 0, overflow: banner ? banner.right - window.innerWidth : 0 };
  });
  assertMeasures('плашка DEMO', [
    { name: 'плашка на месте', actual: r.present, expect: 1 },
    { name: 'высота плашки, px', actual: r.height, expect: 32 },
    { name: 'плашка шире окна, px', actual: r.overflow, max: 0 },
  ]);
  await checkNoHorizontalScroll(page);
}

/** «В корзину» у первого доступного товара: открывается лист выбора, он внутри сцены, не шире окна, кнопка «Добавить» не меньше 44×44. */
async function openQuickAddSheet(page: Page): Promise<void> {
  await page.locator('[data-testid="quick-add"]:not([disabled])').first().click();
  await page.waitForSelector('[data-testid="quick-add-sheet"]', { state: 'visible', timeout: 10_000 });
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const sheet = document.querySelector('[data-testid="quick-add-sheet"]');
    const box = sheet?.getBoundingClientRect();
    const confirm = document.querySelector('[data-testid="quick-confirm"]')?.getBoundingClientRect();
    return {
      inScene: sheet?.closest('.storefront-scene') ? 1 : 0,
      right: box ? box.right - window.innerWidth : 0,
      left: box ? box.left : 0,
      confirmW: confirm?.width ?? 0,
      confirmH: confirm?.height ?? 0,
    };
  });
  assertMeasures('лист выбора', [
    { name: 'лист внутри .storefront-scene', actual: r.inScene, expect: 1 },
    { name: 'лист шире окна справа, px', actual: r.right, max: 0.5 },
    { name: 'лист левее окна, px', actual: -r.left, max: 0.5 },
    { name: 'кнопка подтверждения, ширина', actual: r.confirmW, min: 44 },
    { name: 'кнопка подтверждения, высота', actual: r.confirmH, min: 44 },
  ]);
}

/**
 * Сочетания вариантов. `combo-a` — баннер (с обложкой), Oswald, иконки, список; `combo-b` — по центру, Playfair, чипы, крупные карточки;
 * `combo-c` — баннер без обложки, Unbounded, плитки и сетка (умолчания). Остальные экраны — те же сочетания на радиусе 0 и 28 и на страницах,
 * которые варианты не затрагивают (товар, профиль, корзина, лист выбора, плашка DEMO). Все — `vpOnly`: ценен верх страницы.
 */
function comboScreens(): ScreenDef[] {
  const base = { area: 'storefront', auth: false, themed: true, vpOnly: true } as const;
  const A = { header: 'banner', titleFont: 'oswald', categories: 'icons', catalog: 'list', products: 'varied' } as const;
  const home = { ...base, path: `${front}/`, ready: '[data-testid="product-card"]', expectWoff2: ['oswald-'] } as const;
  const checkA = async (page: Page) => {
    await checkBannerHeader(page);
    await checkTitleFont('Title Oswald')(page);
    await checkIcons({ count: 3, pressed: 0 })(page);
    await checkCatalog({ kind: 'list', count: 10 })(page);
    await checkNoHorizontalScroll(page);
  };
  const checkAWith = (...more: Array<(page: Page) => Promise<void>>) => async (page: Page) => {
    await checkA(page);
    for (const step of more) await step(page);
  };
  const checkASharp = async (page: Page) => {
    await checkBannerHeader(page);
    await checkTitleFont('Title Oswald')(page);
    await checkIcons({ count: 3, pressed: 0, sharp: true })(page);
    await checkCatalog({ kind: 'list', count: 10 })(page);
    await checkNoHorizontalScroll(page);
  };
  const productPath = `${front}/product/${FIXTURE_PRODUCT_ID}`;
  return [
    {
      ...home,
      name: 'storefront-home-combo-a',
      title: 'Витрина, сочетание A: баннер с обложкой + Oswald + иконки + список (обложка видна ≥ 110 из 200 px, контраст названия ≥ 3, описания ≥ 4,5)',
      mock: { storefront: A },
      prepare: checkA,
    },
    {
      ...base,
      name: 'storefront-home-combo-b',
      title: 'Витрина, сочетание B: по центру + Playfair + чипы + крупные карточки (одна колонка до 640, две от 640)',
      path: `${front}/`,
      ready: '[data-testid="category-chip"]',
      expectWoff2: ['playfair-display-'],
      expectNoCategoryImages: true,
      mock: { storefront: { header: 'centered', titleFont: 'playfair', categories: 'chips', catalog: 'large', products: 'varied' } },
      prepare: async (page) => {
        await checkCenteredHeader(page);
        await checkTitleFont('Title Playfair')(page);
        await checkChips({ count: 4, pressed: 1 })(page);
        await checkCatalog({ kind: 'large', count: 10 })(page);
        await checkNoHorizontalScroll(page);
      },
    },
    {
      ...base,
      name: 'storefront-home-combo-c',
      title: 'Витрина, сочетание C: баннер без обложки + Unbounded + плитки и сетка по умолчанию',
      path: `${front}/`,
      ready: '[data-testid="category-tile"]',
      expectWoff2: ['unbounded-'],
      mock: { storefront: { header: 'banner', cover: 'none', titleFont: 'unbounded' } },
      prepare: async (page) => {
        await checkBannerHeader(page);
        await checkTitleFont('Title Unbounded')(page);
        await checkDefaultTilesAndGrid(page);
        await checkNoHorizontalScroll(page);
      },
    },
    {
      ...home,
      name: 'storefront-home-combo-a-sharp',
      title: 'Витрина, сочетание A при радиусе 0: ни одного скруглённого угла, кроме [data-round]',
      mock: { design: 'sharp', storefront: A },
      prepare: async (page) => {
        await checkASharp(page);
        await checkSquareStorefront(page);
      },
    },
    {
      ...home,
      name: 'storefront-home-combo-a-wide',
      title: 'Витрина, сочетание A при радиусе 28: панель и карточка по токену, подложка баннера с тем же радиусом',
      mock: { design: 'wide', storefront: A },
      prepare: checkAWith(checkWideCardDockAndSearch),
    },
    {
      ...base,
      name: 'storefront-product-combo-a',
      title: 'Товар при сочетании A: страницу варианты не затрагивают (радиус от токена, шрифт заголовков прежний, шапки магазина нет)',
      path: productPath,
      ready: '[data-testid="product-price"]',
      expectWoff2: [],
      mock: { storefront: A },
      prepare: checkPageUntouched(18),
    },
    {
      ...base,
      name: 'storefront-profile-combo-a',
      title: 'Профиль (демо-профиль DEMO-магазина) при сочетании A: страницу варианты не затрагивают',
      path: `${front}/profile`,
      ready: '[data-testid="demo-profile"]',
      expectWoff2: [],
      mock: { storefront: { ...A, demo: true } },
      prepare: async (page) => {
        await checkPageUntouched(18)(page);
        await checkDemoBanner(page);
      },
    },
    {
      ...base,
      name: 'storefront-cart-combo-a',
      title: 'Корзина при сочетании A: страницу варианты не затрагивают',
      path: `${front}/cart`,
      cart: true,
      ready: '[data-testid="cart-line"]',
      expectWoff2: [],
      mock: { storefront: A },
      prepare: checkPageUntouched(18),
    },
    {
      ...home,
      name: 'storefront-quickadd-combo-a',
      title: 'Лист выбора («В корзину») при сочетании A: внутри сцены, не шире окна, кнопка ≥ 44',
      mock: { storefront: A },
      prepare: async (page) => {
        await checkA(page);
        await openQuickAddSheet(page);
      },
    },
    {
      ...home,
      name: 'storefront-quickadd-combo-a-sharp',
      title: 'Лист выбора при сочетании A и радиусе 0: ни одного скруглённого угла, кроме [data-round]',
      mock: { design: 'sharp', storefront: A },
      prepare: async (page) => {
        await checkASharp(page);
        await openQuickAddSheet(page);
        await checkSquareStorefront(page);
      },
    },
    {
      ...home,
      name: 'storefront-demo-combo-a',
      title: 'Плашка DEMO над сочетанием A: высота 32, шапка «Баннер» ниже неё (обложка видна ≥ 110 из 200 px)',
      mock: { storefront: { ...A, demo: true } },
      prepare: async (page) => {
        await checkA(page);
        await checkDemoBanner(page);
      },
    },
    {
      ...home,
      name: 'storefront-demo-combo-a-sharp',
      title: 'Плашка DEMO над сочетанием A при радиусе 0: ни одного скруглённого угла, кроме [data-round]',
      mock: { design: 'sharp', storefront: { ...A, demo: true } },
      prepare: async (page) => {
        await checkASharp(page);
        await checkDemoBanner(page);
        await checkSquareStorefront(page);
      },
    },
  ];
}

/** «Категории» в админке: у каждой строки пометка про фото ровно при виде «чипы», иначе её нет совсем. */
function prepareCategoriesNote(expectNote: boolean): (page: Page) => Promise<void> {
  return async (page) => {
    await prepareCategories(page);
    const r = await page.evaluate(() => ({
      rows: document.querySelectorAll('[data-testid="category-row"]').length,
      notes: document.querySelectorAll('[data-testid="category-photo-unused"]').length,
      texts: [...document.querySelectorAll('[data-testid="category-photo-unused"]')].map((n) => n.textContent),
      described: document.querySelectorAll('[data-testid="category-row"] [aria-describedby^="category-photo-unused-"]').length,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    }));
    assertMeasures('note', [
      { name: 'строк категорий', actual: r.rows, min: 1 },
      { name: 'пометок', actual: r.notes, expect: expectNote ? r.rows : 0 },
      { name: 'элементов с aria-describedby на пометку (кнопка и поле файла)', actual: r.described, expect: expectNote ? r.rows * 2 : 0 },
      { name: 'горизонтальная прокрутка, px', actual: r.pageOverflow, max: 0 },
    ]);
    if (expectNote && r.texts.some((t) => t !== 'В выбранном стиле не используется')) throw new Error(`текст пометки не по спецификации: ${r.texts.join(' | ')}`);
  };
}

/**
 * «Категории»: открыто окно удаления. Берётся первая категория, для которой окно просит перенести товары (есть выбор «Перенести товары в»);
 * нет такой — последняя из списка (окно без товаров). Окно закрывается Escape между попытками.
 */
async function openCategoryDeleteDialog(page: Page): Promise<void> {
  await prepareCategories(page);
  const buttons = page.getByTestId('category-delete');
  const count = await buttons.count();
  if (count === 0) throw new Error('на экране нет кнопки «Удалить» у категории');
  const dialog = page.getByTestId('category-delete-dialog');
  for (let i = 0; i < count; i += 1) {
    await buttons.nth(i).click();
    await dialog.waitFor({ timeout: 10_000 });
    if ((await page.getByTestId('category-delete-target').count()) > 0 || i === count - 1) return;
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached', timeout: 10_000 });
  }
}

/** Хаб: каждая плитка получила свой ответ (скелетонов статуса не осталось), а не только «Заказы». */
async function waitHubStatuses(page: Page): Promise<void> {
  await page.waitForFunction(
    () => document.querySelectorAll('[data-testid^="hub-tile-"]').length > 0 && document.querySelectorAll('[data-testid^="hub-tile-"] [data-testid="status-skeleton"]').length === 0,
    null,
    { timeout: 10_000 },
  );
}

/**
 * «Товары»: ни одна строка списка не шире своей рамки и ни один её элемент не выходит за правый край (число, не взгляд;
 * для таблицы от 1024 это и есть «помещается без внутренней прокрутки»). Падает с перечнем нарушений.
 */
async function checkProductRows(page: Page): Promise<void> {
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    for (const li of document.querySelectorAll<HTMLElement>('[data-testid="admin-product"]')) {
      const box = li.getBoundingClientRect();
      const name = li.querySelector('[data-testid="admin-product-link"]')?.textContent?.slice(0, 24) ?? '?';
      if (li.scrollWidth > li.clientWidth + 1) out.push(`«${name}»: строка шире рамки (${li.scrollWidth} > ${li.clientWidth})`);
      for (const el of li.querySelectorAll<HTMLElement>('*')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > box.right + 1) out.push(`«${name}»: ${el.tagName.toLowerCase()} выходит за правый край на ${Math.round(r.right - box.right)} px`);
      }
    }
    return out;
  });
  if (bad.length > 0) throw new Error(`список товаров не помещается: ${bad.slice(0, 4).join('; ')} (всего ${bad.length})`);
}

// ---- «Новый товар» -----------------------------------------------------------------------------

/** PNG size×size (8 бит, RGB); `rowAt(y)` — строка из `size` пикселей RGB, без байта фильтра. Тестовое «фото» (готовое, не из сети). */
function encodePng(size: number, rowAt: (y: number) => Buffer): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 бит, RGB
  const raw = Buffer.concat(Array.from({ length: size }, (_, y) => Buffer.concat([Buffer.from([0]), rowAt(y)])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Однотонный PNG size×size. */
function solidPng(size: number, [r, g, b]: [number, number, number]): Buffer {
  const row = Buffer.alloc(size * 3);
  for (let x = 0; x < size; x += 1) row.set([r, g, b], x * 3);
  return encodePng(size, () => row);
}

/**
 * PNG size×size с градиентом и шумом (повторяемым: свой генератор, не Math.random). Шум не даёт PNG ужаться: 480×480 весит ≈ 400 КБ,
 * поэтому сжатие в WebP в браузере действительно срабатывает, а не возвращает файл как есть.
 */
function noisyPng(size: number): Buffer {
  let seed = 123456789;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 24) % 48; // 0…47
  };
  return encodePng(size, (y) => {
    const row = Buffer.alloc(size * 3);
    for (let x = 0; x < size; x += 1) {
      row[x * 3] = Math.min(255, 90 + Math.floor((x / size) * 120) + noise());
      row[x * 3 + 1] = Math.min(255, 70 + Math.floor((y / size) * 120) + noise());
      row[x * 3 + 2] = Math.min(255, 110 + Math.floor(((x + y) / (2 * size)) * 100) + noise());
    }
    return row;
  });
}

/** Первое фото черновика «Новый товар (заполнен)»: большой PNG, который реально сжимается в браузере (`addPhotoWithRealCompression`). */
const REAL_PHOTO = { name: 'foto-1.png', mimeType: 'image/png', buffer: noisyPng(480) };

/** Фото для черновика: у «Нового товара (заполнен)» берутся второе и третье (первое — REAL_PHOTO). */
const DRAFT_PHOTOS: Array<{ name: string; mimeType: string; buffer: Buffer }> = [
  { name: 'foto-1.png', mimeType: 'image/png', buffer: solidPng(240, [196, 154, 108]) },
  { name: 'foto-2.png', mimeType: 'image/png', buffer: solidPng(240, [112, 150, 120]) },
  { name: 'foto-3.png', mimeType: 'image/png', buffer: solidPng(240, [120, 130, 170]) },
];

/** Основные поля и три строки вариантов черновика (без фото). */
async function fillNewProduct(page: Page): Promise<void> {
  await page.getByLabel('Название', { exact: true }).fill('Чай улун молочный, 100 г');
  await page.getByRole('combobox', { name: 'Категория' }).click();
  await page.getByRole('option', { name: 'Чай' }).click();
  await page.getByTestId('product-price-input').fill('590');
  await page.getByTestId('product-discount-input').fill('490');
  const rows = page.getByTestId('draft-variant');
  await rows.nth(0).getByLabel('Вкус').fill('Молочный');
  await rows.nth(0).getByLabel('SKU').fill('UL-01');
  await rows.nth(0).getByLabel('Остаток').fill('12');
  await page.getByRole('button', { name: 'Добавить вариант' }).click();
  await rows.nth(1).getByLabel('Вкус').fill('Классический');
  await rows.nth(1).getByLabel('SKU').fill('UL-02');
  await page.getByRole('button', { name: 'Добавить вариант' }).click();
  await rows.nth(2).getByLabel('Вкус').fill('Жасмин');
  await rows.nth(2).getByLabel('Цвет').fill('Зелёный');
  await rows.nth(2).getByLabel('Остаток').fill('5');
  await waitDirty(page);
}

/**
 * «Новый товар»: ни страница, ни секция вариантов, ни одна строка варианта не шире своей рамки, а поля не выходят за правый край
 * строки (число, не взгляд). Числа печатаются в вывод; нарушение — ошибка сценария.
 */
async function checkNewProductLayout(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const m = await page.evaluate(() => {
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="draft-variant"]')];
    const card = rows[0]?.closest<HTMLElement>('[data-slot="card"]') ?? null;
    const list = rows[0]?.parentElement ?? null;
    const overflowing: string[] = [];
    for (const li of rows) {
      const box = li.getBoundingClientRect();
      for (const el of li.querySelectorAll<HTMLElement>('input, button, label, [role="switch"]')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > box.right + 1) overflowing.push(`${el.tagName.toLowerCase()} +${Math.round(r.right - box.right)}`);
      }
    }
    return {
      rows: rows.length,
      card: card ? { scrollWidth: card.scrollWidth, clientWidth: card.clientWidth } : null,
      list: list ? { scrollWidth: list.scrollWidth, clientWidth: list.clientWidth } : null,
      rowWidths: rows.map((li) => ({ scrollWidth: li.scrollWidth, clientWidth: li.clientWidth })),
      page: { scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth },
      overflowing,
    };
  });
  console.log(`[новый товар ${width}] секция вариантов: scrollWidth ${m.card?.scrollWidth}/${m.card?.clientWidth}, список ${m.list?.scrollWidth}/${m.list?.clientWidth}, строк ${m.rows}, страница ${m.page.scrollWidth}/${m.page.clientWidth}`);
  const bad: string[] = [];
  if (!m.card || !m.list || m.rows === 0) bad.push('секция вариантов не найдена');
  if (m.card && m.card.scrollWidth > m.card.clientWidth) bad.push(`секция шире рамки (${m.card.scrollWidth} > ${m.card.clientWidth})`);
  if (m.list && m.list.scrollWidth > m.list.clientWidth) bad.push(`список строк шире рамки (${m.list.scrollWidth} > ${m.list.clientWidth})`);
  m.rowWidths.forEach((w, i) => w.scrollWidth > w.clientWidth && bad.push(`строка ${i + 1} шире рамки (${w.scrollWidth} > ${w.clientWidth})`));
  if (m.page.scrollWidth > m.page.clientWidth) bad.push(`страница шире окна (${m.page.scrollWidth} > ${m.page.clientWidth})`);
  if (m.overflowing.length > 0) bad.push(`элементы строки выходят за правый край: ${m.overflowing.slice(0, 4).join(', ')}`);
  if (bad.length > 0) throw new Error(`«Новый товар»: ${bad.join('; ')}`);
}

/**
 * Карточка существующего товара: секции вариантов и фото, их карточки и строки не шире своей рамки, ни один элемент строки
 * или плитки не выходит за её правый край, страница не шире окна (число, не взгляд). Числа печатаются; нарушение — ошибка сценария.
 */
async function checkProductEditLayout(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const m = await page.evaluate(() => {
    // Без локальных именованных функций: esbuild подставил бы в них `__name`, которого нет в браузере.
    const variants = document.querySelector<HTMLElement>('[data-testid="variants-editor"]');
    const photos = document.querySelector<HTMLElement>('[data-testid="product-photos"]');
    const variantsCard = variants?.closest<HTMLElement>('[data-slot="card"]') ?? null;
    const photosCard = photos?.closest<HTMLElement>('[data-slot="card"]') ?? null;
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="variant-row"], [data-testid="variant-new-row"]')];
    const tiles = [...document.querySelectorAll<HTMLElement>('[data-testid="product-image-row"]')];
    const overflowing: string[] = [];
    for (const row of [...rows, ...tiles]) {
      const edge = row.getBoundingClientRect().right;
      for (const el of row.querySelectorAll<HTMLElement>('*')) {
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.right > edge + 1) overflowing.push(`${el.tagName.toLowerCase()} +${Math.round(r.right - edge)}`);
      }
    }
    return {
      variants: variants ? { scrollWidth: variants.scrollWidth, clientWidth: variants.clientWidth } : null,
      variantsCard: variantsCard ? { scrollWidth: variantsCard.scrollWidth, clientWidth: variantsCard.clientWidth } : null,
      photos: photos ? { scrollWidth: photos.scrollWidth, clientWidth: photos.clientWidth } : null,
      photosCard: photosCard ? { scrollWidth: photosCard.scrollWidth, clientWidth: photosCard.clientWidth } : null,
      rowCount: rows.length,
      rowWidths: rows.map((r) => ({ scrollWidth: r.scrollWidth, clientWidth: r.clientWidth })),
      tileCount: tiles.length,
      page: { scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth },
      overflowing,
    };
  });
  const s = (b: { scrollWidth: number; clientWidth: number } | null) => (b ? `${b.scrollWidth}/${b.clientWidth}` : '—');
  console.log(
    `[карточка товара ${width}] варианты ${s(m.variants)} (карточка ${s(m.variantsCard)}), строк ${m.rowCount}; фото ${s(m.photos)} (карточка ${s(m.photosCard)}), плиток ${m.tileCount}; страница ${s(m.page)}`,
  );
  const bad: string[] = [];
  if (!m.variants || !m.photos || m.rowCount === 0 || m.tileCount === 0) bad.push('секции вариантов или фото не найдены');
  for (const [name, b] of [['секция вариантов', m.variants], ['карточка вариантов', m.variantsCard], ['секция фото', m.photos], ['карточка фото', m.photosCard], ['страница', m.page]] as const) {
    if (b && b.scrollWidth > b.clientWidth) bad.push(`${name} шире рамки (${b.scrollWidth} > ${b.clientWidth})`);
  }
  m.rowWidths.forEach((w, i) => w.scrollWidth > w.clientWidth && bad.push(`строка варианта ${i + 1} шире рамки (${w.scrollWidth} > ${w.clientWidth})`));
  if (m.overflowing.length > 0) bad.push(`элементы выходят за правый край строки или плитки: ${m.overflowing.slice(0, 4).join(', ')}`);
  if (bad.length > 0) throw new Error(`«Карточка товара»: ${bad.join('; ')}`);
}

/** Выбрана вторая плитка фото: под плитками панель её действий. */
async function selectSecondPhoto(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Фото 2', exact: true }).click();
  await page.getByTestId('product-photo-toolbar').waitFor({ timeout: 10_000 });
  await checkProductEditLayout(page);
}

/**
 * Окно (`data-testid`): целиком в окне просмотра, ни одна кнопка не выходит за его край, а на ширинах < 1024 каждая кнопка не меньше
 * 44×44 (число, не взгляд; на компьютере цели нажатия не проверяются). Числа печатаются; нарушение — ошибка сценария.
 */
async function checkDialog(page: Page, testId: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  // Окно появляется с анимацией zoom-in-95, а getBoundingClientRect учитывает масштаб (44 px × 0,95 = 42): ждём конца анимаций.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))).then(() => undefined));
  // Без локальных именованных функций: esbuild подставил бы в них `__name`, которого нет в браузере.
  const m = await page.evaluate((id: string) => {
    const dialog = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    if (!dialog) return null;
    const box = dialog.getBoundingClientRect();
    const buttons = [...dialog.querySelectorAll<HTMLElement>('button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { name: (b.textContent ?? '').trim().replace(/\s+/g, ' ') || b.getAttribute('aria-label') || '?', w: Math.round(r.width), h: Math.round(r.height), top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    });
    return { top: box.top, bottom: box.bottom, height: Math.round(box.height), innerWidth: window.innerWidth, innerHeight: window.innerHeight, buttons };
  }, testId);
  if (!m) throw new Error(`окно «${testId}» не найдено`);
  console.log(`[окно ${testId} ${width}] высота ${m.height} из ${m.innerHeight}; кнопки: ${m.buttons.map((b) => `«${b.name}» ${b.w}×${b.h}`).join(', ')}`);
  const bad: string[] = [];
  if (m.top < -0.5 || m.bottom > m.innerHeight + 0.5) bad.push(`окно не помещается по высоте (${Math.round(m.top)}…${Math.round(m.bottom)} при высоте экрана ${m.innerHeight})`);
  for (const b of m.buttons) {
    if (b.top < -0.5 || b.bottom > m.innerHeight + 0.5 || b.left < -0.5 || b.right > m.innerWidth + 0.5) bad.push(`кнопка «${b.name}» вне экрана`);
    if (width < 1024 && (b.w < 44 || b.h < 44)) bad.push(`кнопка «${b.name}» ${b.w}×${b.h} меньше 44×44`);
  }
  if (bad.length > 0) throw new Error(`окно «${testId}»: ${bad.join('; ')}`);
}

/** Открыто окно удаления первого варианта. */
async function openVariantDelete(page: Page): Promise<void> {
  await page.getByTestId('variant-delete').first().click();
  await page.getByTestId('variant-delete-dialog').waitFor({ timeout: 10_000 });
  await checkDialog(page, 'variant-delete-dialog');
}

/** Открыто окно удаления товара. */
async function openProductDelete(page: Page): Promise<void> {
  await page.getByTestId('product-delete').click();
  await page.getByTestId('product-delete-dialog').waitFor({ timeout: 10_000 });
  await checkDialog(page, 'product-delete-dialog');
}

/**
 * Окно удаления после отказа сервера («уже есть в заказах»): внутри причина и запасная кнопка («Выключить вариант» или «В архив»);
 * удаление при этом выключено. Сервер подменён сценарием `deleteRefusal`.
 */
async function openDeleteBlocked(page: Page, entity: 'variant' | 'product'): Promise<void> {
  const dialog = `${entity}-delete-dialog`;
  if (entity === 'variant') await page.getByTestId('variant-delete').first().click();
  else await page.getByTestId('product-delete').click();
  await page.getByTestId(dialog).waitFor({ timeout: 10_000 });
  await page.getByTestId(`${dialog}-confirm`).click();
  await page.getByTestId(`${dialog}-error`).waitFor({ timeout: 10_000 });
  await page.getByTestId(entity === 'variant' ? 'variant-delete-deactivate' : 'product-delete-archive').waitFor({ timeout: 10_000 });
  await checkDialog(page, dialog);
}

/**
 * Правка названия товара и уход по ссылке навигации: окно «Сохранить изменения?». Страница товара взята потому, что за окном на ней нет
 * мелких целей (на «Оформлении» позади окна 24 поля палитры < 44 px, а метрика харнесса считает весь документ).
 */
async function openUnsavedDialog(page: Page): Promise<void> {
  await page.getByLabel('Название', { exact: true }).fill('Чашка керамическая, новая партия');
  await waitDirty(page);
  await page.locator('nav[aria-label="Разделы магазина"] a:not([aria-current="page"])').first().click();
  await page.getByTestId('unsaved-dialog').waitFor({ timeout: 10_000 });
  await checkDialog(page, 'unsaved-dialog');
}

/**
 * Реальное сжатие фото в браузере (`prepareImage` не подменён): выбирается большой PNG (≥ 200 КБ), и сценарий проверяет числами:
 * появилась плитка; создан веб-воркер сжатия; его скрипт запрошен у самого приложения и получен (200); запросов к другим origin нет
 * (допустимы только Vite и подменённый Supabase); результат — WebP и меньше исходного файла. Нарушение — ошибка сценария.
 * Библиотека при любой неудаче воркера молча сжимает в основном потоке, поэтому одной плитки как доказательства мало.
 */
async function addPhotoWithRealCompression(page: Page): Promise<void> {
  const own = new Set([new URL(page.url()).origin, new URL(FAKE_SUPABASE_URL).origin]);
  const context = page.context();
  const scripts: Array<{ url: string; status: number }> = [];
  const foreign: string[] = [];
  let workers = 0;
  const onResponse = (res: { url(): string; status(): number }) => {
    if (res.url().includes('browser-image-compression')) scripts.push({ url: res.url(), status: res.status() });
  };
  const onRequest = (req: { url(): string }) => {
    const url = new URL(req.url());
    if (/^https?:$/.test(url.protocol) && !own.has(url.origin)) foreign.push(req.url());
  };
  const onWorker = () => {
    workers += 1;
  };
  context.on('response', onResponse);
  context.on('request', onRequest);
  page.on('worker', onWorker);
  try {
    await page.getByLabel('Добавить фото: выбрать файлы').setInputFiles(REAL_PHOTO);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="draft-photo"]').length === 1, null, { timeout: 30_000 });
  } finally {
    context.off('response', onResponse);
    context.off('request', onRequest);
    page.off('worker', onWorker);
  }
  const result = await page.evaluate(async () => {
    const img = document.querySelector<HTMLImageElement>('[data-testid="draft-photo"] img');
    if (!img) return null;
    const blob = await (await fetch(img.src)).blob();
    return { size: blob.size, type: blob.type };
  });
  const source = REAL_PHOTO.buffer.length;
  console.log(
    `[сжатие фото] исходный PNG ${Math.round(source / 1024)} КБ → ${result ? `${result.type} ${Math.round(result.size / 1024)} КБ` : 'плитка без картинки'}; ` +
      `воркеров ${workers}; скрипт воркера: ${scripts.map((s) => `${s.status} ${s.url}`).join(', ') || 'не запрошен'}; запросов к чужим origin: ${foreign.length}`,
  );
  const bad: string[] = [];
  if (source < 200 * 1024) bad.push(`тестовый PNG меньше 200 КБ (${Math.round(source / 1024)} КБ): сжатие не показательно`);
  if (!result) bad.push('в плитке нет картинки');
  else {
    if (result.type !== 'image/webp') bad.push(`результат не WebP (${result.type})`);
    if (result.size >= source) bad.push(`результат не меньше исходного (${result.size} ≥ ${source} байт)`);
  }
  if (workers === 0) bad.push('веб-воркер сжатия не создан (сжатие шло в основном потоке)');
  if (scripts.length === 0) bad.push('скрипт воркера не запрошен у приложения');
  for (const s of scripts) {
    if (s.status !== 200) bad.push(`скрипт воркера: ${s.status} ${s.url}`);
    if (new URL(s.url).origin !== new URL(page.url()).origin) bad.push(`скрипт воркера с чужого origin: ${s.url}`);
  }
  if (foreign.length > 0) bad.push(`запросы к другим origin: ${foreign.slice(0, 3).join(', ')}`);
  if (bad.length > 0) throw new Error(`«Сжатие фото»: ${bad.join('; ')}`);
}

/** Черновик с тремя фото и тремя вариантами: «Создать товар» ещё не нажато. */
async function prepareNewProductFilled(page: Page): Promise<void> {
  await fillNewProduct(page);
  await addPhotoWithRealCompression(page);
  await page.getByLabel('Добавить фото: выбрать файлы').setInputFiles(DRAFT_PHOTOS.slice(1));
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="draft-photo"]').length === 3, null, { timeout: 15_000 });
  await checkNewProductLayout(page);
}

/** После «Создать товар» вставка вариантов отвечает 500: панель «Не сохранилось», черновик на месте, товар уже создан. */
async function prepareNewProductError(page: Page): Promise<void> {
  await fillNewProduct(page);
  await save(page);
  await page.getByTestId('save-bar-error').waitFor({ timeout: 10_000 });
  await page.getByTestId('product-created-alert').waitFor({ timeout: 10_000 });
  await checkNewProductLayout(page);
  await expectErrorReason(page);
}

const LONG_CATEGORY_NAME = 'Чай и кофе для офиса: наборы, подарочные коробки, сезонные предложения и новинки месяца';

/**
 * «Категории»: в первой строке длинное название (≥ 60 символов, правка только в поле, ничего не сохраняется). На ширинах < 1024
 * сценарий сам проверяет цели нажатия в строках категорий (число, а не взгляд) и падает, если какая-то меньше 44×44.
 * Переключатель «Видна» не считается: это 32×18 `Switch` общего компонента, целью служит его подпись (`label`, высота ≥ 44); её высота
 * проверяется тут же. Горизонтальную прокрутку считает общая метрика `horizontalScroll`.
 */
async function prepareCategories(page: Page): Promise<void> {
  await page.getByTestId('category-row').first().getByRole('textbox', { name: 'Название', exact: true }).fill(LONG_CATEGORY_NAME);
  if ((page.viewportSize()?.width ?? 0) >= 1024) return;
  const small = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="category-row"] :is(a, button, input, select, textarea, label)')) {
      if (el.getAttribute('role') === 'switch') continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue; // sr-only input файла
      if (r.height < 44 || (el.tagName !== 'LABEL' && r.width < 44)) out.push(`${el.tagName.toLowerCase()} «${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 20) ?? ''}» ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return out;
  });
  if (small.length > 0) throw new Error(`в строках категорий цели меньше 44×44: ${small.slice(0, 5).join('; ')} (всего ${small.length})`);
}

/** «Оформление»: раскрыть «Точная настройка цветов» (она закрыта по умолчанию) и дождаться полей. */
async function openColors(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Точная настройка цветов' });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await page.getByLabel('Фон (hex)', { exact: true }).waitFor({ timeout: 10_000 });
}

/** «Оформление»: правка основного цвета палитры (поля — в раскрытой «Точной настройке»). */
async function editPalette(page: Page): Promise<void> {
  await openColors(page);
  await page.getByLabel('Основной (кнопки) (hex)').fill('#7c3aed');
  await waitDirty(page);
}

/**
 * «Оформление»: пять карточек готовых тем, выбрана ровно та, что названа (или ни одной: «Своя»), и раскладка — числом, не взглядом:
 * до 768 карточки строками во всю ширину группы (≥ 56 px высотой), от 768 до 1023 и от 1280 — все пять в одном ряду.
 */
async function checkThemeCards(page: Page, chosen: string | null): Promise<void> {
  const s = await page.evaluate(() => {
    const group = document.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Готовые темы"]');
    if (!group) return null;
    const g = group.getBoundingClientRect();
    const cards = [...group.querySelectorAll<HTMLElement>('[role="radio"]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { name: el.textContent ?? '', checked: el.getAttribute('aria-checked') === 'true', top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
    });
    return { w: window.innerWidth, groupWidth: Math.round(g.width), cards };
  });
  if (!s) throw new Error('нет группы «Готовые темы»');
  if (s.cards.length !== 5) throw new Error(`карточек тем ${s.cards.length}, а должно быть 5`);
  const checked = s.cards.filter((c) => c.checked).map((c) => c.name);
  if (chosen === null ? checked.length > 0 : checked.length !== 1 || !checked[0]!.startsWith(chosen)) {
    throw new Error(`выбрана не та карточка: ${JSON.stringify(checked)}, ожидалась ${chosen ?? 'ни одной («Своя»)'}`);
  }
  if (s.w < 768) {
    const bad = s.cards.filter((c) => c.width < s.groupWidth - 1 || c.height < 56);
    if (bad.length > 0) throw new Error(`на телефоне карточки темы должны быть строками во всю ширину и не ниже 56 px: ${JSON.stringify(bad)}`);
  } else if (s.w < 1024 || s.w >= 1280) {
    if (new Set(s.cards.map((c) => c.top)).size !== 1) throw new Error(`на ${s.w} px пять карточек должны стоять в одном ряду: ${JSON.stringify(s.cards.map((c) => c.top))}`);
    if (s.cards.some((c) => c.width < 80)) throw new Error(`на ${s.w} px карточка уже 80 px: ${JSON.stringify(s.cards.map((c) => c.width))}`);
  }
}

/** Значения `settings.appearance` магазина на экране `admin-settings-variants`: ничего из этого не умолчание. */
const VARIANTS_SAVED = { header: 'banner', categories: 'icons', catalog: 'list', titleFont: 'oswald' } as const;

/** Четыре группы выбора вариантов витрины (0037): сколько плиток и какая выбрана при `VARIANTS_SAVED`. */
const VARIANT_GROUPS = [
  { label: 'Шапка магазина', count: 3, chosen: 'Баннер' },
  { label: 'Шрифт названия', count: 5, chosen: 'Oswald' },
  { label: 'Категории', count: 3, chosen: 'Иконки с фото' },
  { label: 'Товары в каталоге', count: 3, chosen: 'Список' },
] as const;

/** Служебные семейства четырёх необязательных шрифтов названия (`index.css`): их образцы стоят в плитках группы «Шрифт названия». */
const TITLE_FONT_FAMILIES = ['Title Manrope', 'Title Playfair', 'Title Unbounded', 'Title Oswald'] as const;

/**
 * «Оформление» (0037): четыре группы выбора вариантов витрины — числами, не взглядом; падает при нарушении, значения печатает.
 * Шрифты: ждёт загрузки четырёх служебных семейств (иначе образцы «Аа Кофе» снимутся запасным шрифтом) и проверяет, что у пяти образцов
 * вычисленные семейства разные. Группы: найдены по `aria-label`, число плиток, выбрана ровно та, что названа (рамка + галочка), каждая плитка
 * ≥ 44×44, мини-картинка 56–64 px, подписи не обрезаны (`scrollWidth ≤ clientWidth`), три плитки в ряд на любой ширине (шрифты: 2 колонки до 640,
 * 3 до 1024, 2 до 1280 (справа уже стоит колонка предпросмотра), 3 от 1280), ни одна плитка не шире экрана и не выходит за него; страница без горизонтальной прокрутки; на ширинах ≤ 768 нет
 * целей меньше 44×44 (так же считает общая метрика `smallTargets`).
 */
async function checkVariantBlocks(page: Page): Promise<void> {
  const fonts = await page.evaluate(async (families: readonly string[]) => {
    await Promise.all(families.map((f) => document.fonts.load(`600 18px "${f}"`, 'Аа Кофе')));
    await document.fonts.ready;
    const loaded = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')))];
    const samples = [...document.querySelectorAll<HTMLElement>('[role="radiogroup"][aria-label="Шрифт названия"] [data-title-font]')];
    return {
      loaded,
      samples: samples.map((el) => {
        const r = el.getBoundingClientRect();
        const frame = el.parentElement!.getBoundingClientRect();
        return {
          id: el.getAttribute('data-title-font'),
          family: getComputedStyle(el).fontFamily.split(',')[0]!.replace(/["']/g, '').trim(),
          text: el.textContent,
          // Образец целиком внутри своей рамки: слева и справа остаётся запас, а не обрезка.
          room: Math.round(Math.min(r.left - frame.left, frame.right - r.right)),
          width: Math.round(r.width),
          frame: Math.round(frame.width),
        };
      }),
    };
  }, TITLE_FONT_FAMILIES);
  const missing = TITLE_FONT_FAMILIES.filter((f) => !fonts.loaded.includes(f));
  if (missing.length > 0) throw new Error(`к снимку не загрузились шрифты названия: ${missing.join(', ')} (загружены: ${fonts.loaded.join(', ') || '—'})`);
  if (fonts.samples.length !== 5 || new Set(fonts.samples.map((s) => s.family)).size !== 5) {
    throw new Error(`образцы шрифтов должны быть набраны пятью разными семействами: ${JSON.stringify(fonts.samples)}`);
  }
  if (fonts.samples.some((s) => s.text !== 'Аа Кофе')) throw new Error(`образец шрифта не «Аа Кофе»: ${JSON.stringify(fonts.samples)}`);
  const clipped = fonts.samples.filter((s) => s.room < 2);
  if (clipped.length > 0) throw new Error(`образец шрифта не помещается в рамку (запас < 2 px): ${JSON.stringify(clipped)}`);
  console.log(`  шрифты загружены: ${fonts.loaded.join(', ')}; образцы: ${fonts.samples.map((s) => `${s.id}=${s.family} (${s.width}/${s.frame}, запас ${s.room})`).join(', ')}`);

  const m = await page.evaluate((groups) => {
    const out = groups.map((g) => {
      const group = document.querySelector<HTMLElement>(`[role="radiogroup"][aria-label="${g.label}"]`);
      if (!group) return { label: g.label, found: false, cards: [] };
      const cards = [...group.querySelectorAll<HTMLElement>('[role="radio"]')].map((c) => {
        const r = c.getBoundingClientRect();
        const texts = [...c.querySelectorAll<HTMLElement>(':scope > span:not([aria-hidden]) > span')];
        const picture = c.querySelector<HTMLElement>(':scope > [aria-hidden="true"] > span');
        return {
          name: texts[0]?.textContent ?? '',
          checked: c.getAttribute('aria-checked') === 'true',
          tick: c.querySelector('svg') !== null,
          top: Math.round(r.top + window.scrollY),
          left: Math.round(r.left),
          right: Math.round(r.right),
          width: Math.round(r.width),
          height: Math.round(r.height),
          cut: texts.filter((t) => t.scrollWidth > t.clientWidth + 0.5).map((t) => t.textContent ?? ''),
          picture: picture ? Math.round(picture.getBoundingClientRect().height) : 0,
          // Части мини-картинки, вылезающие за её рамку (рамка с `overflow-hidden` их обрезала бы).
          clipped: picture
            ? [...picture.querySelectorAll<HTMLElement>('span')].filter((part) => {
                const p = part.getBoundingClientRect();
                const f = picture.getBoundingClientRect();
                return p.left < f.left - 0.5 || p.right > f.right + 0.5 || p.top < f.top - 0.5 || p.bottom > f.bottom + 0.5;
              }).length
            : 0,
        };
      });
      return { label: g.label, found: true, cards };
    });
    let small = 0;
    if (window.innerWidth <= 768) {
      for (const el of document.querySelectorAll<HTMLElement>('a, button, [role=button], input, select, textarea')) {
        if (el instanceof HTMLInputElement && el.type === 'hidden') continue;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1) continue;
        if (el.matches('[role=switch], [role=checkbox], input[type=checkbox]')) {
          const label = el.closest('label');
          if (label && label.getBoundingClientRect().height >= 44) continue;
        }
        if (r.width < 44 || r.height < 44) small += 1;
      }
    }
    // Слово подписи плитки не рвётся посреди слова (0038): диапазон по буквам слова лежит на одной строке (одна верхняя граница).
    // Перенос между словами («Плитки с / фото») допустим. Вывод слов, которые порвались, — в `broken`.
    const broken: string[] = [];
    for (const label of document.querySelectorAll<HTMLElement>('[role="radio"] > span:not([aria-hidden]) > span:first-child')) {
      const node = label.firstChild;
      if (!node || node.nodeType !== 3) continue;
      const text = node.textContent ?? '';
      // Слова — между пробелами и дефисами: «Неон-фиолет» вправе переноситься по дефису.
      const words = /[^\s-]+/g;
      for (let found = words.exec(text); found; found = words.exec(text)) {
        const range = document.createRange();
        range.setStart(node, found.index);
        range.setEnd(node, found.index + found[0].length);
        const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        if (tops.size > 1) {
          // Естественная ширина слова (одной строкой) и доступная ширина подписи — чтобы видеть, сколько не хватает.
          const probe = document.createElement('span');
          probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
          probe.textContent = found[0];
          label.append(probe);
          const natural = Math.round(probe.getBoundingClientRect().width);
          probe.remove();
          broken.push(`${found[0]} (нужно ${natural} px, есть ${Math.round(label.clientWidth)} px, шрифт ${getComputedStyle(label).fontSize})`);
        }
      }
    }
    return { w: window.innerWidth, docWidth: document.documentElement.scrollWidth, groups: out, small, broken };
  }, VARIANT_GROUPS);

  const problems: string[] = [];
  if (m.broken.length > 0) problems.push(`слова подписей рвутся посреди слова: ${m.broken.join(', ')}`);
  if (m.docWidth > m.w) problems.push(`горизонтальная прокрутка страницы: scrollWidth ${m.docWidth} > ${m.w}`);
  if (m.small > 0) problems.push(`целей меньше 44×44: ${m.small}`);
  for (const expected of VARIANT_GROUPS) {
    const g = m.groups.find((x) => x.label === expected.label)!;
    if (!g.found) {
      problems.push(`нет группы «${expected.label}»`);
      continue;
    }
    const { cards } = g;
    if (cards.length !== expected.count) problems.push(`«${expected.label}»: плиток ${cards.length}, а должно быть ${expected.count}`);
    const checked = cards.filter((c) => c.checked);
    if (checked.length !== 1 || checked[0]!.name !== expected.chosen) {
      problems.push(`«${expected.label}»: выбрано ${JSON.stringify(checked.map((c) => c.name))}, ожидалась «${expected.chosen}»`);
    } else if (!checked[0]!.tick) problems.push(`«${expected.label}»: у выбранной плитки нет галочки`);
    const first = cards[0]?.top;
    const inRow = cards.filter((c) => c.top === first).length;
    const columns = expected.label === 'Шрифт названия' ? (m.w < 640 ? 2 : m.w < 1024 ? 3 : m.w < 1280 ? 2 : 3) : 3;
    if (inRow !== Math.min(columns, expected.count)) problems.push(`«${expected.label}»: в первом ряду ${inRow} плиток, а должно быть ${Math.min(columns, expected.count)}`);
    const tooBig = cards.filter((c) => c.left < 0 || c.right > m.w || c.width >= m.w);
    if (tooBig.length > 0) problems.push(`«${expected.label}»: плитки вылезли за экран ${m.w}: ${JSON.stringify(tooBig.map((c) => [c.name, c.left, c.right]))}`);
    const small = cards.filter((c) => c.height < 44 || c.width < 44);
    if (small.length > 0) problems.push(`«${expected.label}»: плитки меньше 44×44: ${JSON.stringify(small.map((c) => [c.name, c.width, c.height]))}`);
    const cut = cards.filter((c) => c.cut.length > 0);
    if (cut.length > 0) problems.push(`«${expected.label}»: подписи обрезаны: ${JSON.stringify(cut.map((c) => [c.name, c.cut]))}`);
    const clippedPictures = cards.filter((c) => c.clipped > 0);
    if (clippedPictures.length > 0) problems.push(`«${expected.label}»: части мини-картинки вылезают за рамку: ${JSON.stringify(clippedPictures.map((c) => [c.name, c.clipped]))}`);
    const badPicture = cards.filter((c) => c.picture < 56 || c.picture > 64);
    if (badPicture.length > 0) problems.push(`«${expected.label}»: мини-картинка не 56–64 px: ${JSON.stringify(badPicture.map((c) => [c.name, c.picture]))}`);
    console.log(
      `  «${expected.label}»: плиток ${cards.length}, выбрана «${checked.map((c) => c.name).join('')}», в первом ряду ${inRow}, ширина ${Math.min(...cards.map((c) => c.width))}–${Math.max(...cards.map((c) => c.width))}, высота ${Math.min(...cards.map((c) => c.height))}–${Math.max(...cards.map((c) => c.height))}, картинка ${cards[0]?.picture} px`,
    );
  }
  console.log(`  страница: scrollWidth ${m.docWidth}/${m.w}, целей меньше 44×44 ${m.small}${m.w > 768 ? ' (на ширине > 768 не считаются)' : ''}; порванных слов подписей ${m.broken.length}`);
  if (problems.length > 0) throw new Error(problems.join('; '));
}

/** «Магазин и контакты»: правка названия. */
async function editStoreName(page: Page): Promise<void> {
  await page.getByTestId('settings-name').fill(NEW_NAME);
  await waitDirty(page);
}

/** «Склады и получение»: правка инструкции по самовывозу и выключенная доставка. */
async function editFulfillment(page: Page): Promise<void> {
  await page.getByTestId('settings-pickup-instructions').fill(NEW_PICKUP);
  await page.getByTestId('settings-delivery').click();
  await waitDirty(page);
}

/** «Уведомления»: введены токен (явная заглушка, не настоящий) и другой получатель. */
async function editNotifications(page: Page): Promise<void> {
  await page.getByTestId('notifications-token').fill('000000000:TESTTESTTESTTESTTESTTESTTESTTESTTEST');
  await page.getByTestId('notifications-chat').fill('@demo_orders_channel');
  await waitDirty(page);
}

/** «Подключение бота»: правка текста приветствия и текста кнопки открытия. */
async function editBot(page: Page): Promise<void> {
  await page.getByTestId('bot-welcome-text').fill('Здравствуйте! Это магазин {название_магазина}. Нажмите кнопку ниже, чтобы открыть каталог и посмотреть новинки недели.');
  await page.getByTestId('bot-open-text').fill('Каталог');
  await waitDirty(page);
}

const BROADCAST_MESSAGE = 'Новинки недели уже в каталоге {название_магазина}. Загляните за подарками к празднику и успейте забрать их со скидкой 🔥';

/** «Рассылка»: набран текст сообщения. */
async function writeBroadcast(page: Page): Promise<void> {
  await page.getByTestId('broadcast-text').fill(BROADCAST_MESSAGE);
  // Режим «Отправить»: подпись панели «Сообщение готово к отправке» (а не «Есть несохранённые изменения»).
  await saveBarStatus(page, 'готов').waitFor({ timeout: 10_000 });
}

/** Нажатие «Сохранить» на панели после правки. */
const save = (page: Page) => page.getByTestId('save-bar-save').click();

/**
 * Панель в ошибке — числом, не взглядом: на телефоне (< 640) причина видна текстом второй строкой внутри панели и не обрезана
 * `line-clamp`; панель выросла, а `--admin-savebar-h` на <html> равен её высоте (по нему считается scroll-padding-top);
 * от 640 второй строки нет, и переменной нет (панель прежней высоты). Падает с понятным сообщением.
 */
async function expectErrorReason(page: Page): Promise<void> {
  await page.waitForTimeout(200); // ResizeObserver записывает высоту после раскладки
  const s = await page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('[data-testid="save-bar-error-detail"]');
    const bar = document.querySelector<HTMLElement>('[data-testid="save-bar"]')!.getBoundingClientRect();
    const r = row?.getBoundingClientRect();
    return {
      width: window.innerWidth,
      shown: !!row && getComputedStyle(row).display !== 'none' && !!r && r.height > 0,
      clipped: !!row && row.scrollHeight > row.clientHeight + 1,
      lines: row ? Math.round(row.clientHeight / parseFloat(getComputedStyle(row).lineHeight)) : 0,
      inside: !!r && r.bottom <= bar.bottom + 0.5 && r.top >= bar.top,
      barHeight: bar.height,
      rootVar: parseFloat(document.documentElement.style.getPropertyValue('--admin-savebar-h') || 'NaN'),
    };
  });
  if (s.width < 640) {
    if (!s.shown) throw new Error('на телефоне причина ошибки не показана второй строкой панели');
    if (s.clipped) throw new Error(`причина обрезана line-clamp (видно строк: ${s.lines})`);
    if (!s.inside) throw new Error('вторая строка выходит за пределы панели');
    if (!(s.barHeight > 48.5)) throw new Error(`панель в ошибке на телефоне не выросла: ${s.barHeight} px`);
    if (!(Math.abs(s.rootVar - s.barHeight) <= 0.5)) throw new Error(`--admin-savebar-h (${s.rootVar}) не равен высоте панели (${s.barHeight})`);
  } else {
    if (s.shown) throw new Error('от 640 px второй строки с причиной быть не должно');
    if (!(s.barHeight <= 48.5)) throw new Error(`от 640 px панель в ошибке должна остаться прежней высоты (48 px, причина в одну строку), а она ${s.barHeight} px`);
  }
}

/**
 * Поле под залипающей панелью: страница прокручена так, что поле `target` стоит у самого верха окна (под панелью),
 * и фокус приходит на него клавишей Shift+Tab с поля `from`, которое в порядке Tab следует за ним и стоит ниже (видно без прокрутки).
 * Браузер обязан остановить `target` ниже панели (scroll-padding-top), а не за ней; проверка — число, а не взгляд:
 * поле выше низа панели — сценарий падает с понятным сообщением.
 */
function focusUnderBar(target: string, from: string, targetName: string, offset = 8) {
  return async (page: Page): Promise<void> => {
    const top = await page.evaluate((sel) => document.querySelector(sel)!.getBoundingClientRect().top + window.scrollY, target);
    // `offset`: на сколько пикселей ниже верха окна стоит поле до фокуса. Больше высоты панели в покое (48) и меньше высоты панели
    // в ошибке на телефоне: тогда фокус увидит поле «видимым» и оставит под панелью, если scroll-padding не вырос вместе с панелью.
    await page.evaluate((y) => window.scrollTo(0, Math.max(0, y)), top - offset);
    await page.locator(from).focus();
    await page.keyboard.press('Shift+Tab');
    await page.waitForTimeout(300);
    const state = await page.evaluate(
      (sel) => {
        const field = document.activeElement as HTMLElement | null;
        const bar = document.querySelector('[data-testid="save-bar"]')?.getBoundingClientRect();
        return { onTarget: !!field && field.matches(sel), top: field?.getBoundingClientRect().top ?? 0, barBottom: bar?.bottom ?? 0 };
      },
      target,
    );
    if (!state.onTarget) throw new Error(`фокус не пришёл на поле «${targetName}»`);
    if (state.top < state.barBottom) {
      throw new Error(`поле «${targetName}» перекрыто панелью сохранения: верх поля ${Math.round(state.top)} px выше низа панели ${Math.round(state.barBottom)} px`);
    }
  };
}

export const SCREENS: ScreenDef[] = [
  { name: 'admin-login', area: 'admin', title: 'Вход в админку (без сессии)', path: '/admin', auth: false, themed: false, ready: 'form' },
  { name: 'admin-shops', area: 'admin', title: '«Мои магазины»', path: '/admin/shops', auth: true, themed: false, ready: '[data-testid="my-shop"]' },
  {
    name: 'admin-dashboard',
    area: 'admin',
    title: 'Хаб магазина: сводка, плитки со статусами, последние заказы (бот и уведомления подключены)',
    path: shop,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="hub-tile-orders"] [data-testid="status-chip"]',
    mock: { hub: 'connected' },
    prepare: waitHubStatuses,
  },
  {
    name: 'admin-hub-new-shop',
    area: 'admin',
    title: 'Хаб нового магазина: «Начало работы», предупреждения и ошибка в чипах, заказов нет',
    path: shop,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="hub-getting-started"]',
    mock: { hub: 'new-shop' },
    prepare: waitHubStatuses,
  },
  {
    name: 'admin-hub-manager',
    area: 'admin',
    title: 'Хаб менеджера: бот, уведомления и рассылка — «Только для владельца», шагов про них нет',
    path: shop,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="hub-getting-started"]',
    mock: { hub: 'manager' },
    // Ответ 403 браузер пишет в консоль сам: это и есть сценарий.
    expectedConsoleErrors: /status of 403/,
    prepare: waitHubStatuses,
  },
  {
    name: 'admin-products',
    area: 'admin',
    title: 'Товары: список по умолчанию (карточки до 1024, строки таблицы от 1024)',
    path: `${shop}/products`,
    auth: true,
    themed: false,
    ready: '[data-testid="admin-product-link"]',
    prepare: checkProductRows,
  },
  {
    name: 'admin-products-category',
    area: 'admin',
    title: 'Товары: выбрана категория «Чай» (?category=…)',
    path: `${shop}/products?category=${TEA_CATEGORY_ID}`,
    auth: true,
    themed: false,
    ready: '[data-testid="admin-product"]',
    prepare: checkProductRows,
  },
  {
    name: 'admin-products-out',
    area: 'admin',
    title: 'Товары: «Только нет в наличии» (?stock=out — ссылка с хаба)',
    path: `${shop}/products?stock=out`,
    auth: true,
    themed: false,
    ready: '[data-testid="admin-product"]',
    prepare: checkProductRows,
  },
  {
    name: 'admin-products-grouped',
    area: 'admin',
    title: 'Товары: сортировка «По категориям» (заголовки групп)',
    path: `${shop}/products?sort=category`,
    auth: true,
    themed: false,
    ready: '[data-testid="product-group"]',
    prepare: checkProductRows,
  },
  {
    name: 'admin-products-empty',
    area: 'admin',
    title: 'Товары: ничего не найдено, «Сбросить» (?q=…)',
    path: `${shop}/products?q=${encodeURIComponent('нетакоготовара')}`,
    auth: true,
    themed: false,
    ready: '[data-testid="products-empty"]',
  },
  {
    name: 'admin-product-edit',
    area: 'admin',
    title: 'Товар: редактирование существующего (основные поля — панель «Сохранить»; варианты карточками/колонками, фото плитками)',
    path: `${shop}/products/${FIXTURE_PRODUCT_ID}`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: 'form[aria-label="Карточка товара"]',
    prepare: checkProductEditLayout,
  },
  {
    name: 'admin-product-edit-rich',
    area: 'admin',
    title: 'Товар: «Чашка» — варианты с остатком 12 / 0 / 5 и выключенный, три фото, выбрана вторая плитка (панель её действий)',
    path: `${shop}/products/${RICH_PRODUCT_ID}`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: 'form[aria-label="Карточка товара"]',
    mock: { editProduct: 'rich' },
    prepare: selectSecondPhoto,
  },
  {
    name: 'admin-product-edit-delete',
    area: 'admin',
    title: 'Товар: открыто окно удаления первого варианта (смотреть -vp)',
    path: `${shop}/products/${RICH_PRODUCT_ID}`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: 'form[aria-label="Карточка товара"]',
    mock: { editProduct: 'rich' },
    prepare: async (page) => {
      await checkProductEditLayout(page);
      await openVariantDelete(page);
    },
  },
  {
    name: 'admin-product-edit-delete-product',
    area: 'admin',
    title: 'Товар: открыто окно удаления самого товара (смотреть -vp)',
    path: `${shop}/products/${RICH_PRODUCT_ID}`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: 'form[aria-label="Карточка товара"]',
    mock: { editProduct: 'rich' },
    prepare: openProductDelete,
  },
  {
    name: 'admin-product-edit-delete-blocked',
    area: 'admin',
    title: 'Товар: вариант уже в заказах — окно удаления с причиной и кнопкой «Выключить вариант» (смотреть -vp)',
    path: `${shop}/products/${RICH_PRODUCT_ID}`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: 'form[aria-label="Карточка товара"]',
    mock: { editProduct: 'rich', deleteRefusal: 'has-orders' },
    expectedConsoleErrors: /status of 400/,
    prepare: (page) => openDeleteBlocked(page, 'variant'),
  },
  {
    name: 'admin-product-edit-delete-product-blocked',
    area: 'admin',
    title: 'Товар: сам товар уже в заказах — окно удаления с причиной и кнопкой «Отправить в архив» (смотреть -vp)',
    path: `${shop}/products/${RICH_PRODUCT_ID}`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: 'form[aria-label="Карточка товара"]',
    mock: { editProduct: 'rich', deleteRefusal: 'has-orders' },
    expectedConsoleErrors: /status of 400/,
    prepare: (page) => openDeleteBlocked(page, 'product'),
  },
  {
    name: 'admin-product-edit-unsaved',
    area: 'admin',
    title: 'Товар: правка названия и уход по ссылке навигации — окно «Сохранить изменения?» (смотреть -vp)',
    path: `${shop}/products/${FIXTURE_PRODUCT_ID}`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: 'form[aria-label="Карточка товара"]',
    prepare: openUnsavedDialog,
  },
  {
    name: 'admin-product-new',
    area: 'admin',
    title: 'Новый товар: пустая форма (одна строка варианта, фото нет, панель «Создать товар» выключена)',
    path: `${shop}/products/new`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: 'form[aria-label="Новый товар"]',
    prepare: checkNewProductLayout,
  },
  {
    name: 'admin-product-new-filled',
    area: 'admin',
    title: 'Новый товар: черновик — основные поля со скидкой, три фото, три варианта; панель «Есть изменения»',
    path: `${shop}/products/new`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: 'form[aria-label="Новый товар"]',
    prepare: prepareNewProductFilled,
  },
  {
    name: 'admin-product-new-error',
    area: 'admin',
    title: 'Новый товар: после «Создать товар» вставка вариантов ответила 500 — панель «Не сохранилось», черновик на месте',
    path: `${shop}/products/new`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: 'form[aria-label="Новый товар"]',
    mock: { newProduct: 'variants-fail' },
    expectedConsoleErrors: /status of 500/,
    prepare: prepareNewProductError,
  },
  {
    name: 'admin-categories',
    area: 'admin',
    title: 'Категории: обычные строки, архивная («Сезонное», без изображения), длинное название в первой',
    path: `${shop}/categories`,
    auth: true,
    themed: false,
    ready: '[data-testid="category-row"]',
    prepare: prepareCategories,
  },
  {
    name: 'admin-categories-delete',
    area: 'admin',
    title: 'Категории: открыто окно «Удалить категорию «…»?» с выбором «Перенести товары в» и кнопкой «В архив» (смотреть -vp)',
    path: `${shop}/categories`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="category-row"]',
    prepare: openCategoryDeleteDialog,
  },
  { name: 'admin-orders', area: 'admin', title: 'Заказы (фильтр «Все»)', path: `${shop}/orders?status=all`, auth: true, themed: false, ready: '[data-testid="admin-order"]', prepare: (page) => checkOrdersLayout(page, 6) },
  { name: 'admin-settings', area: 'admin', title: 'Оформление (панель: нет изменений; выбрана «Тёмное золото», «Точная настройка» закрыта)', path: `${shop}/settings`, auth: true, themed: false, ready: '[data-testid="save-bar"]' },
  {
    name: 'admin-settings-light',
    area: 'admin',
    title: 'Оформление: светлая тема магазина, выбрана «Белый графит»',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { design: 'light' },
    prepare: (page) => checkThemeCards(page, 'Белый графит'),
  },
  {
    name: 'admin-settings-custom',
    area: 'admin',
    title: 'Оформление: «Своя» тема на основе «Лёд» — строка с основой и «Вернуть тему», ни одна карточка не выбрана',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { design: 'custom' },
    prepare: async (page) => {
      await checkThemeCards(page, null);
      const row = await page.getByTestId('theme-custom').textContent();
      if (!row?.includes('Своя тема на основе «Лёд»')) throw new Error(`строка «Своя»: ${JSON.stringify(row)}`);
    },
  },
  {
    name: 'admin-settings-sharp',
    area: 'admin',
    title: 'Оформление: «Прямой интерфейс» — ползунок и степени скругления скрыты',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { design: 'sharp' },
    prepare: async (page) => {
      if ((await page.getByLabel('Скругление углов').count()) !== 0) throw new Error('при радиусе 0 ползунок должен быть скрыт');
      await checkThemeCards(page, 'Тёмное золото');
    },
  },
  {
    name: 'admin-settings-variants',
    area: 'admin',
    title: 'Оформление: сохранены не умолчания — шапка «Баннер», шрифт «Oswald», категории «Иконки с фото», каталог «Список» (четыре группы вариантов витрины)',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { settingsAppearance: VARIANTS_SAVED },
    // Образцы шрифтов названия: страница может запросить woff2 только этих четырёх шрифтов (Benzin — otf).
    expectWoff2: ['manrope-', 'playfair-display-', 'unbounded-', 'oswald-'],
    prepare: checkVariantBlocks,
  },
  {
    name: 'admin-settings-preview',
    area: 'admin',
    title: 'Оформление с живым предпросмотром (умолчания): от 1024 — рамка справа, ниже — вкладка «Предпросмотр» открыта (смотреть -vp)',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    prepare: (page) => checkLivePreview(page, PREVIEW_DEFAULTS, { themeSwitch: false }),
  },
  {
    name: 'admin-settings-preview-light',
    area: 'admin',
    title: 'Оформление с живым предпросмотром: светлая тема магазина («Белый графит») в кадре',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { design: 'light' },
    prepare: (page) => checkLivePreview(page, { ...PREVIEW_DEFAULTS, mode: 'light' }, { themeSwitch: false }),
  },
  {
    name: 'admin-settings-variants-preview',
    area: 'admin',
    title: 'Оформление с живым предпросмотром: сохранены «Баннер», «Oswald», «Иконки с фото», «Список»; кадр их показывает; плитка «Крупные карточки» и «Отменить» проверены вживую',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { settingsAppearance: VARIANTS_SAVED },
    expectWoff2: ['manrope-', 'playfair-display-', 'unbounded-', 'oswald-'],
    prepare: (page) => checkLivePreview(page, PREVIEW_VARIANTS, { themeSwitch: true }),
  },
  {
    name: 'admin-settings-variants-preview-nocat',
    area: 'admin',
    title: 'Оформление с живым предпросмотром: сохранены «Показывать категории» и «Показывать блок „О магазине“» выключенными — в кадре нет ни категорий, ни блока «О магазине» (варианты те же)',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { settingsAppearance: VARIANTS_SAVED, storefront: { showCategories: false, showInfo: false } },
    expectWoff2: ['manrope-', 'playfair-display-', 'unbounded-', 'oswald-'],
    prepare: (page) => checkLivePreview(page, PREVIEW_NO_BLOCKS, { themeSwitch: true }),
  },
  {
    name: 'admin-settings-fine',
    area: 'admin',
    title: 'Оформление: «Точная настройка цветов» раскрыта — 11 цветов с пояснениями',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    prepare: async (page) => {
      await openColors(page);
      const n = await page.locator('input[aria-label$="(hex)"]').count();
      if (n !== 11) throw new Error(`в блоке ${n} полей hex, а должно быть 11`);
    },
  },
  {
    name: 'admin-settings-lowcontrast',
    area: 'admin',
    title: 'Оформление: низкий контраст — строка-предупреждение над закрытым блоком «Точная настройка цветов»',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { design: 'lowcontrast' },
    prepare: async (page) => {
      const hint = await page.getByTestId('colors-contrast-hint').textContent();
      if (!hint?.includes('Низкий контраст у 1 пары — откройте точную настройку')) throw new Error(`строка о контрасте: ${JSON.stringify(hint)}`);
    },
  },
  {
    name: 'admin-settings-dirty',
    area: 'admin',
    title: 'Оформление: правка цвета, панель «Есть несохранённые изменения»',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    prepare: editPalette,
  },
  {
    name: 'admin-settings-saving',
    area: 'admin',
    title: 'Оформление: ответ на «Сохранить» задержан, панель «Сохраняем…»',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { shopPatch: 'hold' },
    prepare: async (page) => {
      await editPalette(page);
      await save(page);
      await saveBarStatus(page, 'Сохраняем').waitFor({ timeout: 10_000 });
    },
  },
  {
    name: 'admin-settings-saved',
    area: 'admin',
    title: 'Оформление: после «Сохранить», панель «Сохранено»',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    stretchTimeoutsMs: [3000],
    prepare: async (page) => {
      await editPalette(page);
      await save(page);
      await saveBarStatus(page, 'Сохранено').waitFor({ timeout: 10_000 });
    },
  },
  {
    name: 'admin-settings-error',
    area: 'admin',
    title: 'Оформление: сервер ответил 500, панель «Не сохранилось: …»',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { shopPatch: 'fail' },
    expectedConsoleErrors: /status of 500/,
    prepare: async (page) => {
      await editPalette(page);
      await save(page);
      await page.getByTestId('save-bar-error').waitFor({ timeout: 10_000 });
      await expectErrorReason(page);
    },
  },
  {
    name: 'admin-settings-tab',
    area: 'admin',
    title: 'Оформление: поле палитры получило фокус клавишей Tab под залипающей панелью (смотреть -vp)',
    path: `${shop}/settings`,
    auth: true,
    themed: false,
    alsoViewport: true,
    keepScroll: true,
    ready: '[data-testid="save-bar"]',
    prepare: async (page) => {
      await openColors(page);
      await focusUnderBar('input[aria-label="Второстепенный текст (hex)"]', 'input[aria-label="Границы"]', 'Второстепенный текст (hex)')(page);
    },
  },
  {
    name: 'admin-store',
    area: 'admin',
    title: 'Магазин и контакты (панель: нет изменений)',
    path: `${shop}/store`,
    auth: true,
    themed: false,
    ready: '[data-testid="save-bar"]',
  },
  {
    name: 'admin-store-dirty',
    area: 'admin',
    title: 'Магазин и контакты: правка названия, панель «Есть несохранённые изменения»',
    path: `${shop}/store`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    prepare: editStoreName,
  },
  {
    name: 'admin-store-tab',
    area: 'admin',
    title: 'Магазин и контакты: поле «Телефон» получило фокус клавишей Tab под залипающей панелью (смотреть -vp)',
    path: `${shop}/store`,
    auth: true,
    themed: false,
    alsoViewport: true,
    keepScroll: true,
    ready: '[data-testid="save-bar"]',
    prepare: focusUnderBar('#i-phone', '#i-telegram', 'Телефон'),
  },
  {
    name: 'admin-fulfillment',
    area: 'admin',
    title: 'Склады и получение (панель: нет изменений)',
    path: `${shop}/fulfillment`,
    auth: true,
    themed: false,
    ready: '[data-testid="save-bar"]',
  },
  {
    name: 'admin-fulfillment-dirty',
    area: 'admin',
    title: 'Склады и получение: правка инструкции и доставки, панель «Есть несохранённые изменения»',
    path: `${shop}/fulfillment`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    prepare: editFulfillment,
  },
  {
    name: 'admin-more-sheet',
    area: 'admin',
    title: 'Лист «Ещё» нижней панели: у разделов статусы вместо описаний (только телефон и планшет; смотреть -vp)',
    path: shop,
    auth: true,
    themed: false,
    alsoViewport: true,
    maxWidth: 768,
    ready: '[data-testid="admin-bottom-nav"]',
    mock: { hub: 'connected' },
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Ещё' }).click();
      // Статусы приходят отдельными запросами: ждём, пока в строках не останется скелетонов.
      await page.getByTestId('more-sheet').getByTestId('status-text').first().waitFor({ timeout: 10_000 });
      await page.waitForFunction(
        () => {
          const sheet = document.querySelector('[data-testid="more-sheet"]');
          return !!sheet && sheet.querySelectorAll('[data-testid="status-skeleton"]').length === 0;
        },
        null,
        { timeout: 10_000 },
      );
      await page.getByRole('dialog', { name: 'Разделы' }).waitFor({ timeout: 10_000 });
    },
  },
  {
    name: 'admin-sidebar-collapsed',
    area: 'admin',
    title: 'Боковая панель свёрнута (только компьютер)',
    path: shop,
    auth: true,
    themed: false,
    minWidth: 1024,
    ready: '[data-testid="admin-sidebar"]',
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Свернуть' }).click();
      await page.locator('[data-testid="admin-sidebar"][data-collapsed="true"]').waitFor({ timeout: 10_000 });
      // Ширина панели меняется за 150 мс; ждём, пока она станет свёрнутой, а не снимаем на полпути.
      await page.waitForFunction(() => document.querySelector('[data-testid="admin-sidebar"]')!.getBoundingClientRect().width <= 80, null, { timeout: 5_000 });
    },
  },
  {
    name: 'admin-notifications',
    area: 'admin',
    title: 'Уведомления (не подключены; панель: нет изменений)',
    path: `${shop}/notifications`,
    auth: true,
    themed: false,
    ready: '[data-testid="save-bar"]',
  },
  {
    name: 'admin-notifications-connected',
    area: 'admin',
    title: 'Уведомления: подключены (бот, токен-маска, очередь с неотправленными; панель: нет изменений)',
    path: `${shop}/notifications`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { notifications: 'connected' },
    prepare: async (page) => {
      await page.getByTestId('notifications-queue').waitFor({ timeout: 10_000 });
    },
  },
  {
    name: 'admin-notifications-delete',
    area: 'admin',
    title: 'Уведомления: «Отключить и удалить» открыло окно «Удалить подключение?» вместо системного (смотреть -vp)',
    path: `${shop}/notifications`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { notifications: 'connected' },
    prepare: async (page) => {
      await page.getByTestId('notifications-queue').waitFor({ timeout: 10_000 });
      await page.getByTestId('notifications-delete').click();
      await page.getByTestId('notifications-delete-dialog').waitFor({ timeout: 10_000 });
    },
  },
  {
    name: 'admin-notifications-dirty',
    area: 'admin',
    title: 'Уведомления: введены токен и другой получатель, панель «Есть несохранённые изменения»',
    path: `${shop}/notifications`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { notifications: 'connected' },
    prepare: editNotifications,
  },
  {
    name: 'admin-notifications-error',
    area: 'admin',
    title: 'Уведомления: сервер отказал (бот не может писать в чат), панель «Не сохранилось: …», введённое осталось в полях',
    path: `${shop}/notifications`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { notifications: 'save-refused' },
    expectedConsoleErrors: /status of 400/,
    prepare: async (page) => {
      await editNotifications(page);
      await save(page);
      await page.getByTestId('save-bar-error').waitFor({ timeout: 10_000 });
      await expectErrorReason(page);
    },
  },
  {
    name: 'admin-notifications-error-tab',
    area: 'admin',
    title: 'Уведомления: после отказа сервера (панель выросла до двух строк на телефоне) поле «Токен бота» получило фокус клавишей Tab, оно ниже панели (смотреть -vp)',
    path: `${shop}/notifications`,
    auth: true,
    themed: false,
    alsoViewport: true,
    keepScroll: true,
    ready: '[data-testid="save-bar"]',
    mock: { notifications: 'save-refused' },
    expectedConsoleErrors: /status of 400/,
    prepare: async (page) => {
      await editNotifications(page);
      await save(page);
      await page.getByTestId('save-bar-error').waitFor({ timeout: 10_000 });
      await expectErrorReason(page);
      await focusUnderBar('#n-token', '#n-chat', 'Токен бота', 96)(page);
    },
  },
  {
    name: 'admin-notifications-tab',
    area: 'admin',
    title: 'Уведомления: поле «Токен бота» получило фокус клавишей Tab под залипающей панелью (смотреть -vp)',
    path: `${shop}/notifications`,
    auth: true,
    themed: false,
    alsoViewport: true,
    keepScroll: true,
    ready: '[data-testid="save-bar"]',
    mock: { notifications: 'connected' },
    prepare: focusUnderBar('#n-token', '#n-chat', 'Токен бота'),
  },
  {
    name: 'admin-bot',
    area: 'admin',
    title: 'Подключение бота (не подключён: шаги 1–4, панели нет)',
    path: `${shop}/bot`,
    auth: true,
    themed: false,
    ready: '[data-testid="bot-steps"]',
  },
  {
    name: 'admin-bot-connected',
    area: 'admin',
    title: 'Подключение бота: бот подключён (карточка бота и ряд действий, приветствие, кнопки, предпросмотр; панель: нет изменений)',
    path: `${shop}/bot`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { bot: 'connected' },
  },
  {
    name: 'admin-bot-dirty',
    area: 'admin',
    title: 'Подключение бота: правки приветствия и текста кнопки, панель «Есть несохранённые изменения»',
    path: `${shop}/bot`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { bot: 'connected' },
    prepare: editBot,
  },
  {
    name: 'admin-bot-error',
    area: 'admin',
    title: 'Подключение бота: сервер отказал (слишком много Premium Emoji), панель «Не сохранилось: …», правки остались',
    path: `${shop}/bot`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { bot: 'save-refused' },
    expectedConsoleErrors: /status of 400/,
    prepare: async (page) => {
      await editBot(page);
      await save(page);
      await page.getByTestId('save-bar-error').waitFor({ timeout: 10_000 });
      await expectErrorReason(page);
    },
  },
  {
    name: 'admin-bot-invalid',
    area: 'admin',
    title: 'Подключение бота: пустой текст кнопки → «Сохранить»: в панели «Введите текст кнопки открытия», поле подсвечено и в фокусе, запрос не ушёл',
    path: `${shop}/bot`,
    auth: true,
    themed: false,
    alsoViewport: true,
    keepScroll: true,
    ready: '[data-testid="save-bar"]',
    mock: { bot: 'connected' },
    prepare: async (page) => {
      await page.getByTestId('bot-open-text').fill('');
      await waitDirty(page);
      await save(page);
      await page.getByTestId('save-bar-error').waitFor({ timeout: 10_000 });
      await expectErrorReason(page);
      const focused = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.testid ?? '');
      if (focused !== 'bot-open-text') throw new Error(`после ошибки валидации фокус на «${focused}», а не на пустом поле кнопки`);
    },
  },
  {
    name: 'admin-bot-tab',
    area: 'admin',
    title: 'Подключение бота: поле «Telegram менеджера» получило фокус клавишей Tab под залипающей панелью (смотреть -vp)',
    path: `${shop}/bot`,
    auth: true,
    themed: false,
    alsoViewport: true,
    keepScroll: true,
    ready: '[data-testid="save-bar"]',
    mock: { bot: 'connected' },
    prepare: focusUnderBar('#bot-manager-url', '#bot-manager-emoji', 'Telegram менеджера'),
  },
  {
    name: 'admin-bot-conflict',
    area: 'admin',
    title: 'Подключение бота: бот уже подключён к другому сервису — блок подтверждения замены (флажок не отмечен, «Заменить и подключить» недоступна)',
    path: `${shop}/bot`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="bot-steps"]',
    mock: { bot: 'conflict' },
    expectedConsoleErrors: /status of 409/,
    prepare: async (page) => {
      await page.getByTestId('bot-token').fill('000000000:TESTTESTTESTTESTTESTTESTTESTTESTTEST');
      await page.getByTestId('bot-connect').click();
      await page.getByTestId('bot-webhook-conflict').waitFor({ timeout: 10_000 });
    },
  },
  {
    name: 'admin-broadcast',
    area: 'admin',
    title: 'Рассылка (бот не подключён: «Сначала подключите бота», панели нет)',
    path: `${shop}/broadcast`,
    auth: true,
    themed: false,
    ready: '[data-testid="broadcast-no-bot"]',
  },
  {
    name: 'admin-broadcast-ready',
    area: 'admin',
    title: 'Рассылка: чистая форма (панель «Напишите сообщение»), получатели 128, предпросмотр, история из двух рассылок',
    path: `${shop}/broadcast`,
    auth: true,
    themed: false,
    alsoViewport: true,
    fixedTime: BROADCAST_NOW,
    ready: '[data-testid="save-bar"]',
    mock: { broadcast: 'ready' },
    prepare: async (page) => {
      await page.getByTestId('broadcast-history-item').first().waitFor({ timeout: 10_000 });
    },
  },
  {
    name: 'admin-broadcast-dirty',
    area: 'admin',
    title: 'Рассылка: набран текст, панель «Сообщение готово к отправке»',
    path: `${shop}/broadcast`,
    auth: true,
    themed: false,
    alsoViewport: true,
    fixedTime: BROADCAST_NOW,
    ready: '[data-testid="save-bar"]',
    mock: { broadcast: 'ready' },
    prepare: writeBroadcast,
  },
  {
    name: 'admin-broadcast-confirm',
    area: 'admin',
    title: 'Рассылка: «Отправить» на панели открыло окно «Отправить рассылку?» (панель в «Отправляем…»)',
    path: `${shop}/broadcast`,
    auth: true,
    themed: false,
    alsoViewport: true,
    fixedTime: BROADCAST_NOW,
    ready: '[data-testid="save-bar"]',
    mock: { broadcast: 'ready' },
    prepare: async (page) => {
      await writeBroadcast(page);
      await save(page);
      await page.getByTestId('broadcast-confirm').waitFor({ timeout: 10_000 });
      await checkDialog(page, 'broadcast-confirm');
    },
  },
  {
    name: 'admin-broadcast-error',
    area: 'admin',
    title: 'Рассылка: после подтверждения сервер отказал (Telegram недоступен), панель «Не отправилось: …», текст остался',
    path: `${shop}/broadcast`,
    auth: true,
    themed: false,
    alsoViewport: true,
    fixedTime: BROADCAST_NOW,
    ready: '[data-testid="save-bar"]',
    mock: { broadcast: 'start-refused' },
    expectedConsoleErrors: /status of 502/,
    prepare: async (page) => {
      await writeBroadcast(page);
      await save(page);
      await page.getByTestId('broadcast-confirm-ok').click();
      await page.getByTestId('save-bar-error').waitFor({ timeout: 10_000 });
      await page.getByTestId('broadcast-confirm').waitFor({ state: 'detached', timeout: 10_000 });
      await expectErrorReason(page);
    },
  },
  {
    name: 'admin-broadcast-invalid',
    area: 'admin',
    title: 'Рассылка: пустой текст кнопки → «Отправить»: в панели «Введите текст кнопки», поле подсвечено и в фокусе, окно не открылось',
    path: `${shop}/broadcast`,
    auth: true,
    themed: false,
    alsoViewport: true,
    keepScroll: true,
    fixedTime: BROADCAST_NOW,
    ready: '[data-testid="save-bar"]',
    mock: { broadcast: 'ready' },
    prepare: async (page) => {
      await writeBroadcast(page);
      await page.getByTestId('broadcast-button-text').fill('');
      await save(page);
      await page.getByTestId('save-bar-error').waitFor({ timeout: 10_000 });
      await expectErrorReason(page);
      if ((await page.getByTestId('broadcast-confirm').count()) > 0) throw new Error('при ошибке проверки окно подтверждения не должно открываться');
      const focused = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.testid ?? '');
      if (focused !== 'broadcast-button-text') throw new Error(`после ошибки проверки фокус на «${focused}», а не на пустом поле кнопки`);
    },
  },
  {
    name: 'admin-broadcast-sending',
    area: 'admin',
    title: 'Рассылка: идёт отправка (карточка прогресса, «Остановить рассылку»), панель отключена с подсказкой «Новую рассылку можно запустить после завершения текущей»',
    path: `${shop}/broadcast`,
    auth: true,
    themed: false,
    alsoViewport: true,
    fixedTime: BROADCAST_NOW,
    ready: '[data-testid="broadcast-progress"]',
    mock: { broadcast: 'sending' },
    prepare: async (page) => {
      await writeBroadcast(page);
      const disabled = await page.getByTestId('save-bar-save').isDisabled();
      if (!disabled) throw new Error('пока идёт рассылка, «Отправить» на панели должна быть отключена');
    },
  },
  {
    name: 'admin-broadcast-leave',
    area: 'admin',
    title: 'Рассылка: набран текст, переход по ссылке навигации открыл окно «Выйти без отправки?» (без кнопки «Сохранить»)',
    path: `${shop}/broadcast`,
    auth: true,
    themed: false,
    alsoViewport: true,
    fixedTime: BROADCAST_NOW,
    ready: '[data-testid="save-bar"]',
    mock: { broadcast: 'ready' },
    prepare: async (page) => {
      await writeBroadcast(page);
      await page.locator('nav[aria-label="Разделы магазина"] a:not([aria-current="page"])').first().click();
      await page.getByTestId('unsaved-dialog').waitFor({ timeout: 10_000 });
      if ((await page.getByTestId('unsaved-save').count()) > 0) throw new Error('в окне «Выйти без отправки?» не должно быть кнопки «Сохранить»');
      await checkDialog(page, 'unsaved-dialog');
    },
  },
  {
    name: 'admin-broadcast-tab',
    area: 'admin',
    title: 'Рассылка: поле «Текст кнопки» получило фокус клавишей Tab под залипающей панелью (смотреть -vp)',
    path: `${shop}/broadcast`,
    auth: true,
    themed: false,
    alsoViewport: true,
    keepScroll: true,
    fixedTime: BROADCAST_NOW,
    ready: '[data-testid="save-bar"]',
    mock: { broadcast: 'ready' },
    prepare: focusUnderBar('#broadcast-button-text', '#broadcast-button-emoji', 'Текст кнопки'),
  },
  {
    name: 'storefront-home',
    area: 'storefront',
    title: 'Витрина: главная (радиус по умолчанию 14: карточка и плитка 18, нижняя панель 22, пункт 16 px — проверка числами)',
    path: `${front}/`,
    auth: false,
    themed: true,
    alsoViewport: true,
    ready: '[data-testid="product-grid"]',
    prepare: checkDefaultRadii,
    // Шрифт по умолчанию — Benzin (otf): ни одного woff2 запрашиваться не должно.
    expectWoff2: [],
  },
  { name: 'storefront-product', area: 'storefront', title: 'Витрина: товар', path: `${front}/product/${FIXTURE_PRODUCT_ID}`, auth: false, themed: true, alsoViewport: true, ready: '[data-testid="product-price"]' },
  { name: 'storefront-cart', area: 'storefront', title: 'Витрина: корзина с товарами', path: `${front}/cart`, auth: false, themed: true, cart: true, alsoViewport: true, ready: '[data-testid="cart-line"]' },
  {
    name: 'storefront-home-sharp',
    area: 'storefront',
    title: 'Витрина: главная при радиусе 0 («Прямой интерфейс») — ни одного скруглённого угла, кроме помеченных [data-round]',
    path: `${front}/`,
    auth: false,
    themed: true,
    alsoViewport: true,
    ready: '[data-testid="product-grid"]',
    mock: { design: 'sharp' },
    prepare: checkSquareStorefront,
  },
  {
    name: 'storefront-product-sharp',
    area: 'storefront',
    title: 'Витрина: товар при радиусе 0',
    path: `${front}/product/${FIXTURE_PRODUCT_ID}`,
    auth: false,
    themed: true,
    alsoViewport: true,
    ready: '[data-testid="product-price"]',
    mock: { design: 'sharp' },
    prepare: checkSquareStorefront,
  },
  {
    name: 'storefront-cart-sharp',
    area: 'storefront',
    title: 'Витрина: корзина при радиусе 0',
    path: `${front}/cart`,
    auth: false,
    themed: true,
    cart: true,
    alsoViewport: true,
    ready: '[data-testid="cart-line"]',
    mock: { design: 'sharp' },
    prepare: checkSquareStorefront,
  },
  {
    name: 'storefront-home-wide',
    area: 'storefront',
    title: 'Витрина: главная при радиусе 28 (карточка и плитка 36 px, нижняя панель — потолок 26 px, поиск — таблетка)',
    path: `${front}/`,
    auth: false,
    themed: true,
    alsoViewport: true,
    ready: '[data-testid="product-grid"]',
    mock: { design: 'wide' },
    prepare: checkWideRadii,
  },
  ...headerScreens(),
  ...categoryScreens(),
  ...catalogScreens(),
  ...comboScreens(),
  {
    name: 'admin-categories-chips',
    area: 'admin',
    title: 'Категории при виде витрины «чипы»: у каждой строки пометка «В выбранном стиле не используется», поле фото рабочее',
    path: `${shop}/categories`,
    auth: true,
    themed: false,
    ready: '[data-testid="category-row"]',
    mock: { storefront: { categories: 'chips' } },
    prepare: prepareCategoriesNote(true),
  },
  {
    name: 'admin-categories-icons',
    area: 'admin',
    title: 'Категории при виде витрины «иконки»: пометки нет (для сверки с admin-categories)',
    path: `${shop}/categories`,
    auth: true,
    themed: false,
    ready: '[data-testid="category-row"]',
    mock: { storefront: { categories: 'icons' } },
    prepare: prepareCategoriesNote(false),
  },
];

SCREENS.push(...warehouseScreens(shop, waitHubStatuses));
SCREENS.push(...stockScreens({ productPath: `${shop}/products/${FIXTURE_PRODUCT_ID}`, checkLayout: checkProductEditLayout, checkDialog }));
SCREENS.push(...productsWarehouseScreens({ path: `${shop}/products`, warehouseId, checkRows: checkProductRows }));
SCREENS.push(...ordersWarehouseScreens({ path: `${shop}/orders`, warehouseId }));
SCREENS.push(...ordersMobileScreens({ path: `${shop}/orders` }));
SCREENS.push(...storefrontWarehouseScreens({ front, productPath: `${front}/product/${FIXTURE_PRODUCT_ID}`, checkSquareStorefront }));
SCREENS.push(...storefrontCatalogScreens({ front }));
SCREENS.push(...storefrontCartScreens({ front }));
SCREENS.push(...myShopsScreens());
SCREENS.push(...authScreens());
SCREENS.push(...platformScreens());
SCREENS.push(...newProductStockScreens({ newPath: `${shop}/products/new`, checkLayout: checkNewProductLayout, save, waitDirty }));
SCREENS.push(...auditScreens({ shop }));

export const SCREEN_NAMES: readonly string[] = SCREENS.map((s) => s.name);

/** Экраны по именам; неизвестное имя — понятная ошибка со списком допустимых. */
export function findScreens(names: readonly string[]): ScreenDef[] {
  const unknown = names.filter((n) => !SCREEN_NAMES.includes(n));
  if (unknown.length > 0) {
    throw new CliError(`Неизвестные экраны: ${unknown.join(', ')}. Доступно: ${SCREEN_NAMES.join(', ')} (или all)`);
  }
  return names.map((n) => SCREENS.find((s) => s.name === n)!);
}
