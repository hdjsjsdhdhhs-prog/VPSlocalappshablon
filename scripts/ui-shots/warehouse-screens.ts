// Экраны блока «Склады» (0045): карточка «Несколько складов» на странице «Склады и получение», окна вокруг неё и плитка хаба.
// Отдельный файл, чтобы не раздувать screens.ts; тип ScreenDef — только типом (цикла импортов во время выполнения нет).
import type { Page } from '@playwright/test';
import type { ScreenDef } from './screens.ts';

const READY_CARD = '[data-testid="warehouses-card"]';
const READY_ROWS = '[data-testid="warehouse-row"]';

/** Список складов показан и остатки пришли (скелетонов остатка нет). */
async function waitWarehouseRows(page: Page): Promise<void> {
  await page.locator(READY_ROWS).first().waitFor({ timeout: 10_000 });
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="warehouse-stock-skeleton"]').length === 0, null, { timeout: 10_000 });
}

/**
 * Число, не взгляд: ни строка склада, ни один её элемент не выходит за правый край рамки строки (длинные название и адрес обрезаются/переносятся),
 * у кнопок строки есть имя. Падает с перечнем нарушений.
 */
async function checkWarehouseRows(page: Page): Promise<void> {
  await waitWarehouseRows(page);
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    for (const li of document.querySelectorAll<HTMLElement>('[data-testid="warehouse-row"]')) {
      const box = li.getBoundingClientRect();
      const name = li.querySelector('[data-testid="warehouse-name"]')?.textContent?.slice(0, 20) ?? '?';
      if (li.scrollWidth > li.clientWidth + 1) out.push(`«${name}»: строка шире рамки (${li.scrollWidth} > ${li.clientWidth})`);
      for (const el of li.querySelectorAll<HTMLElement>('*')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > box.right + 1) out.push(`«${name}»: <${el.tagName.toLowerCase()}> выходит за правый край на ${Math.round(r.right - box.right)} px`);
      }
      for (const btn of li.querySelectorAll<HTMLElement>('button')) {
        if (!(btn.getAttribute('aria-label') || btn.textContent?.trim())) out.push(`«${name}»: кнопка без имени`);
      }
    }
    return out;
  });
  if (bad.length > 0) throw new Error(`строки складов: ${bad.slice(0, 10).join('; ')}`);
}

async function openSwitchDialog(page: Page): Promise<void> {
  await page.getByTestId('multi-warehouse-switch').click();
  await page.getByTestId('multi-warehouse-dialog').waitFor({ timeout: 10_000 });
}

async function openWarehouseDialog(page: Page, buttonName: string | RegExp): Promise<void> {
  await waitWarehouseRows(page);
  await page.getByRole('button', { name: buttonName }).click();
  await page.getByTestId('warehouse-dialog').waitFor({ timeout: 10_000 });
}

/**
 * @param shopPath путь к админке магазина (`/admin/shops/<slug>`)
 * @param waitHubStatuses ожидание ответов всех плиток хаба (общая функция screens.ts)
 */
