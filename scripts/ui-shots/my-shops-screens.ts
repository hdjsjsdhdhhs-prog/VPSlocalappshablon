// Экраны «Мои магазины» (0055): плитки, состояния списка, роли, длинные названия, 12 магазинов и верхний ряд `AccountBar` на платформенной странице.
// ScreenDef — только типом (как в orders-mobile-screens.ts): общие части приходят из screens.ts, обратного импорта значений нет.
import type { Page } from '@playwright/test';
import type { MyShopsScenario } from './fixtures.ts';
import type { ScreenDef } from './screens.ts';

const READY_TILE = '[data-testid="my-shop"]';

/** Сколько колонок у сетки на этой ширине (design/04 §2): 1 до 768, 2 до 1280, 3 с неё. */
export function expectedColumns(width: number): number {
  return width >= 1280 ? 3 : width >= 768 ? 2 : 1;
}

/**
 * Число, не взгляд: страница не шире окна; плитки не выходят за рамку списка; колонок столько, сколько задано; плитки одного ряда
 * одной высоты (действия прижаты книзу); у каждой плитки есть название-ссылка, «Открыть админку» и «Витрина» не ниже 44 px;
 * название не длиннее двух строк. Падает с перечнем нарушений.
 */
export async function checkMyShopsLayout(page: Page, expectTiles: number): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const res = await page.evaluate(
    ({ viewport, columnsWanted }) => {
      const bad: string[] = [];
      if (document.documentElement.scrollWidth > viewport) bad.push(`страница шире окна: ${document.documentElement.scrollWidth} > ${viewport}`);
      const list = document.querySelector<HTMLElement>('[data-testid="my-shops"]');
      if (!list) return { bad: ['нет списка my-shops'], tiles: 0 };
      const frame = list.getBoundingClientRect();
      const tiles = [...list.querySelectorAll<HTMLElement>('[data-testid="my-shop"]')];
      const rows = new Map<number, number[]>();
      for (const tile of tiles) {
        const r = tile.getBoundingClientRect();
        if (r.right > frame.right + 1 || r.left < frame.left - 1) bad.push(`плитка выходит за рамку списка (${Math.round(r.left)}…${Math.round(r.right)})`);
        const key = Math.round(r.top);
        rows.set(key, [...(rows.get(key) ?? []), r.height]);
        const name = tile.querySelector<HTMLElement>('a[title] > span');
        if (name) {
          const lineHeight = parseFloat(getComputedStyle(name).lineHeight) || 28;
          if (name.getBoundingClientRect().height > lineHeight * 2 + 1) bad.push(`название длиннее двух строк (${Math.round(name.getBoundingClientRect().height)} px)`);
        } else bad.push('нет названия-ссылки с title');
        for (const action of tile.querySelectorAll<HTMLElement>('a[aria-label^="Открыть админку"], a[aria-label^="Витрина"]')) {
          const h = action.getBoundingClientRect().height;
          if (h < 43.5) bad.push(`действие «${action.getAttribute('aria-label')}» ниже 44 px (${Math.round(h)})`);
        }
      }
      const columns = Math.max(...[...rows.values()].map((r) => r.length), 0);
      if (tiles.length >= columnsWanted && columns !== columnsWanted) bad.push(`колонок ${columns}, ожидалось ${columnsWanted}`);
      for (const heights of rows.values()) {
        if (Math.max(...heights) - Math.min(...heights) > 1) bad.push(`плитки одного ряда разной высоты: ${heights.map(Math.round).join('/')}`);
      }
      return { bad, tiles: tiles.length };
    },
    { viewport: width, columnsWanted: expectedColumns(width) },
  );
  if (res.tiles !== expectTiles) res.bad.push(`плиток ${res.tiles}, ожидалось ${expectTiles}`);
  if (res.bad.length > 0) throw new Error(`«Мои магазины»: ${res.bad.slice(0, 8).join('; ')}`);
}

/**
 * Верхний ряд. У администратора платформы (`withSegment`): высота 56 без строки e-mail; на телефоне e-mail строкой под рядом, иначе в
 * одном ряду с сегментом. У остальных (0066): сегмента нет вовсе, e-mail слева и «Выйти» справа в одном ряду высотой 56 на любой
 * ширине. «Выйти» не ниже 44 px.
 */
