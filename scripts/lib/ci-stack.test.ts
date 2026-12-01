// Guards for the isolated CI stack (infra/scripts/ci-stack.sh, infra/ci/docker-compose.ci.yml, infra/scripts/ci-sync-src.sh).
// Nothing here starts Docker containers or touches a server: the script is read as text, its functions are run in a throw-away
// directory (bash, with a fake `docker`), and the merged compose configuration is only rendered (`docker compose config`).
// The real `ci-stack.sh up|test|reset` is never executed by a test.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { codeLines, cpuBudget, extractBashFunction, extractCaseBranch, memoryBudgetBytes, mergeServices, parseBytes, parseProfiles, parseServices, runnableServices, serviceOf } from './ci-compose';
import { REPO_ROOT } from './edge-functions';

const read = (rel: string) => readFileSync(join(REPO_ROOT, rel), 'utf8').replaceAll('\r', '');
const SCRIPT = read('infra/scripts/ci-stack.sh');
const SYNC = read('infra/scripts/ci-sync-src.sh');
const BASE = read('infra/supabase/docker-compose.yml');
const OVERRIDE = read('infra/ci/docker-compose.ci.yml');
const sha = (text: string) => createHash('sha256').update(text.replaceAll('\r', '')).digest('hex');
const indexOfLine = (lines: string[], re: RegExp, from = 0) => lines.findIndex((l, i) => i >= from && re.test(l));

const merged = mergeServices(parseServices(BASE), parseServices(OVERRIDE));
const ENABLED_PROFILES = ['mailtest']; // `ci-stack.sh up` runs `DC --profile mailtest up -d ...`
const runnable = runnableServices(merged, ENABLED_PROFILES);
const upList = (/DC --profile mailtest up -d ([a-z-]+(?: [a-z-]+)*)\n/.exec(SCRIPT) ?? [])[1]?.split(' ') ?? [];

describe('compose reader', () => {
  it('resolves ${VAR:-default}, drops comments and merges the override over the base', () => {
    const base = parseServices('services:\n  db:\n    mem_limit: ${DB_MEMORY_LIMIT:-2g}\n    image: x # comment\n  web:\n    cpus: 1\n');
    expect(base.db).toEqual({ mem_limit: '2g', image: 'x' });
    expect(mergeServices(base, parseServices('services:\n  db:\n    mem_limit: 1g\n  extra:\n    cpus: 2\n')).db?.mem_limit).toBe('1g');
    expect(parseProfiles('["a", "b"]')).toEqual(['a', 'b']);
    expect(parseBytes('768m')).toBe(768 * 1024 * 1024);
  });

  it('refuses a service without a CPU ceiling instead of ignoring it', () => {
    expect(() => cpuBudget({ a: {} }, ['a'])).toThrow(/no CPU ceiling/);
    expect(() => memoryBudgetBytes({ a: {} }, ['a'])).toThrow(/no mem_limit/);
  });
});