export function warehouseScreens(shopPath: string, waitHubStatuses: (page: Page) => Promise<void>): ScreenDef[] {
  const screen = (name: string, title: string, rest: Partial<ScreenDef> = {}): ScreenDef => ({
    name,
    area: 'admin',
    title,
    path: `${shopPath}/fulfillment`,
    auth: true,
    themed: false,
    ready: READY_CARD,
    ...rest,
  });
  const three = { warehouses: { set: 'three' } } as const;

  return [
    screen('admin-fulfillment-info', 'Склады и получение, опция выключена: пояснение «Что произойдёт при включении» раскрыто', {
      prepare: async (page) => {
        await page.getByRole('button', { name: 'Что произойдёт при включении' }).click();
        await page.getByText('Сейчас весь остаток будет записан на склад', { exact: false }).last().waitFor({ timeout: 10_000 });
      },
    }),
    screen('admin-warehouses', 'Несколько складов включены: три склада, один отключён; остаток по складам, «вверх» у первого и «вниз» у последнего неактивны', {
      mock: three,
      prepare: checkWarehouseRows,
    }),
    screen('admin-warehouses-five', 'Пять складов (два отключены): «Добавить склад» неактивна, «5 из 5. Больше пяти складов нельзя.»', {
      mock: { warehouses: { set: 'five' } },
      prepare: checkWarehouseRows,
    }),
    screen('admin-warehouses-longtext', 'Склад с названием в 60 знаков без пробелов и адресом в 200 знаков: обрезается, прокрутки нет', {
      mock: { warehouses: { set: 'long' } },
      // Полная страница рисует нижнюю панель посреди кадра и закрывает первую строку: смотреть -vp, где строка прокручена в видимую область.
      alsoViewport: true,
      keepScroll: true,
      prepare: async (page) => {
        await checkWarehouseRows(page);
        await page.locator(READY_ROWS).first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
      },
    }),
    screen('admin-warehouses-loading', 'Склады загружаются: три скелетона строк', {
      mock: { warehouses: { set: 'three', read: 'hold' } },
      ready: '[data-testid="warehouses-loading"]',
    }),
    screen('admin-warehouses-error', 'Склады не загрузились: «Не удалось загрузить склады» и «Повторить»', {
      mock: { warehouses: { set: 'three', read: 'fail' } },
      expectedConsoleErrors: /status of 500/,
      prepare: async (page) => {
        await page.getByText('Не удалось загрузить склады').waitFor({ timeout: 20_000 });
      },
    }),
    screen('admin-warehouses-enable', 'Окно «Включить несколько складов?» (опция выключена, склады уже есть: остаток уйдёт на первый активный склад)', {
      alsoViewport: true,
      mock: { warehouses: { set: 'three', enabled: false } },
      prepare: async (page) => {
        await openSwitchDialog(page);
        await page.getByTestId('multi-warehouse-dialog').getByText('Основной склад', { exact: false }).waitFor({ timeout: 10_000 });
      },
    }),
    screen('admin-warehouses-disable', 'Окно «Выключить несколько складов?»', {
      alsoViewport: true,
      mock: three,
      prepare: async (page) => {
        await waitWarehouseRows(page);
        await openSwitchDialog(page);
      },
    }),
    screen('admin-warehouses-disable-blocked', 'Окно выключения: есть открытые заказы со склада (число и ссылка «Показать заказы»)', {
      alsoViewport: true,
      mock: { warehouses: { set: 'three', write: 'open-orders' } },
      // Отказ сервера (RPC) подмена отдаёт кодом 4xx; браузер может записать его в консоль сам — это сценарий.
      expectedConsoleErrors: /status of 4\d\d/,
      prepare: async (page) => {
        await waitWarehouseRows(page);
        await openSwitchDialog(page);
        await page.getByTestId('multi-warehouse-confirm').click();
        await page.getByTestId('multi-warehouse-dialog-error').getByRole('link', { name: 'Показать заказы' }).waitFor({ timeout: 10_000 });
      },
    }),
    screen('admin-warehouse-add', 'Окно «Новый склад»: пустая форма, фокус в «Название»', {
      alsoViewport: true,
      mock: three,
      prepare: async (page) => {
        await openWarehouseDialog(page, 'Добавить склад');
      },
    }),
    screen('admin-warehouse-edit', 'Окно правки отключённого склада без остатка: видна «Удалить склад»', {
      alsoViewport: true,
      mock: three,
      prepare: async (page) => {
        await openWarehouseDialog(page, /^Изменить «Склад в центре»$/);
        await page.getByTestId('warehouse-delete').waitFor({ timeout: 10_000 });
      },
    }),
    screen('admin-warehouse-delete', 'Окно правки отключённого склада и поверх него подтверждение «Удалить склад «Склад в центре»?» (смотреть -vp)', {
      alsoViewport: true,
      mock: three,
      prepare: async (page) => {
        await openWarehouseDialog(page, /^Изменить «Склад в центре»$/);
        await page.getByTestId('warehouse-delete').click();
        await page.getByTestId('warehouse-delete-dialog').waitFor({ timeout: 10_000 });
      },
    }),
    screen('admin-warehouse-edit-error', 'Окно правки: сервер ответил «Склад с таким названием уже есть.», введённое сохранено', {
      alsoViewport: true,
      mock: { warehouses: { set: 'three', write: 'name-taken' } },
      expectedConsoleErrors: /status of 4\d\d/,
      prepare: async (page) => {
        await openWarehouseDialog(page, /^Изменить «Склад в центре»$/);
        await page.getByTestId('warehouse-save').click();
        await page.getByTestId('warehouse-dialog-error').waitFor({ timeout: 10_000 });
      },
    }),
    screen('admin-warehouse-edit-stock', 'Окно правки склада с остатком: вместо «Удалить склад» подсказка', {
      alsoViewport: true,
      mock: three,
      prepare: async (page) => {
        await openWarehouseDialog(page, /^Изменить «Склад на Заводской»$/);
        await page.getByTestId('warehouse-delete-hint').waitFor({ timeout: 10_000 });
      },
    }),
    {
      name: 'admin-hub-warehouses',
      area: 'admin',
      title: 'Хаб, опция «Несколько складов» включена: плитка «Склады и получение» — «2 склада»',
      path: shopPath,
      auth: true,
      themed: false,
      alsoViewport: true,
      ready: '[data-testid="hub-tile-orders"] [data-testid="status-chip"]',
      mock: { hub: 'connected', warehouses: { set: 'three' } },
      prepare: async (page) => {
        await waitHubStatuses(page);
        await page.getByTestId('hub-tile-fulfillment').getByText('2 склада').waitFor({ timeout: 10_000 });
      },
    },
  ];
}
