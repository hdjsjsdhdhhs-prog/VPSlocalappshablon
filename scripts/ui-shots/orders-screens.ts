// Экраны «Заказы» при включённой опции «Несколько складов» (0049): строка «Склад: …» в карточке, фильтр «Склад», пусто с фильтром,
// длинные тексты, загрузка и ошибка складов, окно отмены. Тот же образец, что products-screens.ts: ScreenDef — только типом.
import type { Page } from '@playwright/test';
import type { ScreenDef } from './screens.ts';

export interface OrdersWarehouseDeps {
  /** Путь списка (`/admin/shops/<slug>/orders`). */
  path: string;
  /** Id склада сценария `warehouses` по его номеру. */
  warehouseId: (n: number) => string;
}

const ALL_OPTIONS = 'Все склады|Основной склад|Склад на Заводской|Склад в центре · отключён|Без склада';

interface FieldGeometry {
  width: number;
  height: number;
  top: number;
  containerWidth: number;
  tabsBottom: number;
  cardsTop: number;
}

/**
 * Поле «Склад» (число, не взгляд): оно под плашками статусов и над списком; до 640 на всю ширину строки, от 640 не шире 256 px;
 * на ширинах < 1024 высота не меньше 44.
 */
async function checkFilter(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const g = await page.evaluate((): FieldGeometry | null => {
    const trigger = document.querySelector<HTMLElement>('#o-warehouse');
    const field = document.querySelector<HTMLElement>('[data-testid="orders-warehouse-field"]');
    const tabs = document.querySelector<HTMLElement>('[role="tablist"]');
    if (!trigger || !field || !tabs) return null;
    const first = document.querySelector<HTMLElement>('[data-testid="admin-order"]');
    const t = trigger.getBoundingClientRect();
    return {
      width: t.width,
      height: t.height,
      top: t.top,
      containerWidth: field.parentElement!.getBoundingClientRect().width,
      tabsBottom: tabs.getBoundingClientRect().bottom,
      cardsTop: first ? first.getBoundingClientRect().top : Number.POSITIVE_INFINITY,
    };
  });
  if (!g) throw new Error('нет поля «Склад» или плашек статусов');
  console.log(`[заказы: фильтр ${width}] поле ${Math.round(g.width)}×${Math.round(g.height)} при строке ${Math.round(g.containerWidth)}, верх ${Math.round(g.top)}`);
  const bad: string[] = [];
  if (g.top < g.tabsBottom - 1) bad.push('поле не ниже плашек статусов');
  if (g.top > g.cardsTop) bad.push('поле не выше списка');
  if (width < 640 && g.width < g.containerWidth * 0.95) bad.push(`поле не на всю ширину (${Math.round(g.width)} из ${Math.round(g.containerWidth)})`);
  if (width >= 640 && g.width > 257) bad.push(`поле шире 256 px (${Math.round(g.width)})`);
  if (width < 1024 && g.height < 43.5) bad.push(`поле ниже 44 px (${Math.round(g.height)})`);
  if (bad.length > 0) throw new Error(`фильтр «Склад»: ${bad.join('; ')}`);
}

/** Строки склада в карточках: сколько их и не выходят ли за карточку; `expect` — сколько карточек должно иметь строку. */
async function checkWarehouseLines(page: Page, expectLines: number, expectCards: number): Promise<string[]> {
  const m = await page.evaluate(() => {
    const cards = [...document.querySelectorAll<HTMLElement>('[data-testid="admin-order"]')];
    const withLine = cards.filter((c) => c.querySelector('[data-testid="admin-order-warehouse"]'));
    const outside = withLine.flatMap((c) => {
      const box = c.getBoundingClientRect();
      const line = c.querySelector<HTMLElement>('[data-testid="admin-order-warehouse"]')!.getBoundingClientRect();
      return line.right > box.right + 0.5 || line.left < box.left - 0.5 ? [c.textContent?.slice(0, 20) ?? ''] : [];
    });
    const addressLines = [...document.querySelectorAll<HTMLElement>('[data-testid="admin-order-warehouse-address"]')].map((el) => ({
      rows: Math.round(el.getBoundingClientRect().height / (parseFloat(getComputedStyle(el).lineHeight) || 18)),
      titled: el.getAttribute('title') === el.textContent,
    }));
    return {
      cards: cards.length,
      lines: withLine.length,
      names: withLine.map((c) => c.querySelector('[data-testid="admin-order-warehouse"] p')?.textContent ?? ''),
      outside,
      addressLines,
    };
  });
  console.log(`[заказы: склад в карточках] карточек ${m.cards}, со складом ${m.lines}: ${m.names.join(' | ')}`);
  const bad: string[] = [];
  if (m.cards !== expectCards) bad.push(`карточек ${m.cards}, ожидалось ${expectCards}`);
  if (m.lines !== expectLines) bad.push(`строк «Склад:» ${m.lines}, ожидалось ${expectLines}`);
  if (m.outside.length > 0) bad.push(`строка выходит за карточку: ${m.outside.join(', ')}`);
  if (m.addressLines.some((a) => a.rows > 2)) bad.push('адрес длиннее двух строк');
  if (m.addressLines.some((a) => !a.titled)) bad.push('у адреса нет полного текста в title');
  if (bad.length > 0) throw new Error(`склад в карточках: ${bad.join('; ')}`);
  return m.names;
}

interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
  w: number;
  h: number;
}
interface CardGeometry {
  card: Box;
  title: Box;
  date: Box;
  name: Box;
  links: Box[];
  total: Box;
  actions: { box: Box; buttons: Box[] } | null;
}

/**
 * «Заказы» (число, не взгляд; 0050): на ширинах < 1024 каждая плашка статуса, ссылка контакта и кнопка действия не ниже 44 px (по
 * `offsetHeight`), соседние цели не ближе 8 px; выбранная плашка целиком в ленте; на < 640 дата второй строкой слева, «Итого» отдельной строкой,
 * кнопки действий в одном ряду на всю ширину и поровну; от 640 дата справа в строке заголовка; контакты под именем; ничего не выходит за карточку,
 * страница не прокручивается вбок. Падает с перечнем нарушений. `cards` — сколько карточек ожидается (не задано — не проверяется).
 */
export async function checkOrdersLayout(page: Page, cards?: number): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  // Без вложенных именованных функций: tsx вставил бы в них `__name`, которого нет в браузере. Поэтому — один плоский список (тег, номер карточки, элемент).
  const raw = await page.evaluate(() => {
    const entries: Array<[string, number, Element | null]> = [];
    for (const tab of document.querySelectorAll('[role="tab"]')) entries.push([tab.getAttribute('aria-selected') === 'true' ? 'tab-selected' : 'tab', -1, tab]);
    entries.push(['list', -1, document.querySelector('[role="tablist"]')]);
    for (const [i, card] of [...document.querySelectorAll('[data-testid="admin-order"]')].entries()) {
      entries.push(['card', i, card]);
      entries.push(['title', i, card.querySelector('span.font-semibold')]);
      entries.push(['date', i, card.querySelector('[data-testid="admin-order-date"]')]);
      entries.push(['name', i, card.querySelector('[data-testid="admin-order-contact"] > span')]);
      entries.push(['total', i, card.querySelector('[data-testid="admin-order-total"]')]);
      entries.push(['actions', i, card.querySelector('[data-testid="admin-order-actions"]')]);
      for (const link of card.querySelectorAll('[data-testid="admin-order-contact-link"]')) entries.push(['link', i, link]);
      for (const button of card.querySelectorAll('[data-testid="admin-order-actions"] button')) entries.push(['button', i, button]);
    }
    return {
      boxes: entries.flatMap(([tag, i, el]) => {
        if (!el) return [];
        const r = el.getBoundingClientRect();
        return [{ tag, i, l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: (el as HTMLElement).offsetHeight }];
      }),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  const of = (tag: string, i = -1): Box[] => raw.boxes.filter((x) => x.tag === tag && x.i === i);
  const m = {
    list: of('list')[0] ?? null,
    selected: of('tab-selected')[0] ?? null,
    tabs: raw.boxes.filter((x) => x.tag === 'tab' || x.tag === 'tab-selected'),
    overflow: raw.overflow,
    cards: raw.boxes
      .filter((x) => x.tag === 'card')
      .map(
        (card): CardGeometry => ({
          card,
          title: of('title', card.i)[0]!,
          date: of('date', card.i)[0]!,
          name: of('name', card.i)[0]!,
          links: of('link', card.i),
          total: of('total', card.i)[0]!,
          actions: of('actions', card.i)[0] ? { box: of('actions', card.i)[0]!, buttons: of('button', card.i) } : null,
        }),
      ),
  };
  const bad: string[] = [];
  const near = (a: number, b: number, eps = 1) => Math.abs(a - b) <= eps;
  /** Расстояние между двумя целями: по горизонтали, если они в одном ряду, иначе по вертикали. */
  const gap = (a: Box, c: Box) => (Math.abs(a.t - c.t) < 4 ? c.l - a.r : c.t - a.b);
  const gaps = (boxes: Box[]) => boxes.slice(1).map((c, i) => gap(boxes[i]!, c));
  const compact = width < 1024;

  if (m.overflow > 0) bad.push(`страница шире окна на ${m.overflow} px`);
  if (m.tabs.length === 0 || !m.list) bad.push('нет плашек статусов');
  if (compact) {
    if (m.tabs.some((t) => t.h < 44)) bad.push(`плашка ниже 44 px (${Math.min(...m.tabs.map((t) => t.h))})`);
    if (gaps(m.tabs).some((g) => g < 7.5)) bad.push('плашки ближе 8 px');
    if (m.selected && m.list && (m.selected.l < m.list.l - 0.5 || m.selected.r > m.list.r + 0.5)) bad.push('выбранная плашка не целиком в ленте');
  }
  if (cards !== undefined && m.cards.length !== cards) bad.push(`карточек ${m.cards.length}, ожидалось ${cards}`);
  for (const [i, c] of m.cards.entries()) {
    const at = `карточка ${i + 1}`;
    const inner = [c.name, ...c.links, ...(c.actions?.buttons ?? [])];
    if (inner.some((b) => b.r > c.card.r + 0.5)) bad.push(`${at}: элемент выходит за правый край карточки`);
    if (!compact) continue;
    if (c.links.some((l) => l.h < 44)) bad.push(`${at}: ссылка контакта ниже 44 px (${Math.min(...c.links.map((l) => l.h))})`);
    if (gaps(c.links).some((g) => g < 7.5)) bad.push(`${at}: ссылки контактов ближе 8 px`);
    if (c.links.some((l) => l.t < c.name.b - 1)) bad.push(`${at}: контакты не под именем`);
    if (c.actions) {
      const buttons = c.actions.buttons;
      if (buttons.some((b) => b.h < 44)) bad.push(`${at}: кнопка действия ниже 44 px (${Math.min(...buttons.map((b) => b.h))})`);
      if (gaps(buttons).some((g) => g < 7.5)) bad.push(`${at}: кнопки действий ближе 8 px`);
    }
    if (width < 640) {
      if (c.date.l - c.card.l > 17.5) bad.push(`${at}: дата не слева (${Math.round(c.date.l - c.card.l)} px от края)`);
      if (c.date.t < c.title.b - 1) bad.push(`${at}: дата не второй строкой`);
      if (c.actions) {
        const { box: row, buttons } = c.actions;
        if (row.t < c.total.b - 1) bad.push(`${at}: «Итого» не отдельной строкой`);
        if (buttons.some((b) => Math.abs(b.t - buttons[0]!.t) > 1)) bad.push(`${at}: кнопки действий не в одном ряду`);
        if (buttons.some((b) => !near(b.w, buttons[0]!.w))) bad.push(`${at}: кнопки действий разной ширины (${buttons.map((b) => Math.round(b.w)).join('/')})`);
        const spent = buttons.reduce((sum, b) => sum + b.w, 0) + gaps(buttons).reduce((sum, g) => sum + g, 0);
        if (!near(spent, row.w, 1.5)) bad.push(`${at}: кнопки занимают ${Math.round(spent)} из ${Math.round(row.w)} px`);
      }
    } else if (c.date.r < c.card.r - 17.5 || c.date.t >= c.title.b) {
      bad.push(`${at}: дата не справа в строке заголовка`);
    }
  }
  const buttonsSeen = m.cards.reduce((n, c) => n + (c.actions?.buttons.length ?? 0), 0);
  const linksSeen = m.cards.reduce((n, c) => n + c.links.length, 0);
  console.log(
    `[заказы: раскладка ${width}] плашек ${m.tabs.length} (выше ${Math.min(...m.tabs.map((t) => Math.round(t.h)))}), карточек ${m.cards.length} высотой ${m.cards.map((c) => Math.round(c.card.b - c.card.t)).join('/')}, ссылок контактов ${linksSeen}, кнопок действий ${buttonsSeen}`,
  );
  if (bad.length > 0) throw new Error(`«Заказы»: ${[...new Set(bad)].slice(0, 6).join('; ')}`);
}

/** Кнопка (по имени) на ширинах < 1024 не ниже 44 px. */
async function checkButtonHeight(page: Page, scope: ReturnType<Page['locator']>, name: string): Promise<void> {
  // offsetHeight, а не boundingBox: у окна в кадре идёт анимация появления (масштаб 0,95), рамка в ней меньше настоящей высоты.
  const height = await scope.getByRole('button', { name }).first().evaluate((el) => (el as HTMLElement).offsetHeight);
  if ((page.viewportSize()?.width ?? 0) < 1024 && height < 44) throw new Error(`«${name}» ниже 44 px (${height})`);
}

export function ordersWarehouseScreens(deps: OrdersWarehouseDeps): ScreenDef[] {
  const wh2 = deps.warehouseId(2);
  const wh5 = deps.warehouseId(5);
  const screen = (name: string, title: string, query: string, rest: Partial<ScreenDef> = {}): ScreenDef => ({
    name,
    area: 'admin',
    title,
    path: `${deps.path}?status=all${query}`,
    auth: true,
    themed: false,
    ready: '[data-testid="admin-order"]',
    ...rest,
  });
  const filtered = async (page: Page) => {
    await page.getByRole('combobox', { name: 'Склад' }).waitFor({ timeout: 15_000 });
    await checkFilter(page);
    await checkOrdersLayout(page);
  };
  const comboText = async (page: Page) => (await page.getByRole('combobox', { name: 'Склад' }).textContent()) ?? '';
  const openCancel = async (page: Page, orderNumber: string) => {
    await page.getByTestId('admin-order').filter({ hasText: `№${orderNumber}` }).getByRole('button', { name: 'Отменить' }).click();
    await page.getByRole('dialog').waitFor({ timeout: 10_000 });
    return page.getByRole('dialog');
  };

  return [
    screen('admin-orders-wh', 'Заказы при включённой опции «Несколько складов»: поле «Склад» под плашками, «Все склады», у заказов «Склад: …» из снимка (у тестового заказа строки нет)', '', {
      mock: { warehouses: { set: 'three', orders: 'by-warehouse' } },
      prepare: async (page) => {
        await filtered(page);
        const names = await checkWarehouseLines(page, 5, 6);
        if (!names.some((n) => n.includes('Склад на Северной'))) throw new Error('имя склада из снимка («Склад на Северной») не показано');
        if (names.some((n) => n.includes('Склад на Заводской'))) throw new Error('показано живое название склада, а не снимок');
        if (!(await comboText(page)).includes('Все склады')) throw new Error(`в поле «Склад»: «${await comboText(page)}»`);
      },
    }),
    screen('admin-orders-wh-pick', 'Заказы: выбран «Склад на Заводской» (?warehouse=…): только заказы этого склада, в карточке имя из снимка («Склад на Северной»)', `&warehouse=${wh2}`, {
      mock: { warehouses: { set: 'three', orders: 'by-warehouse' } },
      prepare: async (page) => {
        await filtered(page);
        await checkWarehouseLines(page, 2, 2);
        if (!(await comboText(page)).includes('Склад на Заводской')) throw new Error(`в поле «Склад»: «${await comboText(page)}»`);
      },
    }),
    screen('admin-orders-wh-none', 'Заказы: «Без склада» — только заказ, оформленный без склада; строки склада нет', '&warehouse=none', {
      mock: { warehouses: { set: 'three', orders: 'by-warehouse' } },
      prepare: async (page) => {
        await filtered(page);
        await checkWarehouseLines(page, 0, 1);
        if (!(await comboText(page)).includes('Без склада')) throw new Error(`в поле «Склад»: «${await comboText(page)}»`);
      },
    }),
    screen('admin-orders-wh-empty', 'Заказы: выбран склад без заказов — «Заказов нет» и «Показать все склады» (сбрасывает только склад)', `&warehouse=${wh5}`, {
      mock: { warehouses: { set: 'five-active', orders: 'by-warehouse' } },
      ready: 'p:has-text("Заказов нет")',
      prepare: async (page) => {
        await filtered(page);
        if ((await page.getByTestId('admin-order').count()) !== 0) throw new Error('карточки заказов при пустом результате');
        await checkButtonHeight(page, page.locator('main, body'), 'Показать все склады');
      },
    }),
    screen('admin-orders-wh-long', 'Заказы: название склада в 60 знаков без пробелов и адрес в 200 в снимке заказа — переносится, без прокрутки вбок, адрес в 2 строки', '', {
      mock: { warehouses: { set: 'five-active', orders: 'long' } },
      prepare: async (page) => {
        await filtered(page);
        await checkWarehouseLines(page, 5, 6);
        const rows = await page.getByTestId('admin-order-warehouse-address').first().evaluate((el) => el.textContent?.length ?? 0);
        if (rows < 200) throw new Error(`адрес в снимке короче 200 знаков (${rows})`);
      },
    }),
    screen('admin-orders-wh-open', 'Заказы: открыт список «Склад» — «Все склады», склады по порядку, отключённый с «· отключён», «Без склада» (смотреть -vp)', '', {
      mock: { warehouses: { set: 'three', orders: 'by-warehouse' } },
      // Только видимая область: снимок всей страницы меняет размер окна, а открытый список Radix закрывается при `resize`.
      vpOnly: true,
      keepScroll: true,
      prepare: async (page) => {
        await page.getByRole('combobox', { name: 'Склад' }).click();
        const options = await page.getByRole('option').allTextContents();
        if (options.join('|') !== ALL_OPTIONS) throw new Error(`варианты списка: ${options.join(' | ')}`);
      },
    }),
    screen('admin-orders-wh-loading', 'Заказы: склады грузятся — под плашками подпись «Склад» и скелетон высоты поля, список заказов уже виден, адрес не теряется', `&warehouse=${wh2}`, {
      mock: { warehouses: { set: 'three', orders: 'by-warehouse', read: 'hold' } },
      ready: '[data-testid="orders-warehouse-loading"]',
      prepare: async (page) => {
        await page.getByTestId('admin-order').first().waitFor({ timeout: 15_000 });
        // Пока склады неизвестны, параметр не уходит в запрос: показаны все шесть заказов, а не заказы склада 2. Строки «Склад:» при этом
        // есть — они из снимков заказов, а не из списка складов.
        if ((await page.getByTestId('admin-order').count()) !== 6) throw new Error('при загрузке складов список не «все склады»');
        if ((await page.getByTestId('admin-order-warehouse').count()) !== 5) throw new Error('строки «Склад:» из снимков не нарисованы');
        await checkOrdersLayout(page, 6);
      },
    }),
    screen('admin-orders-wh-error', 'Заказы: склады не загрузились — «Склады не загрузились.» и «Повторить», список всех заказов', `&warehouse=${wh2}`, {
      mock: { warehouses: { set: 'three', orders: 'by-warehouse', read: 'fail' } },
      expectedConsoleErrors: /status of 500/,
      ready: '[data-testid="orders-warehouse-error"]',
      prepare: async (page) => {
        await page.getByTestId('admin-order').first().waitFor({ timeout: 15_000 });
        if ((await page.getByTestId('admin-order').count()) !== 6) throw new Error('при ошибке складов список не «все склады»');
        await checkButtonHeight(page, page.getByTestId('orders-warehouse-error'), 'Повторить');
        await checkOrdersLayout(page, 6);
      },
    }),
    screen('admin-orders-wh-cancel', 'Заказы: окно отмены заказа №1042 со складом — «Товары вернутся на склад «Основной склад». Действие нельзя отменить.» (смотреть -vp)', '', {
      mock: { warehouses: { set: 'three', orders: 'by-warehouse' } },
      vpOnly: true,
      keepScroll: true,
      prepare: async (page) => {
        await filtered(page);
        const dialog = await openCancel(page, '1042');
        const text = (await dialog.textContent()) ?? '';
        if (!text.includes('Товары вернутся на склад «Основной склад». Действие нельзя отменить.')) throw new Error(`в окне: «${text}»`);
        await checkButtonHeight(page, dialog, 'Назад');
        await checkButtonHeight(page, dialog, 'Отменить заказ');
      },
    }),
    screen('admin-orders-wh-cancel-plain', 'Заказы: окно отмены заказа №1041 без склада — прежний текст «Товары вернутся на склад. Действие нельзя отменить.» (смотреть -vp)', '', {
      mock: { warehouses: { set: 'three', orders: 'by-warehouse' } },
      vpOnly: true,
      keepScroll: true,
      prepare: async (page) => {
        await filtered(page);
        const dialog = await openCancel(page, '1041');
        const text = (await dialog.textContent()) ?? '';
        if (!text.includes('Товары вернутся на склад. Действие нельзя отменить.')) throw new Error(`в окне: «${text}»`);
        if (text.includes('«')) throw new Error(`в окне без склада появилось название: «${text}»`);
        await checkButtonHeight(page, dialog, 'Назад');
        await checkButtonHeight(page, dialog, 'Отменить заказ');
      },
    }),
  ];
}
