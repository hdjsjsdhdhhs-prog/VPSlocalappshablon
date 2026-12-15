// Экраны «Все магазины платформы» (0057): состояния списка и пять окон страницы. ScreenDef — только типом (как в auth-screens.ts).
import type { Page } from '@playwright/test';
import type { PlatformScenario } from './fixtures.ts';
import type { ScreenDef } from './screens.ts';

const READY_SHOP = '[data-testid="platform-shop"]';

/** Окно открывается кликом по кнопке первой подходящей карточки; ждём окно и ответ на его первый запрос (предпросмотр, проверка). */
async function openDialog(page: Page, testId: string): Promise<void> {
  await page.getByTestId(testId).first().click();
  await page.getByRole('dialog').waitFor({ timeout: 10_000 });
  await page.waitForLoadState('networkidle');
}

/**
 * Число, не взгляд (0057). Везде: страница не шире окна, ровно один `h1` «Все магазины платформы».
 * `strips` — три ленты фильтров должны быть на странице; `shops` — число карточек (`null`: списка нет).
 * До 1024: ленты — три отдельные строки, лента не обрезает фокус и не выходит за страницу, подсказка-затухание есть ровно тогда, когда
 * лента длиннее окна; пометки — кнопки ≥ 44; карточка: действия — сетка из двух колонок, все цели ≥ 44, опасная кнопка — последняя
 * строка на всю ширину; название, адрес и e-mail не обрезаны (нет прокрутки внутри строки). С 1024: строка не выше `rowCap`.
 */
