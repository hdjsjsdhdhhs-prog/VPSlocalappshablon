// pnpm exec tsx scripts/ui-shots/audit-static.ts [--out <каталог>] — статическая опись `src/**` (задача 0060, часть B).
// Читает исходники, прогоняет правила из `audit-static-rules.ts` и пишет `_static.json` и `_static.md`. Ничего не меняет в продукте,
// браузер и сеть не нужны. Код выхода 1 — только сбой чтения/записи.
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { log, run } from '../lib/cli.ts';
import { buildStaticMarkdown, buildStaticReport, isScannedSource, runStaticRules, type FileInput, type Hit } from './audit-static-rules.ts';
import { DEFAULT_AUDIT_OUT } from './audit-args.ts';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

async function listFiles(dir: string, out: string[]): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      await listFiles(full, out);
    } else out.push(full);
  }
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf('--out');
  const out = outIdx >= 0 && args[outIdx + 1] ? args[outIdx + 1]! : DEFAULT_AUDIT_OUT;
  const outDir = isAbsolute(out) ? out : join(ROOT, out);

  const all: string[] = [];
  await listFiles(join(ROOT, 'src'), all);
  const files: FileInput[] = [];
  for (const full of all.sort()) {
    const path = relative(ROOT, full).replace(/\\/g, '/');
    if (isScannedSource(path)) files.push({ path, text: await readFile(full, 'utf8') });
  }
  log.step(`Читаю ${files.length} файлов src/** (без тестов, test/, assets/, database.types.ts)`);

  const results = runStaticRules(files);
  const generatedAt = new Date().toISOString();
  const report = buildStaticReport(results, files.length, generatedAt);
  const hitsById = new Map<string, readonly Hit[]>(results.map((r) => [r.def.id, r.hits]));

  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, '_static.json'), `${JSON.stringify(report, null, 1)}\n`);
  await writeFile(join(outDir, '_static.md'), buildStaticMarkdown(report, hitsById));
  for (const r of report.rules) console.log(`${r.id.padEnd(16)} вхождений ${String(r.occurrences).padStart(5)}, файлов ${String(r.files).padStart(3)}${r.suppressed ? `, подавлено ${r.suppressed}` : ''}`);
  log.info(`сводка: ${join(outDir, '_static.md')}; данные: ${join(outDir, '_static.json')}`);
  return 0;
}

run(main);
