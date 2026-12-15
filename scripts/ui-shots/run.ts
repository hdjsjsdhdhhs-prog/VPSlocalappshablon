// pnpm ui:shots --task NNNN --screens a,b,c [--widths 360,390,768,1280] [--theme dark|light|both] [--viewport] [--list]
//
// Поднимает СВОЙ Vite (порт 5193) с инертным адресом Supabase, перехватывает все запросы страницы (`context.route`),
// отвечает тестовыми данными из fixtures.ts и снимает экраны из screens.ts. Боевая база, VPS, Docker и `.env.local`
// не используются: переменные окружения процесса важнее `.env*`, а адрес 127.0.0.1:54399 никто не слушает.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { log, run } from '../lib/cli.ts';
import { buildFileName, heightForWidth, parseCliArgs, themesFor, type CliOptions, type ThemeMode } from './args.ts';
import { createFixtures, FAKE_SUPABASE_URL } from './fixtures.ts';
import { attachRecorders, capture, launchBrowser, newRecorder, openContext, preparePage, ROOT, startVite, stopVite, VITE_ORIGIN } from './harness-core.ts';
import { SCREEN_NAMES, SCREENS, findScreens, type ScreenDef } from './screens.ts';
import { isOk, MAX_TARGET_SAMPLES, mergeEntries, shellNotes, summarize, unique, type ShellMetrics, type SmallTarget, type SummaryEntry } from './summary.ts';

async function measure(page: Page, checkTargets: boolean) {
  return page.evaluate((check: boolean) => {
    const small: Array<{ selector: string; width: number; height: number }> = [];
    let total = 0;
    if (check) {
      for (const el of document.querySelectorAll<HTMLElement>('a, button, [role=button], input, select, textarea')) {
        if (el instanceof HTMLInputElement && el.type === 'hidden') continue;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1) continue; // sr-only и скрытые «пузырьки» Radix
        // Переключатель/флажок внутри `label` высотой ≥ 44: целью служит вся подпись (клик по тексту переключает), а не трек 32×18.
        if (el.matches('[role=switch], [role=checkbox], input[type=checkbox]')) {
          const label = el.closest('label');
          if (label && label.getBoundingClientRect().height >= 44) continue;
        }
        if (r.width < 44 || r.height < 44) {
          total += 1;
          if (small.length < 40) {
            const label = el.getAttribute('aria-label') ?? el.textContent?.trim().replace(/\s+/g, ' ').slice(0, 30) ?? '';
            small.push({ selector: `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${label ? ` «${label}»` : ''}`, width: Math.round(r.width), height: Math.round(r.height) });
          }
        }
      }
    }
    return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, small, total };
  }, checkTargets);
}

/**
 * Оболочка админки магазина — числами, не взглядом: сколько `nav «Разделы магазина»` в дереве, зазор между концом страницы
 * и нижней панелью (прокрутка до конца и обратно), цели оболочки меньше 44×44 на ширинах < 1024.
 * Нижняя панель при открытом листе «Ещё» не проверяется: лист закрывает страницу намеренно.
 */
async function measureShell(page: Page, width: number): Promise<ShellMetrics> {
  return page.evaluate((w: number) => {
    const navCount = document.querySelectorAll('nav[aria-label="Разделы магазина"]').length;
    const bottom = document.querySelector('[data-testid="admin-bottom-nav"]');
    const main = document.getElementById('admin-main');
    let bottomNavGap: number | null = null;
    if (w < 1024 && bottom && main && !document.querySelector('[role="dialog"]')) {
      const y = window.scrollY;
      window.scrollTo(0, document.documentElement.scrollHeight);
      bottomNavGap = Math.round(bottom.getBoundingClientRect().top - main.getBoundingClientRect().bottom);
      window.scrollTo(0, y);
    }
    let smallTargets = 0;
    if (w < 1024) {
      const parts = ['[data-testid="admin-bottom-nav"]', '[data-testid="admin-header"]', '[data-testid="more-sheet"]'];
      for (const el of document.querySelectorAll<HTMLElement>(parts.flatMap((p) => [`${p} a`, `${p} button`]).join(', '))) {
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.height > 1 && (r.width < 44 || r.height < 44)) smallTargets += 1;
      }
    }
    // Подписи нижней панели видны целиком: ни одна не обрезана (`truncate` остаётся запасом, а не рабочим режимом).
    let truncatedLabels = 0;
    if (bottom) {
      for (const label of bottom.querySelectorAll<HTMLElement>('li a > span:last-child, li button > span:last-child')) {
        if (label.scrollWidth > label.clientWidth) truncatedLabels += 1;
      }
    }
    // Плитки хаба не ниже своего min-h: 168 у «Заказов» и «Товаров», 132 у остальных.
    const tiles = [...document.querySelectorAll<HTMLElement>('[data-testid^="hub-tile-"]')];
    const hubTilesTooShort = tiles.length === 0 ? null : tiles.filter((t) => t.getBoundingClientRect().height < (t.dataset.dominant === 'true' ? 168 : 132) - 0.5).length;
    return { navCount, bottomNavGap, smallTargets, truncatedLabels: bottom && !document.querySelector('[role="dialog"]') ? truncatedLabels : undefined, hubTilesTooShort };
  }, width);
}

