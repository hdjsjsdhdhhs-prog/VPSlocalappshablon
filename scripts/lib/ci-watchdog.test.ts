// Guards for the CI safety watchdog (infra/scripts/ci-watchdog.sh). Nothing here touches Docker or a server: the script is read as
// text, and its pure decision function wd_decide is driven with made-up numbers in bash (the script is fed to `bash -s` on stdin,
// so its main part, which only runs when the file is executed, never starts).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codeLines, extractBashFunction } from './ci-compose';
import { REPO_ROOT } from './edge-functions';

const read = (rel: string) => readFileSync(join(REPO_ROOT, rel), 'utf8').replaceAll('\r', '');
const WATCHDOG = read('infra/scripts/ci-watchdog.sh');
const SYNC = read('infra/scripts/ci-sync-src.sh');
const code = codeLines(WATCHDOG);

function findBash(): string | null {
  const candidates = [process.env.CI_TEST_BASH, 'C:\\Program Files\\Git\\bin\\bash.exe', 'bash'].filter((c): c is string => !!c);
  for (const bash of candidates) {
    const r = spawnSync(bash, ['-c', 'command -v awk sed >/dev/null && echo ok'], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim() === 'ok') return bash;
  }
  return null;
}
const BASH = findBash();

// One sample = "<t> <MemAvailable MB> <load5> <oom kernel new> <oom docker new> <prod lost> <prod unhealthy> <real url new>".
// A fresh shell per scenario; the state (the start of the load excursion) lives across the calls of one scenario.
const HEALTHY = { mem: 5000, load5: '2.00', oomk: 0, oomd: 0, lost: 0, unh: 0, real: 0 };
type Value = number | string; // '?' stands for a measurement that could not be read
type Sample = { t: number; mem?: Value; load5?: Value; oomk?: Value; oomd?: Value; lost?: Value; unh?: Value; real?: Value };
type Verdict = { stop: boolean; reason: string };

function decide(samples: Sample[]): Verdict[] {
  const rows = samples.map((s) => {
    const x = { ...HEALTHY, ...s };
    return `${x.t} ${x.mem} ${x.load5} ${x.oomk} ${x.oomd} ${x.lost} ${x.unh} ${x.real}`;
  });
  const driver = [
    'while read -r t mem l5 ok od lost unh real; do',
    '  if wd_decide "$t" "$mem" "$l5" "$ok" "$od" "$lost" "$unh" "$real"; then echo "STOP|$WD_REASON"; else echo "OK|"; fi',
    'done <<\'ROWS\'',
    ...rows,
    'ROWS',
  ].join('\n');
  const r = spawnSync(BASH!, ['-s'], { input: `${WATCHDOG}\n${driver}\n`, encoding: 'utf8' });
  expect(r.status, r.stderr).toBe(0);
  return r.stdout
    .trim()
    .split('\n')
    .map((l) => ({ stop: l.startsWith('STOP|'), reason: l.slice(l.indexOf('|') + 1).trim() }));
}
const stops = (v: Verdict[]) => v.map((x) => x.stop);
const over = (t: number, load5 = '4.01'): Sample => ({ t, load5 });

describe('thresholds are constants of the script, not environment variables', () => {
  it('load5 limit is exactly 4.0 (never higher) with a 30 s hold; MemAvailable minimum is 1.5 GiB', () => {
    expect(WATCHDOG).toMatch(/^WD_LOAD5_MAX=4\.0$/m);
    expect(WATCHDOG).toMatch(/^WD_LOAD5_HOLD_SEC=30$/m);
    expect(WATCHDOG).toMatch(/^WD_MEM_MIN_MB=1536$/m);
    expect(code.filter((l) => /^WD_(LOAD5_MAX|LOAD5_HOLD_SEC|MEM_MIN_MB)=.*\$/.test(l))).toEqual([]); // no ${VAR:-default}: the environment cannot change them
    expect(Number(/^WD_LOAD5_MAX=(\S+)$/m.exec(WATCHDOG)?.[1])).toBeLessThanOrEqual(4.0);
  });

  it('the production projects and the one stop action are the expected ones', () => {
    expect(WATCHDOG).toMatch(/^WD_CI_PROJECT=vpslocalappshablon-ci$/m);
    expect(WATCHDOG).toMatch(/^WD_PROD_PROJECT=vpslocalappshablon$/m);
    expect(WATCHDOG).toMatch(/^WD_STACK=\$WD_ROOT\/scripts\/ci-stack\.sh$/m);
    expect(code.filter((l) => /"\$WD_STACK"/.test(l))).toHaveLength(1);
    expect(code.find((l) => /"\$WD_STACK"/.test(l))).toContain('"$WD_STACK" stop');
  });
});