describe('CI resource budget (sum of what runs together, not per container)', () => {
  it('`ci-stack.sh up` starts exactly the services that are counted', () => {
    expect(upList.length).toBeGreaterThanOrEqual(8);
    expect([...upList].sort()).toEqual([...runnable].sort());
  });

  it('the sum of the CPU ceilings of all CI containers does not exceed 1.60 vCPU', () => {
    expect(cpuBudget(merged, runnable)).toBeLessThanOrEqual(1.6);
    expect(cpuBudget(merged, upList)).toBeLessThanOrEqual(1.6);
  });

  it('containers + test runner stay within 2 vCPU and the live stack keeps at least 2 of the 4 vCPU', () => {
    const quota = /^RUNNER_CPU_QUOTA=(\d+)%$/m.exec(SCRIPT);
    expect(quota?.[1]).toBe('40');
    const runner = Number(quota![1]) / 100;
    const total = cpuBudget(merged, runnable) + runner;
    expect(total).toBeLessThanOrEqual(2.0 + 1e-9);
    expect(4 - total).toBeGreaterThanOrEqual(2);
  });

  it('the test runner is capped by systemd-run CPUQuota (never by nice) and the cap is verified in the cgroup', () => {
    const fn = extractBashFunction(SCRIPT, 'ensure_runner_limit');
    expect(fn).toContain('systemd-run --scope');
    expect(fn).toContain('CPUQuota=$RUNNER_CPU_QUOTA');
    expect(fn).toContain('40000 100000');
    expect(codeLines(SCRIPT).filter((l) => /(^|[;&|]\s*|exec\s+)(nice|renice)\s/.test(l))).toEqual([]);
  });

  it('the database has 1 GiB RAM, no swap, 0.65 vCPU and PG_SHARED_BUFFERS is enforced as 256MB', () => {
    const db = serviceOf(merged, 'db');
    expect(parseBytes(db.mem_limit ?? '')).toBe(1024 ** 3);
    expect(parseBytes(db.memswap_limit ?? '')).toBe(1024 ** 3);
    expect(Number(db.cpus)).toBe(0.65);
    expect(/^DB_MEM_BYTES=(\d+)$/m.exec(SCRIPT)?.[1]).toBe(String(1024 ** 3));
    expect(/^DB_NANO_CPUS=(\d+)$/m.exec(SCRIPT)?.[1]).toBe(String(0.65 * 1e9));
    expect(extractBashFunction(SCRIPT, 'check_ci_env')).toContain('PG_SHARED_BUFFERS=256MB');
    expect(BASE).toContain('shared_buffers=${PG_SHARED_BUFFERS:-512MB}'); // the value comes from the CI .env, which is checked
  });

  it('no CI container can use swap, every one has a CPU and a RAM ceiling', () => {
    for (const name of runnable) {
      const s = serviceOf(merged, name);
      expect(s.cpus, name).toBeTruthy();
      expect(parseBytes(s.memswap_limit ?? ''), `${name} memswap_limit`).toBe(parseBytes(s.mem_limit ?? ''));
    }
    expect(memoryBudgetBytes(merged, runnable)).toBeLessThanOrEqual(3712 * 1024 * 1024);
  });

  it('studio and caddy are outside the budget: profile ci-disabled, never enabled by the script', () => {
    for (const name of ['studio', 'caddy']) {
      expect(parseProfiles(serviceOf(merged, name).profiles), name).toEqual(['ci-disabled']);
      expect(runnable).not.toContain(name);
    }
    expect(codeLines(SCRIPT).filter((l) => l.includes('ci-disabled'))).toEqual([]);
    expect(upList).not.toContain('studio');
    expect(upList).not.toContain('caddy');
  });
});

