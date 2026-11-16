// Invariants of the GitHub Actions workflows of this repository. The workflows are checked as text: the assertions are
// on exact commands and their order, so a reordering or a removed check fails here. YAML syntax and expressions are
// validated separately with actionlint.
//
// This repository is an independent copy. The hosted production release pipeline it was copied with — release.yml and
// the reusable supabase-deploy.yml (Supabase `db push` / `functions deploy`, Cloudflare Pages) — was removed and must
// not come back: the only workflow is ci.yml, which verifies code on the runner's local Supabase stack and can reach
// no hosted project. A deployment for this copy is designed separately and gets its own tests.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DENO_VERSION, REPO_ROOT } from './edge-functions';
import { MIGRATION_STAGES } from './migration-plan';
import { PRODUCTION_SUPABASE_PROJECT_REF } from './release';

const read = (file: string) => readFileSync(join(REPO_ROOT, '.github', 'workflows', file), 'utf8').replace(/\r\n/g, '\n');

/** Content lines of a top-level YAML key (`key:` at column 0) up to the next top-level key; comments / blanks dropped. */
function topLevelBlock(yaml: string, key: string): string | null {
  const lines = yaml.split('\n');
  const start = lines.findIndex((l) => l === `${key}:` || l.startsWith(`${key}: `));
  if (start < 0) return null;
  const end = lines.findIndex((l, i) => i > start && /^[A-Za-z_]/.test(l));
  const content = lines.slice(start, end < 0 ? undefined : end).filter((l) => l.trim() !== '' && !/^\s*#/.test(l));
  return `${content.join('\n')}\n`;
}

/** Lines of a job (`  <name>:` under `jobs:`) up to the next job. */
function jobBlock(yaml: string, name: string): string {
  const lines = yaml.split('\n');
  const start = lines.indexOf(`  ${name}:`, lines.indexOf('jobs:'));
  if (start < 0) throw new Error(`job ${name} not found`);
  const end = lines.findIndex((l, i) => i > start && /^ {2}[A-Za-z0-9_-]+:\s*$/.test(l));
  return lines.slice(start, end < 0 ? undefined : end).join('\n');
}

/** Index of each needle, searched in order (each after the previous one); -1 when missing or out of order. */
function inOrder(text: string, needles: string[]): number[] {
  let from = 0;
  return needles.map((n) => {
    const i = text.indexOf(n, from);
    if (i >= 0) from = i + n.length;
    return i;
  });
}

/** Job names under `jobs:` (2-space indented keys), in file order. */
function jobNames(yaml: string): string[] {
  const lines = yaml.split('\n');
  return lines
    .slice(lines.indexOf('jobs:') + 1)
    .map((l) => /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(l)?.[1])
    .filter((n): n is string => n !== undefined);
}

/**
 * Problems of one `uses:` value. Local reusable workflows / actions (`./…`) are fine; every other action must be
 * `owner/repo[/path]@<40-hex commit SHA> # v<semver>` — never a tag, branch or short SHA; docker:// only by digest.
 */
function unpinnedReason(uses: string): string | null {
  if (uses.startsWith('./')) return null;
  if (uses.startsWith('docker://')) return /@sha256:[0-9a-f]{64}$/.test(uses) ? null : 'docker image not pinned by digest';
  const m = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_./-]+)?)@(\S+)(.*)$/.exec(uses);
  if (!m) return 'not owner/repo@ref';
  if (!/^[0-9a-f]{40}$/.test(m[2]!)) return `ref "${m[2]}" is not a full 40-character commit SHA`;
  if (!/^ # v\d+\.\d+\.\d+$/.test(m[3]!)) return 'missing "# vX.Y.Z" version comment';
  return null;
}

