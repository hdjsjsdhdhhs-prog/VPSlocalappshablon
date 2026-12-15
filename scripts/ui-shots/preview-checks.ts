// «Оформление»: живой предпросмотр (0038) — числовые проверки сценариев `admin-settings-preview*` (см. screens.ts).
import type { Frame, Page, Request } from '@playwright/test';
import { FAKE_SUPABASE_URL } from './fixtures.ts';

const PREVIEW_FRAME = 'iframe[title="Предпросмотр витрины"]';
/** Единственные картинки Storage, которые вправе запросить предпросмотр: логотип и обложка магазина (`fixtures.ts`). */
const PREVIEW_STORAGE_FILES = ['demo/logo.png', 'demo/cover.jpg'];

export interface PreviewExpect {
  /** Что стоит в `settings.appearance` магазина на экране (витрина в кадре должна это показывать). */
  catalog: 'grid' | 'list' | 'large';
  font: string;
  header: string;
  /** `data-testid` и число категорий в кадре. */
  categories: { testId: string; count: number };
  mode: 'dark' | 'light';
  /** Блок «О магазине» в кадре: 1 — есть, 0 — нет (0039: сохранённый переключатель «Показывать блок „О магазине“»). */
  info: 0 | 1;
}

export const PREVIEW_DEFAULTS: PreviewExpect = { catalog: 'grid', font: 'benzin', header: 'classic', categories: { testId: 'category-tile', count: 3 }, mode: 'dark', info: 1 };
export const PREVIEW_VARIANTS: PreviewExpect = { catalog: 'list', font: 'oswald', header: 'banner', categories: { testId: 'category-icon', count: 3 }, mode: 'dark', info: 1 };
/** Сохранены «Показывать категории» и «Показывать блок „О магазине“» выключенными: в кадре нет ни категорий (любого вида), ни блока «О магазине». */
export const PREVIEW_NO_BLOCKS: PreviewExpect = { ...PREVIEW_VARIANTS, categories: { testId: 'category-icon', count: 0 }, info: 0 };

/** Ниже 1024 px страница показывает либо блоки, либо предпросмотр: переключает сегмент «Настройки | Предпросмотр». */
async function showScreenTab(page: Page, name: 'Настройки' | 'Предпросмотр'): Promise<void> {
  if (page.viewportSize()!.width >= 1024) return;
  await page.getByRole('radiogroup', { name: 'Режим экрана' }).getByRole('radio', { name }).click();
  await page.waitForTimeout(150);
}

async function previewFrame(page: Page): Promise<Frame> {
  const handle = await page.locator(PREVIEW_FRAME).elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error('iframe «Предпросмотр витрины» не найден');
  return frame;
}

/** Страница в кадре нарисована: название магазина в h1, шрифты и картинки загружены. */
async function settleFrame(frame: Frame): Promise<void> {
  await frame.waitForSelector('h1[data-testid="shop-title"]', { state: 'attached', timeout: 15_000 });
  await frame.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].map((img) =>
        img.complete
          ? null
          : new Promise((r) => {
              img.onload = img.onerror = () => r(null);
              setTimeout(() => r(null), 4000);
            }),
      ),
    );
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
  });
}

interface FrameFacts {
  innerWidth: number;
  scrollWidth: number;
  catalog: string;
  columns: number;
  font: string | null;
  header: string | null;
  categories: Record<string, number>;
  cards: number;
  info: number;
  mode: string | null;
}

/** Что видит страница внутри кадра. Колонки: у сетки — число дорожек `grid-template-columns`, у списка (`flex-col`) — 1. */
async function readFrame(frame: Frame): Promise<FrameFacts> {
  return frame.evaluate(() => {
    const grid = document.querySelector('[data-testid="product-grid"]');
    const style = grid ? getComputedStyle(grid) : null;
    const ids = ['category-tile', 'category-chip', 'category-icon'];
    const categories: Record<string, number> = {};
    for (const id of ids) categories[id] = document.querySelectorAll(`[data-testid="${id}"]`).length;
    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      catalog: grid?.getAttribute('data-catalog') ?? 'grid',
      columns: !style ? 0 : style.display === 'grid' ? style.gridTemplateColumns.split(' ').filter(Boolean).length : style.flexDirection === 'column' ? 1 : 0,
      font: document.querySelector('h1[data-testid="shop-title"]')?.getAttribute('data-title-font') ?? null,
      header: document.querySelector('[data-testid="shop-header"]')?.getAttribute('data-header') ?? null,
      categories,
      cards: document.querySelectorAll('[data-testid="product-card"]').length,
      info: document.querySelectorAll('#info-title').length,
      mode: document.querySelector('[data-theme-mode]')?.getAttribute('data-theme-mode') ?? null,
    };
  });
}

