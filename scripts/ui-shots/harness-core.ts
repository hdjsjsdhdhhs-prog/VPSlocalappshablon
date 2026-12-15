// Общие части харнесса скриншотов: свой Vite, браузер, контекст страницы с подменой сети, ожидание готовности и снимок.
// Вынесено из run.ts без изменения поведения (его пользуются `pnpm ui:shots` и `pnpm ui:audit`); текст функций прежний,
// добавлены только `export` и необязательная высота окна у `openContext`.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { CliError, log } from '../lib/cli.ts';
import { heightForWidth, type ThemeMode } from './args.ts';
import { FAKE_ANON_KEY, FAKE_SUPABASE_URL, SHOP_ID, type Fixtures } from './fixtures.ts';
import { decide, withCors, type RequestLike } from './mock.ts';
import type { ScreenDef } from './screens.ts';
import { makeTestSession, STORAGE_KEY } from './session.ts';
import { categoryImageName, fontFileName, woff2Problem } from './summary.ts';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const VITE_PORT = 5193;
export const VITE_ORIGIN = `http://127.0.0.1:${VITE_PORT}`;
export const MAX_BYTES = 400 * 1024;
export const CART_KEY = `tma-cart:v1:${SHOP_ID}`;

// ---- Vite ------------------------------------------------------------------------------------

function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

export interface ViteHandle {
  child: ChildProcess;
  tail: string[];
}

