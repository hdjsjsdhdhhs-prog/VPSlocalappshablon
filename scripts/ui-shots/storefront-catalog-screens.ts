// Экраны витрины «каталог по складу» (0052): список, страница товара и быстрый выбор показывают наличие ВЫБРАННОГО склада.
// Тот же образец, что storefront-warehouse-screens.ts (0051). Данные — сценарий `storefront: { warehouses: 'three', warehouseStock: 'differs' }`:
// склад 1 «Основной склад» — все шесть товаров; склад 2 «Склад на Заводской» — три (чай «Жасмин» — «мало», «Арабика», мёд); склад 3 «Склад в центре» — пусто.
import type { Page } from '@playwright/test';
import { SHOP_SLUG, productIdOf, warehouseId } from './fixtures.ts';
import type { ScreenDef } from './screens.ts';

export interface StorefrontCatalogDeps {
  /** Путь витрины (`/s/<slug>`). */
  front: string;
}

const STORAGE_KEY = `tma-warehouse:${SHOP_SLUG}`;
const TOUCH = 43.5;
const SECOND_NAME = 'Склад на Заводской';
const THIRD_NAME = 'Склад в центре';

const cards = (page: Page) => page.getByTestId('product-card');

/** Нет прокрутки вбок; печатает, что измерено. */
async function noSideScroll(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) throw new Error(`${label}: страница шире окна на ${overflow} px`);
}

/** Названия карточек на странице, по порядку. */
async function cardTitles(page: Page): Promise<string[]> {
  return page.evaluate(() => [...document.querySelectorAll('[data-testid="product-card"]')].map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()));
}

/** Прокрутить к заголовку списка товаров (он чуть ниже верха окна): так пустое состояние целиком в видимой области. */
async function scrollToList(page: Page): Promise<void> {
  await page.evaluate(() => {
    const title = document.querySelector('[data-testid="products-title"]')!;
    window.scrollTo(0, Math.max(0, Math.round(title.getBoundingClientRect().top + window.scrollY - 24)));
  });
  await page.waitForTimeout(150);
}

/** Кнопка склада на месте, 44 px, с названием `name`. */
async function expectSwitcher(page: Page, name: string): Promise<void> {
  const button = page.getByTestId('warehouse-switcher');
  if ((await button.count()) !== 1) throw new Error('кнопки склада нет');
  const label = await button.getAttribute('aria-label');
  if (label !== `Склад: ${name}. Сменить`) throw new Error(`aria-label кнопки склада «${label}»`);
  const height = await button.evaluate((el) => (el as HTMLElement).offsetHeight);
  if (height < TOUCH) throw new Error(`кнопка склада ниже 44 px (${height})`);
}