/** Корень страницы админки: ни переменных темы витрины, ни `color-scheme` (их пишет `ThemeScope` — и только в документ кадра). */
async function readAdminRoot(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const cs = getComputedStyle(root);
    return {
      inline: root.getAttribute('style') ?? '',
      colorScheme: root.style.colorScheme,
      background: cs.getPropertyValue('--background').trim(),
      primary: cs.getPropertyValue('--primary').trim(),
      radius: cs.getPropertyValue('--radius').trim(),
    };
  });
}

/**
 * Живой предпросмотр «Оформления» — числами, не взглядом; падает при нарушении, значения печатает.
 * Кадр: найден, `ready` получен (заставка со статусом ушла), внутри `innerWidth` = ширина окна по правилам задачи (390 от 1024 и на планшете,
 * на телефоне — доступная ширина ≥ 320), `scrollWidth ≤ innerWidth`; витрина показывает сохранённые варианты (шапка, шрифт, категории, каталог).
 * Запросы кадра (с чистой перезагрузки): ни одного к /rest/v1, /auth/v1, /functions/v1, к /storage/v1 — только логотип и обложка, внешних нет.
 * Живое изменение: плитка «Крупные карточки» → в кадре `data-catalog="large"` за ≤ 1,5 с и одна колонка (медиазапросы витрины считаются от
 * кадра, а не от окна браузера); «Отменить» возвращает прежний каталог. Светлая тема → кадр светлый, корень админки не изменился.
 * Ниже 1024 px страница в конце остаётся на вкладке «Предпросмотр».
 */
