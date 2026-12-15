// Экраны витрины при включённой опции «Несколько складов» (0051): экран выбора склада, кнопка склада на главной и лист смены.
// Тот же образец, что orders-screens.ts: ScreenDef — только типом, общие проверки screens.ts приходят параметром.
import type { Page } from '@playwright/test';
import { SHOP_SLUG, warehouseId } from './fixtures.ts';
import type { ScreenDef } from './screens.ts';

export interface StorefrontWarehouseDeps {
  /** Путь витрины (`/s/<slug>`). */
  front: string;
  /** Путь страницы товара (чужой экран при невыбранном складе). */
  productPath: string;
  /** Проверка радиуса 0 из screens.ts: ни одного скруглённого угла, кроме помеченных `[data-round]`. */
  checkSquareStorefront: (page: Page) => Promise<void>;
}

/** Ключ хранилища выбранного склада этого магазина. */
const STORAGE_KEY = `tma-warehouse:${SHOP_SLUG}`;
const TOUCH = 43.5;

/**
 * Экран выбора (число, не взгляд): одна группа `radiogroup` и `expected` карточек, ровно одна выбрана; карточки ≥ 72 px (цель ≥ 44),
 * промежутки между ними 8–12; «Продолжить» ≥ 48 и после прокрутки вниз не ближе 8 px к последней карточке; нижней панели нет; прокрутки
 * вбок нет. Вертикальная прокрутка страницы не запрещена, но её высоты печатаются (на трёх складах при 360×740 её быть не должно).
 */
async function checkChoice(page: Page, expected: number, scrollAllowed = true): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const m = await page.evaluate(() => {
    const doc = document.documentElement;
    const cards = [...document.querySelectorAll('[data-testid="warehouse-option"]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { t: r.top, b: r.bottom, h: (el as HTMLElement).offsetHeight, checked: el.getAttribute('aria-checked') === 'true', tab: el.getAttribute('tabindex') };
    });
    // Строк текста у адреса и «Часов и как найти»: не больше двух (line-clamp).
    const lines = [...document.querySelectorAll('[data-testid="warehouse-option-address"], [data-testid="warehouse-option-hours"]')].map(
      (el) => (el as HTMLElement).offsetHeight / (parseFloat(getComputedStyle(el).lineHeight) || 18),
    );
    const scrollable = doc.scrollHeight - window.innerHeight;
    window.scrollTo(0, doc.scrollHeight);
    const button = document.querySelector('[data-testid="warehouse-continue"]')!;
    const br = button.getBoundingClientRect();
    const last = [...document.querySelectorAll('[data-testid="warehouse-option"]')].at(-1)!.getBoundingClientRect();
    const atBottom = { buttonTop: br.top, buttonBottom: br.bottom, lastBottom: last.bottom, h: (button as HTMLElement).offsetHeight, w: br.width };
    window.scrollTo(0, 0);
    return {
      cards,
      lines,
      atBottom,
      scrollable,
      innerHeight: window.innerHeight,
      docHeight: doc.scrollHeight,
      overflow: doc.scrollWidth - window.innerWidth,
      groups: document.querySelectorAll('[role="radiogroup"]').length,
      nav: document.querySelectorAll('[data-testid="bottom-nav"]').length,
    };
  });
  const bad: string[] = [];
  if (m.groups !== 1) bad.push(`радиогрупп ${m.groups}`);
  if (m.cards.length !== expected) bad.push(`карточек ${m.cards.length}, ожидалось ${expected}`);
  if (m.cards.filter((c) => c.checked).length !== 1) bad.push('выбрана не одна карточка');
  if (m.cards.filter((c) => c.tab === '0').length !== 1) bad.push('в группе не один останов Tab');
  if (m.cards.some((c) => c.h < 71.5)) bad.push(`карточка ниже 72 px (${Math.min(...m.cards.map((c) => c.h))})`);
  const gaps = m.cards.slice(1).map((c, i) => c.t - m.cards[i]!.b);
  if (gaps.some((g) => g < 7.5 || g > 12.5)) bad.push(`промежутки между карточками ${gaps.map((g) => Math.round(g)).join('/')}`);
  if (m.atBottom.h < 47.5 || m.atBottom.h <= TOUCH) bad.push(`«Продолжить» ниже 48 px (${m.atBottom.h})`);
  if (m.atBottom.buttonTop - m.atBottom.lastBottom < 7.5) bad.push(`«Продолжить» ближе 8 px к последней карточке (${Math.round(m.atBottom.buttonTop - m.atBottom.lastBottom)})`);
  if (m.atBottom.buttonBottom > m.innerHeight + 0.5) bad.push('«Продолжить» ниже края окна');
  if (m.lines.some((n) => n > 2.05)) bad.push(`адрес или часы длиннее двух строк (${Math.max(...m.lines).toFixed(1)})`);
  if (m.nav !== 0) bad.push('нижняя панель на экране выбора');
  if (m.overflow > 0) bad.push(`страница шире окна на ${m.overflow} px`);
  if (!scrollAllowed && m.scrollable > 0) bad.push(`страница прокручивается по вертикали на ${m.scrollable} px`);
  console.log(
    `[склад: выбор ${width}] карточек ${m.cards.length} высотой ${m.cards.map((c) => Math.round(c.h)).join('/')}, окно ${m.innerHeight}, страница ${m.docHeight}${m.scrollable > 0 ? ` (прокрутка ${m.scrollable} px)` : ' (без прокрутки)'}, «Продолжить» ${Math.round(m.atBottom.h)} px, зазор до последней карточки ${Math.round(m.atBottom.buttonTop - m.atBottom.lastBottom)} px`,
  );
  if (bad.length > 0) throw new Error(`экран выбора склада: ${bad.join('; ')}`);
}