interface Job {
  screen: ScreenDef;
  width: number;
  theme: ThemeMode;
  outDir: string;
}

async function shootJob(browser: Browser, job: Job, opts: CliOptions): Promise<SummaryEntry[]> {
  const { screen, width, theme, outDir } = job;
  const rec = newRecorder();
  const fx = createFixtures(theme, screen.mock);
  const context = await openContext(browser, screen, width, theme, fx, rec);
  const page = await context.newPage();
  attachRecorders(page, screen, rec);

  const url = `${VITE_ORIGIN}${screen.path}`;
  try {
    const notes = await preparePage(page, screen, url, rec);

    const metrics = await measure(page, width <= 768);
    const expectShell = screen.area === 'admin' && screen.path.startsWith('/admin/shops/');
    const shell = expectShell ? await measureShell(page, width) : null;
    const shellFindings = shell ? shellNotes(shell, width) : [];
    const modes: Array<{ viewportOnly: boolean }> = screen.vpOnly ? [{ viewportOnly: true }] : [{ viewportOnly: false }];
    if (!screen.vpOnly && (screen.alsoViewport || opts.viewport)) modes.push({ viewportOnly: true });

    const entries: SummaryEntry[] = [];
    for (const { viewportOnly } of modes) {
      const shot = await capture(page, !viewportOnly);
      const themeLabel = screen.themed ? theme : null;
      const file = buildFileName({ screen: screen.name, width, theme: themeLabel, viewport: viewportOnly, ext: shot.ext });
      const staleExt = shot.ext === 'png' ? 'jpg' : 'png';
      await rm(join(outDir, buildFileName({ screen: screen.name, width, theme: themeLabel, viewport: viewportOnly, ext: staleExt })), { force: true });
      await writeFile(join(outDir, file), shot.buffer);
      const shotNotes = [...notes, ...shellFindings];
      if (shot.ext === 'jpg') log.info(`${file}: PNG больше 400 КБ, сохранён как JPEG (качество ${shot.quality})`);
      if (shot.oversize) shotNotes.push(`файл больше 400 КБ даже как JPEG (${Math.round(shot.buffer.length / 1024)} КБ)`);
      const base: Omit<SummaryEntry, 'ok'> = {
        file,
        screen: screen.name,
        width,
        height: heightForWidth(width),
        theme: themeLabel,
        viewportOnly,
        url,
        format: shot.ext,
        bytes: shot.buffer.length,
        scrollWidth: metrics.scrollWidth,
        innerWidth: metrics.innerWidth,
        horizontalScroll: metrics.scrollWidth > metrics.innerWidth,
        consoleErrors: rec.console.length,
        consoleErrorSamples: unique(rec.console),
        pageErrors: rec.page.length,
        pageErrorSamples: unique(rec.page),
        unmockedRequests: rec.unmocked.length,
        unmockedSamples: unique(rec.unmocked),
        externalRequests: rec.external.length,
        externalSamples: unique(rec.external),
        smallTargets: metrics.total,
        smallTargetSamples: metrics.small.slice(0, MAX_TARGET_SAMPLES) as SmallTarget[],
        shellNavCount: shell ? shell.navCount : null,
        bottomNavGapPx: shell ? shell.bottomNavGap : null,
        shellSmallTargets: shell && width < 1024 ? shell.smallTargets : null,
        bottomNavTruncatedLabels: shell && width < 1024 ? (shell.truncatedLabels ?? null) : null,
        hubTilesTooShort: shell ? (shell.hubTilesTooShort ?? null) : null,
        fontRequests: [...new Set(rec.fonts)],
        categoryImageRequests: [...new Set(rec.categoryImages)],
        notes: shotNotes,
      };
      entries.push({ ...base, ok: isOk(base) });
    }
    return entries;
  } finally {
    // Задержанные ответы отпускаем до закрытия: обработчик маршрута не должен висеть на закрытой странице.
    rec.holds.splice(0).forEach((release) => release());
    await context.close();
  }
}

// ---- сводка и main ---------------------------------------------------------------------------

function printEntry(e: SummaryEntry): void {
  const mark = e.ok ? '✔' : '⚠';
  const flags = [
    e.horizontalScroll ? `горизонтальная прокрутка ${e.scrollWidth}>${e.innerWidth}` : null,
    e.consoleErrors ? `console.error: ${e.consoleErrors}` : null,
    e.pageErrors ? `ошибки страницы: ${e.pageErrors}` : null,
    e.unmockedRequests ? `неподменённых: ${e.unmockedRequests}` : null,
    e.externalRequests ? `внешних: ${e.externalRequests}` : null,
    ...e.notes,
  ].filter(Boolean);
  console.log(
    `${mark} ${e.file}  ${Math.round(e.bytes / 1024)} КБ  scrollWidth=${e.scrollWidth}/${e.innerWidth}  мелких целей=${e.smallTargets}${flags.length ? `  ← ${flags.join('; ')}` : ''}`,
  );
}

