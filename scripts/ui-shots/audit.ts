// pnpm ui:audit [--group a,b] [--tier 1|2|all] [--screens a,b] [--widths 360,768] [--resume] [--list] [--out <каталог>] [--jobs N]
//
// Итоговый аудит интерфейса (0058): заранее заданный набор экранов (`audit-set.ts`) на шести ширинах, числа (`audit-dom.ts`), снимки уровня 1,
// листы-сборки (`audit-sheet.ts`), `_audit.json` и сводка дефектов `_audit.md` (`audit-report.ts`). Продукт не меняется; боевая база,
// VPS и `.env.local` не используются — как у `pnpm ui:shots` (общий харнесс `harness-core.ts`, свой Vite на 5193, вся сеть подменена).
// Дефекты — результат, а не ошибка: код выхода 1 только при сбое раннера (Vite, браузер) или если не снят ни один кадр.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { Browser } from '@playwright/test';
import { log, run } from '../lib/cli.ts';
import type { ThemeMode } from './args.ts';
import { parseAuditArgs, selectAuditScreens, type AuditOptions } from './audit-args.ts';
import { runChecks } from './audit-checks/run.ts';
import { measureAuditDom } from './audit-dom.ts';
import {
  AUDIT_VERSION,
  auditShotName,
  buildAuditMarkdown,
  findingsOf,
  frameName,
  isResumable,
  mergeRecords,
  needsClip,
  recordKey,
  screenFingerprint,
  setHash,
  sheetCaptions,
  sheetName,
  MAX_FULLPAGE_HEIGHT,
  type AuditRecord,
  type FailedJob,
} from './audit-report.ts';
import {
  auditHeightFor,
  buildAuditSet,
  countScreenThemes,
  numberWidthsFor,
  shotWidthsFor,
  SHOT_WIDTHS,
  type AuditScreen,
} from './audit-set.ts';
import { buildSheet, type SheetFrame } from './audit-sheet.ts';
import { createFixtures, FAKE_SUPABASE_URL } from './fixtures.ts';
import { attachRecorders, capture, launchBrowser, newRecorder, openContext, preparePage, ROOT, startVite, stopVite, VITE_ORIGIN } from './harness-core.ts';
import { SCREENS, type ScreenDef } from './screens.ts';
import { unique } from './summary.ts';

const MAX_SAMPLES = 8;
const JOB_TIMEOUT_MS = 180_000;

interface AuditFile {
  version: string;
  generatedAt: string;
  browser?: { name: string; version: string; via: string };
  records: AuditRecord[];
  failed: FailedJob[];
  sheets: string[];
  timings: Record<string, number>;
}

const screenByName = new Map(SCREENS.map((s) => [s.name, s] as const));
const auditSet = (): AuditScreen[] =>
  buildAuditSet(
    SCREENS.map((s) => s.name),
    (name) => screenByName.get(name)!.area,
  );

async function readAuditFile(path: string): Promise<AuditFile | null> {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8')) as Partial<AuditFile>;
    return { version: parsed.version ?? '', generatedAt: parsed.generatedAt ?? '', browser: parsed.browser, records: parsed.records ?? [], failed: parsed.failed ?? [], sheets: parsed.sheets ?? [], timings: parsed.timings ?? {} };
  } catch {
    return null;
  }
}

/** Данные харнесса, от которых зависят кадры: изменились подмены — пересчитать (`--resume` не пропустит). */
async function harnessDataHash(): Promise<string> {
  const hash = createHash('sha256');
  for (const file of ['fixtures.ts', 'mock.ts', 'postgrest.ts', 'images.ts']) hash.update(await readFile(join(ROOT, 'scripts', 'ui-shots', file)));
  return hash.digest('hex').slice(0, 16);
}

