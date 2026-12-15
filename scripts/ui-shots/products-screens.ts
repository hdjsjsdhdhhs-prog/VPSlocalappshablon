// Экраны «Товары» при включённой опции «Несколько складов» (0048): поле «Склад», строка «по складам: …», выбранный склад, загрузка и ошибка.
// Тот же образец, что stock-screens.ts: ScreenDef — только типом, общие проверки screens.ts приходят параметрами.
import type { Page } from '@playwright/test';
import type { ScreenDef } from './screens.ts';

export interface ProductsWarehouseDeps {
  /** Путь списка (`/admin/shops/<slug>/products`). */
  path: string;
  /** Id склада сценария `warehouses` по его номеру (1 — «Основной склад», 2 — «Склад на Заводской», 3 — «Склад в центре», отключён). */
  warehouseId: (n: number) => string;
  /** Проверка раскладки строк из screens.ts: ни одна строка не шире рамки, ни один элемент не выходит за её правый край. */
  checkRows: (page: Page) => Promise<void>;
}

const TOOLBAR_FIELDS = ['p-warehouse', 'p-status', 'p-sort'];

/**
 * Панель управления (число, не взгляд): порядок полей «Склад», «Статус», «Сортировка»; до 640 «Склад» на своей строке (на всю ширину
 * панели), «Статус» и «Сортировка» ниже в одной строке; от 768 все три в одной строке; от 1024 каждое не шире 208 px; на ширинах < 1024
 * высота поля не меньше 44. Падает с перечнем нарушений.
 */
async function checkWarehouseToolbar(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const m = await page.evaluate((ids: string[]) => {
    const toolbar = document.querySelector<HTMLElement>('[data-testid="products-toolbar"]')!.getBoundingClientRect();
    const fields = [...document.querySelectorAll<HTMLElement>('[data-testid="products-toolbar"] button[role="combobox"]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.id, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    });
    return { toolbarWidth: toolbar.width, fields, order: fields.map((f) => f.id), expected: ids };
  }, TOOLBAR_FIELDS);
  const f = Object.fromEntries(m.fields.map((x) => [x.id, x]));
  console.log(
    `[товары: панель ${width}] поля ${m.order.join(' · ')}; ширины ${m.fields.map((x) => Math.round(x.width)).join('/')} при панели ${Math.round(m.toolbarWidth)}; верх ${m.fields.map((x) => Math.round(x.top)).join('/')}`,
  );
  const bad: string[] = [];
  if (m.order.join() !== m.expected.join()) bad.push(`порядок полей ${m.order.join(', ')}`);
  const [w, s, o] = [f['p-warehouse'], f['p-status'], f['p-sort']];
  if (w && s && o) {
    if (width < 640) {
      if (w.width < m.toolbarWidth * 0.9) bad.push(`«Склад» не на всю строку (${Math.round(w.width)} из ${Math.round(m.toolbarWidth)})`);
      if (Math.abs(s.top - o.top) > 2) bad.push('«Статус» и «Сортировка» не в одной строке');
      if (s.top < w.bottom - 1) bad.push('«Статус» не ниже «Склад»');
    } else if (width >= 768) {
      if (Math.abs(w.top - s.top) > 2 || Math.abs(s.top - o.top) > 2) bad.push('три поля не в одной строке');
    }
    if (width >= 1024 && m.fields.some((x) => x.width > 209)) bad.push('поле шире 208 px');
    if (width < 1024 && m.fields.some((x) => x.height < 43.5)) bad.push('поле ниже 44 px');
  } else bad.push('нет одного из трёх полей');
  if (bad.length > 0) throw new Error(`панель «Товары»: ${bad.join('; ')}`);
}

/**
 * Строка «по складам: …» (число, не взгляд): она есть у каждой карточки с вариантами и ни у одной — без них; не выходит за правый край
 * строки; от 1024 не шире колонки остатка; печатаются самая широкая строка и число строк текста.
 */
async function checkBreakdown(page: Page, expectation: 'present' | 'absent'): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const m = await page.evaluate(() => {
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="admin-product"]')];
    const lines = rows.flatMap((li) => {
      const el = li.querySelector<HTMLElement>('[data-testid="admin-product-breakdown"]');
      if (!el) return [];
      const r = el.getBoundingClientRect();
      const box = li.getBoundingClientRect();
      const cell = li.querySelector<HTMLElement>('[data-testid="admin-product-stock"]')!.getBoundingClientRect();
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 16;
      return [{ right: r.right, boxRight: box.right, width: r.width, cellWidth: cell.width, lines: Math.round(r.height / lineHeight), text: el.textContent ?? '', labelled: !!el.getAttribute('aria-label') && el.getAttribute('title') === el.getAttribute('aria-label') }];
    });
    return { rows: rows.length, lines };
  });
  const widest = m.lines.reduce((max, l) => Math.max(max, l.width), 0);
  console.log(`[товары: «по складам» ${width}] строк ${m.rows}, подписей ${m.lines.length}, самая широкая ${Math.round(widest)} px, строк текста до ${Math.max(0, ...m.lines.map((l) => l.lines))}`);
  const bad: string[] = [];
  if (expectation === 'absent' && m.lines.length > 0) bad.push(`подпись есть (${m.lines.length}), а быть не должно`);
  if (expectation === 'present') {
    if (m.lines.length === 0) bad.push('подписей нет');
    for (const l of m.lines) {
      if (l.right > l.boxRight + 1) bad.push(`«${l.text}» выходит за правый край строки на ${Math.round(l.right - l.boxRight)} px`);
      if (width >= 1024 && l.width > l.cellWidth + 1) bad.push(`«${l.text}» шире колонки остатка (${Math.round(l.width)} > ${Math.round(l.cellWidth)})`);
      if (!l.labelled) bad.push(`«${l.text}» без полного названия в title/aria-label`);
    }
  }
  if (bad.length > 0) throw new Error(`«по складам»: ${bad.slice(0, 4).join('; ')}`);
}