describe('ci.yml', () => {
  const yaml = read('ci.yml');

  it('keeps its own per-ref concurrency group, separate from production releases', () => {
    expect(topLevelBlock(yaml, 'concurrency')).toBe('concurrency:\n  group: ci-${{ github.ref }}\n  cancel-in-progress: true\n');
    expect(yaml).not.toContain('supabase-deploy-production');
    expect(yaml).not.toContain('production-release');
  });

  it('keeps the existing quality checks', () => {
    const quality = jobBlock(yaml, 'quality');
    for (const cmd of ['pnpm lint', 'pnpm typecheck', 'pnpm test', 'pnpm check:tenant-names', 'pnpm check:migration-integrity', 'pnpm build', 'pnpm check:bundle-secrets']) {
      expect(quality).toContain(`run: ${cmd}`);
    }
  });

  it('type-checks the Edge Functions with the pinned Deno and leaves the tree unchanged', () => {
    const job = jobBlock(yaml, 'edge-functions-deno-check');
    expect(job).toMatch(/uses: denoland\/setup-deno@[0-9a-f]{40} # v\d+\.\d+\.\d+\n/);
    expect(job).toContain(`deno-version: ${DENO_VERSION}\n`);
    expect(inOrder(job, ['pnpm install --frozen-lockfile', 'denoland/setup-deno@', 'run: pnpm check:edge-functions', 'git diff --exit-code']).every((i) => i >= 0)).toBe(true);
    expect(job).not.toContain('continue-on-error');
  });

  it('keeps the SQL/integration and Playwright checks on the local stack', () => {
    const job = jobBlock(yaml, 'integration');
    for (const cmd of ['pnpm db:start', 'supabase db diff --local', 'tenant:verify', 'pnpm test:integration', 'pnpm test:e2e']) expect(job).toContain(cmd);
  });

  it('keeps the three required check names (protect-main ruleset)', () => {
    expect(jobBlock(yaml, 'quality')).toContain('    name: Lint · types · unit · build\n');
    expect(jobBlock(yaml, 'edge-functions-deno-check')).toContain('    name: Edge Functions · deno check\n');
    expect(jobBlock(yaml, 'integration')).toContain('    name: SQL/integration + Playwright (local Supabase in Docker)\n');
  });

  it('only verifies code: no Cloudflare deploy job, no environment, no secret, no repository variable, read-only token', () => {
    expect(jobNames(yaml)).toEqual(['quality', 'edge-functions-deno-check', 'integration']);
    expect(yaml).not.toContain('deploy-cloudflare-pages');
    for (const banned of ['environment:', 'secrets.', 'vars.', 'wrangler', 'pages deploy', 'supabase db push', 'functions deploy', 'CLOUDFLARE_']) {
      expect(yaml, banned).not.toContain(banned);
    }
    expect(topLevelBlock(yaml, 'permissions')).toBe('permissions:\n  contents: read\n');
    expect(yaml).not.toMatch(/^ {4}permissions:/m);
  });

  it('builds with fixed placeholder values, never with a configured project', () => {
    expect(jobBlock(yaml, 'quality')).toContain(
      '      - name: Build (placeholder values only)\n        env:\n' +
        '          VITE_SUPABASE_URL: https://placeholder.supabase.co\n' +
        '          VITE_SUPABASE_ANON_KEY: placeholder-anon-key\n' +
        '        run: pnpm build\n',
    );
    expect([...yaml.matchAll(/[a-z0-9-]+\.supabase\.(?:co|in)\b/g)].map((m) => m[0])).toEqual(['placeholder.supabase.co']);
  });
});

// The copy must not be able to deploy to the project it was copied from. With no deployment workflow, no trigger that a
// person, a schedule or another workflow can fire, no environment, no secret and no repository variable, nothing in
// .github/workflows can reach a hosted Supabase project or Cloudflare Pages — whatever the repository settings hold.
describe('no deployment workflow: the hosted production release pipeline is removed', () => {
  const files = readdirSync(join(REPO_ROOT, '.github', 'workflows')).sort();

  it('the only workflow is ci.yml: no release.yml, no supabase-deploy.yml, nothing else', () => {
    expect(files).toEqual(['ci.yml']);
  });

  it('nothing can be started by hand, on a schedule, by an API event or by another workflow', () => {
    for (const f of files) {
      const yaml = read(f);
      expect(topLevelBlock(yaml, 'on'), f).toBe('on:\n  push:\n    branches: [main]\n  pull_request:\n');
      expect(yaml, f).not.toMatch(/^\s*(workflow_dispatch|workflow_call|workflow_run|repository_dispatch|schedule|pull_request_target|deployment|deployment_status):/m);
    }
  });

  it('no workflow deploys, uses an environment, a secret or a repository variable, or calls another workflow', () => {
    const banned = [
      'environment:', 'secrets.', 'secrets:', 'vars.', 'wrangler', 'pages deploy', 'CLOUDFLARE_', 'vercel',
      'supabase link', 'supabase db push', 'supabase functions deploy', 'supabase secrets', '--project-ref', '--db-url', '--linked',
      'SUPABASE_ACCESS_TOKEN', 'SUPABASE_DB_PASSWORD', 'SUPABASE_DB_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_PROJECT_REF', 'TELEGRAM_BOT_TOKEN',
    ];
    for (const f of files) {
      const yaml = read(f);
      for (const text of banned) expect(yaml, `${f}: ${text}`).not.toContain(text);
      expect(yaml, f).not.toMatch(/uses: \.\/\.github\/workflows\//);
    }
  });

  // PRODUCTION_SUPABASE_PROJECT_REF is the Supabase project of the original production (an identifier, not a secret).
  it('no workflow names the original hosted project, its Session Pooler, its Pages site or the release scripts', () => {
    const banned = [PRODUCTION_SUPABASE_PROJECT_REF, 'pooler.supabase.com', 'pages.dev', 'release.yml', 'supabase-deploy', 'release-preflight', 'release-smoke', 'check-production-migration-plan'];
    for (const f of files) {
      const yaml = read(f);
      for (const text of banned) expect(yaml, `${f}: ${text}`).not.toContain(text);
    }
  });

  it('no package.json script releases or deploys to a hosted project', () => {
    const scripts = (JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;
    for (const [name, command] of Object.entries(scripts)) {
      expect(command, name).not.toMatch(/release-preflight|release-smoke|check-production-migration-plan|wrangler|vercel|supabase (link|db push|functions deploy|secrets)|--project-ref|--db-url|--linked/);
    }
  });
});

// C5: third-party actions run by commit SHA only. A tag or branch can be moved by whoever controls the action's
// repository; a full commit SHA cannot. Every new `uses:` must follow the same rule or this suite fails.
describe('third-party actions are pinned to a full commit SHA', () => {
  const files = readdirSync(join(REPO_ROOT, '.github', 'workflows')).filter((f) => /\.ya?ml$/.test(f)).sort();
  const usesOf = (yaml: string) => [...yaml.matchAll(/^\s*(?:-\s+)?uses:\s*(.+?)\s*$/gm)].map((m) => m[1]!);
  /** Verified against the official repositories (git ls-remote / fetch, 2026-11-02): tag → commit. */
  const APPROVED: Record<string, string> = {
    'actions/checkout': '11d5960a326750d5838078e36cf38b85af677262 # v4.4.0',
    'actions/setup-node': '49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0',
    'pnpm/action-setup': 'b906affcce14559ad1aafd4ab0e942779e9f58b1 # v4.3.0',
    'actions/upload-artifact': 'ea165f8d65b6e75b540449e92b4886f43607fa02 # v4.6.2',
    'denoland/setup-deno': '22d081ff2d3a40755e97629de92e3bcbfa7cf2ed # v2.0.5',
  };

  it('every `uses:` in every workflow is local or owner/repo@<40-hex SHA> # vX.Y.Z', () => {
    let count = 0;
    for (const f of files) {
      for (const uses of usesOf(read(f))) {
        count += 1;
        expect(unpinnedReason(uses), `${f}: uses: ${uses}`).toBeNull();
      }
    }
    expect(count).toBeGreaterThan(10);
  });

  it('every action is one of the reviewed pins, with the same SHA and version everywhere', () => {
    for (const f of files) {
      for (const uses of usesOf(read(f)).filter((u) => !u.startsWith('./'))) {
        const [repo, pin] = [uses.slice(0, uses.indexOf('@')), uses.slice(uses.indexOf('@') + 1)];
        expect(APPROVED[repo], `${f}: ${repo} is not a reviewed action (add its verified SHA to APPROVED)`).toBeDefined();
        expect(pin, `${f}: ${repo}`).toBe(APPROVED[repo]);
      }
    }
  });

  it('the rule rejects tags, branches, short SHAs, missing version comments and unpinned docker images', () => {
    expect(unpinnedReason('./.github/actions/local')).toBeNull();
    expect(unpinnedReason('actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0')).toBeNull();
    expect(unpinnedReason('github/codeql-action/init@11d5960a326750d5838078e36cf38b85af677262 # v3.1.0')).toBeNull();
    expect(unpinnedReason('actions/checkout@v4')).toMatch(/not a full 40-character commit SHA/);
    expect(unpinnedReason('some/action@main')).toMatch(/not a full 40-character commit SHA/);
    expect(unpinnedReason('some/action@11d5960')).toMatch(/not a full 40-character commit SHA/);
    expect(unpinnedReason('some/action@11D5960A326750D5838078E36CF38B85AF677262 # v1.0.0')).toMatch(/not a full/);
    expect(unpinnedReason('actions/checkout@11d5960a326750d5838078e36cf38b85af677262')).toMatch(/version comment/);
    expect(unpinnedReason('actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4')).toMatch(/version comment/);
    expect(unpinnedReason('docker://alpine:3.20')).toMatch(/digest/);
    expect(unpinnedReason(`docker://alpine@sha256:${'a'.repeat(64)}`)).toBeNull();
    expect(unpinnedReason('checkout')).toMatch(/owner\/repo/);
  });
});

/** RELEASE.md with whitespace collapsed (the Markdown is hard-wrapped). */
const releaseDoc = () => readFileSync(join(REPO_ROOT, 'RELEASE.md'), 'utf8').replace(/\s+/g, ' ');
/** The text of a `## ` section of RELEASE.md (whitespace collapsed). */
const docSection = (title: string) => {
  const doc = releaseDoc();
  const start = doc.indexOf(`## ${title} `);
  if (start < 0) throw new Error(`RELEASE.md section "${title}" not found`);
  const end = doc.indexOf(' ## ', start + 3);
  return doc.slice(start, end < 0 ? undefined : end);
};

// RELEASE.md is kept as a reference of the hosted release of the original project (its banner says it does not apply
// here); the assertions below only keep that document internally consistent. They read no workflow.
describe('RELEASE.md: partial Edge Functions deployment', () => {
  const FUNCTIONS = ['checkout', 'my-orders', 'notification-settings', 'platform-admin', 'bot-connection', 'telegram-webhook'];

  it('RELEASE.md documents the partial deployment without claiming atomicity', () => {
    const doc = readFileSync(join(REPO_ROOT, 'RELEASE.md'), 'utf8');
    expect(doc).toContain('## Частичный деплой Edge Functions');
    expect(doc).toContain('**Деплой функций не атомарный.**');
    for (const f of FUNCTIONS) expect(doc).toContain(`\`${f}\``);
  });
});

// L-1 / L-2 (Stage 22E): the time budget and the interrupted-push runbook of RELEASE.md and the CLI evidence.
describe('RELEASE.md: interrupted db push (Cancel or timeout)', () => {
  it('the budget section states the job timeout and the measured pre-push limit of the workflow', () => {
    const budget = docSection('Бюджет времени job `deploy`');
    expect(budget).toContain('ограничен **200 минутами**');
    expect(budget).toContain('сумма 65');
    expect(budget).toContain('**без** таймаута шага, резерв 60');
    expect(budget).toContain('больше 65 минут (200 − 60 − 65 − 10)');
    expect(budget).toContain('`Time budget left for db push`');
  });

  it('treats Cancel and a job timeout alike and never claims the file in flight is rolled back or committed', () => {
    const section = docSection('Прерванный db push (Cancel или таймаут)');
    expect(section).toContain('Cancel workflow, таймаут job `deploy`');
    expect(section).toContain('Для разбора это **одна и та же ситуация**');
    expect(section).toContain('Результат файла, выполнявшегося в момент прерывания, **неизвестен**');
    expect(section).toContain('Нельзя утверждать ни «файл всегда откатывается», ни «файл всегда фиксируется»');
    expect(section).toContain('а **не** проверенная гарантия');
    expect(releaseDoc()).not.toMatch(/rolled back with its transaction|is always rolled back|is always committed/);
    expect(releaseDoc()).toContain('`db push` (Cancel **или** таймаут job) может оставить стадию частично применённой');
  });

  it('requires inspecting the remote history against the manifest before any retry, and stopping on inconsistency', () => {
    const section = docSection('Прерванный db push (Cancel или таймаут)');
    const order = inOrder(section, [
      '**Не нажимайте Re-run**',
      'pg_stat_activity',
      'supabase migration list',
      '`MIGRATION_STAGES` в `scripts/lib/migration-plan.ts` (3A — 5 файлов, 3B — 4, 4A — 1, 4B — 1)',
      '**применена целиком**, **не начата** или **частично**',
      'scripts/check-production-migration-plan.ts plan list.json dry.json',
      '**Подтверждённо применённой** считается версия',
      'остаётся **неопределённым**',
      '**стоп**: никаких дальнейших попыток миграции',
      'допустим Re-run',
    ]);
    expect(order.every((i) => i >= 0), JSON.stringify(order)).toBe(true);
    expect(MIGRATION_STAGES.map((s) => [s.id, s.files.length])).toEqual([['3A', 5], ['3B', 4], ['4A', 1], ['4B', 1]]);
  });

  it('names the CLI version the evidence was read from, equal to the locked supabase CLI', () => {
    const lock = readFileSync(join(REPO_ROOT, 'pnpm-lock.yaml'), 'utf8');
    const versions = [...new Set([...lock.matchAll(/^ {2}supabase@(\d+\.\d+\.\d+):/gm)].map((m) => m[1]))];
    expect(versions).toHaveLength(1);
    expect(docSection('Прерванный db push (Cancel или таймаут)')).toContain(`(\`supabase\` ${versions[0]} из \`pnpm-lock.yaml\``);
  });

  it('the premise holds: no release-stage migration has a statement the CLI runs outside the file batch', () => {
    // Statement forms the CLI (pkg/migration/file.go isPipelineIncompatible) executes separately from the batch.
    const incompatible = [
      /\b(CREATE\s+(UNIQUE\s+)?INDEX|DROP\s+INDEX)\s+CONCURRENTLY\b/i,
      /\bREINDEX\b[^;]*\bCONCURRENTLY\b/i,
      /^\s*(VACUUM|CLUSTER)\b/im,
      /^\s*ALTER\s+SYSTEM\b/im,
      /^\s*(BEGIN|COMMIT|ROLLBACK|START\s+TRANSACTION)\s*;/im, // explicit transaction control would split the batch too
    ];
    for (const file of MIGRATION_STAGES.flatMap((s) => [...s.files])) {
      const sql = readFileSync(join(REPO_ROOT, 'supabase', 'migrations', file), 'utf8');
      for (const re of incompatible) expect(re.test(sql), `${file}: ${re}`).toBe(false);
    }
  });
});

// L-3 (Stage 22E): new run vs re-run of an existing run; no absolute "an old commit can never be released".
describe('RELEASE.md: historical SHA and workflow re-runs', () => {
  it('drops the absolute statements that a re-run contradicts', () => {
    const doc = releaseDoc();
    for (const wrong of [
      'Pipeline старый коммит выпустить не может',
      'Release pipeline старый коммит выпустить не может',
      'Выбрать произвольный (в том числе более старый) коммит нельзя',
      'релизится только HEAD `main`',
    ]) {
      expect(doc, wrong).not.toContain(wrong);
    }
    expect(doc).toContain('**новый** запуск (Run workflow) всегда берёт текущий HEAD `main`. Исключение — **повтор существующего запуска** (Re-run)');
  });

  it('documents the re-run semantics and the GitHub limits', () => {
    const doc = releaseDoc();
    const start = doc.indexOf('**Повтор существующего запуска и исторический SHA.**');
    expect(start).toBeGreaterThan(0);
    const text = doc.slice(start, doc.indexOf('**Concurrency.**', start));
    for (const needle of [
      'по официальной документации «Re-running workflows and jobs»',
      'Повтор **сохраняет** `GITHUB_SHA` и `GITHUB_REF` исходного события и его inputs: ввести при повторе другой SHA нельзя',
      '**30 дней**',
      '**не более 50 раз** (полные и частичные повторы вместе)',
      '**уже не самый новый SHA может быть выпущен ещё раз**',
      '**Re-run all jobs** повторяет `preflight`',
      'SHA, которого больше **нет в истории текущего** `main` (`behind`, `diverged`, переписанная история), отклоняется',
      'Совпадения с текущим HEAD preflight **не** требует (`ahead` допустим)',
      '**Re-run failed jobs** и **Re-run a specific job** успешный `preflight` **не** повторяют',
      'compare с текущим `main` заново **не** выполняется',
    ]) {
      expect(text, needle).toContain(needle);
    }
  });

  it('the Rollback section no longer presents a re-run as impossible or as a rollback', () => {
    const doc = releaseDoc();
    const rollback = doc.slice(doc.indexOf('**Откат.**'), doc.indexOf('## Бюджет времени job `deploy`'));
    expect(rollback).toContain('Новый запуск pipeline выпускает только текущий HEAD `main`');
    expect(rollback).toContain('это повтор всего прежнего релиза, а не откат');
  });
});