describe('every CI command uses one verified compose project and file set', () => {
  const code = codeLines(SCRIPT);

  it('the project is the literal vpslocalappshablon-ci and is guarded', () => {
    expect(SCRIPT.match(/^PROJECT=.*$/gm)).toEqual(['PROJECT=vpslocalappshablon-ci']);
    expect(extractBashFunction(SCRIPT, 'guard')).toContain('"$PROJECT" = vpslocalappshablon-ci');
    expect(code.some((l) => /^unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_PROFILES/.test(l))).toBe(true);
  });

  it('`docker compose` appears only inside DC(), with -p "$PROJECT", the two CI files and the CI .env', () => {
    expect(code.filter((l) => /\bdocker compose\b|\bdocker-compose(?!\.)/.test(l))).toHaveLength(1);
    const dc = extractBashFunction(SCRIPT, 'DC');
    expect(dc).toContain('docker compose -p "$PROJECT" -f "$CI_BASE" -f "$CI_OVERRIDE" --env-file "$CI/.env" "$@"');
    expect(dc).toContain('guard;');
    expect(dc).toContain('require_current_compose;');
    expect(SCRIPT).toMatch(/^CI_BASE=\$CI\/docker-compose\.yml$/m);
    expect(SCRIPT).toMatch(/^CI_OVERRIDE=\$CI\/docker-compose\.ci\.yml$/m);
  });

  it('the production compose and the production .env are never used as CI configuration', () => {
    expect(code.filter((l) => /\$LIVE\/docker-compose|\/opt\/vpslocalappshablon\/supabase\/docker-compose/.test(l))).toEqual([]);
    expect(SCRIPT).toMatch(/^REPO_BASE=\$SRC\/infra\/supabase\/docker-compose\.yml$/m);
    expect(code.filter((l) => /(^|\s)-f\s+"?\$LIVE/.test(l))).toEqual([]);
  });

  it('no command can tear the stack down with down/prune', () => {
    expect(code.filter((l) => /compose[^\n]*\bdown\b|volume prune|system prune|network prune|docker rm -f \$\(/.test(l))).toEqual([]);
  });

  it('prepare verifies the CI .env, then installs both compose files, before anything else is created', () => {
    const lines = codeLines(extractBashFunction(SCRIPT, 'prepare'));
    const env = indexOfLine(lines, /^\s*check_ci_env\b/);
    const compose = indexOfLine(lines, /^\s*install_ci_compose\b/);
    expect(env).toBeGreaterThan(0);
    expect(compose).toBeGreaterThan(env);
    expect(lines.slice(1, compose).filter((l) => !/^\s*(guard|check_ci_env)\b/.test(l))).toEqual([]);
    expect(lines.join('\n')).not.toMatch(/docker-compose\.(ci\.)?yml/);
  });

  it('the compose files are installed atomically (temp file in the same directory, rename) and re-checked by SHA-256', () => {
    const fn = extractBashFunction(SCRIPT, 'install_verified');
    expect(fn).toContain('mktemp "$(dirname "$dst")/');
    expect(fn).toContain('mv -f "$tmp" "$dst"');
    expect((fn.match(/hash_lf/g) ?? []).length).toBeGreaterThanOrEqual(2); // before the rename (temp file) and after it (target)
    const ci = extractBashFunction(SCRIPT, 'install_ci_compose');
    expect(ci).toContain('pinned_hash');
    expect(ci).toContain('does not match its pinned SHA-256');
    expect(ci).toContain('require_current_compose');
    expect(SCRIPT).toMatch(/^OVERRIDE_PIN=\$INCOMING\/docker-compose\.ci\.yml\.sha256$/m);
  });

  it('up: prepare first, never a reset, the db container is checked against the current caps', () => {
    const up = extractCaseBranch(SCRIPT, 'up');
    const lines = codeLines(up);
    expect(lines[1]?.trim()).toBe('prepare');
    expect(up).toContain('check_db_limits');
    expect(lines.join('\n')).not.toMatch(/reset|rm -rf|docker rm|volume rm|CI_RESET|RESET_TOKEN|stop_ci_containers/);
  });

  it('test: runner cap, CI .env, current compose and current container come before the suite runs', () => {
    const lines = codeLines(extractCaseBranch(SCRIPT, 'test'));
    const order = ['ensure_runner_limit', 'check_ci_env', 'require_current_compose', 'check_db_limits', 'pnpm test:integration'].map((s) => indexOfLine(lines, new RegExp(`^\\s*${s}`)));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('stop: works with the current files, and stops by exact project label when they are outdated', () => {
    const stop = extractCaseBranch(SCRIPT, 'stop');
    expect(stop).toContain('require_current_compose');
    expect(stop).toContain('DC --profile mailtest stop');
    expect(stop).toContain('stop_ci_containers');
    expect(extractBashFunction(SCRIPT, 'stop_ci_containers')).toContain('label=com.docker.compose.project=$PROJECT');
  });

  it('reset is never part of the normal flow: token, verified backup, then (and only then) the deletion', () => {
    const reset = extractCaseBranch(SCRIPT, 'reset');
    const lines = codeLines(reset);
    const confirm = indexOfLine(lines, /CI_RESET_CONFIRM/);
    const backup = indexOfLine(lines, /^\s*check_reset_backup\b/);
    const stop = indexOfLine(lines, /^\s*stop_ci_containers\b/);
    const rm = indexOfLine(lines, /rm -rf/);
    expect(confirm).toBeGreaterThan(0);
    expect(backup).toBeGreaterThan(confirm);
    expect(stop).toBeGreaterThan(backup);
    expect(rm).toBeGreaterThan(stop);
    expect(reset).not.toMatch(/\bDC\b/);
    // the data directory is deleted nowhere else, and no other branch or function calls reset
    expect(codeLines(SCRIPT).filter((l) => /rm -rf[^\n]*volumes\/db\/data/.test(l))).toHaveLength(1);
    expect(codeLines(SCRIPT.replace(reset, '')).filter((l) => /rm -rf[^\n]*volumes\/db\/data/.test(l))).toEqual([]);
    expect(codeLines(SCRIPT).filter((l) => /\$0 reset|\$SCRIPT reset|ci-stack\.sh reset/.test(l))).toEqual([]);
    expect(SCRIPT).toMatch(/^RESET_TOKEN=destroy-ci-database-vpslocalappshablon-ci$/m);
  });

  it('the CI .env is mandatory, is never created or edited here, and the production .env is never copied', () => {
    const check = extractBashFunction(SCRIPT, 'check_ci_env');
    expect(check).toContain('does not exist');
    expect(check).toContain('same file as the live .env');
    expect(check).toContain('same value as in the live stack');
    expect(codeLines(extractBashFunction(SCRIPT, 'prepare')).some((l) => /^\s*check_ci_env\b/.test(l))).toBe(true);
    expect(codeLines(extractCaseBranch(SCRIPT, 'test')).some((l) => /^\s*check_ci_env\b/.test(l))).toBe(true);
    const code = codeLines(SCRIPT);
    expect(code.filter((l) => /(>|>>)\s*"?\$CI\/\.env|sed -i[^\n]*\.env|\b(cp|install|mv|ln|rsync|tee)\b[^\n]*(\.env\b|\$LIVE\/\.env)/.test(l))).toEqual([]);
    // the live .env path is read only inside check_ci_env (to prove the CI secrets differ from it)
    const outside = codeLines(SCRIPT.replace(check, '')).filter((l) => /LIVE\/\.env|\$live\b/.test(l));
    expect(outside).toEqual([]);
  });
});

describe('ci-sync-src.sh pins the compose override', () => {
  it('uploads a SHA-256 of the LF-normalised override and verifies it on the VPS before ci-stack.sh is installed', () => {
    expect(SYNC).toContain("sed 's/\\r$//' infra/ci/docker-compose.ci.yml | sha256sum");
    expect(SYNC).toContain('incoming/docker-compose.ci.yml.sha256');
    expect(SYNC).toContain('sha256sum -c --status docker-compose.ci.yml.sha256');
    expect(SYNC.indexOf('sha256sum -c --status docker-compose.ci.yml.sha256')).toBeLessThan(SYNC.indexOf('install -m 700 incoming/ci-stack.sh scripts/ci-stack.sh'));
  });
});

// ---- behaviour of the real functions, in a temp directory, with a fake `docker` ---------------------------------------------
function findBash(): string | null {
  const candidates = [process.env.CI_TEST_BASH, 'C:\\Program Files\\Git\\bin\\bash.exe', 'bash'].filter((c): c is string => !!c);
  for (const bash of candidates) {
    const r = spawnSync(bash, ['-c', 'command -v sha256sum od readlink mktemp sed awk >/dev/null && echo ok'], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim() === 'ok') return bash;
  }
  return null;
}
const BASH = findBash();
const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

// The script up to its `case` dispatcher (so nothing runs), re-rooted into the current directory, with guard() relaxed because the
// literal /opt path cannot exist in a test.
const PREAMBLE = SCRIPT.slice(0, SCRIPT.indexOf('\ncase "${1:-}" in')).replace('\nROOT=/opt/vpslocalappshablon\n', '\nROOT="$PWD/root"\n') + '\nguard() { :; }\n';

type Layout = { override?: string; pin?: string | null; base?: string; installedOverride?: string; installedBase?: string };
function sandbox(l: Layout = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ci-stack-test-'));
  dirs.push(dir);
  const w = (rel: string, text: string) => {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), text);
  };
  const override = l.override ?? OVERRIDE;
  const base = l.base ?? BASE;
  w('root/incoming/docker-compose.ci.yml', override);
  if (l.pin !== null) w('root/incoming/docker-compose.ci.yml.sha256', `${l.pin ?? sha(override)}  docker-compose.ci.yml\n`);
  w('root/ci-src/infra/supabase/docker-compose.yml', base);
  if (l.installedOverride !== undefined) w('root/ci-stack/docker-compose.ci.yml', l.installedOverride);
  if (l.installedBase !== undefined) w('root/ci-stack/docker-compose.yml', l.installedBase);
  const run = (call: string, env: Record<string, string> = {}) =>
    spawnSync(BASH!, ['-s'], { cwd: dir, input: `${PREAMBLE}\n${call}\n`, encoding: 'utf8', env: { ...process.env, ...env } });
  return { dir, run, file: (rel: string) => join(dir, rel), w };
}

describe.skipIf(!BASH)('compose installation and verification (bash)', () => {
  it('installs the pinned override and the reviewed base atomically, LF only, no temp files left', () => {
    const crlf = OVERRIDE.replaceAll('\n', '\r\n');
    const s = sandbox({ override: crlf, pin: sha(OVERRIDE), base: BASE.replaceAll('\n', '\r\n') });
    const r = s.run('install_ci_compose');
    expect(r.status, r.stderr).toBe(0);
    expect(readFileSync(s.file('root/ci-stack/docker-compose.ci.yml'), 'utf8')).toBe(OVERRIDE);
    expect(readFileSync(s.file('root/ci-stack/docker-compose.yml'), 'utf8')).toBe(BASE);
    expect(readdirSync(s.file('root/ci-stack')).filter((f) => f.startsWith('.'))).toEqual([]);
  });

  it('CI does not start with the old Compose file: an outdated installed override is refused by every compose call', () => {
    const s = sandbox({ installedOverride: 'services: {}\n', installedBase: BASE });
    s.w('root/ci-stack/.env', 'X=1\n');
    const r = s.run('docker() { echo "$*" >> "$ROOT/calls.log"; }\nDC up -d db');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('is outdated');
    expect(existsSync(s.file('root/calls.log'))).toBe(false); // docker was never invoked
  });

  it('refuses a stale base compose in ci-stack/ as well', () => {
    const s = sandbox({ installedOverride: OVERRIDE, installedBase: `${BASE}\n# drift\n` });
    const r = s.run('require_current_compose');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('differs from the reviewed');
  });

  it('accepts the current files, and then DC runs exactly `compose -p vpslocalappshablon-ci -f base -f override --env-file .env`', () => {
    const s = sandbox({ installedOverride: OVERRIDE, installedBase: BASE });
    // The operator's shell points compose at the live project and file; the script must ignore both.
    const r = s.run('docker() { echo "$* [${COMPOSE_PROJECT_NAME:-}|${COMPOSE_FILE:-}]" >> "$ROOT/calls.log"; }\nDC --profile mailtest up -d db', {
      COMPOSE_PROJECT_NAME: 'vpslocalappshablon',
      COMPOSE_FILE: '/opt/vpslocalappshablon/supabase/docker-compose.yml',
    });
    expect(r.status, r.stderr).toBe(0);
    const calls = readFileSync(s.file('root/calls.log'), 'utf8').trim().split('\n');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatch(/^compose -p vpslocalappshablon-ci -f \S+\/root\/ci-stack\/docker-compose\.yml -f \S+\/root\/ci-stack\/docker-compose\.ci\.yml --env-file \S+\/root\/ci-stack\/\.env --profile mailtest up -d db \[\|\]$/);
  });

  it('the SHA-256 of the override is checked: a file that differs from its pin is not installed (and nothing is replaced)', () => {
    const s = sandbox({ override: `${OVERRIDE}\n# tampered\n`, pin: sha(OVERRIDE), installedOverride: 'previous\n', installedBase: 'previous-base\n' });
    const r = s.run('install_ci_compose');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('does not match its pinned SHA-256');
    expect(readFileSync(s.file('root/ci-stack/docker-compose.ci.yml'), 'utf8')).toBe('previous\n');
    expect(readFileSync(s.file('root/ci-stack/docker-compose.yml'), 'utf8')).toBe('previous-base\n');
  });

  it('a missing or malformed pin stops the preparation', () => {
    const missing = sandbox({ pin: null }).run('install_ci_compose');
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toContain('docker-compose.ci.yml.sha256 is missing');
    const malformed = sandbox({ pin: 'not-a-hash' }).run('install_ci_compose');
    expect(malformed.status).not.toBe(0);
    expect(malformed.stderr).toContain('does not contain a SHA-256');
  });

  it('a missing override source stops the preparation before ci-stack/ is touched', () => {
    const s = sandbox();
    rmSync(s.file('root/incoming/docker-compose.ci.yml'));
    const r = s.run('install_ci_compose');
    expect(r.status).not.toBe(0);
    expect(existsSync(s.file('root/ci-stack/docker-compose.ci.yml'))).toBe(false);
  });
});

describe.skipIf(!BASH)('the CI .env is required (bash)', () => {
  it('check_ci_env stops when ci-stack/.env does not exist, and never creates it', () => {
    const s = sandbox();
    s.w('root/supabase/.env', 'LIVE=1\n');
    const r = s.run('check_ci_env');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('does not exist');
    expect(existsSync(s.file('root/ci-stack/.env'))).toBe(false);
  });

  it('check_ci_env stops when the live .env cannot be read (it could not be proven that the secrets differ)', () => {
    const s = sandbox();
    s.w('root/ci-stack/.env', 'COMPOSE_PROJECT_NAME=vpslocalappshablon-ci\n');
    const r = s.run('check_ci_env');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/live \.env cannot be read|must have mode 600/);
  });
});

describe.skipIf(!BASH)('reset needs a verified cold copy of the same database (bash)', () => {
  const sysidBytes = (id: bigint) => {
    const b = Buffer.alloc(16);
    b.writeBigUInt64LE(id);
    return b;
  };
  function withBackup(opts: { backupId?: bigint; liveId?: bigint; corrupt?: boolean; manifest?: boolean } = {}) {
    const s = sandbox();
    const control = sysidBytes(opts.backupId ?? 7712724465296568354n);
    mkdirSync(s.file('root/ci-backups/b1/data/global'), { recursive: true });
    writeFileSync(s.file('root/ci-backups/b1/data/global/pg_control'), control);
    if (opts.manifest !== false) writeFileSync(s.file('root/ci-backups/b1/SHA256SUMS'), `${createHash('sha256').update(control).digest('hex')}  data/global/pg_control\n`);
    if (opts.corrupt) writeFileSync(s.file('root/ci-backups/b1/data/global/pg_control'), sysidBytes(1n));
    mkdirSync(s.file('root/ci-stack/volumes/db/data/global'), { recursive: true });
    writeFileSync(s.file('root/ci-stack/volumes/db/data/global/pg_control'), sysidBytes(opts.liveId ?? 7712724465296568354n));
    return s;
  }

  it('is refused without CI_RESET_BACKUP, outside ci-backups, without a manifest, with a corrupt copy, or for another cluster', () => {
    expect(withBackup().run('check_reset_backup').stderr).toContain('CI_RESET_BACKUP');
    expect(withBackup().run('CI_RESET_BACKUP="$ROOT/ci-stack" check_reset_backup').stderr).toContain('inside');
    expect(withBackup({ manifest: false }).run('CI_RESET_BACKUP="$ROOT/ci-backups/b1" check_reset_backup').stderr).toContain('SHA256SUMS is missing');
    expect(withBackup({ corrupt: true }).run('CI_RESET_BACKUP="$ROOT/ci-backups/b1" check_reset_backup').stderr).toContain('does not match its SHA256SUMS');
    const other = withBackup({ liveId: 42n }).run('CI_RESET_BACKUP="$ROOT/ci-backups/b1" check_reset_backup');
    expect(other.status).not.toBe(0);
    expect(other.stderr).toContain('different database cluster');
  });

  it('is accepted only for a verified copy of the same cluster', () => {
    const r = withBackup().run('CI_RESET_BACKUP="$ROOT/ci-backups/b1" check_reset_backup');
    expect(r.status, r.stderr).toBe(0);
  });

  it('the test runner refuses to run outside a CPUQuota=40% scope', () => {
    const r = sandbox().run('ensure_runner_limit test', { CI_RUNNER_LIMITED: '1' });
    expect(r.status).not.toBe(0);
  });
});

// ---- the merged configuration as Docker renders it (no containers, no daemon needed) ------------------------------------
const dockerCompose = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' }).status === 0;
describe.skipIf(!dockerCompose)('docker compose config (placeholder variables only)', () => {
  it('renders project vpslocalappshablon-ci with the budget of the CI stack', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ci-compose-config-'));
    dirs.push(dir);
    writeFileSync(join(dir, 'docker-compose.yml'), BASE);
    writeFileSync(join(dir, 'docker-compose.ci.yml'), OVERRIDE);
    writeFileSync(join(dir, 'functions.env'), read('infra/supabase/functions.env.example'));
    writeFileSync(join(dir, '.env'), `${read('infra/supabase/.env.example')}\nPG_SHARED_BUFFERS=256MB\n`);
    const r = spawnSync(
      'docker',
      ['compose', '-p', 'vpslocalappshablon-ci', '-f', join(dir, 'docker-compose.yml'), '-f', join(dir, 'docker-compose.ci.yml'), '--env-file', join(dir, '.env'), '--profile', 'mailtest', 'config', '--format', 'json'],
      { encoding: 'utf8', cwd: dir },
    );
    expect(r.status, r.stderr.replace(/\S*(KEY|SECRET|PASSWORD)\S*/gi, '<redacted>')).toBe(0);
    const config = JSON.parse(r.stdout) as { name: string; services: Record<string, { cpus?: number | string; mem_limit?: number | string; memswap_limit?: number | string; container_name?: string; command?: string[]; ports?: { host_ip?: string }[] }> };
    expect(config.name).toBe('vpslocalappshablon-ci');
    expect(Object.keys(config.services).sort()).toEqual([...upList].sort());
    const cpu = Object.values(config.services).reduce((sum, s) => sum + Number(s.cpus), 0);
    expect(cpu).toBeLessThanOrEqual(1.6 + 1e-9);
    const db = config.services.db;
    expect(Number(db?.mem_limit)).toBe(1024 ** 3);
    expect(Number(db?.memswap_limit)).toBe(1024 ** 3);
    expect(Number(db?.cpus)).toBe(0.65);
    expect(db?.command).toContain('shared_buffers=256MB');
    for (const [name, s] of Object.entries(config.services)) {
      expect(s.container_name, name).toMatch(/^(vpslocalappshablon-ci-|supabase_db_vpslocalappshablon$|supabase_edge_runtime_vpslocalappshablon$)/);
      for (const p of s.ports ?? []) expect(p.host_ip, `${name} published port`).toBe('127.0.0.1');
    }
  });
});
