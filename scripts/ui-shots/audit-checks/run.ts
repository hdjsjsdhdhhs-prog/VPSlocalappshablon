// Раннер модулей проверок (`pnpm ui:audit --checks axe,keys,motion`): тот же харнесс, что у `ui:audit` (свой Vite, поддельный Supabase,
// сеть подменена), но вместо чисел геометрии — axe, клавиатурный проход и `prefers-reduced-motion`. Результаты — `_checks.json` и `_checks.md`,
// `_audit.json` не трогается. Дефекты — результат, а не ошибка: код выхода 1 только при сбое раннера или если не снят ни один кадр.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { log } from '../../lib/cli.ts';
import { selectAuditScreens, type AuditOptions } from '../audit-args.ts';
import { screenFingerprint } from '../audit-report.ts';
import { auditHeightFor, buildAuditSet } from '../audit-set.ts';
import { createFixtures, FAKE_SUPABASE_URL } from '../fixtures.ts';
import { attachRecorders, launchBrowser, newRecorder, openContext, preparePage, ROOT, startVite, stopVite, VITE_ORIGIN } from '../harness-core.ts';
import { SCREENS, type ScreenDef } from '../screens.ts';
import { classifyAxe, runAxe, type AxeRecord } from './axe.ts';
import { checkBuilder, checkDialog, checkEnter, checkSaveBar, checkShell, dialogProbe, DIALOG_SELECTOR, walkTab, type KeysRecord } from './keys.ts';
import { FOCUS_PROBE_SCRIPT, type StopLite } from './keys-core.ts';
import { runMotion, scanMotionStatic, type MotionRecord } from './motion.ts';
import { BUILDER_SCREENS, checkHash, ENTER_TARGETS, isCheckResumable, planChecks, SAVEBAR_SCREENS, SHELL_SCREENS, type CheckCell } from './plan.ts';
import { buildChecksMarkdown, axeFindings, emptyChecksFile, keysFindings, mergeCheckRecords, motionFindings, type CheckFailed, type ChecksFile, type FocusShot } from './report.ts';
import { runTexts } from './texts.ts';
import { buildDumps, buildTextsMarkdown, buildTextsRecord, classifyText, emptyTextsFile, type TextsFile, type TextsRecord } from './texts-core.ts';
import { checkKeyOf, type CheckModule } from './types.ts';

const CELL_TIMEOUT_MS = 360_000;
const screenByName = new Map(SCREENS.map((s) => [s.name, s] as const));

const auditSet = () =>
  buildAuditSet(
    SCREENS.map((s) => s.name),
    (name) => screenByName.get(name)!.area,
  );

async function readChecksFile(path: string): Promise<ChecksFile> {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8')) as Partial<ChecksFile>;
    return { ...emptyChecksFile(), ...parsed, axe: parsed.axe ?? [], keys: parsed.keys ?? [], motion: parsed.motion ?? [], failed: parsed.failed ?? [], timings: parsed.timings ?? {}, focusShots: parsed.focusShots ?? [] };
  } catch {
    return emptyChecksFile();
  }
}

async function readTextsFile(path: string): Promise<TextsFile> {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8')) as Partial<TextsFile>;
    return { ...emptyTextsFile(), ...parsed, records: parsed.records ?? [], failed: parsed.failed ?? [], timings: parsed.timings ?? {} };
  } catch {
    return emptyTextsFile();
  }
}