export async function startVite(): Promise<ViteHandle> {
  if (await portInUse(VITE_PORT)) {
    throw new CliError(`Порт ${VITE_PORT} занят: харнесс не использует чужой сервер. Остановите процесс на этом порту и повторите.`);
  }
  const bin = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [bin, '--host', '127.0.0.1', '--port', String(VITE_PORT), '--strictPort'], {
    cwd: ROOT,
    // Переменные процесса важнее .env-файлов: приложение видит только инертный адрес.
    env: { ...process.env, VITE_SUPABASE_URL: FAKE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: FAKE_ANON_KEY, BROWSER: 'none' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const tail: string[] = [];
  const keep = (chunk: Buffer) => {
    for (const line of chunk.toString('utf8').split(/\r?\n/)) if (line.trim()) tail.push(line);
    while (tail.length > 20) tail.shift();
  };
  child.stdout?.on('data', keep);
  child.stderr?.on('data', keep);

  const started = Date.now();
  for (;;) {
    if (child.exitCode !== null) throw new CliError(`Vite завершился (код ${child.exitCode}). Последние строки:\n${tail.join('\n')}`);
    try {
      const res = await fetch(`${VITE_ORIGIN}/`);
      if (res.ok) return { child, tail };
    } catch {
      /* ещё не слушает */
    }
    if (Date.now() - started > 90_000) {
      await stopVite({ child, tail });
      throw new CliError(`Vite не ответил за 90 с. Последние строки:\n${tail.join('\n')}`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

export async function stopVite({ child }: ViteHandle): Promise<void> {
  if (child.pid === undefined || child.exitCode !== null) return;
  const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
  await Promise.race([exited, new Promise((r) => setTimeout(r, 5000))]);
}

// ---- браузер ---------------------------------------------------------------------------------

export async function launchBrowser(): Promise<{ browser: Browser; via: string }> {
  try {
    return { browser: await chromium.launch({ headless: true }), via: 'Playwright Chromium (pnpm exec playwright install chromium)' };
  } catch (err) {
    log.warn(`Chromium Playwright не запустился (${err instanceof Error ? err.message.split('\n')[0] : String(err)}); пробую системный браузер`);
  }
  for (const channel of ['msedge', 'chrome'] as const) {
    try {
      return { browser: await chromium.launch({ headless: true, channel }), via: `системный ${channel}` };
    } catch {
      /* следующий */
    }
  }
  throw new CliError('Не удалось запустить браузер. Установите: pnpm exec playwright install chromium (бесплатно, без аккаунта).');
}

// ---- один снимок -----------------------------------------------------------------------------

export interface Recorder {
  console: string[];
  page: string[];
  unmocked: string[];
  external: string[];
  /** Имена файлов шрифтов, которые страница запросила (woff2/woff/otf/ttf). */
  fonts: string[];
  /** Имена файлов фото категорий, которые страница запросила из публичного Storage. */
  categoryImages: string[];
  /** Задержанные ответы (`hold`): отпускаются перед закрытием контекста. */
  holds: Array<() => void>;
}

export const newRecorder = (): Recorder => ({ console: [], page: [], unmocked: [], external: [], fonts: [], categoryImages: [], holds: [] });

export async function openContext(browser: Browser, screen: ScreenDef, width: number, theme: ThemeMode, fx: Fixtures, rec: Recorder, height: number = heightForWidth(width)): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    reducedMotion: 'reduce',
    colorScheme: theme,
    hasTouch: width <= 768,
  });
  // Часы замораживаются, таймеры остаются настоящими: даты на экране и окна «за 48 часов» не зависят от дня съёмки.
  if (screen.fixedTime) await context.clock.setFixedTime(new Date(screen.fixedTime));
  await context.route('**/*', async (route) => {
    const request = route.request();
    const req: RequestLike = { method: request.method(), url: request.url(), headers: request.headers(), postData: request.postData() };
    const verdict = decide(req, fx, VITE_ORIGIN);
    switch (verdict.kind) {
      case 'passthrough':
        return route.continue();
      case 'fulfill': {
        const { hold, ...response } = withCors(verdict.response, req.headers);
        // Запрос держится до конца снимка (его отпускает shootJob перед закрытием контекста).
        if (hold) await new Promise<void>((resolve) => rec.holds.push(resolve));
        return route.fulfill(response).catch(() => undefined);
      }
      case 'unmocked':
        rec.unmocked.push(verdict.message);
        log.err(verdict.message);
        return route.fulfill({ ...withCors(verdict.response, req.headers) });
      case 'external':
        rec.external.push(verdict.message);
        log.err(verdict.message);
        return route.abort('blockedbyclient');
    }
  });

  const storage: Array<[string, string]> = [];
  if (screen.auth) storage.push([STORAGE_KEY, JSON.stringify(makeTestSession(Date.now(), screen.aal, screen.mock?.auth?.factors))]);
  if (screen.cart) storage.push([CART_KEY, JSON.stringify(fx.cartLines)]);
  for (const [key, value] of Object.entries(screen.storage ?? {})) storage.push([key, value]);
  await context.addInitScript((entries: Array<[string, string]>) => {
    try {
      for (const [k, v] of entries) window.localStorage.setItem(k, v);
    } catch {
      /* about:blank без Storage */
    }
  }, storage);
  if (screen.stretchTimeoutsMs?.length) {
    // Состояние, которое гаснет само («Сохранено» через 3 с), должно дожить до снимка: такие таймеры растягиваются до часа.
    await context.addInitScript((delays: number[]) => {
      const original = window.setTimeout.bind(window);
      window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) =>
        original(handler, delays.includes(timeout ?? -1) ? 3_600_000 : timeout, ...args)) as typeof window.setTimeout;
    }, screen.stretchTimeoutsMs);
  }
  return context;
}

export interface SettleOptions {
  /** Прокрутить страницу сверху вниз (lazy-картинки) и вернуться наверх; выключено у экранов с готовой прокруткой. */
  scroll: boolean;
  /** Ждать тишины в сети; выключено, пока какой-то ответ намеренно задержан. */
  idle: boolean;
}

export async function settle(page: Page, { scroll, idle }: SettleOptions): Promise<void> {
  // Шрифты; прокрутка сверху вниз, чтобы подгрузились lazy-картинки; ждём их и возвращаемся наверх.
  await page.evaluate(async (doScroll: boolean) => {
    await document.fonts.ready;
    if (!doScroll) return;
    const step = Math.max(200, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    await Promise.all(
      [...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = () => r(null); setTimeout(() => r(null), 4000); }))),
    );
    window.scrollTo(0, 0);
  }, scroll);
  if (idle) await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(150);
}