async function readExisting(path: string): Promise<SummaryEntry[]> {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8')) as { snapshots?: SummaryEntry[] };
    return Array.isArray(parsed.snapshots) ? parsed.snapshots : [];
  } catch {
    return [];
  }
}

function printList(): void {
  console.log('Экраны (имя — что снимается; [тема] — витрина, снимается в dark/light; [+vp] — ещё и видимая область):');
  for (const s of SCREENS) {
    console.log(`  ${s.name.padEnd(22)} ${s.path}  — ${s.title}${s.themed ? ' [тема]' : ''}${s.alsoViewport ? ' [+vp]' : ''}`);
  }
  console.log('\nШирины по умолчанию × высота окна: 360×740, 390×844, 768×1024, 1280×800');
  console.log(`Vite: ${VITE_ORIGIN} (свой, поддельный Supabase ${FAKE_SUPABASE_URL}). Файлы: agent-bridge/reports/shots/<NNNN>/`);
}

run(async () => {
  const opts = parseCliArgs(process.argv.slice(2), SCREEN_NAMES);
  if (opts.list) {
    printList();
    return 0;
  }
  const screens = findScreens(opts.screens);
  const outDir = join(ROOT, 'agent-bridge', 'reports', 'shots', opts.task);
  await mkdir(outDir, { recursive: true });

  log.step(`Vite на ${VITE_ORIGIN} (Supabase → ${FAKE_SUPABASE_URL}, подменён)`);
  const vite = await startVite();
  let browser: Browser | null = null;
  const cleanup = async () => {
    await browser?.close().catch(() => undefined);
    await stopVite(vite);
  };
  const onSignal = () => {
    void cleanup().finally(() => process.exit(130));
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  try {
    const launched = await launchBrowser();
    browser = launched.browser;
    const version = browser.version();
    log.info(`Браузер: Chromium ${version} — ${launched.via}`);

    // Прогрев: первый заход в dev-сервер оптимизирует зависимости и перезагружает страницу.
    log.step('Прогрев Vite');
    for (const warm of [SCREENS.find((s) => s.name === 'admin-dashboard')!, SCREENS.find((s) => s.name === 'storefront-home')!]) {
      const rec = newRecorder();
      const ctx = await openContext(browser, warm, 390, 'dark', createFixtures('dark'), rec);
      const page = await ctx.newPage();
      await page.goto(`${VITE_ORIGIN}${warm.path}`, { waitUntil: 'networkidle', timeout: 120_000 }).catch(() => undefined);
      await page.waitForTimeout(1000);
      await ctx.close();
    }

    const fresh: SummaryEntry[] = [];
    const failed: string[] = [];
    for (const screen of screens) {
      log.step(screen.name);
      const themes: ThemeMode[] = screen.themed ? themesFor(opts.theme) : ['dark'];
      const widths = opts.widths.filter((w) => w >= (screen.minWidth ?? 0) && w <= (screen.maxWidth ?? Infinity));
      if (widths.length === 0) log.warn(`${screen.name}: нет подходящих ширин (нужно ${screen.minWidth ?? 0}…${screen.maxWidth ?? '∞'}), пропущен`);
      for (const theme of themes) {
        for (const width of widths) {
          try {
            const entries = await shootJob(browser, { screen, width, theme, outDir }, opts);
            entries.forEach(printEntry);
            fresh.push(...entries);
          } catch (err) {
            const label = `${screen.name} ${width}${screen.themed ? ` ${theme}` : ''}`;
            failed.push(label);
            log.err(`${label}: снять не удалось — ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
          }
        }
      }
    }

    const summaryPath = join(outDir, '_summary.json');
    const snapshots = mergeEntries(await readExisting(summaryPath), fresh);
    const totals = summarize(snapshots);
    await writeFile(
      summaryPath,
      `${JSON.stringify({ task: opts.task, generatedAt: new Date().toISOString(), browser: { name: 'chromium', version, via: launched.via }, vite: { origin: VITE_ORIGIN }, fakeSupabase: FAKE_SUPABASE_URL, totals, failedToShoot: failed, snapshots }, null, 2)}\n`,
    );

    const freshTotals = summarize(fresh);
    log.step('Итог');
    log.info(`снимков в этом запуске: ${freshTotals.snapshots}, без замечаний: ${freshTotals.ok}, с замечаниями: ${freshTotals.withFindings}; не снято: ${failed.length}`);
    log.info(`неподменённых запросов: ${freshTotals.unmockedRequests}; внешних (заблокированы): ${freshTotals.externalRequests}; console.error: ${freshTotals.consoleErrors}`);
    log.info(`сводка: ${summaryPath} (всего записей ${totals.snapshots})`);
    return failed.length > 0 || freshTotals.unmockedRequests > 0 || freshTotals.externalRequests > 0 ? 1 : 0;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await cleanup();
  }
});
