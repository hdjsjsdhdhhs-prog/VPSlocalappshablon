// Экраны витрины «корзина и оформление по складу» (0053): строка склада в корзине, окно «Сменить склад?», согласование корзины с новым складом,
// отказ склада при оформлении, заказ со складом и профиль. Тот же образец, что storefront-catalog-screens.ts (0052).
// Данные — `storefront: { warehouses: 'three', warehouseStock: 'differs' }`: склад 1 «Основной склад» — всё, склад 2 «Склад на Заводской» — «Жасмин» (2 шт.),
// «Арабика» (6 шт.), мёд. Корзина `fitCartLines()`: Жасмин ×3, белая чашка ×1, Арабика ×1 — собрана на складе 1.
// Оформление и профиль идут «из Telegram»: страница открывается с параметрами запуска в `#…`, SDK видит `tgWebAppData`, Edge-функции подменены.
import type { Page } from '@playwright/test';
import { CART_STORAGE_KEY, CART_WAREHOUSE_STORAGE_KEY, SHOP_SLUG, fitCartLines, warehouseId, type FixtureOptions } from './fixtures.ts';
import type { ScreenDef } from './screens.ts';

export interface StorefrontCartDeps {
  /** Путь витрины (`/s/<slug>`). */
  front: string;
}

const WAREHOUSE_KEY = `tma-warehouse:${SHOP_SLUG}`;
const TOUCH = 43.5;
const SECOND_NAME = 'Склад на Заводской';
const SECOND_ADDRESS = 'ул. Заводская, 14';

/** Подписанные параметры запуска Telegram (подпись фиктивна: проверку делает сервер, а он подменён). */
const INIT_DATA = `user=${encodeURIComponent(JSON.stringify({ id: 42, first_name: 'Анна', username: 'anna_buyer' }))}&auth_date=1790000000&signature=test&hash=0000`;
const TELEGRAM_HASH = `#tgWebAppData=${encodeURIComponent(INIT_DATA)}&tgWebAppVersion=8.0&tgWebAppPlatform=tdesktop&tgWebAppThemeParams=%7B%7D`;

const MOCK: FixtureOptions = { storefront: { warehouses: 'three', warehouseStock: 'differs' } };

/** Нет прокрутки вбок. */
async function noSideScroll(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) throw new Error(`${label}: страница шире окна на ${overflow} px`);
}

/** Сколько раз страница обращалась к адресам, в которых есть `part` (журнал ресурсов браузера, он копится с загрузки страницы). */
function requestsTo(page: Page, part: string): Promise<number> {
  return page.evaluate((p) => performance.getEntriesByType('resource').filter((e) => e.name.includes(p)).length, part);
}

/** Строки корзины как в `localStorage`: `variantId → quantity`. */
async function storedCart(page: Page): Promise<Record<string, number>> {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key);
    const lines = (raw ? JSON.parse(raw) : []) as Array<{ variantId: string; quantity: number }>;
    return Object.fromEntries(lines.map((l) => [l.variantId, l.quantity]));
  }, CART_STORAGE_KEY);
}

const storedBinding = (page: Page): Promise<string | null> => page.evaluate((key) => window.localStorage.getItem(key), CART_WAREHOUSE_STORAGE_KEY);

/** Кнопка склада в корзине: одна, 44 px, с нужной подписью, выше первой позиции. */
async function expectCartSwitcher(page: Page, name: string): Promise<void> {
  const m = await page.evaluate(() => {
    const button = document.querySelector('[data-testid="warehouse-switcher"]');
    const first = document.querySelector('[data-testid="cart-line"]');
    return {
      count: document.querySelectorAll('[data-testid="warehouse-switcher"]').length,
      h: button ? (button as HTMLElement).offsetHeight : 0,
      aria: button?.getAttribute('aria-label') ?? null,
      bottom: button?.getBoundingClientRect().bottom ?? 0,
      firstTop: first?.getBoundingClientRect().top ?? 0,
    };
  });
  const bad: string[] = [];
  if (m.count !== 1) bad.push(`кнопок склада ${m.count}`);
  if (m.h < TOUCH) bad.push(`кнопка ниже 44 px (${m.h})`);
  if (m.aria !== `Склад: ${name}. Сменить`) bad.push(`aria-label «${m.aria}»`);
  if (m.bottom > m.firstTop) bad.push('кнопка склада не выше первой позиции');
  if (bad.length > 0) throw new Error(`кнопка склада в корзине: ${bad.join('; ')}`);
}

