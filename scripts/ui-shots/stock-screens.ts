// Экраны «Остатки по складам» в редакторе существующего товара (0046): блок в строке варианта, его состояния и окна «Пополнить»/«Перенести».
// Отдельный файл по тому же образцу, что warehouse-screens.ts: ScreenDef — только типом, общие проверки screens.ts приходят параметрами.
import type { Locator, Page } from '@playwright/test';
import type { ScreenDef } from './screens.ts';

const READY_BLOCK = '[data-testid="stock-block"]';

export interface StockScreenDeps {
  /** Путь страницы товара экрана `admin-product-edit` (`/admin/shops/<slug>/products/<id>`). */
  productPath: string;
  /** Проверка раскладки карточки товара из screens.ts: ни одна строка не шире рамки, страница без прокрутки. */
  checkLayout: (page: Page) => Promise<void>;
  /** Проверка окна из screens.ts: целиком в окне просмотра, кнопки не меньше 44×44 на ширинах < 1024. */
  checkDialog: (page: Page, testId: string) => Promise<void>;
}

const row = (page: Page, index: number): Locator => page.getByTestId('variant-row').nth(index);
const field = (page: Page, index: number, warehouse: string): Locator =>
  row(page, index).getByRole('textbox', { name: new RegExp(`^Остаток: .*, ${warehouse}$`) });

async function waitBlocks(page: Page): Promise<void> {
  await page.locator(READY_BLOCK).first().waitFor({ timeout: 15_000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="stock-block-loading"]').length === 0, null, { timeout: 15_000 });
}

/** Прокрутить к элементу так, чтобы он оказался посреди видимой области (для `-vp` с `keepScroll`). */
const center = (target: Locator) => target.evaluate((el) => el.scrollIntoView({ block: 'center' }));

/**
 * Число, не взгляд: у каждого блока «Остатки по складам» ни одна ячейка и ни одно поле не выходят за правый край блока; у полей
 * есть имя; ни одна ячейка не шире блока; на ширинах < 1024 поля и кнопки блока не ниже 44 px. Падает с перечнем нарушений.
 */
async function checkStockBlocks(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const bad = await page.evaluate((viewport: number) => {
    const out: string[] = [];
    for (const block of document.querySelectorAll<HTMLElement>('[data-testid="stock-block"], [data-testid="stock-actions"]')) {
      const edge = block.getBoundingClientRect().right;
      const title = block.getAttribute('aria-label') ?? block.getAttribute('data-testid') ?? '?';
      if (block.scrollWidth > block.clientWidth + 1) out.push(`${title}: шире рамки (${block.scrollWidth} > ${block.clientWidth})`);
      for (const el of block.querySelectorAll<HTMLElement>('*')) {
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.right > edge + 1) out.push(`${title}: <${el.tagName.toLowerCase()}> выходит за правый край на ${Math.round(r.right - edge)} px`);
      }
      for (const input of block.querySelectorAll<HTMLInputElement>('input')) {
        if (!input.getAttribute('aria-label')) out.push(`${title}: поле без имени`);
        if (viewport < 1024 && input.getBoundingClientRect().height < 43.5) out.push(`${title}: поле ниже 44 px (${Math.round(input.getBoundingClientRect().height)})`);
      }
      for (const button of block.querySelectorAll<HTMLElement>('button')) {
        if (viewport < 1024 && button.getBoundingClientRect().height < 43.5) out.push(`${title}: кнопка «${button.textContent?.trim()}» ниже 44 px`);
      }
    }
    return out;
  }, width);
  if (bad.length > 0) throw new Error(`блок остатков: ${bad.slice(0, 8).join('; ')}`);
}

async function ready(page: Page, deps: StockScreenDeps): Promise<void> {
  await waitBlocks(page);
  await deps.checkLayout(page);
  await checkStockBlocks(page);
}