export async function checkPlatformLayout(page: Page, opts: { shops: number | null; strips: boolean; rowCap?: number }): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const res = await page.evaluate(
    ({ viewport, strips, rowCap }) => {
      const bad: string[] = [];
      const wide = viewport >= 1024;
      if (document.documentElement.scrollWidth > viewport) bad.push(`страница шире окна: ${document.documentElement.scrollWidth} > ${viewport}`);
      const h1 = [...document.querySelectorAll('h1')].filter((h) => h.textContent === 'Все магазины платформы');
      if (h1.length !== 1) bad.push(`заголовков «Все магазины платформы»: ${h1.length}`);
      const targets: Array<[Element, string]> = [];
      const groups = ['platform-type-filter', 'platform-mark-filter', 'platform-sort'].map((id) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`));
      if (strips) {
        if (groups.some((g) => !g)) bad.push('нет одной из трёх лент фильтров');
        else if (!wide) {
          const rects = groups.map((g) => g!.getBoundingClientRect());
          for (let i = 0; i < 2; i++) if (rects[i + 1]!.top < rects[i]!.bottom - 1) bad.push('ленты фильтров не в отдельных строках');
          for (const g of groups as HTMLElement[]) {
            if (g.scrollWidth < g.clientWidth) bad.push('scrollWidth ленты меньше clientWidth');
            const fade = g.parentElement?.querySelector('[data-testid="filter-strip-fade"]');
            const more = g.scrollWidth - g.clientWidth - g.scrollLeft > 1;
            if (Boolean(fade) !== more) bad.push(`затухание ленты ${fade ? 'есть' : 'нет'}, а лента ${more ? 'длиннее окна' : 'помещается'}`);
            for (const b of g.querySelectorAll('button')) targets.push([b, `кнопка ленты «${b.textContent}»`]);
            const pressed = g.querySelector('[aria-pressed="true"]');
            if (pressed) {
              const pr = pressed.getBoundingClientRect();
              const gr = g.getBoundingClientRect();
              if (pr.left < gr.left - 1 || pr.right > gr.right + 1) bad.push(`нажатая кнопка «${pressed.textContent}» вне видимой части ленты`);
            }
          }
        }
      }
      const list = document.querySelector<HTMLElement>('[data-testid="platform-shops"]');
      const items = [...document.querySelectorAll<HTMLElement>('[data-testid="platform-shop"]')];
      if (!list) {
        for (const [el, what] of targets) if (!wide && el.getBoundingClientRect().height < 43.5) bad.push(`${what} ниже 44 px (${Math.round(el.getBoundingClientRect().height)})`);
        return { bad, items: 0 };
      }
      const frame = list.getBoundingClientRect();
      for (const li of items) {
        const r = li.getBoundingClientRect();
        if (r.right > frame.right + 1 || r.left < frame.left - 1) bad.push('карточка выходит за рамку списка');
        if (wide && rowCap && r.height > rowCap) bad.push(`строка выше ${rowCap} px (${Math.round(r.height)})`);
        const name = li.querySelector<HTMLElement>('span.font-medium');
        const url = li.querySelector<HTMLElement>('[data-testid="platform-shop-url"]');
        const owner = li.querySelector<HTMLElement>('[data-testid="platform-shop-owner"]');
        for (const [el, what] of [[name, 'название'], [url, 'адрес'], [owner, 'владелец']] as const) {
          if (!el) continue;
          if (!wide && el.scrollWidth > el.clientWidth + 1) bad.push(`${what} обрезано (${el.scrollWidth} > ${el.clientWidth})`);
        }
        if (wide) continue;
        for (const b of li.querySelectorAll('[data-testid="platform-mark"] button')) targets.push([b, `кнопка пометки «${b.textContent}»`]);
        const admin = li.querySelector<HTMLElement>('a[href^="/admin/shops/"]');
        const grid = admin?.parentElement;
        if (!grid) {
          bad.push('нет блока действий');
          continue;
        }
        const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
        if (getComputedStyle(grid).display !== 'grid' || columns !== 2) bad.push(`действия не в сетке из двух колонок (${getComputedStyle(grid).display}, колонок ${columns})`);
        const gr = grid.getBoundingClientRect();
        const kids = [...grid.children] as HTMLElement[];
        for (const k of kids) targets.push([k, `действие «${k.textContent?.trim()}»`]);
        const danger = kids.at(-1)!;
        const dr = danger.getBoundingClientRect();
        if (danger.getAttribute('data-variant') === 'destructive') {
          if (dr.width < gr.width - 1) bad.push(`опасная кнопка не на всю ширину (${Math.round(dr.width)} из ${Math.round(gr.width)})`);
          for (const k of kids.slice(0, -1)) if (k.getBoundingClientRect().bottom > dr.top + 1) bad.push('опасная кнопка не на последней строке');
        } else bad.push('последняя кнопка карточки — не опасная');
        for (const k of kids.slice(0, -1)) if (k.getBoundingClientRect().width > gr.width * 0.75) bad.push(`обычная кнопка «${k.textContent?.trim()}» шире колонки`);
      }
      for (const [el, what] of targets) if (!wide && el.getBoundingClientRect().height < 43.5) bad.push(`${what} ниже 44 px (${Math.round(el.getBoundingClientRect().height)})`);
      return { bad, items: items.length };
    },
    { viewport: width, strips: opts.strips, rowCap: opts.rowCap ?? 0 },
  );
  if (opts.shops !== null && res.items !== opts.shops) res.bad.push(`карточек ${res.items}, ожидалось ${opts.shops}`);
  if (res.bad.length > 0) throw new Error(`«Все магазины платформы»: ${[...new Set(res.bad)].slice(0, 8).join('; ')}`);
}

/**
 * Окно целиком в окне браузера, либо прокручивается внутри себя; после прокрутки к низу все кнопки подвала видны целиком, а после
 * прокрутки вверх виден заголовок; до 1024 все кнопки, поля и крестик окна ≥ 44 px. Окно возвращается к началу.
 */
export async function checkPlatformDialog(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  // Окно появляется с анимацией масштаба (zoom-in-95): пока она идёт, размеры на 5 % меньше настоящих.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), undefined, { timeout: 5000 });
  const bad = await page.evaluate((viewport: number) => {
    const out: string[] = [];
    const wide = viewport >= 1024;
    const dlg = document.querySelector<HTMLElement>('[role="dialog"]');
    if (!dlg) return ['нет окна'];
    const r = dlg.getBoundingClientRect();
    if (r.left < -1 || r.right > viewport + 1) out.push(`окно шире экрана (${Math.round(r.left)}…${Math.round(r.right)})`);
    if (r.top < -1 || r.bottom > window.innerHeight + 1) out.push(`окно выходит за экран по высоте (${Math.round(r.top)}…${Math.round(r.bottom)} из ${window.innerHeight})`);
    if (document.documentElement.scrollWidth > viewport) out.push('страница шире окна');
    const scrolls = dlg.scrollHeight > dlg.clientHeight + 1;
    if (scrolls && getComputedStyle(dlg).overflowY === 'visible') out.push('окно длиннее своей рамки и не прокручивается');
    dlg.scrollTop = dlg.scrollHeight;
    for (const b of dlg.querySelectorAll<HTMLElement>('[data-slot="dialog-footer"] button')) {
      const br = b.getBoundingClientRect();
      if (br.top < -1 || br.bottom > window.innerHeight + 1) out.push(`кнопка «${b.textContent?.trim()}» вне экрана после прокрутки вниз`);
    }
    dlg.scrollTop = 0;
    const title = dlg.querySelector<HTMLElement>('[data-slot="dialog-title"], h2');
    if (title && title.getBoundingClientRect().top < -1) out.push('заголовок окна выше экрана');
    if (!wide) {
      for (const el of dlg.querySelectorAll<HTMLElement>('button, input, [role="combobox"], [role="checkbox"], a[href]')) {
        if (el.closest('[aria-hidden="true"]') || el.getClientRects().length === 0) continue;
        const box = el.getBoundingClientRect();
        // Флажок внутри подписи: целью служит вся подпись (правило харнесса для переключателей).
        const target = el.matches('[role="checkbox"]') ? (el.closest('label') ?? el) : el;
        const tb = target.getBoundingClientRect();
        if (tb.height < 43.5 || tb.width < 43.5) out.push(`цель «${(el.textContent || el.getAttribute('aria-label') || el.id || el.tagName).trim().slice(0, 30)}» меньше 44 px (${Math.round(box.width)}×${Math.round(tb.height)})`);
      }
    }
    return out;
  }, width);
  if (bad.length > 0) throw new Error(`Окно «Все магазины платформы»: ${[...new Set(bad)].slice(0, 8).join('; ')}`);
}

export function platformScreens(): ScreenDef[] {
  const screen = (name: string, title: string, scenario: PlatformScenario, rest: Partial<ScreenDef> = {}): ScreenDef => ({
    name,
    area: 'admin',
    title,
    path: '/admin/platform',
    auth: true,
    ...(scenario === 'denied' ? {} : { aal: 'aal2' as const }),
    themed: false,
    ready: READY_SHOP,
    mock: { platform: scenario },
    ...rest,
  });
  /** Список с карточками: проверка раскладки числом. */
  const list = (shops: number, rowCap?: number) => async (page: Page) => {
    await checkPlatformLayout(page, { shops, strips: true, rowCap });
  };
  /** Состояние без карточек: ждём нужный текст и проверяем страницу (ленты — если они должны быть). */
  const state = (text: string, strips = false) => async (page: Page) => {
    await page.getByText(text).first().waitFor({ timeout: 15_000 });
    await checkPlatformLayout(page, { shops: null, strips });
  };
  /** Окно: открыть, проверить раскладку окна. */
  const dialog = (open: (page: Page) => Promise<void>) => async (page: Page) => {
    await open(page);
    await checkPlatformDialog(page);
  };

  return [
    screen('admin-platform-states', 'Все магазины: 8 магазинов на все случаи (опубликованный, предпросмотр, DEMO, «Удаляется», «Ждёт подтверждения», без владельца, без способов получения)', 'states', {
      prepare: list(8, 230),
    }),
    screen('admin-platform-long', 'Все магазины: названия в 56 и 86 знаков, e-mail владельца длиннее 60 знаков', 'long', { prepare: list(3) }),
    screen('admin-platform-many', 'Все магазины: 30 магазинов — прокрутка списка', 'many', { prepare: list(30, 230) }),
    screen('admin-platform-filtered', 'Все магазины: фильтры DEMO + «Заинтересовало», сортировка «По названию» (из адреса)', 'many', {
      path: '/admin/platform?type=demo&mark=interested&sort=name',
      prepare: list(8, 230),
    }),
    screen('admin-platform-none', 'Все магазины: фильтр, под который магазинов нет — «Ничего не найдено» и «Показать все»', 'many', {
      path: '/admin/platform?type=draft&mark=interested',
      ready: '[data-testid="platform-reset-filter"]',
      prepare: state('Ничего не найдено', true),
    }),
    screen('admin-platform-loading', 'Все магазины: список грузится (три скелетона в одном status «Загрузка»)', 'loading', {
      ready: '[role="status"][aria-label="Загрузка"]',
      prepare: async (page) => {
        const n = await page.getByTestId('platform-shop-skeleton').count();
        if (n !== 3) throw new Error(`скелетонов ${n}, ожидалось 3`);
        const statuses = await page.getByRole('status').count();
        if (statuses !== 1) throw new Error(`элементов role=status ${statuses}, ожидался 1`);
        await checkPlatformLayout(page, { shops: null, strips: false });
      },
    }),
    screen('admin-platform-error', 'Все магазины: ошибка списка — «Повторить»', 'error', {
      ready: '[role="alert"]',
      expectedConsoleErrors: /500|Failed to load resource/,
      prepare: async (page) => {
        await page.getByRole('button', { name: /Повторить/ }).waitFor({ timeout: 20_000 });
        await checkPlatformLayout(page, { shops: null, strips: false });
      },
    }),
    screen('admin-platform-denied', 'Все магазины: «Нет доступа» (не администратор платформы)', 'denied', { ready: 'main h1', prepare: state('Нет доступа') }),
    screen('admin-platform-mfa', 'Все магазины: «Нужна двухфакторная аутентификация» с кнопкой', 'mfa', {
      ready: 'main h1',
      expectedConsoleErrors: /403|Failed to load resource/,
      prepare: state('Нужна двухфакторная аутентификация'),
    }),
    screen('admin-platform-empty', 'Все магазины: магазинов нет', 'empty', { ready: 'main h1', prepare: state('Магазинов пока нет.', true) }),
    screen('admin-platform-dialog-create', 'Окно «Создать DEMO-магазин» (список шаблонов)', 'states', {
      prepare: dialog(async (page) => {
        await page.getByTestId('platform-create-demo').click();
        await page.getByTestId('create-demo-dialog').waitFor({ timeout: 10_000 });
      }),
    }),
    screen('admin-platform-dialog-transfer', 'Окно «Передать»: найден новый владелец', 'states', {
      prepare: dialog(async (page) => {
        await openDialog(page, 'platform-transfer');
        await page.getByLabel('Email учётной записи нового владельца').fill('client@example.invalid');
        await page.getByRole('button', { name: 'Найти' }).click();
        await page.getByTestId('transfer-review').waitFor({ timeout: 10_000 });
      }),
    }),
    screen('admin-platform-dialog-handover', 'Окно «Передать клиенту» (DEMO)', 'states', {
      prepare: dialog((page) => openDialog(page, 'platform-handover')),
    }),
    screen('admin-platform-dialog-delete-demo', 'Окно «Удалить DEMO»', 'states', {
      prepare: dialog((page) => openDialog(page, 'platform-demo-delete')),
    }),
    screen('admin-platform-dialog-delete-shop', 'Окно «Удалить магазин» (с кодом из приложения)', 'states', {
      mock: { platform: 'states', auth: { factors: 'verified' } },
      prepare: dialog((page) => openDialog(page, 'platform-shop-delete')),
    }),
    // Конец длинных окон (360, снимок видимой области): окно прокручено вниз — видны поле кода и кнопки действий.
    screen('admin-platform-dialog-delete-shop-end', 'Окно «Удалить магазин», прокручено к кнопкам', 'states', {
      mock: { platform: 'states', auth: { factors: 'verified' } },
      prepare: async (page) => {
        await dialog((p) => openDialog(p, 'platform-shop-delete'))(page);
        await page.getByRole('dialog').evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
      },
    }),
    screen('admin-platform-dialog-create-end', 'Окно «Создать DEMO-магазин», прокручено к кнопкам', 'states', {
      prepare: async (page) => {
        await dialog(async (p) => {
          await p.getByTestId('platform-create-demo').click();
          await p.getByTestId('create-demo-dialog').waitFor({ timeout: 10_000 });
        })(page);
        await page.getByRole('dialog').evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
      },
    }),
  ];
}