/** Данные харнесса, от которых зависит кадр (как у `ui:audit`): изменились подмены — пересчитать (`--resume` не пропустит). */
async function harnessDataHash(): Promise<string> {
  const hash = createHash('sha256');
  for (const file of ['fixtures.ts', 'mock.ts', 'postgrest.ts', 'images.ts']) hash.update(await readFile(join(ROOT, 'scripts', 'ui-shots', file)));
  return hash.digest('hex').slice(0, 16);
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

interface JobShared {
  outDir: string;
  dataHash: string;
  /** Типы кадров дефектов фокуса, которые уже сняты (по одному на тип на весь прогон). */
  focusTaken: Set<string>;
  focusShots: FocusShot[];
}

interface JobOutput {
  axe?: AxeRecord;
  keys?: KeysRecord;
  motion?: MotionRecord;
  texts?: TextsRecord;
  failed: CheckFailed[];
}

/** Одна ячейка «экран × ширина × тема»: подготовить страницу один раз и выполнить нужные модули (axe → motion → keys). */
async function checkJob(browser: Browser, cell: CheckCell, screen: ScreenDef, todo: ReadonlySet<CheckModule>, fingerprint: string, shared: JobShared): Promise<JobOutput> {
  const { aud, width, theme, recTheme } = cell;
  const rec = newRecorder();
  const fx = createFixtures(theme, screen.mock);
  const context = await openContext(browser, screen, width, theme, fx, rec, auditHeightFor(width));
  await context.addInitScript(FOCUS_PROBE_SCRIPT);
  const out: JobOutput = { failed: [] };
  try {
    const page = await context.newPage();
    attachRecorders(page, screen, rec);
    let patches = 0;
    page.on('request', (r) => {
      if (r.method() === 'PATCH') patches += 1;
    });
    const notes = await preparePage(page, screen, `${VITE_ORIGIN}${screen.path}`, rec, { tolerant: true });
    const base = (module: CheckModule) => ({
      screen: screen.name,
      group: aud.group,
      width,
      theme: recTheme,
      hash: checkHash(module, { fingerprint, dataHash: shared.dataHash, width, theme: recTheme }),
      notes: [...notes],
      measuredAt: new Date().toISOString(),
    });
    const fail = (module: CheckModule, err: unknown) => {
      const reason = (err instanceof Error ? err.message : String(err)).split('\n')[0]!.slice(0, 300);
      out.failed.push({ module, screen: screen.name, width, theme: recTheme, reason });
      log.err(`${module} ${screen.name} ${width}${recTheme ? ` ${recTheme}` : ''}: ${reason}`);
    };

    if (todo.has('axe')) {
      try {
        const raw = await runAxe(page);
        out.axe = { ...base('axe'), ...classifyAxe(raw) };
      } catch (err) {
        fail('axe', err);
      }
    }
    if (todo.has('motion')) {
      try {
        out.motion = { ...base('motion'), ...(await runMotion(page)) };
      } catch (err) {
        fail('motion', err);
      }
    }
    if (todo.has('texts')) {
      try {
        out.texts = buildTextsRecord(base('texts'), await runTexts(page));
      } catch (err) {
        fail('texts', err);
      }
    }
    if (todo.has('keys')) {
      try {
        out.keys = await keysJob(page, base('keys'), screen.name, width, () => patches, shared, recTheme);
      } catch (err) {
        fail('keys', err);
      }
    }
  } finally {
    rec.holds.splice(0).forEach((release) => release());
    await context.close().catch(() => undefined);
  }
  return out;
}

async function keysJob(page: Page, base: Omit<KeysRecord, 'walk' | 'dialog' | 'shell' | 'savebar' | 'builder' | 'effects'>, screenName: string, width: number, patchCount: () => number, shared: JobShared, recTheme: KeysRecord['theme']): Promise<KeysRecord> {
  const hasDialog = (await page.evaluate(dialogProbe, DIALOG_SELECTOR)).count > 0;
  const onStop = async (stop: StopLite) => {
    const type = stop.obscured !== 'none' ? 'obscured' : !stop.ind ? 'no-indicator' : null;
    if (!type || shared.focusTaken.has(type)) return;
    shared.focusTaken.add(type);
    const file = join('focus', `${type}-${screenName}-${width}${recTheme ? `-${recTheme}` : ''}.jpg`);
    await writeFile(join(shared.outDir, file), await page.screenshot({ type: 'jpeg', quality: 80, animations: 'disabled' }));
    shared.focusShots.push({ type, file, screen: screenName, width, theme: recTheme, stop: `${stop.n}. ${stop.s} «${stop.name}»` });
  };
  const result: KeysRecord = { ...base, walk: null, dialog: null, shell: null, savebar: null, builder: null, effects: [] };
  result.walk = await walkTab(page, !hasDialog, onStop);
  if (hasDialog) result.dialog = await checkDialog(page);
  else {
    if (SHELL_SCREENS.includes(screenName)) result.shell = await checkShell(page, width);
    if (SAVEBAR_SCREENS.includes(screenName)) result.savebar = await checkSaveBar(page, patchCount);
    if (BUILDER_SCREENS.includes(screenName)) result.builder = await checkBuilder(page);
    const targets = ENTER_TARGETS[screenName];
    if (targets) result.effects = await checkEnter(page, targets);
  }
  return result;
}

function printLine(label: string, out: JobOutput): void {
  const bits: string[] = [];
  if (out.axe) {
    const defects = out.axe.rules.filter((r) => r.kind === 'defect').reduce((n, r) => n + r.nodes, 0);
    bits.push(`axe: дефектов ${defects}, замечаний ${axeFindings(out.axe).filter((f) => f.severity === 'note').length}`);
  }
  if (out.keys) {
    const defects = keysFindings(out.keys).filter((f) => f.severity === 'defect');
    bits.push(`keys: остановок ${out.keys.walk?.stops.length ?? 0}, дефектов ${defects.length}`);
  }
  if (out.motion) bits.push(`motion: ${motionFindings(out.motion).filter((f) => f.severity === 'defect').length} видов нарушений`);
  if (out.texts) {
    const hits = out.texts.items.filter((i) => classifyText(i.t, i.k, { tag: i.tag }).length > 0).length;
    bits.push(`texts: строк ${out.texts.items.length}, с замечаниями линта ${hits}`);
  }
  console.log(`${bits.length ? '•' : '·'} ${label}  ${bits.join('; ')}`);
}

export async function runChecks(opts: AuditOptions): Promise<number> {
  const modules = opts.checks;
  const set = auditSet();
  const selected = selectAuditScreens(set, opts);
  const limitsOf = (name: string) => {
    const s = screenByName.get(name)!;
    return { themed: s.themed, minWidth: s.minWidth, maxWidth: s.maxWidth };
  };
  const cells = planChecks(selected, modules, limitsOf, opts.widths);
  if (cells.length === 0) {
    log.warn('Под фильтры и модули не попал ни один экран.');
    return 0;
  }
  const outDir = isAbsolute(opts.out) ? opts.out : join(ROOT, opts.out);
  await mkdir(join(outDir, 'focus'), { recursive: true });
  const filePath = join(outDir, '_checks.json');
  const file = await readChecksFile(filePath);
  const dataHash = await harnessDataHash();
  // Модули `axe/keys/motion` пишут `_checks.json`/`_checks.md`; `texts` — свой `_texts.json`, `_texts.md` и дамп (формат `_checks.json` не меняется).
  const hasChecks = modules.some((m) => m !== 'texts');
  const hasTexts = modules.includes('texts');
  const textsPath = join(outDir, '_texts.json');
  const textsFile = await readTextsFile(textsPath);
  const planned = cells.flatMap((c) => c.modules.filter((m) => m !== 'texts').map((module) => ({ module, screen: c.aud.name, width: c.width, theme: c.recTheme })));
  const plannedTexts = cells.filter((c) => c.modules.includes('texts')).map((c) => ({ screen: c.aud.name, width: c.width, theme: c.recTheme }));
  const known = {
    axe: new Map(file.axe.map((r) => [checkKeyOf(r), r] as const)),
    keys: new Map(file.keys.map((r) => [checkKeyOf(r), r] as const)),
    motion: new Map(file.motion.map((r) => [checkKeyOf(r), r] as const)),
    texts: new Map(textsFile.records.map((r) => [checkKeyOf(r), r] as const)),
  };
  const shared: JobShared = { outDir, dataHash, focusTaken: new Set(file.focusShots.map((s) => s.type)), focusShots: file.focusShots };
  if (modules.includes('motion')) file.staticMotion = scanMotionStatic(ROOT);

  const write = async () => {
    if (hasChecks) {
      file.generatedAt = new Date().toISOString();
      await writeFile(filePath, `${JSON.stringify(file, null, 1)}\n`);
      await writeFile(join(outDir, '_checks.md'), buildChecksMarkdown({ file, generatedAt: file.generatedAt, planned }));
    }
    if (hasTexts) {
      textsFile.generatedAt = new Date().toISOString();
      const dumps = buildDumps(textsFile.records);
      for (const stale of (await readdir(outDir)).filter((n) => /^_texts-dump.*\.txt$/.test(n) && !dumps.some((d) => d.name === n))) await rm(join(outDir, stale));
      for (const d of dumps) await writeFile(join(outDir, d.name), d.content);
      await writeFile(textsPath, `${JSON.stringify(textsFile, null, 1)}\n`);
      await writeFile(join(outDir, '_texts.md'), buildTextsMarkdown({ file: textsFile, generatedAt: textsFile.generatedAt, planned: plannedTexts, dumpFiles: dumps.map((d) => d.name) }));
    }
  };

  log.step(`Vite на ${VITE_ORIGIN} (Supabase → ${FAKE_SUPABASE_URL}, подменён); модули: ${modules.join(', ')}`);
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
    const browserInfo = { name: 'chromium', version: browser.version(), via: launched.via };
    if (hasChecks) file.browser = browserInfo;
    if (hasTexts) textsFile.browser = browserInfo;
    log.info(`Браузер: Chromium ${browserInfo.version} — ${launched.via}`);

    log.step('Прогрев Vite');
    for (const warm of [screenByName.get('admin-dashboard')!, screenByName.get('storefront-home')!]) {
      const ctx = await openContext(browser, warm, 390, 'dark', createFixtures('dark'), newRecorder());
      const page = await ctx.newPage();
      await page.goto(`${VITE_ORIGIN}${warm.path}`, { waitUntil: 'networkidle', timeout: 120_000 }).catch(() => undefined);
      await page.waitForTimeout(1000);
      await ctx.close();
    }

    let done = 0;
    let skipped = 0;
    let failedNow = 0;
    const groups = [...new Set(cells.map((c) => c.aud.group))];
    for (const group of groups) {
      const started = Date.now();
      log.step(`группа ${group}`);
      const fresh: { axe: AxeRecord[]; keys: KeysRecord[]; motion: MotionRecord[]; texts: TextsRecord[] } = { axe: [], keys: [], motion: [], texts: [] };
      const failedHere: CheckFailed[] = [];
      const attempted: Array<{ module: CheckModule; screen: string; width: number; theme: CheckFailed['theme'] }> = [];
      // Кадры, пропущенные по `--resume`: у них уже есть годная запись, поэтому старый сбой этого кадра больше не действителен.
      const resumedOk: Array<{ module: CheckModule; screen: string; width: number; theme: CheckFailed['theme'] }> = [];
      for (const cell of cells.filter((c) => c.aud.group === group)) {
        const screen = screenByName.get(cell.aud.name)!;
        const fingerprint = screenFingerprint(screen as unknown as Record<string, unknown>);
        const todo = new Set<CheckModule>();
        for (const module of cell.modules) {
          const key = checkKeyOf({ screen: cell.aud.name, width: cell.width, theme: cell.recTheme });
          const hash = checkHash(module, { fingerprint, dataHash, width: cell.width, theme: cell.recTheme });
          if (opts.resume && isCheckResumable(known[module].get(key), hash)) {
            skipped += 1;
            resumedOk.push({ module, screen: cell.aud.name, width: cell.width, theme: cell.recTheme });
          } else todo.add(module);
        }
        if (todo.size === 0) continue;
        const label = `${cell.aud.name} ${cell.width}${cell.recTheme ? ` ${cell.recTheme}` : ''}`;
        try {
          const result = await withTimeout(checkJob(browser, cell, screen, todo, fingerprint, shared), CELL_TIMEOUT_MS, label);
          printLine(label, result);
          if (result.axe) fresh.axe.push(result.axe);
          if (result.keys) fresh.keys.push(result.keys);
          if (result.motion) fresh.motion.push(result.motion);
          if (result.texts) fresh.texts.push(result.texts);
          failedHere.push(...result.failed);
          for (const m of todo) attempted.push({ module: m, screen: cell.aud.name, width: cell.width, theme: cell.recTheme });
          done += (result.axe ? 1 : 0) + (result.keys ? 1 : 0) + (result.motion ? 1 : 0) + (result.texts ? 1 : 0);
          failedNow += result.failed.length;
        } catch (err) {
          const reason = err instanceof Error ? err.message.split('\n')[0]!.slice(0, 300) : String(err);
          log.err(`${label}: ${reason}`);
          for (const m of todo) failedHere.push({ module: m, screen: cell.aud.name, width: cell.width, theme: cell.recTheme, reason });
          for (const m of todo) attempted.push({ module: m, screen: cell.aud.name, width: cell.width, theme: cell.recTheme });
          failedNow += todo.size;
        }
      }
      file.axe = mergeCheckRecords(file.axe, fresh.axe);
      file.keys = mergeCheckRecords(file.keys, fresh.keys);
      file.motion = mergeCheckRecords(file.motion, fresh.motion);
      textsFile.records = mergeCheckRecords(textsFile.records, fresh.texts);
      for (const r of fresh.axe) known.axe.set(checkKeyOf(r), r);
      for (const r of fresh.keys) known.keys.set(checkKeyOf(r), r);
      for (const r of fresh.motion) known.motion.set(checkKeyOf(r), r);
      for (const r of fresh.texts) known.texts.set(checkKeyOf(r), r);
      // Старые сбои этих кадров заменяются новым результатом (удачным или нет). Сбои `texts` живут в `_texts.json`, остальные — в `_checks.json`.
      const attemptedKeys = new Set([...attempted, ...resumedOk].map((a) => `${a.module}|${checkKeyOf(a)}`));
      const stillFailed = (x: { module?: CheckModule; screen: string; width: number; theme: CheckFailed['theme'] }, module: CheckModule) => !attemptedKeys.has(`${module}|${checkKeyOf(x)}`);
      // Время группы пишется, только если в ней что-то снималось: полностью пропущенная по `--resume` группа не затирает настоящее время.
      const seconds = (Date.now() - started) / 1000;
      if (hasChecks) {
        file.failed = [...file.failed.filter((x) => stillFailed(x, x.module)), ...failedHere.filter((x) => x.module !== 'texts')];
        if (attempted.some((a) => a.module !== 'texts')) file.timings[group] = seconds;
      }
      if (hasTexts) {
        textsFile.failed = [...textsFile.failed.filter((x) => stillFailed(x, 'texts')), ...failedHere.filter((x) => x.module === 'texts').map(({ screen, width, theme, reason }) => ({ screen, width, theme, reason }))];
        if (attempted.some((a) => a.module === 'texts')) textsFile.timings[group] = seconds;
      }
      await write();
      log.info(`группа ${group}: ${Math.round((Date.now() - started) / 1000)} с; записей axe ${fresh.axe.length}, keys ${fresh.keys.length}, motion ${fresh.motion.length}, texts ${fresh.texts.length}; сбоев ${failedHere.length}`);
    }

    log.step('Итог');
    log.info(`записей: ${done}; пропущено по --resume: ${skipped}; сбоев: ${failedNow}`);
    if (hasChecks) log.info(`сводка: ${join(outDir, '_checks.md')}; данные: ${filePath}`);
    if (hasTexts) log.info(`тексты: ${join(outDir, '_texts.md')}; данные: ${textsPath}; дамп: ${join(outDir, '_texts-dump*.txt')}`);
    return done === 0 && failedNow > 0 ? 1 : 0;
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await cleanup();
  }
}