export function stockScreens(deps: StockScreenDeps): ScreenDef[] {
  const screen = (name: string, title: string, rest: Partial<ScreenDef> = {}): ScreenDef => ({
    name,
    area: 'admin',
    title,
    path: deps.productPath,
    auth: true,
    themed: false,
    ready: 'form[aria-label="Карточка товара"]',
    ...rest,
  });
  const three = { warehouses: { set: 'three', stockSet: 'editor' } } as const;

  return [
    screen('admin-product-edit-wh', 'Товар при включённой опции «Несколько складов»: у каждого варианта блок «Остатки по складам» (три склада, один отключён), «Всего», «Пополнить», «Перенести»', {
      alsoViewport: true,
      keepScroll: true,
      mock: three,
      prepare: async (page) => {
        await ready(page, deps);
        await center(row(page, 0));
      },
    }),
    screen('admin-product-edit-wh-five', 'Пять складов, отключённый посреди списка уходит в конец: ячейки блока без горизонтальной прокрутки (смотреть 768/1024/1280)', {
      alsoViewport: true,
      keepScroll: true,
      mock: { warehouses: { set: 'five', stockSet: 'editor' } },
      prepare: async (page) => {
        await ready(page, deps);
        await center(row(page, 0));
      },
    }),
    screen('admin-product-edit-wh-longtext', 'Склад с названием в 60 знаков без пробелов: название обрезано, поле и строка в рамке', {
      alsoViewport: true,
      keepScroll: true,
      mock: { warehouses: { set: 'long', stockSet: 'editor' } },
      prepare: async (page) => {
        await ready(page, deps);
        await center(row(page, 0));
      },
    }),
    screen('admin-product-edit-wh-loading', 'Остатки загружаются: вместо блока скелетон, остальные поля варианта доступны', {
      alsoViewport: true,
      keepScroll: true,
      mock: { warehouses: { set: 'three', stockSet: 'editor', read: 'hold' } },
      ready: '[data-testid="stock-block-loading"]',
      prepare: async (page) => {
        await center(row(page, 0));
      },
    }),
    screen('admin-product-edit-wh-error', 'Остатки не загрузились: «Не удалось загрузить остатки» и «Повторить» в каждой строке', {
      alsoViewport: true,
      keepScroll: true,
      mock: { warehouses: { set: 'three', stockSet: 'editor', read: 'fail' } },
      expectedConsoleErrors: /status of 500/,
      prepare: async (page) => {
        await page.getByTestId('stock-block-error').first().waitFor({ timeout: 30_000 });
        await center(row(page, 0));
      },
    }),
    screen('admin-product-edit-wh-dirty', 'Поле остатка изменено: «Всего» пересчитан, «Сохранить» активна, «Пополнить» и «Перенести» неактивны с пояснением', {
      alsoViewport: true,
      keepScroll: true,
      mock: three,
      prepare: async (page) => {
        await ready(page, deps);
        await field(page, 0, 'Основной склад').fill('20');
        await row(page, 0).getByText('Сначала сохраните остатки.').waitFor({ timeout: 10_000 });
        await center(row(page, 0));
      },
    }),
    screen('admin-product-edit-wh-invalid', 'Неверное число в поле остатка: сообщение у поля, фокус на нём, ничего не отправлено', {
      alsoViewport: true,
      keepScroll: true,
      mock: three,
      prepare: async (page) => {
        await ready(page, deps);
        await field(page, 0, 'Склад на Заводской').fill('abc');
        await row(page, 0).getByTestId('variant-save').click();
        await row(page, 0).getByTestId('stock-field-error').waitFor({ timeout: 10_000 });
        await center(row(page, 0));
      },
    }),
    screen('admin-product-edit-wh-add', 'Окно «Пополнить остаток»: склад выбран, введено 6, видно «Станет: 20 шт.»', {
      alsoViewport: true,
      mock: three,
      prepare: async (page) => {
        await ready(page, deps);
        await row(page, 0).getByRole('button', { name: 'Пополнить' }).click();
        await page.getByTestId('add-stock-dialog').waitFor({ timeout: 10_000 });
        await page.getByLabel('Сколько добавить').fill('6');
        await page.getByTestId('add-stock-after').waitFor({ timeout: 10_000 });
        await deps.checkDialog(page, 'add-stock-dialog');
      },
    }),
    screen('admin-product-edit-wh-add-invalid', 'Окно «Пополнить остаток»: введён 0, сообщение «Введите число от 1.» у поля', {
      alsoViewport: true,
      mock: three,
      prepare: async (page) => {
        await ready(page, deps);
        await row(page, 0).getByRole('button', { name: 'Пополнить' }).click();
        await page.getByTestId('add-stock-dialog').waitFor({ timeout: 10_000 });
        await page.getByLabel('Сколько добавить').fill('0');
        await page.getByTestId('add-stock-submit').click();
        await page.getByTestId('add-stock-error').waitFor({ timeout: 10_000 });
        await deps.checkDialog(page, 'add-stock-dialog');
      },
    }),
    screen('admin-product-edit-wh-transfer', 'Окно «Перенести остаток»: откуда — склад с наибольшим остатком, куда — первый активный другой, введено 5, «Останется: 9 · станет: 15»', {
      alsoViewport: true,
      mock: three,
      prepare: async (page) => {
        await ready(page, deps);
        await row(page, 0).getByRole('button', { name: 'Перенести' }).click();
        await page.getByTestId('transfer-stock-dialog').waitFor({ timeout: 10_000 });
        await page.getByLabel(/^Сколько \(1–/).fill('5');
        await page.getByTestId('transfer-result').waitFor({ timeout: 10_000 });
        await deps.checkDialog(page, 'transfer-stock-dialog');
      },
    }),
    screen('admin-product-edit-wh-transfer-error', 'Окно «Перенести остаток»: сервер ответил «На складе только 3 шт.», введённое число осталось', {
      alsoViewport: true,
      mock: { warehouses: { set: 'three', stockSet: 'editor', write: 'insufficient' } },
      expectedConsoleErrors: /status of 4\d\d/,
      prepare: async (page) => {
        await ready(page, deps);
        await row(page, 0).getByRole('button', { name: 'Перенести' }).click();
        await page.getByTestId('transfer-stock-dialog').waitFor({ timeout: 10_000 });
        await page.getByLabel(/^Сколько \(1–/).fill('5');
        await page.getByTestId('transfer-submit').click();
        await page.getByTestId('transfer-server-error').waitFor({ timeout: 10_000 });
        await deps.checkDialog(page, 'transfer-stock-dialog');
      },
    }),
    screen('admin-product-edit-wh-newrow', 'Строка «Новый вариант» при включённой опции: поля складов с нулями, введено два числа, «Всего» посчитан', {
      alsoViewport: true,
      keepScroll: true,
      mock: three,
      prepare: async (page) => {
        await ready(page, deps);
        const fresh = page.getByTestId('variant-new-row');
        await page.getByLabel('Новый вкус').fill('Ваниль');
        await fresh.getByRole('textbox', { name: /Основной склад$/ }).fill('8');
        await fresh.getByRole('textbox', { name: /Склад на Заводской$/ }).fill('3');
        await fresh.getByText('Всего 11').waitFor({ timeout: 10_000 });
        await center(fresh);
      },
    }),
  ];
}

// ---- «Новый товар» при включённой опции «Несколько складов» (0047) ----------------------------------------------------------------

export interface NewProductStockDeps {
  /** Путь формы «Новый товар» (`/admin/shops/<slug>/products/new`). */
  newPath: string;
  /** Проверка раскладки формы из screens.ts: секция вариантов, список и строки не шире рамки, поля не выходят за край строки. */
  checkLayout: (page: Page) => Promise<void>;
  /** Нажать «Создать товар» в панели. */
  save: (page: Page) => Promise<void>;
  /** Дождаться «Есть несохранённые изменения» в панели. */
  waitDirty: (page: Page) => Promise<void>;
}

const draftRow = (page: Page, index: number): Locator => page.getByTestId('draft-variant').nth(index);
/** Поле остатка строки по порядку склада в блоке (активные по порядку, отключённые в конце). */
const draftField = (page: Page, index: number, position: number): Locator => draftRow(page, index).getByTestId('stock-field').nth(position);

/** Название, категория и цена: основное, без чего «Создать товар» не пойдёт. */
async function fillMainFields(page: Page): Promise<void> {
  await page.getByLabel('Название', { exact: true }).fill('Чай улун молочный, 100 г');
  await page.getByRole('combobox', { name: 'Категория' }).click();
  await page.getByRole('option', { name: 'Чай' }).click();
  await page.getByTestId('product-price-input').fill('590');
}

/** Сообщение панели «Создать товар» (`save-bar-error`) содержит текст. */
async function expectBarError(page: Page, text: string): Promise<void> {
  const bar = page.getByTestId('save-bar-error');
  await bar.waitFor({ timeout: 10_000 });
  const actual = (await bar.textContent()) ?? '';
  if (!actual.includes(text)) throw new Error(`панель сказала «${actual.trim()}», ожидалось «${text}»`);
}

/** Склады в форме не больше пяти: «Всего» и числа в двух строках варианта; потом проверка раскладки формы и блоков. */
async function typeTwoRows(page: Page, first: Record<number, string>, second: Record<number, string>): Promise<void> {
  await draftRow(page, 0).getByLabel('Вкус').fill('Молочный');
  for (const [position, value] of Object.entries(first)) await draftField(page, 0, Number(position)).fill(value);
  await page.getByRole('button', { name: 'Добавить вариант' }).click();
  await draftRow(page, 1).getByLabel('Вкус').fill('Классический');
  for (const [position, value] of Object.entries(second)) await draftField(page, 1, Number(position)).fill(value);
}

export function newProductStockScreens(deps: NewProductStockDeps): ScreenDef[] {
  const screen = (name: string, title: string, rest: Partial<ScreenDef> = {}): ScreenDef => ({
    name,
    area: 'admin',
    title,
    path: deps.newPath,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: 'form[aria-label="Новый товар"]',
    ...rest,
  });
  const filled = async (page: Page, first: Record<number, string>, second: Record<number, string>) => {
    await waitBlocks(page);
    await fillMainFields(page);
    await typeTwoRows(page, first, second);
    await deps.waitDirty(page);
    await deps.checkLayout(page);
    await checkStockBlocks(page);
    await center(draftRow(page, 0));
  };

  return [
    screen('admin-product-new-wh', 'Новый товар при включённой опции «Несколько складов»: у двух вариантов блок «Остатки по складам» (три склада, один отключён), числа введены, «Всего» пересчитан, панель «Есть изменения»', {
      keepScroll: true,
      mock: { warehouses: { set: 'three' } },
      prepare: (page) => filled(page, { 0: '14', 1: '10', 2: '6' }, { 1: '8' }),
    }),
    screen('admin-product-new-wh-five', 'Новый товар, пять складов (два отключены, в конце): ячейки без горизонтальной прокрутки (смотреть 768/1024/1280)', {
      keepScroll: true,
      mock: { warehouses: { set: 'five' } },
      prepare: (page) => filled(page, { 0: '14', 1: '10', 2: '3', 3: '6', 4: '2' }, { 2: '9' }),
    }),
    screen('admin-product-new-wh-longtext', 'Новый товар, пять складов с названиями по 60 знаков без пробелов: название в две строки, поле и строка в рамке', {
      keepScroll: true,
      mock: { warehouses: { set: 'long5' } },
      prepare: (page) => filled(page, { 0: '14', 1: '10', 2: '3', 3: '6', 4: '2' }, { 1: '8' }),
    }),
    screen('admin-product-new-wh-loading', 'Новый товар: склады грузятся — вместо блока скелетон, «Создать товар» говорит, что остатки ещё загружаются', {
      keepScroll: true,
      mock: { warehouses: { set: 'three', read: 'hold' } },
      ready: '[data-testid="stock-block-loading"]',
      prepare: async (page) => {
        await fillMainFields(page);
        await deps.waitDirty(page);
        await deps.save(page);
        await expectBarError(page, 'Остатки по складам ещё загружаются — повторите');
        await center(draftRow(page, 0));
      },
    }),
    screen('admin-product-new-wh-error', 'Новый товар: склады не загрузились — «Не удалось загрузить остатки» и «Повторить», «Создать товар» ничего не отправляет и говорит почему', {
      keepScroll: true,
      mock: { warehouses: { set: 'three', read: 'fail' } },
      expectedConsoleErrors: /status of 500/,
      ready: '[data-testid="stock-block-error"]',
      prepare: async (page) => {
        await fillMainFields(page);
        await deps.waitDirty(page);
        await deps.save(page);
        await expectBarError(page, 'Не удалось загрузить склады — нажмите «Повторить» в блоке');
        await center(draftRow(page, 0));
      },
    }),
    screen('admin-product-new-wh-invalid', 'Новый товар: в поле склада «abc», после «Создать товар» — сообщение у поля и фокус на нём, ничего не создано', {
      keepScroll: true,
      mock: { warehouses: { set: 'three' } },
      prepare: async (page) => {
        await waitBlocks(page);
        await fillMainFields(page);
        await draftField(page, 0, 0).fill('14');
        await draftField(page, 0, 1).fill('abc');
        await deps.waitDirty(page);
        await deps.save(page);
        await draftRow(page, 0).getByTestId('stock-field-error').waitFor({ timeout: 10_000 });
        const focused = await draftField(page, 0, 1).evaluate((el) => el === document.activeElement);
        if (!focused) throw new Error('после «Создать товар» фокус не на неверном поле склада');
        await expectBarError(page, 'Проверьте выделенные поля');
        await deps.checkLayout(page);
        await checkStockBlocks(page);
        await center(draftRow(page, 0));
      },
    }),
    screen('admin-product-new-wh-partial', 'Новый товар: товар и варианты созданы, остатки по складам не записались — карточка товара с «Товар создан, но сохранилось не всё: остатки не записаны у: Молочный»', {
      mock: { newProduct: 'created', warehouses: { set: 'three', write: 'fail' } },
      expectedConsoleErrors: /status of 4\d\d/,
      prepare: async (page) => {
        await waitBlocks(page);
        await fillMainFields(page);
        await draftRow(page, 0).getByLabel('Вкус').fill('Молочный');
        await draftField(page, 0, 0).fill('14');
        await deps.waitDirty(page);
        await deps.save(page);
        const alert = page.getByTestId('product-incomplete-alert');
        await alert.waitFor({ timeout: 15_000 });
        const text = (await alert.textContent()) ?? '';
        if (!text.includes('остатки не записаны у: Молочный')) throw new Error(`сообщение карточки: «${text.trim()}»`);
        await page.locator('form[aria-label="Карточка товара"]').waitFor({ timeout: 15_000 });
      },
    }),
  ];
}
