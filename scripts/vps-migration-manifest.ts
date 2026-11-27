// Generates infra/migrations.sha256 (`<sha256>  <file>` in apply order) from the reviewed manifest, after checking
// that supabase/migrations still matches it. infra/scripts/apply-migrations.sh verifies every file on the server against it.
//   tsx scripts/vps-migration-manifest.ts          → writes infra/migrations.sha256
//   tsx scripts/vps-migration-manifest.ts --check  → exits non-zero when the committed file is out of date
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './lib/edge-functions.ts';
import { assertMigrationIntegrity } from './lib/migration-integrity.ts';

const target = join(REPO_ROOT, 'infra', 'migrations.sha256');
try {
  const verified = assertMigrationIntegrity();
  const text = `${verified.map(({ file, sha256 }) => `${sha256}  ${file}`).join('\n')}\n`;
  if (process.argv.includes('--check')) {
    const current = readFileSync(target, 'utf8').replace(/\r\n/g, '\n');
    if (current !== text) throw new Error('infra/migrations.sha256 is out of date: run `pnpm vps:migration-manifest`');
    console.log(`OK  infra/migrations.sha256 matches ${verified.length} reviewed migration(s)`);
  } else {
    writeFileSync(target, text);
    console.log(`wrote infra/migrations.sha256 (${verified.length} migrations)`);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