export async function checkLivePreview(page: Page, expected: PreviewExpect, options: { themeSwitch: boolean }): Promise<void> {
  const width = page.viewportSize()!.width;
  const problems: string[] = [];
  const before = await readAdminRoot(page);

  // Кадр ответил `ready`: заставка со статусом (role=status внутри aside) ушла.
  await page
    .locator('aside:has(iframe) [role="status"]')
    .waitFor({ state: 'detached', timeout: 15_000 })
    .catch(() => {
      throw new Error('предпросмотр не ответил «ready» (заставка «Загрузка предпросмотра…» осталась)');
    });
  if ((await page.getByText('Предпросмотр не загрузился').count()) > 0) throw new Error('показана строка «Предпросмотр не загрузился»');

  // Чистая перезагрузка кадра под слушателем: так видны ВСЕ его запросы (буфер resource timing страницу Vite не вмещает).
  const urls: string[] = [];
  const frame = await previewFrame(page);
  const listener = (request: Request) => {
    if (request.frame() === frame) urls.push(request.url());
  };
  page.on('request', listener);
  await frame.evaluate(() => location.reload());
  await page.waitForTimeout(300);
  await settleFrame(await previewFrame(page));
  page.off('request', listener);
  const live = await previewFrame(page);

  await showScreenTab(page, 'Предпросмотр');
  await settleFrame(live);
  const first = await readFrame(live);

  // Размер окна: по правилам задачи — от 1024 и на планшете 390, на телефоне доступная ширина (не меньше 320).
  const box = await page.getByTestId('live-preview-box').evaluate((el) => el.clientWidth);
  const frameBox = await page.locator(PREVIEW_FRAME).evaluate((el) => {
    const outer = document.querySelector('[data-testid="live-preview-frame"]') as HTMLElement;
    const r = outer.getBoundingClientRect();
    return { client: el.clientWidth, height: el.clientHeight, left: Math.round(r.left), right: Math.round(r.right), scale: outer.dataset.scale ?? '' };
  });
  const wanted = width >= 1024 ? 390 : Math.min(390, Math.max(320, box - 8));
  if (first.innerWidth !== wanted) problems.push(`окно кадра ${first.innerWidth} px, а должно быть ${wanted} (колонка ${box})`);
  if (first.innerWidth !== frameBox.client) problems.push(`innerWidth кадра ${first.innerWidth} ≠ ширине iframe ${frameBox.client}`);
  if (frameBox.height !== 780) problems.push(`высота окна кадра ${frameBox.height}, а должна быть 780`);
  if (frameBox.left < 0 || frameBox.right > width) problems.push(`рамка выходит за экран: ${frameBox.left}…${frameBox.right} при ${width}`);
  if (first.scrollWidth > first.innerWidth) problems.push(`внутри кадра горизонтальная прокрутка: ${first.scrollWidth} > ${first.innerWidth}`);

  const checkShown = (facts: FrameFacts, label: string, want: { catalog: string; mode: string }) => {
    if (facts.catalog !== want.catalog) problems.push(`${label}: каталог «${facts.catalog}», а должен быть «${want.catalog}»`);
    if (facts.mode !== want.mode) problems.push(`${label}: тема кадра «${facts.mode}», а должна быть «${want.mode}»`);
  };
  checkShown(first, 'кадр', { catalog: expected.catalog, mode: expected.mode });
  if (first.font !== expected.font) problems.push(`шрифт названия в кадре «${first.font}», а должен быть «${expected.font}»`);
  if (first.header !== expected.header) problems.push(`шапка в кадре «${first.header}», а должна быть «${expected.header}»`);
  const shownCategories = first.categories[expected.categories.testId];
  if (shownCategories !== expected.categories.count) problems.push(`категорий «${expected.categories.testId}» в кадре ${shownCategories}, а должно быть ${expected.categories.count}`);
  const allCategories = Object.values(first.categories).reduce((sum, n) => sum + n, 0);
  if (expected.categories.count === 0 && allCategories !== 0) problems.push(`категории выключены, а в кадре их ${allCategories} (${JSON.stringify(first.categories)})`);
  if (first.info !== expected.info) problems.push(`блок «О магазине» в кадре: ${first.info}, а должно быть ${expected.info}`);
  if (first.cards !== 6) problems.push(`карточек товаров в кадре ${first.cards}, а должно быть 6`);

  // Запросы кадра.
  const origin = new URL(page.url()).origin;
  const supabase = new URL(FAKE_SUPABASE_URL).origin;
  const api = urls.filter((u) => /\/(rest|auth|functions)\/v1\//.test(new URL(u).pathname));
  const storage = urls.filter((u) => new URL(u).pathname.startsWith('/storage/v1/'));
  const storageBad = storage.filter((u) => !PREVIEW_STORAGE_FILES.some((f) => decodeURIComponent(new URL(u).pathname).endsWith(`/${f}`)));
  const foreign = urls.filter((u) => !u.startsWith('data:') && !u.startsWith('blob:') && ![origin, supabase].includes(new URL(u).origin));
  if (api.length > 0) problems.push(`кадр ходил в API: ${api.map((u) => new URL(u).pathname).join(', ')}`);
  if (storageBad.length > 0) problems.push(`кадр запросил из Storage не только логотип и обложку: ${storageBad.map((u) => new URL(u).pathname).join(', ')}`);
  if (foreign.length > 0) problems.push(`кадр обратился к чужому адресу: ${foreign.join(', ')}`);

  // Живое изменение: «Крупные карточки» — настоящий выбор плитки на странице «Оформление».
  await showScreenTab(page, 'Настройки');
  await page.getByRole('radiogroup', { name: 'Товары в каталоге' }).getByRole('radio', { name: /^Крупные карточки/ }).click();
  const started = Date.now();
  await live.waitForSelector('[data-testid="product-grid"][data-catalog="large"]', { state: 'attached', timeout: 1500 }).catch(() => {
    problems.push('в кадре не появился каталог «large» за 1,5 с после выбора плитки');
  });
  await live.waitForSelector('[data-testid="product-grid"][data-catalog="list"]', { state: 'detached', timeout: 1500 }).catch(() => {
    problems.push('в кадре остался каталог «list» после выбора «Крупных карточек»');
  });
  const elapsed = Date.now() - started;
  if (elapsed > 1500) problems.push(`смена плитки дошла до кадра за ${elapsed} мс (> 1500)`);
  await showScreenTab(page, 'Предпросмотр');
  await page.waitForTimeout(200);
  const large = await readFrame(live);
  checkShown(large, 'после выбора «Крупных карточек»', { catalog: 'large', mode: expected.mode });
  if (large.columns !== 1) problems.push(`«Крупные карточки» в окне ${large.innerWidth} px заняли ${large.columns} колонок (должна быть одна: sm: включается от 640 по ширине КАДРА)`);
  if (large.scrollWidth > large.innerWidth) problems.push(`«large»: горизонтальная прокрутка в кадре ${large.scrollWidth} > ${large.innerWidth}`);

  await showScreenTab(page, 'Настройки');
  await page.getByRole('button', { name: 'Отменить изменения' }).click();
  const restored = expected.catalog === 'grid' ? ':not([data-catalog])' : `[data-catalog="${expected.catalog}"]`;
  await live.waitForSelector(`[data-testid="product-grid"]${restored}`, { state: 'attached', timeout: 1500 }).catch(() => {
    problems.push(`после «Отменить» в кадре не вернулся каталог «${expected.catalog}» за 1,5 с`);
  });
  await showScreenTab(page, 'Предпросмотр');
  await page.waitForTimeout(200);
  checkShown(await readFrame(live), 'после «Отменить»', { catalog: expected.catalog, mode: expected.mode });

  // Тема: «Светлая» — кадр светлый, а админка не перекрашена (корень страницы тот же).
  let themeNote = 'тема не переключалась';
  if (options.themeSwitch) {
    await showScreenTab(page, 'Настройки');
    await page.getByRole('radiogroup', { name: 'Режим темы' }).getByRole('radio', { name: 'Светлая' }).click();
    await live.waitForSelector('[data-theme-mode="light"]', { state: 'attached', timeout: 1500 }).catch(() => {
      problems.push('после выбора «Светлая» кадр не стал светлым за 1,5 с');
    });
    const during = await readAdminRoot(page);
    if (JSON.stringify(during) !== JSON.stringify(before)) problems.push(`корень админки изменился при смене темы магазина: ${JSON.stringify(before)} → ${JSON.stringify(during)}`);
    await page.getByRole('button', { name: 'Отменить изменения' }).click();
    await live.waitForSelector(`[data-theme-mode="${expected.mode}"]`, { state: 'attached', timeout: 1500 }).catch(() => {
      problems.push('после «Отменить» кадр не вернул тему магазина за 1,5 с');
    });
    themeNote = 'светлая тема дошла до кадра, корень админки не менялся';
  }
  await showScreenTab(page, 'Предпросмотр');
  await settleFrame(live);
  await page.waitForTimeout(200);

  const after = await readAdminRoot(page);
  if (JSON.stringify(after) !== JSON.stringify(before)) problems.push(`корень админки изменился: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
  if (/--background|--primary|--radius|color-scheme/.test(after.inline) || after.colorScheme !== '') problems.push(`в корень админки записаны переменные темы: «${after.inline}»`);

  const storageNames = [...new Set(storage.map((u) => decodeURIComponent(new URL(u).pathname).split('/').slice(-2).join('/')))].join(', ') || '—';
  console.log(
    `  кадр: окно ${first.innerWidth}×${frameBox.height} (колонка ${box}, масштаб ${frameBox.scale}), scrollWidth ${first.scrollWidth}; шапка ${first.header}, шрифт ${first.font}, каталог ${first.catalog} (${first.columns} кол.), ${first.cards} карточек, категории ${JSON.stringify(first.categories)}, блок «О магазине» ${first.info}; ` +
      `«large» ${large.columns} кол. за ${elapsed} мс; запросов кадра ${urls.length}, к API ${api.length}, к Storage ${storage.length} (${storageNames}); ${themeNote}`,
  );
  if (problems.length > 0) throw new Error(problems.join('; '));
}