describe.skipIf(!BASH)('the stop decision (bash)', () => {
  it('the script is valid bash', () => {
    const r = spawnSync(BASH!, ['-n'], { input: WATCHDOG, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
  });

  it('a healthy host never stops the CI', () => {
    expect(stops(decide([0, 10, 20, 30, 40, 100].map((t) => ({ t }))))).toEqual([false, false, false, false, false, false]);
  });

  it('load5 of 3.51 (the old limit that stopped the last run) and exactly 4.0 do not stop, however long they last', () => {
    expect(stops(decide([0, 10, 20, 30, 60, 300, 900].map((t) => ({ t, load5: '3.51' }))))).not.toContain(true);
    expect(stops(decide([0, 10, 20, 30, 60, 300, 900].map((t) => ({ t, load5: '4.00' }))))).not.toContain(true);
    expect(stops(decide([0, 10, 20, 30, 60, 300, 900].map((t) => ({ t, load5: '4.0' }))))).not.toContain(true);
  });

  it('load5 above 4.0 stops only after 30 uninterrupted seconds', () => {
    const v = decide([over(0), over(10), over(20), over(29), over(30), over(40)]);
    expect(stops(v)).toEqual([false, false, false, false, true, true]);
    expect(v[4]?.reason).toMatch(/load5 4\.01 > 4\.0 for 30s/);
  });

  it('a sample at or below 4.0 restarts the 30 s count', () => {
    const v = decide([over(0), over(10), over(20), { t: 25, load5: '4.00' }, over(30), over(40), over(50), over(59), over(60)]);
    expect(stops(v)).toEqual([false, false, false, false, false, false, false, false, true]);
  });

  it('a single sample above 4.0 (like the 3.51 spike) never stops by itself, a huge one neither', () => {
    expect(stops(decide([{ t: 0 }, over(10, '4.54'), { t: 20 }, over(30, '12.0'), { t: 40 }]))).not.toContain(true);
  });

  it.each([
    ['MemAvailable below 1.5 GiB', { mem: 1535 }, /MemAvailable 1535MB/],
    ['a kernel OOM', { oomk: 1 }, /kernel OOM/],
    ['an OOM-killed CI container', { oomd: 1 }, /OOM-killed/],
    ['an unhealthy production container', { unh: 1 }, /unhealthy production/],
    ['a production container that is no longer running', { lost: 1 }, /production containers not running/],
    ['a production URL / the real Telegram API in the CI logs', { real: 1 }, /production URL or real Telegram API/],
    ['an unreadable MemAvailable', { mem: '?' }, /could not be read/],
    ['an unreadable load5', { load5: '?' }, /load5 could not be read/],
    ['an unreadable OOM counter', { oomk: '?' }, /could not be read/],
  ])('%s stops IMMEDIATELY, without any hold time', (_name, sample, reason) => {
    const v = decide([{ t: 0 }, { t: 10, ...sample }]);
    expect(stops(v)).toEqual([false, true]);
    expect(v[1]?.reason).toMatch(reason);
  });

  it('exactly 1.5 GiB MemAvailable is still allowed', () => {
    expect(stops(decide([{ t: 0, mem: 1536 }]))).toEqual([false]);
  });

  it.each([
    ['MemAvailable', { mem: 1000 }],
    ['a kernel OOM', { oomk: 1 }],
    ['a container OOM', { oomd: 2 }],
    ['an unhealthy production container', { unh: 1 }],
    ['a lost production container', { lost: 1 }],
    ['a production URL', { real: 3 }],
  ] as const)('%s while load5 is above 4.0 for only 1 s: stops at once, the 30 s hold does not apply to it', (_name, critical) => {
    const v = decide([over(0), { t: 1, load5: '4.01', ...critical }]);
    expect(stops(v)).toEqual([false, true]);
    expect(v[1]?.reason).not.toMatch(/^load5/);
  });

  it('a critical condition is reported before the load when both hold', () => {
    const v = decide([over(0), over(40, '9.0'), { t: 41, load5: '9.0', mem: 100 }]);
    expect(stops(v)).toEqual([false, true, true]);
    expect(v[1]?.reason).toMatch(/^load5/);
    expect(v[2]?.reason).toMatch(/^MemAvailable/);
  });
});

describe('the hold time belongs to the load check alone (static)', () => {
  const fn = extractBashFunction(WATCHDOG, 'wd_decide');
  const lines = fn.split('\n');
  const at = (re: RegExp) => lines.findIndex((l) => re.test(l));

  it('WD_LOAD5_HOLD_SEC appears once inside wd_decide, after every immediate condition has returned', () => {
    expect(fn.match(/WD_LOAD5_HOLD_SEC/g)).toHaveLength(2); // the comparison and the message of the same branch
    const hold = at(/WD_LOAD5_HOLD_SEC/);
    for (const re of [/WD_MEM_MIN_MB/, /oomk" -gt 0/, /oomd" -gt 0/, /unh" -gt 0/, /lost" -gt 0/, /real" -gt 0/]) {
      const i = at(re);
      expect(i, String(re)).toBeGreaterThan(0);
      expect(i, String(re)).toBeLessThan(hold);
      expect(lines[i], String(re)).toContain('return 0');
    }
  });

  it('every immediate condition returns on its own line, none of them touches the hold variable', () => {
    for (const re of [/WD_MEM_MIN_MB/, /oomk" -gt 0/, /oomd" -gt 0/, /unh" -gt 0/, /lost" -gt 0/, /real" -gt 0/]) {
      expect(lines[at(re)]).not.toContain('WD_LOAD_OVER_SINCE');
    }
  });

  it('an unreadable sensor stops (fail closed) in the loop and in the decision', () => {
    expect(fn).toContain('fail closed');
    expect(extractBashFunction(WATCHDOG, 'wd_run')).toContain('a sensor failed (fail closed)');
  });
});

describe('the watchdog only observes production and stops only the CI project (static)', () => {
  it('uses no docker command that changes anything, and no kill/systemctl', () => {
    expect(code.filter((l) => /\bdocker\s+(stop|rm|kill|restart|start|exec|run|compose|volume|system|network|create|pull|update|pause|cp|commit)\b/.test(l))).toEqual([]);
    // as commands (start of a line or after ; & | ( ` $( ), not as a word inside a grep pattern such as 'oom-kill'
    expect(code.filter((l) => /(^|[;&|(`]|\$\()\s*(kill|pkill|killall|systemctl|ufw|iptables|rm|mv|chmod|chown|sed\s+-i)\s/.test(l))).toEqual([]);
    expect(code.filter((l) => /\bdown\b|prune|reset|\bdocker\b[^|;]*\s-v\b/.test(l) && !/^\s*echo|printf|usage/.test(l))).toEqual([]);
  });

  it('every docker call is read-only: ps, inspect, logs, stats', () => {
    const verbs = code.flatMap((l) => [...l.matchAll(/\bdocker\s+([a-z]+)/g)].map((m) => m[1]));
    expect([...new Set(verbs)].sort()).toEqual(['inspect', 'logs', 'ps', 'stats']);
  });

  it('`docker stats` is never called without container ids (that would list every container of the host)', () => {
    const fn = extractBashFunction(WATCHDOG, 'wd_stats');
    expect(fn).toContain('[ -n "$ids" ] || return 0');
    expect(fn.indexOf('[ -n "$ids" ]')).toBeLessThan(fn.indexOf('docker stats'));
    expect(fn).toContain('--no-stream');
  });

  it('CI and production are told apart by the exact compose project label', () => {
    expect(extractBashFunction(WATCHDOG, 'wd_ci_ids')).toContain('label=com.docker.compose.project=$WD_CI_PROJECT');
    expect(extractBashFunction(WATCHDOG, 'wd_prod')).toContain('label=com.docker.compose.project=$WD_PROD_PROJECT');
    expect(extractBashFunction(WATCHDOG, 'wd_prod')).toContain('/\\(unhealthy\\)/'); // awk: "Up 4 days (unhealthy)", not "(health: starting)"
  });

  it('the production-URL expression has the real Telegram API and the hosted Supabase domain; the live domains are never printed', () => {
    expect(WATCHDOG).toContain('api\\.telegram\\.org');
    expect(WATCHDOG).toContain('\\.supabase\\.co');
    const init = extractBashFunction(WATCHDOG, 'wd_init');
    expect(init).toContain('WD_LIVE_ENV');
    expect(codeLines(init).filter((l) => /\becho\b|\bprintf\b/.test(l) && /\$d\b|\$\{d/.test(l))).toEqual([]);
  });

  it('the main part runs only when the file is executed, and it ends by itself (WD_MAX_SECONDS) without stopping anything', () => {
    expect(WATCHDOG).toContain('if [ "${BASH_SOURCE[0]:-}" = "$0" ]; then');
    expect(WATCHDOG).toMatch(/^WD_MAX_SECONDS=\d+$/m);
    expect(extractBashFunction(WATCHDOG, 'wd_run')).toContain('CI is NOT stopped');
  });
});

describe('ci-sync-src.sh delivers and installs the watchdog', () => {
  it('copies infra/scripts/*.sh to incoming/ (already the case) and installs ci-watchdog.sh next to ci-stack.sh on the VPS, root-only', () => {
    expect(SYNC).toContain('scp "${O[@]}" infra/scripts/*.sh');
    expect(SYNC).toContain('install -m 700 incoming/ci-watchdog.sh scripts/ci-watchdog.sh');
    expect(SYNC.indexOf('install -m 700 incoming/ci-watchdog.sh')).toBeGreaterThan(SYNC.indexOf('pnpm install --frozen-lockfile'));
  });
});