/** Окно «Сменить склад?» открыто: заголовок, описание, две кнопки ≥ 44, поля ≥ 16 по бокам, крестика нет, фокус на «Остаться». */
async function checkConfirm(page: Page, name: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const m = await page.evaluate(() => {
    const dialog = document.querySelector('[data-testid="warehouse-confirm"]')!;
    const r = dialog.getBoundingClientRect();
    const buttons = [...dialog.querySelectorAll('button')].map((b) => ({ text: (b.textContent ?? '').trim(), h: (b as HTMLElement).offsetHeight, w: b.getBoundingClientRect().width }));
    return {
      role: dialog.getAttribute('role'),
      title: dialog.querySelector('h2')?.textContent ?? null,
      description: dialog.querySelector('[id$="description"], p')?.textContent ?? null,
      labelled: !!dialog.getAttribute('aria-labelledby'),
      described: !!dialog.getAttribute('aria-describedby'),
      buttons,
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      innerHeight: window.innerHeight,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      focused: (document.activeElement?.textContent ?? '').trim(),
      sheets: document.querySelectorAll('[data-testid="warehouse-sheet"]').length,
    };
  });
  const bad: string[] = [];
  if (m.role !== 'dialog') bad.push(`role «${m.role}»`);
  if (m.title !== 'Сменить склад?') bad.push(`заголовок «${m.title}»`);
  const expected = `Корзина привязана к складу. Проверим наличие на «${name}»: чего нет — уберём, чего меньше — уменьшим.`;
  if (m.description !== expected) bad.push(`описание «${m.description}»`);
  if (!m.labelled || !m.described) bad.push('у окна нет имени или описания');
  if (m.buttons.map((b) => b.text).join('|') !== 'Сменить|Остаться') bad.push(`кнопки «${m.buttons.map((b) => b.text).join('|')}»`);
  if (m.buttons.some((b) => b.h < TOUCH)) bad.push(`кнопка ниже 44 px (${m.buttons.map((b) => b.h).join('/')})`);
  if (m.left < 15.5 || width - m.right < 15.5) bad.push(`поля окна ${Math.round(m.left)}/${Math.round(width - m.right)} px (нужно ≥ 16)`);
  if (m.top < 0 || m.bottom > m.innerHeight) bad.push('окно выходит за видимую область');
  if (m.focused !== 'Остаться') bad.push(`фокус на «${m.focused}», ожидалось «Остаться»`);
  if (m.sheets !== 0) bad.push('лист «Склад» остался открытым');
  if (m.overflow > 0) bad.push(`страница шире окна на ${m.overflow} px`);
  console.log(`[корзина: окно ${width}] ${Math.round(m.right - m.left)}×${Math.round(m.bottom - m.top)}, поля ${Math.round(m.left)}/${Math.round(width - m.right)}, кнопки ${m.buttons.map((b) => `${b.text} ${Math.round(b.w)}×${Math.round(b.h)}`).join(', ')}`);
  if (bad.length > 0) throw new Error(`окно «Сменить склад?»: ${bad.join('; ')}`);
}

/** Открыть лист склада в корзине и выбрать склад по названию. */
async function pickWarehouse(page: Page, name: string): Promise<void> {
  await page.getByTestId('warehouse-switcher').click();
  await page.getByRole('dialog', { name: 'Склад' }).waitFor({ timeout: 10_000 });
  await page.waitForTimeout(450);
  await page.getByRole('radio', { name: new RegExp(name) }).click();
}

