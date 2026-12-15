import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { END_MARKER, type NextAction, currentAction, formatNextStep } from './agent-bridge.ts';
import { GIVE_UP_MINUTES, type HookState, MAX_BLOCKS, decideStop, detectRole, userTexts } from './agent-bridge-hook.ts';

const line = (o: unknown) => JSON.stringify(o);
const user = (content: unknown, extra: Record<string, unknown> = {}) => line({ type: 'user', message: { role: 'user', content }, ...extra });

const executorTurn: NextAction = { turn: 'executor', taskId: '0025', read: ['agent-bridge/tasks/0025-x.md'], write: 'agent-bridge/reports/0025-x.a1.md', reason: 'Задача 0025 ждёт исполнителя.' };
const orchestratorTurn: NextAction = { turn: 'orchestrator', taskId: '0025', read: ['a'], write: 'agent-bridge/reviews/0025-x.a1.md', reason: 'Отчёт ждёт проверки.' };
const human: NextAction = { turn: 'human', taskId: null, read: [], write: null, reason: 'DONE' };
const NOW = Date.UTC(2026, 11, 3, 12, 0, 0);

describe('role detection from the transcript', () => {
  it('reads the role from the first user message and skips tool results and meta entries', () => {
    const transcript = [
      user('<system-reminder>x</system-reminder>', { isMeta: true }),
      user([{ type: 'tool_result', content: 'Ты — ORCHESTRATOR' }]),
      user('Ты — EXECUTOR по протоколу agent-bridge. Задачи тебе ставит ORCHESTRATOR файлами.'),
    ].join('\n');
    expect(detectRole(userTexts(transcript))).toBe('executor');
  });
  it('does not mistake the executor for the orchestrator because its prompt names ORCHESTRATOR', () => {
    expect(detectRole(['Ты — EXECUTOR. Задачи ставит ORCHESTRATOR.'])).toBe('executor');
    expect(detectRole(['Ты — ORCHESTRATOR, главный в паре с исполнителем.'])).toBe('orchestrator');
  });
  it('understands the resume message and text blocks', () => {
    expect(detectRole(userTexts(user([{ type: 'text', text: 'Продолжай по протоколу agent-bridge: pnpm bridge:status --role orchestrator.' }])))).toBe('orchestrator');
  });
  it('leaves ordinary sessions alone (including the unfilled placeholder from KICKOFF.md)', () => {
    expect(detectRole(['почини баг в корзине'])).toBeNull();
    expect(detectRole(['pnpm bridge:status --role <executor|orchestrator>'])).toBeNull();
    expect(detectRole(userTexts('not json\n'))).toBeNull();
  });
});

describe('stop decision', () => {
  const decide = (role: 'executor' | 'orchestrator' | null, action: NextAction, prev: HookState | null = null, now = NOW, progress = null as { ageMinutes: number; lines: string[] } | null) =>
    decideStop({ role, action, progress, prev, now });

  it('refuses to stop when the turn is the other role: the agent must call bridge:wait', () => {
    const d = decide('executor', orchestratorTurn);
    expect(d.block).toBe(true);
    expect(d.reason).toContain('pnpm bridge:wait --role executor');
    expect(d.reason).toContain('600000');
  });
  it('refuses to stop on its own turn and names the files', () => {
    const d = decide('executor', executorTurn);
    expect(d.block).toBe(true);
    expect(d.reason).toContain('reports/0025-x.a1.md');
  });
  it('lets everybody stop on the owner turn (STOP / DONE / escalate) and ordinary sessions at any time', () => {
    expect(decide('executor', human).block).toBe(false);
    expect(decide('orchestrator', human).block).toBe(false);
    expect(decide(null, executorTurn).block).toBe(false);
  });
  it('counts refusals per unchanged mailbox state and gives up after MAX_BLOCKS', () => {
    let state: HookState | null = null;
    for (let i = 1; i <= MAX_BLOCKS; i++) {
      const d = decide('executor', orchestratorTurn, state);
      expect(d.block).toBe(true);
      state = d.state;
    }
    expect(decide('executor', orchestratorTurn, state).block).toBe(false);
  });
  it('resets the counters when the mailbox changes', () => {
    const exhausted: HookState = { fingerprint: 'old', since: NOW, blocks: MAX_BLOCKS };
    const d = decide('executor', orchestratorTurn, exhausted);
    expect(d.block).toBe(true);
    expect(d.state.blocks).toBe(1);
  });
  it('lets an agent report to the owner when the other side was silent for over an hour (the 6-timeouts rule)', () => {
    const first = decide('executor', orchestratorTurn);
    const later = NOW + (GIVE_UP_MINUTES + 1) * 60_000;
    expect(decide('executor', orchestratorTurn, first.state, later).block).toBe(false);
    expect(decide('executor', orchestratorTurn, first.state, NOW + 30 * 60_000).block).toBe(true);
  });
  it('keeps the orchestrator waiting while the executor pulse is fresh, however long that takes', () => {
    const first = decide('orchestrator', executorTurn);
    const later = NOW + 3 * 60 * 60_000;
    expect(decide('orchestrator', executorTurn, first.state, later, { ageMinutes: 5, lines: ['x'] }).block).toBe(true);
    expect(decide('orchestrator', executorTurn, first.state, later, { ageMinutes: 90, lines: ['x'] }).block).toBe(false);
  });
});

describe('mailbox integration', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'bridge-hook-'));
    for (const d of ['tasks', 'reports', 'reviews']) mkdirSync(join(root, d));
    writeFileSync(join(root, 'tasks', '0001-x.md'), `---\nid: 0001\n---\n\nbody\n${END_MARKER}\n`);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('currentAction honours STOP and DONE like bridge:status does', () => {
    expect(currentAction(root).action.turn).toBe('executor');
    writeFileSync(join(root, 'DONE'), '');
    expect(currentAction(root).action.turn).toBe('human');
    rmSync(join(root, 'DONE'));
    writeFileSync(join(root, 'STOP'), '');
    expect(currentAction(root).action.turn).toBe('human');
  });
});

describe('bridge:status closing instruction', () => {
  it('orders the waiting agent to call bridge:wait and not to write to the owner', () => {
    const text = formatNextStep(orchestratorTurn, 'executor');
    expect(text).toContain('pnpm bridge:wait --role executor');
    expect(text).toContain('Владельцу не пишите');
  });
  it('on its own turn tells to call bridge:wait right after writing the file', () => {
    expect(formatNextStep(executorTurn, 'executor')).toContain('В ТОМ ЖЕ ХОДЕ');
  });
  it('allows writing to the owner only on the owner turn', () => {
    expect(formatNextStep(human, 'executor')).toContain('можно писать владельцу');
  });
});
