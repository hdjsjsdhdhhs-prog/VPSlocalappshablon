import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  END_MARKER,
  MAX_ATTEMPTS,
  PROGRESS_FILE,
  PROGRESS_FRESH_MINUTES,
  doneRequested,
  formatAction,
  formatProgress,
  isComplete,
  nextAction,
  parseFrontMatter,
  readProgress,
  scanBridge,
  stopRequested,
} from './agent-bridge.ts';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'bridge-'));
  for (const d of ['tasks', 'reports', 'reviews']) mkdirSync(join(root, d));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const put = (sub: string, name: string, meta: Record<string, string>, complete = true) =>
  writeFileSync(
    join(root, sub, name),
    `---\n${Object.entries(meta).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n\nbody\n${complete ? END_MARKER : ''}\n`,
  );
const task = (id: string, slug = 'x') => put('tasks', `${id}-${slug}.md`, { id, title: 'T' });
const report = (id: string, a: number, result = 'done') => put('reports', `${id}-x.a${a}.md`, { task: id, attempt: String(a), result });
const review = (id: string, a: number, verdict: string) => put('reviews', `${id}-x.a${a}.md`, { task: id, attempt: String(a), verdict });
const act = () => nextAction(scanBridge(root).threads);

describe('mailbox parsing', () => {
  it('reads front matter, quotes and CRLF', () => {
    expect(parseFrontMatter('---\r\nid: 0001\r\ntitle: "Hi: there"\r\n---\r\nbody')).toEqual({ id: '0001', title: 'Hi: there' });
    expect(parseFrontMatter('no front matter')).toEqual({});
  });
  it('treats a file without the END marker as unfinished and ignores it', () => {
    expect(isComplete(`x\n${END_MARKER}\n`)).toBe(true);
    expect(isComplete('x')).toBe(false);
    put('tasks', '0001-x.md', { id: '0001' }, false);
    const { threads, ignored } = scanBridge(root);
    expect(threads).toEqual([]);
    expect(ignored[0]).toContain('0001-x.md');
  });
  it('reports misnamed files and reports for unknown tasks instead of silently dropping them', () => {
    task('0001');
    put('reports', 'bad-name.md', {});
    put('reports', '0009-x.a1.md', {});
    expect(scanBridge(root).ignored).toHaveLength(2);
  });
});