export function storefrontCatalogScreens(deps: StorefrontCatalogDeps): ScreenDef[] {
  const second = warehouseId(2);
  const third = warehouseId(3);
  const base = (name: string, title: string, rest: Partial<ScreenDef>): ScreenDef => ({
    name,
    area: 'storefront',
    title,
    path: `${deps.front}/`,
    auth: false,
    themed: true,
    ready: '[data-testid="product-grid"]',
    expectWoff2: [],
    mock: { storefront: { warehouses: 'three', warehouseStock: 'differs' } },
    storage: { [STORAGE_KEY]: second },
    ...rest,
  });

  return [
    base('storefront-home-warehouse-catalog', 'Витрина: главная при выбранном «Склад на Заводской» — в каталоге ровно три товара, которые есть именно там (из шести)', {
      alsoViewport: true,
      prepare: async (page) => {
        const titles = await cardTitles(page);
        console.log(`  [склад 2] карточек ${titles.length}: ${titles.map((t) => t.slice(0, 24)).join(' | ')}`);
        if (titles.length !== 3) throw new Error(`на складе 2 карточек ${titles.length}, ожидалось 3`);
        const expected = ['Чай зелёный', 'Кофе в зёрнах', 'Мёд липовый'];
        for (const part of expected) if (!titles.some((t) => t.includes(part))) throw new Error(`нет товара «${part}» на складе 2`);
        for (const absent of ['Чай чёрный', 'Чашка керамическая', 'Подарочный набор']) if (titles.some((t) => t.includes(absent))) throw new Error(`товар «${absent}» не должен быть на складе 2`);
        await expectSwitcher(page, SECOND_NAME);
        await noSideScroll(page, 'каталог склада 2');
      },
    }),
    base('storefront-home-warehouse-empty', 'Витрина: главная при выбранном «Склад в центре» (пусто) — «На складе «…» пока ничего нет. Выберите другой склад.», кнопка склада на месте (-vp: так видит покупатель)', {
      storage: { [STORAGE_KEY]: third },
      ready: '[data-testid="warehouse-switcher"]',
      // Плавающая нижняя панель на снимке всей страницы стоит посреди кадра и закрывает текст: настоящий вид — только `-vp`, прокрученный к заголовку списка.
      vpOnly: true,
      keepScroll: true,
      prepare: async (page) => {
        const text = `На складе «${THIRD_NAME}» пока ничего нет. Выберите другой склад.`;
        await page.getByText(text).waitFor({ timeout: 10_000 });
        await scrollToList(page);
        if ((await cards(page).count()) !== 0) throw new Error('на пустом складе есть карточки');
        if ((await page.getByText('Загляните позже.').count()) !== 0) throw new Error('остался прежний текст «Загляните позже.»');
        await expectSwitcher(page, THIRD_NAME);
        await noSideScroll(page, 'пустой склад');
      },
    }),
    base('storefront-home-warehouse-category-empty', 'Витрина: категория «Чай» на пустом складе — «На складе «…» пока нет таких товаров. Выберите другой склад.», «Показать все товары»', {
      path: `${deps.front}/?category=tea`,
      storage: { [STORAGE_KEY]: third },
      ready: '[data-testid="warehouse-switcher"]',
      vpOnly: true,
      keepScroll: true,
      prepare: async (page) => {
        const text = `На складе «${THIRD_NAME}» пока нет таких товаров. Выберите другой склад.`;
        await page.getByText(text).waitFor({ timeout: 10_000 });
        await scrollToList(page);
        if ((await page.getByRole('button', { name: 'Показать все товары' }).count()) < 1) throw new Error('нет кнопки «Показать все товары»');
        await expectSwitcher(page, THIRD_NAME);
        await noSideScroll(page, 'пустая категория');
      },
    }),
    base('storefront-product-warehouse-out', 'Витрина: товар, который есть на складе 1, но нет на выбранном «Склад на Заводской» — «Нет в наличии», «В корзину» отключена', {
      path: `${deps.front}/product/${productIdOf(2)}`,
      ready: '[data-testid="product-stock"]',
      prepare: async (page) => {
        const stock = (await page.getByTestId('product-stock').textContent())?.trim();
        if (stock !== 'Нет в наличии') throw new Error(`статус товара «${stock}», ожидалось «Нет в наличии»`);
        const add = page.getByTestId('add-to-cart');
        if (!(await add.isDisabled())) throw new Error('«В корзину» не отключена у товара, которого нет на складе');
        await noSideScroll(page, 'товар без остатка на складе');
      },
    }),
    base('storefront-product-warehouse-low', 'Витрина: чай «Жасмин» на складе «Склад на Заводской» — «Осталось мало» (на складе 2 штуки); «Сенча» и «Мята» там закончились', {
      path: `${deps.front}/product/${productIdOf(1)}`,
      ready: '[data-testid="product-stock"]',
      prepare: async (page) => {
        const stock = (await page.getByTestId('product-stock').textContent())?.trim();
        if (stock !== 'Осталось мало') throw new Error(`статус товара «${stock}», ожидалось «Осталось мало»`);
        if (await page.getByTestId('add-to-cart').isDisabled()) throw new Error('«В корзину» отключена у товара, который есть на складе');
        await noSideScroll(page, 'товар с малым остатком');
      },
    }),
    base('storefront-home-warehouse-quickadd', 'Витрина: быстрое добавление чая на «Склад на Заводской» — в окне только «Жасмин» («Осталось мало»); «Сенча» и «Мята» не предлагаются (смотреть -vp)', {
      vpOnly: true,
      keepScroll: true,
      prepare: async (page) => {
        await cards(page).filter({ hasText: 'Чай зелёный' }).getByTestId('quick-add').click();
        await page.getByTestId('quick-add-sheet').waitFor({ timeout: 10_000 });
        // Лист выезжает снизу, а наличие обновляется отдельным запросом: ждём конца обоих.
        await page.waitForTimeout(600);
        const options = await page.getByTestId('quick-option').evaluateAll((els) => els.map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()));
        console.log(`  [быстрый выбор, склад 2] варианты: ${options.join(' | ')}`);
        if (options.length !== 1 || !options[0]!.startsWith('Жасмин') || !options[0]!.includes('Осталось мало')) throw new Error(`в быстром выборе ${JSON.stringify(options)}, ожидался один «Жасмин — Осталось мало»`);
        if (options.some((o) => o.includes('Сенча') || o.includes('Мята'))) throw new Error('в быстром выборе есть вариант, которого нет на складе');
        const sizes = await page.getByTestId('quick-option').evaluateAll((els) => els.map((el) => (el as HTMLElement).offsetHeight));
        if (sizes.some((h) => h < TOUCH)) throw new Error(`вариант в быстром выборе ниже 44 px (${sizes.join('/')})`);
        await noSideScroll(page, 'быстрый выбор');
      },
    }),
    base('storefront-home-warehouse-switched', 'Витрина: смена склада — прокрутка вниз, кнопка склада, выбор «Склад на Заводской»: окно вернулось наверх, шесть товаров стали тремя', {
      storage: { [STORAGE_KEY]: warehouseId(1) },
      keepScroll: true,
      alsoViewport: true,
      prepare: async (page) => {
        const before = await cards(page).count();
        if (before !== 6) throw new Error(`на складе 1 карточек ${before}, ожидалось 6`);
        // Кнопка склада не закреплена: покупатель нажимает её, когда она в окне. Прокручиваем так, чтобы она стала у верхнего края окна.
        const startY = await page.evaluate(() => {
          const button = document.querySelector('[data-testid="warehouse-switcher"]')!;
          window.scrollTo(0, Math.max(0, Math.round(button.getBoundingClientRect().top + window.scrollY - 8)));
          return window.scrollY;
        });
        if (startY < 50) throw new Error(`до смены склада окно прокручено только на ${startY} px — проверка «наверх» ничего не доказывает`);
        await page.getByTestId('warehouse-switcher').click();
        await page.getByRole('dialog', { name: 'Склад' }).waitFor({ timeout: 10_000 });
        await page.getByRole('radio', { name: new RegExp(SECOND_NAME) }).click();
        await page.waitForFunction(() => window.scrollY === 0, undefined, { timeout: 5_000 }).catch(() => {
          throw new Error(`после смены склада окно не вернулось наверх (было ${startY} px)`);
        });
        await page.waitForFunction(() => document.querySelectorAll('[data-testid="product-card"]').length === 3, undefined, { timeout: 10_000 });
        await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), undefined, { timeout: 5_000 });
        await page.waitForTimeout(400);
        const after = { cards: await cards(page).count(), y: await page.evaluate(() => window.scrollY) };
        console.log(`  [смена склада] было прокручено ${startY} px и ${before} карточек, стало ${after.y} px и ${after.cards} карточек`);
        await expectSwitcher(page, SECOND_NAME);
        await noSideScroll(page, 'после смены склада');
      },
    }),
  ];
}