/** Слушатели страницы: ошибки консоли и страницы, запросы шрифтов и фото категорий. Текст перенесён из `shootJob` (run.ts) без изменений. */
export function attachRecorders(page: Page, screen: ScreenDef, rec: Recorder): void {
  page.on('console', (m) => {
    // Ожидаемые ошибки сценария (500 подменённого сервера в «error») в счёт не идут.
    if (m.type() === 'error' && !screen.expectedConsoleErrors?.test(m.text())) rec.console.push(m.text());
  });
  page.on('pageerror', (e) => rec.page.push(e.message));
  // Файлы шрифтов, которые страница действительно запросила (в DEV-сборке Vite это `/src/assets/fonts/<имя>.woff2`).
  page.on('request', (r) => {
    const name = fontFileName(r.url());
    if (name) rec.fonts.push(name);
    const image = categoryImageName(r.url());
    if (image) rec.categoryImages.push(image);
  });
}

export interface PrepareOptions {
  /**
   * Аудит: провал `prepare` экрана (его встроенные проверки геометрии) и проверок шрифтов/фото категорий — не отказ снимать,
   * а замечание в `notes`; страница остаётся в том состоянии, в котором её застала ошибка. Без флага (ui:shots) — исключение, как раньше.
   */
  tolerant?: boolean;
}

/** Открыть экран и довести до состояния снимка: переход, ожидаемый элемент, «Загрузка…», `prepare`, курсор, ожидание. Возвращает замечания подготовки. */
export async function preparePage(page: Page, screen: ScreenDef, url: string, rec: Recorder, { tolerant = false }: PrepareOptions = {}): Promise<string[]> {
  const notes: string[] = [];
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
  if (screen.ready) {
    await page.waitForSelector(screen.ready, { timeout: 15_000 }).catch(() => notes.push(`не появился ожидаемый элемент ${screen.ready}`));
  }
  await page
    .waitForFunction(() => !/Загрузка…/.test(document.body.innerText), null, { timeout: 10_000 })
    .catch(() => notes.push('на странице осталась надпись «Загрузка…»'));
  try {
    await screen.prepare?.(page);
  } catch (err) {
    if (!tolerant) throw err;
    notes.push(`подготовка или встроенная проверка экрана не прошла: ${(err instanceof Error ? err.message : String(err)).split('\n')[0]!.slice(0, 300)}`);
  }
  // Мигающий курсор ввода в поле с фокусом попадал в снимок то видимым, то нет: одинаковые страницы давали разные хеши.
  await page.addStyleTag({ content: '*, *::before, *::after { caret-color: transparent !important; }' });
  await settle(page, { scroll: !screen.keepScroll, idle: screen.mock?.shopPatch !== 'hold' });
  // Шрифты, которые страница реально запросила: woff2 чужого шрифта (или любой woff2 у шрифта по умолчанию) — ошибка экрана.
  const fontProblem = screen.expectWoff2 ? woff2Problem(rec.fonts, screen.expectWoff2) : null;
  if (fontProblem) {
    if (!tolerant) throw new Error(fontProblem);
    notes.push(fontProblem);
  }
  if (screen.expectNoCategoryImages && rec.categoryImages.length > 0) {
    const problem = `страница запросила фото категорий, которых в этом виде быть не должно: ${[...new Set(rec.categoryImages)].join(', ')}`;
    if (!tolerant) throw new Error(problem);
    notes.push(problem);
  }
  return notes;
}

export interface Captured {
  buffer: Buffer;
  ext: 'png' | 'jpg';
  oversize: boolean;
  quality: number | null;
}

/** `clip` (необязательно, только аудит): область полной страницы; без него поведение прежнее. */
export async function capture(page: Page, fullPage: boolean, clip?: { x: number; y: number; width: number; height: number }): Promise<Captured> {
  const png = await page.screenshot({ fullPage, type: 'png', animations: 'disabled', ...(clip ? { clip } : {}) });
  if (png.length <= MAX_BYTES) return { buffer: png, ext: 'png', oversize: false, quality: null };
  let last: Captured | null = null;
  for (const quality of [80, 65, 50]) {
    const jpg = await page.screenshot({ fullPage, type: 'jpeg', quality, animations: 'disabled', ...(clip ? { clip } : {}) });
    last = { buffer: jpg, ext: 'jpg', oversize: jpg.length > MAX_BYTES, quality };
    if (!last.oversize) break;
  }
  return last!;
}