/** Нажать «Оформить заказ» с самовывозом; возвращает тела запросов оформления (JSON), которые ушли за это время. */
async function submitOrder(page: Page, bodies: Array<Record<string, unknown>>): Promise<void> {
  page.on('request', (req) => {
    if (req.method() === 'POST' && new URL(req.url()).pathname.endsWith('/functions/v1/checkout')) bodies.push(JSON.parse(req.postData() ?? '{}') as Record<string, unknown>);
  });
  await page.getByTestId('fulfillment-pickup').click();
  const submit = page.getByTestId('checkout-submit');
  if (await submit.isDisabled()) throw new Error('кнопка оформления отключена (нет Telegram или идёт согласование)');
  await submit.click();
}

export function storefrontCartScreens(deps: StorefrontCartDeps): ScreenDef[] {
  const first = warehouseId(1);
  const second = warehouseId(2);
  const cartPath = `${deps.front}/cart`;
  const base = (name: string, title: string, rest: Partial<ScreenDef>): ScreenDef => ({
    name,
    area: 'storefront',
    title,
    path: cartPath,
    auth: false,
    themed: true,
    cart: true,
    ready: '[data-testid="cart-line"]',
    expectWoff2: [],
    mock: MOCK,
    storage: { [WAREHOUSE_KEY]: second },
    ...rest,
  });
  /** Оформление «из Telegram»: параметры запуска в адресе, корзина из трёх позиций на складе 1, склад покупателя — по `warehouse`. */
  const telegram = (name: string, title: string, rest: Partial<ScreenDef>): ScreenDef =>
    base(name, title, {
      path: `${cartPath}${TELEGRAM_HASH}`,
      storage: { [WAREHOUSE_KEY]: second, [CART_STORAGE_KEY]: JSON.stringify(fitCartLines()), [CART_WAREHOUSE_STORAGE_KEY]: second },
      ...rest,
    });

  return [
    base('storefront-cart-warehouse', 'Витрина: корзина при выбранном «Склад на Заводской» — над позициями кнопка склада, уведомления нет; привязка корзины записана, запросов наличия нет', {
      alsoViewport: true,
      prepare: async (page) => {
        await expectCartSwitcher(page, SECOND_NAME);
        if ((await page.getByTestId('cart-notice').count()) !== 0) throw new Error('на корзине без смены склада есть уведомление');
        const binding = await storedBinding(page);
        if (binding !== second) throw new Error(`привязка корзины «${binding}», ожидался склад 2`);
        const asked = await requestsTo(page, 'variant_warehouse_stock');
        if (asked !== 0) throw new Error(`корзина без смены склада спросила наличие (${asked} запросов)`);
        console.log(`  [корзина] кнопка склада на месте, привязка = склад 2, запросов наличия ${asked}`);
        await noSideScroll(page, 'корзина со складом');
      },
    }),
    base('storefront-cart-warehouse-single', 'Витрина: корзина при одном активном складе — вместо кнопки статичная строка «Склад: …» (без стрелки, не нажимается)', {
      mock: { storefront: { warehouses: 'single', warehouseStock: 'differs' } },
      storage: { [WAREHOUSE_KEY]: first },
      alsoViewport: true,
      prepare: async (page) => {
        const m = await page.evaluate(() => ({
          text: document.querySelector('[data-testid="cart-warehouse"]')?.textContent?.trim() ?? null,
          buttons: document.querySelectorAll('[data-testid="warehouse-switcher"]').length,
          clickable: document.querySelector('[data-testid="cart-warehouse"]')?.closest('button, a') !== null,
        }));
        if (m.text !== 'Склад: Основной склад') throw new Error(`строка склада «${m.text}»`);
        if (m.buttons !== 0 || m.clickable) throw new Error('при одном складе в корзине есть кнопка склада');
        await noSideScroll(page, 'корзина с одним складом');
      },
    }),
    base('storefront-cart-warehouse-confirm', 'Витрина: окно «Сменить склад?» поверх корзины (-vp) — заголовок, пояснение с названием нового склада, «Сменить» и «Остаться»', {
      storage: { [WAREHOUSE_KEY]: first, [CART_WAREHOUSE_STORAGE_KEY]: first },
      vpOnly: true,
      keepScroll: true,
      prepare: async (page) => {
        await pickWarehouse(page, SECOND_NAME);
        await page.getByTestId('warehouse-confirm').waitFor({ timeout: 10_000 });
        // Окно появляется с анимацией: подождать, чтобы снять и измерить его на месте.
        await page.waitForTimeout(500);
        const chosen = await page.evaluate((key) => window.localStorage.getItem(key), WAREHOUSE_KEY);
        if (chosen !== first) throw new Error('склад сменился до подтверждения');
        await checkConfirm(page, SECOND_NAME);
      },
    }),
    base('storefront-cart-warehouse-fitted', 'Витрина: корзина после «Сменить» на «Склад на Заводской» — белая чашка убрана, «Жасмин» 3 → 2, «Арабика» без изменений; уведомление и «Понятно»', {
      storage: { [WAREHOUSE_KEY]: first, [CART_STORAGE_KEY]: JSON.stringify(fitCartLines()), [CART_WAREHOUSE_STORAGE_KEY]: first },
      alsoViewport: true,
      prepare: async (page) => {
        const before = await page.getByTestId('cart-line').count();
        const stored = await storedCart(page);
        if (before !== 3) throw new Error(`до смены в корзине ${before} позиций, ожидалось 3`);
        await pickWarehouse(page, SECOND_NAME);
        await page.getByTestId('warehouse-confirm').waitFor({ timeout: 10_000 });
        await page.waitForTimeout(400);
        await page.getByRole('button', { name: 'Сменить', exact: true }).click();
        const notice = page.getByTestId('cart-notice');
        await notice.waitFor({ timeout: 10_000 });
        await page.waitForTimeout(500);
        const after = await page.getByTestId('cart-line').count();
        const now = await storedCart(page);
        const jasmine = fitCartLines()[0]!.variantId;
        console.log(`  [согласование] позиций было ${before}, стало ${after}; «Жасмин» было ${stored[jasmine]}, стало ${now[jasmine]}; привязка ${(await storedBinding(page)) === second ? 'склад 2' : 'не склад 2'}`);
        if (after !== 2) throw new Error(`после смены в корзине ${after} позиций, ожидалось 2`);
        if (stored[jasmine] !== 3 || now[jasmine] !== 2) throw new Error(`«Жасмин» ${stored[jasmine]} → ${now[jasmine]}, ожидалось 3 → 2`);
        if (Object.keys(now).length !== 2 || Object.keys(now).some((id) => id === fitCartLines()[1]!.variantId)) throw new Error('белая чашка осталась в корзине');
        const text = (await notice.textContent())?.replace(/\s+/g, ' ').trim();
        const expected = `На складе «${SECOND_NAME}» нет части товаров: убрано позиций — 1, уменьшено — 1. Проверьте корзину.Понятно`;
        if (text !== expected) throw new Error(`уведомление «${text}»`);
        if ((await notice.getAttribute('role')) !== 'status') throw new Error('у уведомления нет role="status"');
        const ok = await notice.getByRole('button', { name: 'Понятно' }).evaluate((el) => (el as HTMLElement).offsetHeight);
        if (ok < TOUCH) throw new Error(`«Понятно» ниже 44 px (${ok})`);
        if ((await storedBinding(page)) !== second) throw new Error('привязка корзины не стала складом 2');
        await expectCartSwitcher(page, SECOND_NAME);
        await noSideScroll(page, 'корзина после согласования');
      },
    }),
    telegram('storefront-cart-warehouse-gone', 'Витрина: оформление при отказе «Склад больше недоступен. Выберите другой.» — красное сообщение над кнопкой (-vp)', {
      mock: { storefront: { warehouses: 'three', warehouseStock: 'differs', checkout: 'gone' } },
      expectedConsoleErrors: /status of 409/,
      vpOnly: true,
      keepScroll: true,
      prepare: async (page) => {
        const bodies: Array<Record<string, unknown>> = [];
        await submitOrder(page, bodies);
        const alert = page.getByRole('alert').filter({ hasText: 'Склад больше недоступен. Выберите другой.' });
        await alert.waitFor({ timeout: 10_000 });
        if (bodies.length !== 1 || bodies[0]!.warehouseId !== second) throw new Error(`тело оформления ${JSON.stringify(bodies.map((b) => b.warehouseId))}, ожидался склад 2`);
        await alert.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(300);
        console.log(`  [отказ склада] запросов оформления ${bodies.length}, warehouseId = склад 2`);
        await noSideScroll(page, 'отказ склада');
      },
    }),
    telegram('storefront-cart-warehouse-gone-choice', 'Витрина: после отказа «склад недоступен» склад исчез из списка — вместо корзины экран выбора склада (склада 2 в нём нет)', {
      mock: { storefront: { warehouses: 'three', warehouseStock: 'differs', checkout: 'gone-vanished' } },
      expectedConsoleErrors: /status of 409/,
      alsoViewport: true,
      prepare: async (page) => {
        const bodies: Array<Record<string, unknown>> = [];
        await submitOrder(page, bodies);
        await page.getByTestId('warehouse-choice').waitFor({ timeout: 10_000 });
        const names = await page.getByTestId('warehouse-option').evaluateAll((els) => els.map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()));
        console.log(`  [отказ склада → выбор] складов в выборе ${names.length}: ${names.map((n) => n.slice(0, 24)).join(' | ')}`);
        if (names.length !== 2 || names.some((n) => n.includes(SECOND_NAME))) throw new Error(`в выборе ${JSON.stringify(names)}, склада 2 быть не должно`);
        if ((await page.getByTestId('cart-line').count()) !== 0) throw new Error('под экраном выбора нарисована корзина');
        await noSideScroll(page, 'выбор после отказа');
      },
    }),
    telegram('storefront-cart-warehouse-placed', 'Витрина: «Заказ №1051 отправлен» со складом — в описании «Склад: Склад на Заводской, ул. Заводская, 14.»; в запросе warehouseId = склад 2', {
      mock: { storefront: { warehouses: 'three', warehouseStock: 'differs', checkout: 'placed' } },
      ready: '[data-testid="cart-line"]',
      prepare: async (page) => {
        const bodies: Array<Record<string, unknown>> = [];
        await submitOrder(page, bodies);
        await page.getByText('Заказ №1051 отправлен').waitFor({ timeout: 10_000 });
        if (bodies.length !== 1 || bodies[0]!.warehouseId !== second) throw new Error(`тело оформления ${JSON.stringify(bodies.map((b) => b.warehouseId))}, ожидался склад 2`);
        const text = (await page.locator('main').textContent())?.replace(/\s+/g, ' ') ?? '';
        if (!text.includes(`Склад: ${SECOND_NAME}, ${SECOND_ADDRESS}.`)) throw new Error(`в описании нет строки склада: «${text.slice(0, 200)}»`);
        if ((await page.getByTestId('cart-notice').count()) !== 0) throw new Error('после заказа осталось уведомление');
        console.log('  [заказ] «Склад: Склад на Заводской, ул. Заводская, 14.» в описании, warehouseId в теле — склад 2');
        await noSideScroll(page, 'заказ со складом');
      },
    }),
    // Магазин без опции: оформление идёт как раньше. Тело без `warehouseId`, в `localStorage` ни привязки, ни выбора склада, к складам — ни одного запроса.
    {
      name: 'storefront-cart-warehouse-off',
      area: 'storefront',
      title: 'Витрина: магазин без опции «Несколько складов» — заказ оформлен без склада: в теле нет warehouseId, прежний текст, в localStorage ничего нового',
      path: `${cartPath}${TELEGRAM_HASH}`,
      auth: false,
      themed: true,
      cart: true,
      ready: '[data-testid="cart-line"]',
      expectWoff2: [],
      mock: { storefront: { checkout: 'placed' } },
      prepare: async (page) => {
        const keys = await page.evaluate(() => Object.keys(window.localStorage).sort());
        const extra = keys.filter((k) => k.startsWith('tma-cart-warehouse') || k.startsWith('tma-warehouse'));
        if (extra.length > 0) throw new Error(`у магазина без опции в localStorage появилось: ${extra.join(', ')}`);
        for (const part of ['variant_warehouse_stock', 'shop_warehouses']) {
          const asked = await requestsTo(page, part);
          if (asked !== 0) throw new Error(`магазин без опции обратился к ${part} (${asked})`);
        }
        const bodies: Array<Record<string, unknown>> = [];
        await submitOrder(page, bodies);
        await page.getByText('Заказ №1051 отправлен').waitFor({ timeout: 10_000 });
        if (bodies.length !== 1 || 'warehouseId' in bodies[0]!) throw new Error(`в теле оформления без опции есть warehouseId: ${JSON.stringify(Object.keys(bodies[0] ?? {}))}`);
        const text = (await page.locator('main').textContent())?.replace(/\s+/g, ' ') ?? '';
        if (text.includes('Склад:')) throw new Error('в заказе без склада появилась строка склада');
        const after = await page.evaluate(() => Object.keys(window.localStorage).filter((k) => k.startsWith('tma-cart-warehouse') || k.startsWith('tma-warehouse')));
        if (after.length > 0) throw new Error(`после заказа в localStorage появилось: ${after.join(', ')}`);
        console.log(`  [без опции] ключей тела ${Object.keys(bodies[0]!).sort().join(', ')}; в localStorage склада нет; запросов к складам 0`);
        await noSideScroll(page, 'заказ без склада');
      },
    },
    {
      name: 'storefront-profile-warehouse',
      area: 'storefront',
      title: 'Витрина: профиль с двумя заказами — у первого строка «Склад: Склад на Заводской · ул. Заводская, 14» под способом получения, у второго (без склада) строки нет',
      path: `${deps.front}/profile${TELEGRAM_HASH}`,
      auth: false,
      themed: true,
      ready: '[data-testid="my-order"]',
      expectWoff2: [],
      mock: { storefront: { warehouses: 'three', warehouseStock: 'differs', myOrders: 'with-warehouse' } },
      storage: { [WAREHOUSE_KEY]: second },
      prepare: async (page) => {
        const orders = await page.getByTestId('my-order').evaluateAll((els) =>
          els.map((el) => ({ title: (el.querySelector('span')?.textContent ?? '').trim(), warehouse: el.querySelector('[data-testid="order-warehouse"]')?.textContent?.trim() ?? null })),
        );
        console.log(`  [профиль] заказов ${orders.length}: ${orders.map((o) => `${o.title} → ${o.warehouse ?? 'без склада'}`).join(' | ')}`);
        if (orders.length !== 2) throw new Error(`заказов ${orders.length}, ожидалось 2`);
        if (orders[0]!.warehouse !== `Склад: ${SECOND_NAME} · ${SECOND_ADDRESS}`) throw new Error(`строка склада у первого заказа «${orders[0]!.warehouse}»`);
        if (orders[1]!.warehouse !== null) throw new Error('у заказа без склада есть строка склада');
        await noSideScroll(page, 'профиль со складом');
      },
    },
  ];
}