describe('whose turn it is', () => {
  it('empty mailbox: orchestrator plans task 0001', () => {
    const a = act();
    expect(a).toMatchObject({ turn: 'orchestrator', taskId: null });
    expect(a.write).toContain('0001-');
  });
  it('new task: executor, answers with report a1', () => {
    task('0001');
    expect(act()).toMatchObject({ turn: 'executor', taskId: '0001', write: 'agent-bridge/reports/0001-x.a1.md' });
  });
  it('report without review: orchestrator, answers with review a1 (a blocked report is reviewed too)', () => {
    task('0001');
    report('0001', 1, 'blocked');
    expect(act()).toMatchObject({ turn: 'orchestrator', write: 'agent-bridge/reviews/0001-x.a1.md' });
  });
  it('revise: executor, attempt 2', () => {
    task('0001');
    report('0001', 1);
    review('0001', 1, 'revise');
    expect(act()).toMatchObject({ turn: 'executor', write: 'agent-bridge/reports/0001-x.a2.md' });
    report('0001', 2);
    expect(act()).toMatchObject({ turn: 'orchestrator', write: 'agent-bridge/reviews/0001-x.a2.md' });
  });
  it('accept: orchestrator plans the next task; the next task goes to the executor', () => {
    task('0001');
    report('0001', 1);
    review('0001', 1, 'accept');
    expect(act()).toMatchObject({ turn: 'orchestrator', taskId: null });
    expect(act().write).toContain('0002-');
    task('0002');
    expect(act()).toMatchObject({ turn: 'executor', taskId: '0002' });
  });
  it.each(['escalate', 'something-else'])('verdict %s hands over to the human', (v) => {
    task('0001');
    report('0001', 1);
    review('0001', 1, v);
    expect(act()).toMatchObject({ turn: 'human', write: null });
  });
  it('blocked closes the task without stopping the run: the next task goes on and the orchestrator is reminded of the gap', () => {
    task('0001');
    report('0001', 1, 'blocked');
    review('0001', 1, 'blocked');
    expect(act()).toMatchObject({ turn: 'orchestrator', taskId: null });
    expect(act().reason).toContain('0001 (blocked');
    task('0002');
    expect(act()).toMatchObject({ turn: 'executor', taskId: '0002' });
  });
  it(`does not stop for the human after ${MAX_ATTEMPTS} revise verdicts: the orchestrator decides what to do`, () => {
    task('0001');
    for (let a = 1; a <= MAX_ATTEMPTS; a += 1) {
      report('0001', a);
      review('0001', a, 'revise');
    }
    expect(act()).toMatchObject({ turn: 'orchestrator', taskId: null });
    expect(act().reason).toContain('исчерпаны');
  });
  it('a closed-without-result task does not hide a later open one', () => {
    task('0001');
    report('0001', 1);
    review('0001', 1, 'blocked');
    task('0002');
    report('0002', 1);
    expect(act()).toMatchObject({ turn: 'orchestrator', taskId: '0002', write: 'agent-bridge/reviews/0002-x.a1.md' });
  });
  it('DONE and STOP markers are detected', () => {
    expect(doneRequested(root)).toBe(false);
    expect(stopRequested(root)).toBe(false);
    writeFileSync(join(root, 'DONE'), '');
    expect(doneRequested(root)).toBe(true);
    writeFileSync(join(root, 'STOP'), '');
    expect(stopRequested(root)).toBe(true);
  });
  it('formats the action only for the agent in turn', () => {
    task('0001');
    expect(formatAction(act(), 'executor')).toContain('ВАШ ХОД');
    expect(formatAction(act(), 'executor')).toContain('reports/0001-x.a1.md');
    expect(formatAction(act(), 'orchestrator')).toContain('НЕ ВАШ ХОД');
    expect(formatAction(act(), 'orchestrator')).not.toContain('создать');
  });
});

describe('the executor heartbeat (PROGRESS.md)', () => {
  const NOW = Date.parse('2026-12-02T12:00:00Z');
  const write = (text: string, minutesAgo: number) => {
    const file = join(root, PROGRESS_FILE);
    writeFileSync(file, text);
    const t = new Date(NOW - minutesAgo * 60_000);
    utimesSync(file, t, t);
  };

  it('is absent or empty: nothing to show', () => {
    expect(readProgress(root, NOW)).toBeNull();
    write('\n  \n', 1);
    expect(readProgress(root, NOW)).toBeNull();
  });
  it('reports its age and the tail of the notes, skipping blank lines', () => {
    write('# 0011\n\n11:00 бэкап ok\n11:05 release.sh запущен\n', 7);
    expect(readProgress(root, NOW, 2)).toEqual({ ageMinutes: 7, lines: ['11:00 бэкап ok', '11:05 release.sh запущен'] });
  });
  it('a fresh pulse says the executor is busy; an old one says the session may have died', () => {
    write('11:55 ci-stack.sh test идёт (≈20 мин)', 3);
    expect(formatProgress(readProgress(root, NOW)!)).toContain('это не молчание');
    write('11:55 ci-stack.sh test идёт (≈20 мин)', PROGRESS_FRESH_MINUTES + 1);
    expect(formatProgress(readProgress(root, NOW)!)).toContain('возможно, оборвалась');
  });
  it('shows only the last line unless the whole tail is asked for', () => {
    write('первая\nвторая\nтретья', 1);
    const p = readProgress(root, NOW)!;
    expect(formatProgress(p)).toContain('третья');
    expect(formatProgress(p)).not.toContain('первая');
    expect(formatProgress(p, true)).toContain('первая');
  });
  it('never changes whose turn it is and is not reported as an ignored file', () => {
    task('0001');
    write('что-то идёт', 1);
    expect(act()).toMatchObject({ turn: 'executor', taskId: '0001' });
    expect(scanBridge(root).ignored).toEqual([]);
  });
});