export function productsWarehouseScreens(deps: ProductsWarehouseDeps): ScreenDef[] {
  const wh2 = deps.warehouseId(2);
  const wh3 = deps.warehouseId(3);
  const screen = (name: string, title: string, query: string, rest: Partial<ScreenDef> = {}): ScreenDef => ({
    name,
    area: 'admin',
    title,
    path: `${deps.path}${query}`,
    auth: true,
    themed: false,
    ready: '[data-testid="admin-product"]',
    ...rest,
  });
  const listed = async (page: Page, breakdown: 'present' | 'absent') => {
    await page.getByRole('combobox', { name: 'Склад' }).waitFor({ timeout: 15_000 });
    await deps.checkRows(page);
    await checkWarehouseToolbar(page);
    await checkBreakdown(page, breakdown);
  };

  return [
    screen('admin-products-wh', 'Товары при включённой опции «Несколько складов»: поле «Склад» первым, «Все склады», у карточек «по складам: …» (отключённый склад не в разбивке)', '', {
      mock: { warehouses: { set: 'three', stockSet: 'list' } },
      ready: '[data-testid="admin-product-breakdown"]',
      prepare: (page) => listed(page, 'present'),
    }),
    screen('admin-products-wh-pick', 'Товары: выбран склад «Склад на Заводской» (?warehouse=…): остаток этого склада, «Нет в наличии» там, где на нём ноль, разбивки нет', `?warehouse=${wh2}`, {
      mock: { warehouses: { set: 'three', stockSet: 'list' } },
      prepare: async (page) => {
        await listed(page, 'absent');
        const value = await page.getByRole('combobox', { name: 'Склад' }).textContent();
        if (!value?.includes('Склад на Заводской')) throw new Error(`в поле «Склад»: «${value}»`);
      },
    }),
    screen('admin-products-wh-out', 'Товары: склад «Склад на Заводской» + «Только нет в наличии»: только то, чего нет именно на нём', `?warehouse=${wh2}&stock=out`, {
      mock: { warehouses: { set: 'three', stockSet: 'list' } },
      prepare: (page) => listed(page, 'absent'),
    }),
    screen('admin-products-wh-five', 'Товары, пять включённых складов: у карточек «по складам: 14 · 10 · 0 · ещё 2» (смотреть 768/1024/1280)', '', {
      mock: { warehouses: { set: 'five-active', stockSet: 'list' } },
      ready: '[data-testid="admin-product-breakdown"]',
      prepare: async (page) => {
        await listed(page, 'present');
        const text = await page.getByTestId('admin-product-breakdown').first().textContent();
        // Между «ещё» и числом — неразрывный пробел (0049): цифра не остаётся одна на второй строке.
        if (!text?.endsWith('· ещё\u00a02')) throw new Error(`строка «по складам»: «${text}», ожидалось «… · ещё\u00a02»`);
      },
    }),
    screen('admin-products-wh-disabled', 'Товары: выбран отключённый склад «Склад в центре · отключён» — виден его остаток (он лежит, но не продаётся)', `?warehouse=${wh3}`, {
      mock: { warehouses: { set: 'three', stockSet: 'list' } },
      prepare: async (page) => {
        await listed(page, 'absent');
        const value = await page.getByRole('combobox', { name: 'Склад' }).textContent();
        if (!value?.includes('отключён')) throw new Error(`в поле «Склад»: «${value}»`);
      },
    }),
    screen('admin-products-wh-unknown', 'Товары: в адресе чужой id склада — «Все склады», список с разбивкой, «Сбросить» нет', '?warehouse=w0000000-0000-4000-8000-999999999999', {
      mock: { warehouses: { set: 'three', stockSet: 'list' } },
      ready: '[data-testid="admin-product-breakdown"]',
      prepare: async (page) => {
        await listed(page, 'present');
        const value = await page.getByRole('combobox', { name: 'Склад' }).textContent();
        if (!value?.includes('Все склады')) throw new Error(`в поле «Склад»: «${value}»`);
        if ((await page.getByRole('button', { name: 'Сбросить' }).count()) !== 0) throw new Error('«Сбросить» не должно быть при «Все склады»');
      },
    }),
    screen('admin-products-wh-loading', 'Товары: склады грузятся — на месте поля «Склад» скелетон, список с итогами (адрес ?warehouse= не теряется)', `?warehouse=${wh2}`, {
      mock: { warehouses: { set: 'three', stockSet: 'list', read: 'hold' } },
      ready: '[data-testid="warehouse-filter-loading"]',
      prepare: async (page) => {
        await page.getByTestId('admin-product').first().waitFor({ timeout: 15_000 });
        await deps.checkRows(page);
        if ((await page.getByTestId('admin-product-breakdown').count()) !== 0) throw new Error('при загрузке складов «по складам» не рисуется');
      },
    }),
    screen('admin-products-wh-error', 'Товары: склады не загрузились — «Остатки по складам не загрузились.» и «Повторить», список с итогами', `?warehouse=${wh2}`, {
      mock: { warehouses: { set: 'three', stockSet: 'list', read: 'fail' } },
      expectedConsoleErrors: /status of 500/,
      ready: '[data-testid="warehouse-filter-error"]',
      prepare: async (page) => {
        await page.getByTestId('admin-product').first().waitFor({ timeout: 15_000 });
        await deps.checkRows(page);
        if ((await page.getByTestId('admin-product-breakdown').count()) !== 0) throw new Error('при ошибке складов «по складам» не рисуется');
        const retry = await page.getByTestId('warehouse-filter-error').getByRole('button', { name: 'Повторить' }).boundingBox();
        if ((page.viewportSize()?.width ?? 0) < 1024 && (!retry || retry.height < 43.5)) throw new Error(`«Повторить» ниже 44 px (${retry?.height})`);
      },
    }),
    screen('admin-products-wh-open', 'Товары: открыт список «Склад» — «Все склады», активные склады по порядку, отключённый последним с «· отключён» (смотреть -vp)', '', {
      mock: { warehouses: { set: 'three', stockSet: 'list' } },
      // Только видимая область: снимок всей страницы меняет размер окна, а открытый список Radix закрывается при `resize`.
      vpOnly: true,
      keepScroll: true,
      ready: '[data-testid="admin-product-breakdown"]',
      prepare: async (page) => {
        await page.getByRole('combobox', { name: 'Склад' }).click();
        const options = await page.getByRole('option').allTextContents();
        if (options.join('|') !== 'Все склады|Основной склад|Склад на Заводской|Склад в центре · отключён') throw new Error(`варианты списка: ${options.join(' | ')}`);
      },
    }),
    screen('admin-products-wh-empty', 'Товары: склад «Основной склад» выбран, но поиск ничего не нашёл — «Ничего не найдено» и «Сбросить»', `?warehouse=${deps.warehouseId(1)}&q=${encodeURIComponent('нетакоготовара')}`, {
      mock: { warehouses: { set: 'three', stockSet: 'list' } },
      ready: '[data-testid="products-empty"]',
      prepare: async (page) => {
        await page.getByRole('combobox', { name: 'Склад' }).waitFor({ timeout: 15_000 });
        await checkWarehouseToolbar(page);
        const reset = await page.getByTestId('products-empty').getByRole('button', { name: 'Сбросить' }).count();
        if (reset !== 1) throw new Error('в пустом результате нет «Сбросить»');
      },
    }),
  ];
}
