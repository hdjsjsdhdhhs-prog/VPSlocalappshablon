// This repository is an independent VPS platform. No active file may carry a binding to the original production project:
// its Supabase project ref, its Docker/Supabase `project_id`, or hosted deploy commands. Historical documents live in
// docs/archive/ (banner + redacted identifiers). The identifiers are assembled from pieces so this guard does not contain
// them itself.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from './edge-functions';

const ORIGINAL_REF = ['xcbugcjmddt', 'ubytpvffa'].join('');
const ORIGINAL_PROJECT_ID = ['tma-shop-', 'showcase'].join('');

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'coverage', 'playwright-report', 'test-results', 'blob-report', '.tmp-shots', 'ssh-key-1791258062821']);
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|toml|ya?ml|md|sql|sh|conf|env|example|html|css|txt)$|(^|[\\/])(Caddyfile|\.env\.example)$/;

/** Files an operator or CI could run or read as configuration: everything except the archive and the owner's own prompts. */
function activeFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const rel = relative(REPO_ROOT, path).replaceAll('\\', '/');
      if (SKIP_DIRS.has(name)) continue;
      // The agent rules (CLAUDE.md, .claude/rules) must name the forbidden identifiers to forbid them.
      if (rel === 'docs/archive' || /^prompt.*\.md$/.test(rel) || rel === 'pnpm-lock.yaml' || rel === 'CLAUDE.md' || rel === '.claude/rules') continue;
      if (statSync(path).isDirectory()) walk(path);
      else if (TEXT.test(name) || name === 'Caddyfile') out.push(path);
    }
  };
  walk(REPO_ROOT);
  return out;
}

describe('no binding to the original production project', () => {
  const files = activeFiles();
  const relOf = (f: string) => relative(REPO_ROOT, f).replaceAll('\\', '/');

  it('scans a meaningful set of files', () => {
    expect(files.length).toBeGreaterThan(100);
    expect(files.map(relOf)).toContain('supabase/config.toml');
    expect(files.map(relOf)).toContain('infra/supabase/docker-compose.yml');
  });

  it('the original Supabase project ref appears nowhere in active files', () => {
    const hits = files.filter((f) => readFileSync(f, 'utf8').includes(ORIGINAL_REF)).map(relOf);
    expect(hits).toEqual([]);
  });

  it('the original project_id appears nowhere in active files', () => {
    const hits = files.filter((f) => readFileSync(f, 'utf8').includes(ORIGINAL_PROJECT_ID)).map(relOf);
    expect(hits).toEqual([]);
  });

  it('supabase/config.toml has its own project_id and its own port range (never the original 543xx range)', () => {
    const toml = readFileSync(join(REPO_ROOT, 'supabase', 'config.toml'), 'utf8');
    expect(toml).toMatch(/^project_id = "vpslocalappshablon"$/m);
    const ports = [...toml.matchAll(/^(?:shadow_|inspector_)?port = (\d+)$/gm)].map((m) => Number(m[1]));
    expect(ports.length).toBeGreaterThanOrEqual(6);
    expect(ports.filter((p) => p >= 54300 && p < 54400)).toEqual([]);
    expect(ports.filter((p) => p === 8083)).toEqual([]);
  });

  it('no hosted deploy commands in package.json scripts, infra scripts or workflows', () => {
    const banned = /supabase (link|db push|functions deploy|secrets set)|--project-ref|wrangler|pages deploy/;
    const targets = files.filter((f) => /^(infra\/|\.github\/|package\.json$)/.test(relOf(f)));
    expect(targets.length).toBeGreaterThan(5);
    for (const f of targets) {
      // Documentation of what is forbidden may name these commands; executable files may not.
      if (relOf(f).endsWith('.md')) continue;
      expect(readFileSync(f, 'utf8'), relOf(f)).not.toMatch(banned);
    }
  });
});