function printList(): void {
  const set = auditSet();
  console.log('Набор итогового аудита (группа — экранов × тем):');
  const groups = [...new Set(set.map((s) => s.group))];
  for (const group of groups) {
    const items = set.filter((s) => s.group === group);
    console.log(`  ${group.padEnd(20)} уровень ${items[0]!.tier}  ${String(items.length).padStart(3)} экранов, ${String(countScreenThemes(items)).padStart(3)} × тем`);
  }
  console.log(`\nУровень 1: ${set.filter((s) => s.tier === 1).length} экранов, ${countScreenThemes(set, 1)} «экран × тема»; уровень 2: ${set.filter((s) => s.tier === 2).length} экранов (только числа).`);
  console.log(`Ширины чисел: уровень 1 — ${numberWidthsFor(1).join('/')}; уровень 2 — ${numberWidthsFor(2).join('/')}. Снимки уровня 1: ${SHOT_WIDTHS.join('/')} (+640 и 1024 у отдельных экранов).`);
  console.log(`Файлы: ${DEFAULT_OUT_HINT}. Vite: ${VITE_ORIGIN} (свой, поддельный Supabase ${FAKE_SUPABASE_URL}).`);
}
const DEFAULT_OUT_HINT = 'agent-bridge/reports/shots/audit/ (_audit.json, _audit.md, shots/, frames/, sheets/)';

interface Job {
  aud: AuditScreen;
  screen: ScreenDef;
  width: number;
  theme: ThemeMode;
  /** Тема в записи: null у админки. */
  recTheme: ThemeMode | null;
  hash: string;
  shot: boolean;
}

/** Один кадр: открыть экран, измерить, снять (уровень 1), вернуть запись. */
async function auditJob(browser: Browser, job: Job, outDir: string): Promise<AuditRecord> {
  const { screen, aud, width, theme, recTheme } = job;
  const height = auditHeightFor(width);
  const rec = newRecorder();
  const fx = createFixtures(theme, screen.mock);
  const context = await openContext(browser, screen, width, theme, fx, rec, height);
  // tsx (esbuild keepNames) оборачивает именованные функции в `__name(...)`; в странице такой функции нет.
  await context.addInitScript('window.__name = window.__name || ((f) => f);');
  try {
    const page = await context.newPage();
    attachRecorders(page, screen, rec);
    const url = `${VITE_ORIGIN}${screen.path}`;
    const notes = await preparePage(page, screen, url, rec, { tolerant: true });
    const dom = await page.evaluate(measureAuditDom, { maxSamples: MAX_SAMPLES });

    const files: string[] = [];
    let frame: string | undefined;
    let clipped = false;
    if (job.shot) {
      const vpOnly = screen.vpOnly === true;
      if ((SHOT_WIDTHS as readonly number[]).includes(width)) {
        const jpg = await page.screenshot({ type: 'jpeg', quality: 80, animations: 'disabled' });
        frame = join('frames', frameName(screen.name, width, recTheme));
        await writeFile(join(outDir, frame), jpg);
      }
      clipped = !vpOnly && needsClip(dom.scrollHeight);
      const clip = clipped ? { x: 0, y: 0, width, height: MAX_FULLPAGE_HEIGHT } : undefined;
      const shot = await capture(page, !vpOnly, clip);
      const file = join('shots', auditShotName({ screen: screen.name, width, theme: recTheme, viewport: vpOnly, clipped, ext: shot.ext }));
      const stale = join('shots', auditShotName({ screen: screen.name, width, theme: recTheme, viewport: vpOnly, clipped, ext: shot.ext === 'png' ? 'jpg' : 'png' }));
      await rm(join(outDir, stale), { force: true });
      await writeFile(join(outDir, file), shot.buffer);
      files.push(file);
      if (shot.oversize) notes.push(`файл больше 400 КБ даже как JPEG (${Math.round(shot.buffer.length / 1024)} КБ)`);
      if (shot.ext === 'jpg') log.info(`${file}: PNG больше 400 КБ, сохранён как JPEG (качество ${shot.quality})`);
    }
    return {
      screen: screen.name,
      group: aud.group,
      tier: aud.tier,
      width,
      height,
      theme: recTheme,
      hash: job.hash,
      url,
      files,
      ...(frame ? { frame } : {}),
      clipped,
      documentHeight: dom.scrollHeight,
      dom,
      consoleErrors: rec.console.length,
      consoleErrorSamples: unique(rec.console),
      pageErrors: rec.page.length,
      pageErrorSamples: unique(rec.page),
      unmockedRequests: rec.unmocked.length,
      unmockedSamples: unique(rec.unmocked),
      externalRequests: rec.external.length,
      externalSamples: unique(rec.external),
      notes,
      measuredAt: new Date().toISOString(),
    };
  } finally {
    // Задержанные ответы отпускаем до закрытия: обработчик маршрута не должен висеть на закрытой странице.
    rec.holds.splice(0).forEach((release) => release());
    await context.close().catch(() => undefined);
  }
}