export async function checkAccountBar(page: Page, withSegment: boolean): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  const bad = await page.evaluate(
    ({ viewport, segment }) => {
    const out: string[] = [];
    const bar = document.querySelector<HTMLElement>('[data-testid="account-bar"]');
    const email = document.querySelector<HTMLElement>('[data-testid="admin-user-email"]');
    const nav = bar?.querySelector<HTMLElement>('nav');
    const signOut = bar?.querySelector<HTMLElement>('button[aria-label="Выйти"]');
    if (!bar || !email || !signOut) return ['нет частей AccountBar'];
    const e = email.getBoundingClientRect();
    const s = signOut.getBoundingClientRect();
    if (s.width < 43.5 || s.height < 43.5) out.push(`«Выйти» меньше 44×44 (${Math.round(s.width)}×${Math.round(s.height)})`);
    if (!segment) {
      const b = bar.getBoundingClientRect();
      if (nav) out.push('у обычного пользователя в шапке не должно быть сегмента');
      if (Math.abs(b.height - 56) > 1) out.push(`высота ряда ${Math.round(b.height)} px, ожидалось 56`);
      if (e.right > s.left + 1) out.push('e-mail должен быть левее «Выйти», в одном ряду');
      if (Math.abs(e.top + e.height / 2 - (s.top + s.height / 2)) > 6) out.push('e-mail и «Выйти» не в одной строке');
      if (e.left > bar.getBoundingClientRect().left + 2) out.push(`e-mail не у левого края (${Math.round(e.left)})`);
      if (e.height > 24) out.push(`e-mail в несколько строк (${Math.round(e.height)} px)`);
      if (document.documentElement.scrollWidth > viewport) out.push('страница шире окна');
      return out;
    }
    if (!nav) return ['нет сегмента у администратора платформы'];
    const n = nav.getBoundingClientRect();
    if (n.height < 43.5) out.push(`сегмент ниже 44 px (${Math.round(n.height)})`);
    if (email.scrollWidth > email.clientWidth + 1 && getComputedStyle(email).textOverflow !== 'ellipsis') out.push('e-mail обрезан без многоточия');
    if (viewport < 640) {
      if (e.top < Math.max(n.bottom, s.bottom) - 1) out.push('на телефоне e-mail должен быть отдельной строкой под рядом');
      if (e.height > 24) out.push(`e-mail в несколько строк (${Math.round(e.height)} px)`);
      const link = [...nav.querySelectorAll('a')].find((a) => a.getAttribute('aria-label') === 'Все магазины платформы');
      const label = link?.querySelector<HTMLElement>('span.sm\\:hidden');
      if (link && label?.textContent !== 'Платформа') out.push('на телефоне подпись второго пункта должна быть «Платформа»');
    } else if (e.top > n.bottom) out.push('от 640 e-mail должен быть в одном ряду с сегментом');
    if (document.documentElement.scrollWidth > viewport) out.push('страница шире окна');
    return out;
    },
    { viewport: width, segment: withSegment },
  );
  if (bad.length > 0) throw new Error(`AccountBar: ${bad.slice(0, 6).join('; ')}`);
}

export function myShopsScreens(): ScreenDef[] {
  const shops = (name: string, title: string, scenario: MyShopsScenario, tiles: number | null, rest: Partial<ScreenDef> = {}): ScreenDef => ({
    name,
    area: 'admin',
    title,
    path: '/admin/shops',
    auth: true,
    themed: false,
    ...(scenario === 'admin' || scenario === 'admin-empty' ? { aal: 'aal2' as const } : {}),
    mock: { myShops: scenario },
    ready: tiles === null ? '[role="status"], [role="alert"], main h1' : READY_TILE,
    ...(tiles === null
      ? {}
      : {
          prepare: async (page: Page) => {
            await checkMyShopsLayout(page, tiles);
            await checkAccountBar(page, scenario === 'admin');
          },
        }),
    ...rest,
  });
  return [
    shops('admin-shops-three', '«Мои магазины»: три плитки — опубликованный; предпросмотр с DEMO; менеджер', 'three', 3),
    shops('admin-shops-manager', '«Мои магазины»: только менеджер — без «Создать DEMO-магазин» и без второго пункта сегмента', 'manager', 2),
    shops('admin-shops-admin', '«Мои магазины»: администратор платформы — «Создать DEMO-магазин» и пункт «Все магазины платформы»', 'admin', 3),
    shops('admin-shops-long', '«Мои магазины»: названия — 56 знаков одним словом и 86 знаков с пробелами (две строки, остальное обрезано)', 'long-names', 3),
    shops('admin-shops-twelve', '«Мои магазины»: 12 магазинов — сетка 1/2/3 колонки', 'twelve', 12),
    shops('admin-shops-empty', '«Мои магазины»: пусто, обычный пользователь', 'empty', null, {
      ready: 'main h1',
      prepare: async (page) => {
        await page.getByText('Нет доступных магазинов').waitFor({ timeout: 10_000 });
        await checkAccountBar(page, false);
      },
    }),
    shops('admin-shops-admin-empty', '«Мои магазины»: пусто у администратора платформы — пояснение и «Все магазины платформы»', 'admin-empty', null, {
      ready: 'main h1',
      prepare: async (page) => {
        await page.getByTestId('my-shops-open-platform').waitFor({ timeout: 10_000 });
        await checkAccountBar(page, true);
      },
    }),
    shops('admin-shops-error', '«Мои магазины»: ошибка загрузки — «Повторить»', 'error', null, {
      ready: '[role="alert"]',
      expectedConsoleErrors: /500|Failed to load resource/,
      prepare: async (page) => {
        await page.getByRole('button', { name: /Повторить/ }).waitFor({ timeout: 15_000 });
        await checkAccountBar(page, false);
      },
    }),
    shops('admin-shops-loading', '«Мои магазины»: загрузка — три скелетона плиток', 'loading', null, {
      ready: '[role="status"][aria-label="Загрузка"]',
      prepare: async (page) => {
        const n = await page.getByTestId('my-shop-skeleton').count();
        if (n !== 3) throw new Error(`скелетонов ${n}, ожидалось 3`);
        await checkAccountBar(page, false);
      },
    }),
    {
      name: 'admin-platform',
      area: 'admin',
      title: '«Все магазины платформы»: новый верхний ряд AccountBar (содержимое страницы прежнее)',
      path: '/admin/platform',
      auth: true,
      aal: 'aal2',
      themed: false,
      mock: { myShops: 'admin' },
      ready: '[data-testid="platform-shop"]',
      prepare: (page) => checkAccountBar(page, true),
    },
  ];
}
