import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  END_MARKER,
  MAX_ATTEMPTS,
  checkWrite,
  classifyChanges,
  decide,
  diffSnapshots,
  formatBoard,
  formatDecision,
  formatNextStep,
  globToRegExp,
  globWithin,
  globsOverlap,
  isComplete,
  loadLanes,
  matchesGlob,
  parseFrontMatter,
  parseList,
  readPulses,
  readWorld,
  refreshBaseline,
  waitCommand,
  writableGlobs,
  type Role,
  type Snapshot,
} from './multi-bridge.ts';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'mbridge-'));
  for (const d of ['tasks', 'reports', 'checks', 'reviews', 'proposals', 'requests', 'progress']) mkdirSync(join(root, d));
  writeFileSync(
    join(root, 'LANES.json'),
    JSON.stringify({
      lanes: {
        db: { title: 'DB', allow: ['supabase/**', 'tests/integration/**'] },
        admin: { title: 'Admin', allow: ['src/features/admin/**', 'src/domain/**'] },
        store: { title: 'Store', allow: ['src/features/storefront/**', 'src/domain/**'] },
      },
      resources: { 'ci-stack': 'one CI stack', shots: 'fixed port' },
    }),
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const put = (sub: string, name: string, meta: Record<string, string>, complete = true) =>
  writeFileSync(join(root, sub, name), `---\n${Object.entries(meta).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n\nbody\n${complete ? END_MARKER : ''}\n`);
const task = (id: string, meta: Record<string, string> = {}, slug = 'x') =>
  put('tasks', `${id}-${slug}.md`, { id, title: 'T', lane: 'admin', touches: `src/features/admin/${id}.ts`, ...meta });
const report = (id: string, a: number, slug = 'x') => put('reports', `${id}-${slug}.a${a}.md`, { task: id, attempt: String(a), result: 'done' });
const check = (id: string, a: number, slug = 'x') => put('checks', `${id}-${slug}.a${a}.md`, { task: id, attempt: String(a), check: 'pass' });
const review = (id: string, a: number, verdict: string, slug = 'x') => put('reviews', `${id}-${slug}.a${a}.md`, { task: id, attempt: String(a), verdict });
const as = (role: Role, lane: string | null = null) => decide(role, lane, readWorld(root));

describe('text helpers', () => {
  it('parses front matter with quotes and CRLF, and comma lists', () => {
    expect(parseFrontMatter('---\r\nlane: db\r\ntitle: "Hi: there"\r\n---\r\nbody')).toEqual({ lane: 'db', title: 'Hi: there' });
    expect(parseList(' a, b ,,c ')).toEqual(['a', 'b', 'c']);
    expect(parseList('none')).toEqual([]);
    expect(parseList(undefined)).toEqual([]);
    expect(isComplete(`x\n${END_MARKER}\n`)).toBe(true);
    expect(isComplete('x')).toBe(false);
  });
});

describe('globs', () => {
  it('matches * as one segment, ** as any depth, case-insensitively', () => {
    expect(matchesGlob('src/features/admin/**', 'src/features/admin/pages/A.tsx')).toBe(true);
    expect(matchesGlob('src/*.ts', 'src/a/b.ts')).toBe(false);
    expect(matchesGlob('**/*.test.ts', 'src/a/b.test.ts')).toBe(true);
    expect(matchesGlob('**/*.test.ts', 'b.test.ts')).toBe(true);
    expect(matchesGlob('SRC/A.ts', 'src\\a.ts')).toBe(true);
    expect(globToRegExp('a/b?.ts').test('a/bc.ts')).toBe(true);
  });
  it('overlap: exact for literals, conservative for two patterns', () => {
    expect(globsOverlap('src/a.ts', 'src/b.ts')).toBe(false);
    expect(globsOverlap('src/a.ts', 'src/**')).toBe(true);
    expect(globsOverlap('src/features/admin/**', 'src/features/storefront/**')).toBe(false);
    expect(globsOverlap('src/features/**', 'src/features/admin/**')).toBe(true);
    expect(globsOverlap('**', 'anything/x.ts')).toBe(true);
    expect(globsOverlap('src/a/*.ts', 'src/a/*.tsx')).toBe(true); // documented false positive: delays, never double-edits
  });
  it('a touch must sit inside the lane allow list', () => {
    expect(globWithin('src/features/admin/x.ts', ['src/features/admin/**'])).toBe(true);
    expect(globWithin('src/features/admin/**', ['src/features/admin/**'])).toBe(true);
    expect(globWithin('src/features/storefront/x.ts', ['src/features/admin/**'])).toBe(false);
    expect(globWithin('src/a/*.test.ts', ['**/*.test.ts'])).toBe(true);
  });
});

describe('mailbox parsing', () => {
  it('ignores unfinished and misnamed files and reports for unknown tasks', () => {
    put('tasks', '0100-x.md', { lane: 'db', touches: 'supabase/a.sql' }, false);
    put('tasks', 'bad.md', {});
    task('0101');
    put('reports', '0199-x.a1.md', {});
    const w = readWorld(root);
    expect(w.entries.map((e) => e.thread.id)).toEqual(['0101']);
    expect(w.ignored).toHaveLength(3);
  });
  it('loads lanes and flags a missing or broken LANES.json', () => {
    expect(Object.keys(loadLanes(root).lanes)).toEqual(['db', 'admin', 'store']);
    writeFileSync(join(root, 'LANES.json'), '{oops');
    expect(loadLanes(root).problems[0]).toContain('не разобран');
    rmSync(join(root, 'LANES.json'));
    expect(loadLanes(root).problems[0]).toContain('нет');
  });
});

describe('validation', () => {
  it('flags wrong lane, empty touches, touches outside allow, bad dependency, unknown resource, old number', () => {
    task('0100', { lane: 'nope' });
    task('0101', { touches: '' });
    task('0102', { touches: 'supabase/x.sql' });
    task('0103', { depends_on: '0199' });
    task('0104', { depends_on: '0104' });
    task('0105', { resources: 'gpu' });
    task('0106', { touches: 'src/{a,b}.ts' });
    task('0050');
    const p = Object.fromEntries(readWorld(root).entries.map((e) => [e.thread.id, e.problems.join(' | ')]));
    expect(p['0100']).toContain('не описана');
    expect(p['0101']).toContain('touches пуст');
    expect(p['0102']).toContain('вне allow');
    expect(p['0103']).toContain('такой задачи нет');
    expect(p['0104']).toContain('меньший номер');
    expect(p['0105']).toContain('ресурс');
    expect(p['0106']).toContain('скобки');
    expect(p['0050']).toContain('старым мостом');
  });
  it('a clean task has no problems; a barrier needs no touches', () => {
    task('0100');
    task('0101', { barrier: 'true', touches: '' });
    expect(readWorld(root).entries.map((e) => e.problems)).toEqual([[], []]);
  });
});

describe('phases', () => {
  it('walks work -> review -> closed(accept) and work -> review -> revise -> work', () => {
    task('0100');
    expect(readWorld(root).entries[0]).toMatchObject({ phase: 'work', attempt: 1 });
    report('0100', 1);
    expect(readWorld(root).entries[0]).toMatchObject({ phase: 'review', attempt: 1 });
    review('0100', 1, 'revise');
    expect(readWorld(root).entries[0]).toMatchObject({ phase: 'work', attempt: 2 });
    report('0100', 2);
    review('0100', 2, 'accept');
    expect(readWorld(root).entries[0]).toMatchObject({ phase: 'closed', outcome: 'accepted' });
  });
  it('verify: required puts the verifier between worker and lead, once per attempt', () => {
    task('0100', { verify: 'true' });
    report('0100', 1);
    expect(readWorld(root).entries[0]!.phase).toBe('check');
    check('0100', 1);
    expect(readWorld(root).entries[0]!.phase).toBe('review');
    review('0100', 1, 'revise');
    report('0100', 2);
    expect(readWorld(root).entries[0]!.phase).toBe('check');
  });
  it('closes by blocked, by exhausted attempts and by cancel (a0); escalate and unknown verdicts go to the human', () => {
    task('0100');
    report('0100', 1);
    review('0100', 1, 'blocked');
    expect(readWorld(root).entries[0]).toMatchObject({ phase: 'closed', outcome: 'blocked' });
    task('0101');
    for (let a = 1; a <= MAX_ATTEMPTS; a += 1) {
      report('0101', a);
      review('0101', a, 'revise');
    }
    expect(readWorld(root).entries[1]).toMatchObject({ phase: 'closed', outcome: 'exhausted' });
    task('0102');
    review('0102', 0, 'cancel');
    expect(readWorld(root).entries[2]).toMatchObject({ phase: 'closed', outcome: 'cancelled' });
    task('0103');
    report('0103', 1);
    review('0103', 1, 'escalate');
    expect(readWorld(root).entries[3]!.phase).toBe('human');
    task('0104');
    report('0104', 1);
    review('0104', 1, 'maybe');
    expect(readWorld(root).entries[4]!.reason).toContain('неизвестный вердикт');
  });
});

describe('scheduler', () => {
  it('tasks with disjoint touches run in parallel, in different lanes', () => {
    task('0100', { lane: 'admin', touches: 'src/features/admin/a.ts' });
    task('0101', { lane: 'store', touches: 'src/features/storefront/b.ts' });
    expect(as('worker', 'admin')).toMatchObject({ turn: 'go', taskId: '0100', write: 'agent-bridge-multi/reports/0100-x.a1.md' });
    expect(as('worker', 'store')).toMatchObject({ turn: 'go', taskId: '0101' });
  });
  it('overlapping touches: the lower number wins and the other waits until it is closed, not merely reported', () => {
    task('0100', { lane: 'admin', touches: 'src/domain/appearance.ts' });
    task('0101', { lane: 'store', touches: 'src/domain/appearance.ts' });
    expect(as('worker', 'store')).toMatchObject({ turn: 'wait' });
    expect(as('worker', 'store').reason).toContain('занято 0100');
    report('0100', 1);
    expect(as('worker', 'store').turn).toBe('wait');
    review('0100', 1, 'accept');
    expect(as('worker', 'store')).toMatchObject({ turn: 'go', taskId: '0101' });
  });
  it('shared resources serialize tasks even with disjoint files', () => {
    task('0100', { lane: 'db', touches: 'supabase/a.sql', resources: 'ci-stack' });
    task('0101', { lane: 'admin', touches: 'src/features/admin/a.ts', resources: 'ci-stack' });
    expect(as('worker', 'admin').turn).toBe('wait');
  });
  it('depends_on waits for acceptance; a failed dependency is lead work (cancel), not a silent hang', () => {
    task('0100', { lane: 'db', touches: 'supabase/a.sql' });
    task('0101', { lane: 'admin', depends_on: '0100' });
    expect(as('worker', 'admin').turn).toBe('wait');
    report('0100', 1);
    review('0100', 1, 'accept');
    expect(as('worker', 'admin')).toMatchObject({ turn: 'go', taskId: '0101' });
    expect(as('worker', 'admin').read).toContain('agent-bridge-multi/reports/0100-x.a1.md');
    rmSync(join(root, 'reviews', '0100-x.a1.md'));
    review('0100', 1, 'blocked');
    const lead = as('lead');
    expect(lead).toMatchObject({ turn: 'go', taskId: '0101', write: 'agent-bridge-multi/reviews/0101-x.a0.md' });
    expect(lead.reason).toContain('закрыта без результата');
    review('0101', 0, 'cancel');
    expect(as('lead').turn).toBe('go'); // nothing open -> plan next
  });
  it('a barrier waits for every earlier open task and holds back every later one', () => {
    task('0100', { lane: 'admin', touches: 'src/features/admin/a.ts' });
    task('0101', { lane: 'db', touches: '', barrier: 'true' });
    task('0102', { lane: 'store', touches: 'src/features/storefront/b.ts' });
    expect(as('worker', 'admin').turn).toBe('go');
    expect(as('worker', 'db').turn).toBe('wait');
    expect(as('worker', 'store').turn).toBe('wait');
    report('0100', 1);
    review('0100', 1, 'accept');
    expect(as('worker', 'db').turn).toBe('go');
    expect(as('worker', 'store').turn).toBe('wait');
    report('0101', 1);
    review('0101', 1, 'accept');
    expect(as('worker', 'store').turn).toBe('go');
  });
  it('a revise attempt brings the thread back to the same lane with the verdict to read', () => {
    task('0100');
    report('0100', 1);
    review('0100', 1, 'revise');
    expect(as('worker', 'admin')).toMatchObject({ turn: 'go', write: 'agent-bridge-multi/reports/0100-x.a2.md' });
    expect(as('worker', 'admin').read).toContain('agent-bridge-multi/reviews/0100-x.a1.md');
  });
});

describe('whose turn it is, per role', () => {
  it('empty mailbox: lead plans the first task, numbered from 0100', () => {
    const d = as('lead');
    expect(d).toMatchObject({ turn: 'go', taskId: null });
    expect(d.write).toBe('agent-bridge-multi/tasks/0100-<slug>.md');
    expect(as('worker', 'db').turn).toBe('wait');
    expect(as('verifier').turn).toBe('wait');
    expect(as('scout').turn).toBe('wait');
  });
  it('lead reviews the lowest-numbered report first and sees idle lanes', () => {
    task('0100');
    task('0101', { lane: 'store', touches: 'src/features/storefront/z.ts' });
    report('0101', 1);
    report('0100', 1);
    const d = as('lead');
    expect(d).toMatchObject({ turn: 'go', taskId: '0100', write: 'agent-bridge-multi/reviews/0100-x.a1.md' });
    expect(d.notes.join(' ')).toContain('db');
  });
  it('lead waits while tasks are in flight; the verifier takes checks before the lead sees them', () => {
    task('0100', { verify: 'true' });
    expect(as('lead').turn).toBe('wait');
    report('0100', 1);
    expect(as('lead').turn).toBe('wait');
    expect(as('verifier')).toMatchObject({ turn: 'go', taskId: '0100', write: 'agent-bridge-multi/checks/0100-x.a1.md' });
    check('0100', 1);
    expect(as('verifier').turn).toBe('wait');
    expect(as('lead')).toMatchObject({ turn: 'go', taskId: '0100' });
    expect(as('lead').read).toContain('agent-bridge-multi/checks/0100-x.a1.md');
  });
  it('after all tasks close the lead gets the next number and a note about tasks closed without result', () => {
    task('0100');
    report('0100', 1);
    review('0100', 1, 'blocked');
    const d = as('lead');
    expect(d.write).toBe('agent-bridge-multi/tasks/0101-<slug>.md');
    expect(d.notes.join(' ')).toContain('0100 (blocked)');
  });
  it('scout answers each request once', () => {
    put('requests', '001-ideas.md', { request: '001' });
    expect(as('scout')).toMatchObject({ turn: 'go', write: 'agent-bridge-multi/proposals/001-ideas.md' });
    put('proposals', '001-ideas.md', { request: '001' });
    expect(as('scout').turn).toBe('wait');
  });
  it('worker needs a known lane', () => {
    expect(as('worker').reason).toContain('--lane');
    expect(as('worker', 'ghost').reason).toContain('не описана');
  });
  it('STOP, DONE and escalate hand the turn to the human for every role', () => {
    task('0100');
    writeFileSync(join(root, 'STOP'), '');
    for (const r of ['lead', 'worker', 'verifier', 'scout'] as const) expect(as(r, 'admin').turn).toBe('human');
    rmSync(join(root, 'STOP'));
    writeFileSync(join(root, 'DONE'), '');
    expect(as('worker', 'admin').turn).toBe('human');
    rmSync(join(root, 'DONE'));
    report('0100', 1);
    review('0100', 1, 'escalate');
    expect(as('lead').turn).toBe('human');
    expect(as('worker', 'admin').turn).toBe('human');
  });
});

describe('output for agents', () => {
  it('the closing line is an order with the exact command for the role and lane', () => {
    expect(waitCommand('worker', 'db')).toBe('pnpm mbridge:wait --role worker --lane db');
    expect(waitCommand('lead', null)).toBe('pnpm mbridge:wait --role lead');
    const d = as('worker', 'db');
    expect(formatNextStep(d)).toContain('pnpm mbridge:wait --role worker --lane db');
    expect(formatNextStep(d)).toContain('БЕЗ ОСТАНОВКИ');
    expect(formatDecision(d)).toContain('НЕ ВАШ ХОД');
    writeFileSync(join(root, 'STOP'), '');
    expect(formatNextStep(as('lead'))).toContain('писать владельцу');
  });
  it('the board lists every task with its state and the pulses', () => {
    task('0100');
    task('0101', { touches: 'src/features/admin/0100.ts' });
    writeFileSync(join(root, 'progress', 'admin.md'), '10:00 тест\n');
    const text = formatBoard(readWorld(root), readPulses(root));
    expect(text).toContain('0100 x [admin] — в работе у lane admin');
    expect(text).toContain('занято задачей 0100');
    expect(text).toContain('admin: 0 мин назад');
  });
  it('a pulse older than 45 minutes is marked as possibly dead', () => {
    const file = join(root, 'progress', 'db.md');
    writeFileSync(file, 'старое\n');
    const old = new Date(Date.now() - 90 * 60_000);
    utimesSync(file, old, old);
    const [p] = readPulses(root);
    expect(p!.ageMinutes).toBeGreaterThanOrEqual(89);
  });
});

describe('write guard', () => {
  const entries = () => readWorld(root).entries;
  it('a worker may write only the touches of its runnable task, its report and its pulse', () => {
    task('0100', { lane: 'admin', touches: 'src/features/admin/a.ts, src/domain/**' });
    task('0101', { lane: 'store', touches: 'src/domain/x.ts' });
    const e = entries();
    expect(checkWrite('src/features/admin/a.ts', 'worker', 'admin', e).allow).toBe(true);
    expect(checkWrite('src/domain/y.ts', 'worker', 'admin', e).allow).toBe(true);
    expect(checkWrite('agent-bridge-multi/reports/0100-x.a2.md', 'worker', 'admin', e).allow).toBe(true);
    expect(checkWrite('agent-bridge-multi/progress/admin.md', 'worker', 'admin', e).allow).toBe(true);
    expect(checkWrite('src/features/admin/other.ts', 'worker', 'admin', e).allow).toBe(false);
    expect(checkWrite('agent-bridge-multi/reports/0101-x.a1.md', 'worker', 'admin', e).allow).toBe(false);
    // 0101 is blocked by 0100 (src/domain/**), so its lane may not write yet
    const blocked = checkWrite('src/domain/x.ts', 'worker', 'store', e);
    expect(blocked.allow).toBe(false);
    expect(blocked.reason).toContain('нет задачи');
  });
  it('a task in review or closed releases the write permission', () => {
    task('0100');
    report('0100', 1);
    expect(checkWrite('src/features/admin/0100.ts', 'worker', 'admin', entries()).allow).toBe(false);
  });
  it('every role is fenced to its own mailbox folders; nobody touches rules, the old bridge, secrets or protocol files', () => {
    const e = entries();
    expect(checkWrite('agent-bridge-multi/tasks/0100-a.md', 'lead', null, e).allow).toBe(true);
    expect(checkWrite('src/x.ts', 'lead', null, e).allow).toBe(false);
    expect(checkWrite('agent-bridge-multi/reports/0100-x.a1.md', 'lead', null, e).allow).toBe(false);
    expect(checkWrite('agent-bridge-multi/checks/0100-x.a1.md', 'verifier', null, e).allow).toBe(true);
    expect(checkWrite('src/x.ts', 'verifier', null, e).allow).toBe(false);
    expect(checkWrite('agent-bridge-multi/proposals/001-a.md', 'scout', null, e).allow).toBe(true);
    for (const p of ['CLAUDE.md', 'AGENTS.md', '.claude/rules/vps-safety.md', '.env', 'supabase/.env.local', '.git/config', 'agent-bridge/GOALS.md', 'agent-bridge-multi/LANES.json', 'agent-bridge-multi/ROLE-LEAD.md', 'agent-bridge-multi/README.md']) {
      expect(checkWrite(p, 'lead', null, e).allow, p).toBe(false);
    }
    task('0100', { touches: 'CLAUDE.md, agent-bridge/GOALS.md' });
    expect(checkWrite('CLAUDE.md', 'worker', 'admin', entries()).allow).toBe(false);
    expect(writableGlobs('worker', null, e)).toEqual([]);
  });
  it('paths that escape the repository are refused', () => {
    for (const p of ['../x', '..', 'C:/x/y.ts', '/etc/passwd', '']) expect(checkWrite(p, 'lead', null, []).allow, p).toBe(false);
  });
});

describe('audit of the shared tree', () => {
  const snap = (o: Record<string, string>): Snapshot => new Map(Object.entries(o));
  it('a path is changed when its hash differs from the baseline; "absent" means committed', () => {
    const base = snap({ 'a.ts': 'h1', 'gone.ts': 'h2' });
    const cur = snap({ 'a.ts': 'h1', 'b.ts': 'h3', 'c.ts': 'DELETED' });
    expect(diffSnapshots(base, cur)).toEqual(['b.ts', 'c.ts', 'gone.ts']);
    expect(diffSnapshots(snap({}), snap({}))).toEqual([]);
  });
  it('changes under an open task are covered; everything else (except the mailbox) is a violation', () => {
    task('0100', { touches: 'src/features/admin/a.ts' });
    task('0101', { touches: 'src/domain/**', lane: 'admin' });
    const r = classifyChanges(['src/features/admin/a.ts', 'src/domain/x.ts', 'src/lib/y.ts', 'agent-bridge-multi/tasks/0102-z.md'], readWorld(root).entries);
    expect(r.covered).toEqual({ 'src/features/admin/a.ts': ['0100'], 'src/domain/x.ts': ['0101'] });
    expect(r.violations).toEqual(['src/lib/y.ts']);
  });
  it('a closed task stops covering its files, so a late edit is caught', () => {
    task('0100', { touches: 'src/features/admin/a.ts' });
    report('0100', 1);
    review('0100', 1, 'accept');
    expect(classifyChanges(['src/features/admin/a.ts'], readWorld(root).entries).violations).toEqual(['src/features/admin/a.ts']);
  });
  it('refreshing the baseline absorbs unclaimed changes but keeps in-flight ones visible', () => {
    const old = snap({ 'old.ts': 'h0' });
    const cur = snap({ 'old.ts': 'h0', 'done.ts': 'h1', 'flight.ts': 'h2', 'reverted.ts': 'HEAD' });
    const next = refreshBaseline(old, cur, (p) => p === 'flight.ts');
    expect(next.get('done.ts')).toBe('h1');
    expect(next.has('flight.ts')).toBe(false);
    expect(diffSnapshots(next, cur)).toEqual(['flight.ts']);
  });
});