const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}: больше ${Math.round(ms / 1000)} с`)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });

async function runPool<T>(items: readonly T[], size: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next]!;
      next += 1;
      await worker(item);
    }
  });
  await Promise.all(lanes);
}

function printRecord(r: AuditRecord): void {
  const findings = findingsOf(r)
    .filter((f) => f.category !== 'h1' && f.category !== 'ellipsis')
    .map((f) => f.text);
  console.log(`${findings.length ? '⚠' : '✔'} ${r.screen} ${r.width}${r.theme ? ` ${r.theme}` : ''}${findings.length ? `  ← ${findings.join('; ')}` : ''}`);
}

/** Листы-сборки группы: для каждой пары «экран × тема» — мобильный (360|390|768) и компьютерный (1280). */
async function buildSheets(browser: Browser, records: readonly AuditRecord[], outDir: string, only: ReadonlySet<string>): Promise<number> {
  const byScreen = new Map<string, AuditRecord[]>();
  for (const r of records) {
    if (r.tier !== 1 || !r.frame) continue;
    const key = `${r.screen}|${r.theme ?? '-'}`;
    byScreen.set(key, [...(byScreen.get(key) ?? []), r]);
  }
  let built = 0;
  for (const [key, items] of byScreen) {
    if (!only.has(key)) continue;
    const { screen, theme } = { screen: items[0]!.screen, theme: items[0]!.theme };
    for (const kind of ['mobile', 'desktop'] as const) {
      const widths = kind === 'mobile' ? [360, 390, 768] : [1280];
      const frames: SheetFrame[] = [];
      for (const w of widths) {
        const r = items.find((i) => i.width === w);
        if (!r?.frame) continue;
        frames.push({ label: `${w} px${theme ? ` · ${theme}` : ''}`, image: await readFile(join(outDir, r.frame)), width: w, height: r.height, captions: sheetCaptions(r) });
      }
      if (frames.length === 0) continue;
      const sheet = await buildSheet(browser, frames);
      await writeFile(join(outDir, 'sheets', sheetName(screen, theme, kind)), sheet.buffer);
      built += 1;
    }
  }
  return built;
}

async function listSheets(outDir: string): Promise<string[]> {
  try {
    return (await readdir(join(outDir, 'sheets'))).filter((f) => f.endsWith('.jpg')).sort();
  } catch {
    return [];
  }
}

async function writeAudit(outDir: string, file: AuditFile, set: readonly AuditScreen[]): Promise<void> {
  file.sheets = await listSheets(outDir);
  file.generatedAt = new Date().toISOString();
  await writeFile(join(outDir, '_audit.json'), `${JSON.stringify(file, null, 1)}\n`);
  await writeFile(join(outDir, '_audit.md'), buildAuditMarkdown({ records: file.records, failed: file.failed, sheets: file.sheets, timings: file.timings, set, generatedAt: file.generatedAt }));
}

async function main(opts: AuditOptions): Promise<number> {
  const set = auditSet();
  if (opts.list) {
    printList();
    return 0;
  }
  // 0059: с `--checks` работают только модули проверок (axe, keys, motion); `_audit.json` и снимки не трогаются.
  if (opts.checks.length > 0) return runChecks(opts);
  const selected = selectAuditScreens(set, opts);
  if (selected.length === 0) {
    log.warn('Под фильтры не попал ни один экран.');
    return 0;
  }
  const outDir = isAbsolute(opts.out) ? opts.out : join(ROOT, opts.out);
  await Promise.all(['shots', 'frames', 'sheets'].map((d) => mkdir(join(outDir, d), { recursive: true })));
  const dataHash = await harnessDataHash();
  const existing = (await readAuditFile(join(outDir, '_audit.json'))) ?? { version: AUDIT_VERSION, generatedAt: '', records: [], failed: [], sheets: [], timings: {} };
  const known = new Map(existing.records.map((r) => [recordKey(r), r] as const));
  const fileExists = (relative: string) => existsSync(join(outDir, relative));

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
    existing.browser = { name: 'chromium', version, via: launched.via };

    log.step('Прогрев Vite');
    for (const warm of [screenByName.get('admin-dashboard')!, screenByName.get('storefront-home')!]) {
      const rec = newRecorder();
      const ctx = await openContext(browser, warm, 390, 'dark', createFixtures('dark'), rec);
      const page = await ctx.newPage();
      await page.goto(`${VITE_ORIGIN}${warm.path}`, { waitUntil: 'networkidle', timeout: 120_000 }).catch(() => undefined);
      await page.waitForTimeout(1000);
      await ctx.close();
    }

    let done = 0;
    let skipped = 0;
    let failedNow = 0;
    const groups = [...new Set(selected.map((s) => s.group))];
    for (const group of groups) {
      const started = Date.now();
      log.step(`группа ${group}`);
      const jobs: Job[] = [];
      const touched = new Set<string>();
      for (const aud of selected.filter((s) => s.group === group)) {
        const screen = screenByName.get(aud.name)!;
        const fingerprint = screenFingerprint(screen as unknown as Record<string, unknown>);
        const numberWidths = numberWidthsFor(aud.tier).filter((w) => w >= (screen.minWidth ?? 0) && w <= (screen.maxWidth ?? Infinity) && (opts.widths.length === 0 || opts.widths.includes(w)));
        if (numberWidths.length === 0) log.warn(`${aud.name}: нет подходящих ширин (нужно ${screen.minWidth ?? 0}…${screen.maxWidth ?? '∞'}), пропущен`);
        const shotWidths = shotWidthsFor(aud.name, aud.tier);
        const themes: ThemeMode[] = screen.themed ? aud.themes : ['dark'];
        for (const theme of themes) {
          for (const width of numberWidths) {
            const hash = setHash({ fingerprint, widths: numberWidths, themes, tier: aud.tier, dataHash });
            const recTheme = screen.themed ? theme : null;
            const shot = shotWidths.includes(width);
            if (opts.resume && isResumable(known.get(recordKey({ screen: aud.name, width, theme: recTheme })), hash, shot, fileExists)) {
              skipped += 1;
              continue;
            }
            jobs.push({ aud, screen, width, theme, recTheme, hash, shot });
          }
        }
      }
      const fresh: AuditRecord[] = [];
      const failed: FailedJob[] = [];
      await runPool(jobs, opts.jobs, async (job) => {
        const label = `${job.aud.name} ${job.width}${job.recTheme ? ` ${job.recTheme}` : ''}`;
        try {
          const record = await withTimeout(auditJob(browser!, job, outDir), JOB_TIMEOUT_MS, label);
          printRecord(record);
          fresh.push(record);
          touched.add(`${record.screen}|${record.theme ?? '-'}`);
          done += 1;
        } catch (err) {
          const reason = err instanceof Error ? err.message.split('\n')[0]! : String(err);
          log.err(`${label}: снять не удалось — ${reason}`);
          failed.push({ screen: job.aud.name, width: job.width, theme: job.recTheme, reason: reason.slice(0, 300) });
          failedNow += 1;
        }
      });
      existing.records = mergeRecords(existing.records, fresh);
      for (const r of fresh) known.set(recordKey(r), r);
      const freshKeys = new Set(fresh.map((r) => recordKey(r)));
      existing.failed = [...existing.failed.filter((f) => !freshKeys.has(recordKey(f)) && !jobs.some((j) => j.aud.name === f.screen && j.width === f.width && j.recTheme === f.theme)), ...failed];
      const sheetsBuilt = await buildSheets(browser, existing.records.filter((r) => r.group === group), outDir, touched);
      existing.timings[group] = (Date.now() - started) / 1000;
      await writeAudit(outDir, existing, set);
      log.info(`группа ${group}: кадров ${fresh.length}, пропущено по --resume ${skipped}, не снято ${failed.length}, листов ${sheetsBuilt}, ${Math.round((Date.now() - started) / 1000)} с`);
    }

    log.step('Итог');
    log.info(`снято кадров: ${done}; пропущено по --resume: ${skipped}; не снято: ${failedNow}`);
    log.info(`сводка: ${join(outDir, '_audit.md')}; данные: ${join(outDir, '_audit.json')}`);
    return done === 0 && failedNow > 0 ? 1 : 0;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await cleanup();
  }
}

run(async () => main(parseAuditArgs(process.argv.slice(2))));