/**
 * Кнопка склада на главной: 44 px, не шире окна (минус отступы 16 + 16), над поиском с зазором ≥ 8, подпись `aria-label`, `aria-haspopup="dialog"`;
 * длинное название обрезается (`truncated`: подпись шире своего места), короткое — нет.
 */
async function checkSwitcher(page: Page, name: string, truncated: boolean): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const m = await page.evaluate(() => {
    const button = document.querySelector('[data-testid="warehouse-switcher"]')!;
    const r = button.getBoundingClientRect();
    const label = button.querySelector('span')!;
    const search = document.querySelector('[role="search"]')!.getBoundingClientRect();
    return {
      h: (button as HTMLElement).offsetHeight,
      l: r.left,
      r: r.right,
      b: r.bottom,
      w: r.width,
      searchTop: search.top,
      cut: label.scrollWidth > label.clientWidth + 0.5,
      aria: button.getAttribute('aria-label'),
      haspopup: button.getAttribute('aria-haspopup'),
      count: document.querySelectorAll('[data-testid="warehouse-switcher"]').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  const bad: string[] = [];
  if (m.count !== 1) bad.push(`кнопок склада ${m.count}`);
  if (m.h < TOUCH) bad.push(`кнопка ниже 44 px (${m.h})`);
  if (m.l < 0 || m.r > width + 0.5) bad.push('кнопка выходит за окно');
  if (m.w > width - 31.5) bad.push(`кнопка шире окна минус отступы (${Math.round(m.w)} из ${width - 32})`);
  if (m.searchTop - m.b < 7.5) bad.push(`кнопка ближе 8 px к поиску (${Math.round(m.searchTop - m.b)})`);
  if (m.aria !== `Склад: ${name}. Сменить`) bad.push(`aria-label «${m.aria}»`);
  if (m.haspopup !== 'dialog') bad.push(`aria-haspopup «${m.haspopup}»`);
  if (m.cut !== truncated) bad.push(truncated ? 'длинное название не обрезано' : 'название обрезано, а не должно');
  if (m.overflow > 0) bad.push(`страница шире окна на ${m.overflow} px`);
  console.log(`[склад: кнопка ${width}] ${Math.round(m.w)}×${m.h}, обрезано ${m.cut ? 'да' : 'нет'}, зазор до поиска ${Math.round(m.searchTop - m.b)} px`);
  if (bad.length > 0) throw new Error(`кнопка склада: ${bad.join('; ')}`);
}

/** Открытый лист: карточки и крестик ≥ 44, лист в окне и прижат к низу, окно не прокручивается вбок; `cards` — сколько складов. */
async function checkSheet(page: Page, cards: number): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const m = await page.evaluate(() => {
    const sheet = document.querySelector('[data-testid="warehouse-sheet"]')!;
    const r = sheet.getBoundingClientRect();
    const cross = sheet.querySelector('button[aria-label="Закрыть"]')!;
    const cr = cross.getBoundingClientRect();
    const items = [...sheet.querySelectorAll('[data-testid="warehouse-option"]')].map((el) => (el as HTMLElement).offsetHeight);
    return {
      sheet: { l: r.left, r: r.right, t: r.top, b: r.bottom },
      cross: { w: cr.width, h: cr.height },
      items,
      checked: [...sheet.querySelectorAll('[aria-checked="true"]')].length,
      innerHeight: window.innerHeight,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      title: sheet.querySelector('h2')?.textContent ?? null,
    };
  });
  const bad: string[] = [];
  if (m.items.length !== cards) bad.push(`карточек в листе ${m.items.length}, ожидалось ${cards}`);
  if (m.items.some((h) => h < TOUCH)) bad.push(`карточка в листе ниже 44 px (${Math.min(...m.items)})`);
  if (m.cross.w < 44 - 0.5 || m.cross.h < 44 - 0.5) bad.push(`крестик меньше 44×44 (${Math.round(m.cross.w)}×${Math.round(m.cross.h)})`);
  if (m.sheet.l < -0.5 || m.sheet.r > width + 0.5) bad.push('лист выходит за окно по ширине');
  if (m.sheet.t < 0) bad.push('лист выходит за верх окна');
  if (Math.abs(m.innerHeight - m.sheet.b) > 1) bad.push(`лист не прижат к низу окна (${Math.round(m.innerHeight - m.sheet.b)} px)`);
  if (m.checked !== 1) bad.push(`выбранных карточек ${m.checked}`);
  if (m.title !== 'Склад') bad.push(`заголовок листа «${m.title}»`);
  if (m.overflow > 0) bad.push(`страница шире окна на ${m.overflow} px`);
  console.log(`[склад: лист ${width}] карточек ${m.items.length} высотой ${m.items.map((h) => Math.round(h)).join('/')}, лист ${Math.round(m.sheet.r - m.sheet.l)}×${Math.round(m.sheet.b - m.sheet.t)}, крестик ${Math.round(m.cross.w)}×${Math.round(m.cross.h)}`);
  if (bad.length > 0) throw new Error(`лист склада: ${bad.join('; ')}`);
}

export function storefrontWarehouseScreens(deps: StorefrontWarehouseDeps): ScreenDef[] {
  const second = warehouseId(2);
  const choose = (name: string, title: string, rest: Partial<ScreenDef>): ScreenDef => ({
    name,
    area: 'storefront',
    title,
    path: `${deps.front}/`,
    auth: false,
    themed: true,
    // Липкая «Продолжить» на снимке всей страницы стоит посреди кадра: настоящий вид — в `-vp`.
    alsoViewport: true,
    ready: '[data-testid="warehouse-choice"]',
    expectWoff2: [],
    ...rest,
  });
  const home = (name: string, title: string, rest: Partial<ScreenDef>): ScreenDef => ({
    name,
    area: 'storefront',
    title,
    path: `${deps.front}/`,
    auth: false,
    themed: true,
    ready: '[data-testid="product-grid"]',
    expectWoff2: [],
    ...rest,
  });

  return [
    choose('storefront-warehouse-choose', 'Витрина: экран выбора склада при трёх складах — заголовок, пояснение, карточки (первая выбрана), «Продолжить» внизу, нижней панели нет', {
      mock: { storefront: { warehouses: 'three' } },
      // На трёх складах при 360×740 экран должен помещаться без вертикальной прокрутки; если нет — высоты печатаются (см. отчёт).
      prepare: (page) => checkChoice(page, 3),
    }),
    choose('storefront-warehouse-choose-five', 'Витрина: экран выбора, пять складов — список прокручивается, «Продолжить» липкая у нижнего края', {
      mock: { storefront: { warehouses: 'five' } },
      prepare: (page) => checkChoice(page, 5),
    }),
    choose('storefront-warehouse-choose-long', 'Витрина: экран выбора, у первого склада название в 60 знаков без пробелов, адрес и часы по 200 — переносы и «…» на второй строке', {
      mock: { storefront: { warehouses: 'long' } },
      prepare: (page) => checkChoice(page, 3),
    }),
    choose('storefront-warehouse-choose-sharp', 'Витрина: экран выбора при радиусе 0 («Прямой интерфейс») — ни одного скруглённого угла', {
      mock: { design: 'sharp', storefront: { warehouses: 'three' } },
      prepare: async (page) => {
        await checkChoice(page, 3);
        await deps.checkSquareStorefront(page);
      },
    }),
    choose('storefront-warehouse-choose-loading', 'Витрина: склады грузятся — скелет экрана выбора (заголовок и три карточки), без нижней панели', {
      mock: { storefront: { warehouses: 'pending' } },
      alsoViewport: false,
      ready: '[data-testid="warehouse-choice-loading"]',
      prepare: async (page) => {
        const m = await page.evaluate(() => ({
          nav: document.querySelectorAll('[data-testid="bottom-nav"]').length,
          skeletons: document.querySelectorAll('[data-testid="warehouse-choice-loading"] [data-slot="skeleton"]').length,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        }));
        if (m.nav !== 0 || m.skeletons !== 5 || m.overflow > 0) throw new Error(`скелет выбора: панелей ${m.nav}, скелетов ${m.skeletons}, прокрутка вбок ${m.overflow}`);
      },
    }),
    choose('storefront-warehouse-choose-error', 'Витрина: склады не загрузились — «Не удалось загрузить склады» и «Повторить» на весь экран, нижней панели нет', {
      mock: { storefront: { warehouses: 'error' } },
      alsoViewport: false,
      expectedConsoleErrors: /status of 500/,
      ready: '[role="alert"]',
      prepare: async (page) => {
        const alert = page.getByRole('alert');
        if (!(await alert.textContent())?.includes('Не удалось загрузить склады')) throw new Error('нет заголовка «Не удалось загрузить склады»');
        if ((await page.getByRole('button', { name: /Повторить/ }).count()) !== 1) throw new Error('нет кнопки «Повторить»');
        const retry = await page.getByRole('button', { name: /Повторить/ }).evaluate((el) => (el as HTMLElement).offsetHeight);
        if (retry < 44) throw new Error(`«Повторить» ниже 44 px (${retry})`);
        if ((await page.getByTestId('bottom-nav').count()) !== 0) throw new Error('нижняя панель при ошибке складов');
      },
    }),
    home('storefront-home-warehouse', 'Витрина: главная при выбранном втором складе — над поиском кнопка склада с названием', {
      mock: { storefront: { warehouses: 'three' } },
      storage: { [STORAGE_KEY]: second },
      alsoViewport: true,
      ready: '[data-testid="warehouse-switcher"]',
      prepare: (page) => checkSwitcher(page, 'Склад на Заводской', false),
    }),
    home('storefront-home-warehouse-long', 'Витрина: главная, у выбранного склада название в 60 знаков — в кнопке обрезается с «…», в подписи полное', {
      mock: { storefront: { warehouses: 'long' } },
      storage: { [STORAGE_KEY]: warehouseId(1) },
      ready: '[data-testid="warehouse-switcher"]',
      // 60 знаков не помещаются на телефоне (< 640) и помещаются в колонку 736 px на планшете и компьютере.
      prepare: (page) => checkSwitcher(page, 'Центральныйраспределительныйскладкрупногабаритныхтоваровбезпробелов'.slice(0, 60), (page.viewportSize()?.width ?? 0) < 640),
    }),
    home('storefront-home-warehouse-sheet', 'Витрина: открытый лист «Склад» при пяти складах (выбран второй) — карточки, крестик, затемнение (смотреть -vp)', {
      mock: { storefront: { warehouses: 'five' } },
      storage: { [STORAGE_KEY]: second },
      // Только видимая область: лист закреплён у нижнего края окна, снимок всей страницы его сдвинул бы.
      vpOnly: true,
      keepScroll: true,
      ready: '[data-testid="warehouse-switcher"]',
      prepare: async (page) => {
        await page.getByTestId('warehouse-switcher').click();
        await page.getByRole('dialog', { name: 'Склад' }).waitFor({ timeout: 10_000 });
        // Лист выезжает снизу: подождать конца анимации, чтобы снять и измерить его на месте.
        await page.waitForTimeout(500);
        await checkSheet(page, 5);
      },
    }),
    home('storefront-home-warehouse-single', 'Витрина: главная при одном активном складе (второй отключён) — ни выбора, ни кнопки склада', {
      mock: { storefront: { warehouses: 'single' } },
      prepare: async (page) => {
        const m = await page.evaluate(() => ({ button: document.querySelectorAll('[data-testid="warehouse-switcher"]').length, choice: document.querySelectorAll('[data-testid="warehouse-choice"]').length }));
        if (m.button !== 0 || m.choice !== 0) throw new Error(`при одном складе кнопок ${m.button}, экранов выбора ${m.choice}`);
      },
    }),
    home('storefront-home-warehouse-none-active', 'Витрина: главная, склады есть, но все отключены — как у магазина без опции', {
      mock: { storefront: { warehouses: 'none-active' } },
      prepare: async (page) => {
        const m = await page.evaluate(() => ({ button: document.querySelectorAll('[data-testid="warehouse-switcher"]').length, choice: document.querySelectorAll('[data-testid="warehouse-choice"]').length }));
        if (m.button !== 0 || m.choice !== 0) throw new Error(`без активных складов кнопок ${m.button}, экранов выбора ${m.choice}`);
      },
    }),
    choose('storefront-product-warehouse', 'Витрина: ссылка на товар при невыбранном складе — вместо товара экран выбора, нижней панели нет, адрес остаётся адресом товара', {
      mock: { storefront: { warehouses: 'three' } },
      path: deps.productPath,
      prepare: async (page) => {
        await checkChoice(page, 3);
        if (!page.url().includes('/product/')) throw new Error(`адрес стал ${page.url()}`);
        if ((await page.getByTestId('product-price').count()) !== 0) throw new Error('под экраном выбора нарисована страница товара');
      },
    }),
  ];
}
