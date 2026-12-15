/* Logic of the Claude Code `Stop` hook for agent-bridge (see scripts/agent-bridge-stop-hook.ts and agent-bridge/README.md).
 * Problem it solves: an agent that wrote its report/verdict ends the turn with a chat message ("done, run bridge:wait yourself")
 * instead of calling `pnpm bridge:wait`. Rules in text did not hold, so the harness itself returns the agent to the loop.
 * Pure functions only: no I/O here, so they are covered by agent-bridge-hook.test.ts. */
import { type NextAction, PROGRESS_FRESH_MINUTES, type Progress, type Role, waitCommand } from './agent-bridge.ts';

/** After this many refused stops in a row (nothing changed in the mailbox) the hook lets the agent stop: no endless loop. */
export const MAX_BLOCKS = 12;
/** Mirrors "6 timeouts of 540 s in a row" from the README: the other side is silent, the agent may report to the owner. */
export const GIVE_UP_MINUTES = 65;

export interface HookState {
  /** What the mailbox looked like at the last refused stop; a change (new task, new verdict, turn flip) resets the counters. */
  fingerprint: string;
  /** Epoch ms of the first stop attempt seen with this fingerprint. */
  since: number;
  blocks: number;
}

export interface StopDecision {
  block: boolean;
  /** Text returned to the agent when the stop is refused. */
  reason?: string;
  state: HookState;
}

/** Text of the first user messages of a Claude Code transcript (JSONL); tool results and meta entries are skipped. */
export function userTexts(transcript: string, limit = 6): string[] {
  const out: string[] = [];
  for (const line of transcript.split(/\r?\n/)) {
    if (out.length >= limit) break;
    if (!line.trim()) continue;
    let entry: { type?: string; isMeta?: boolean; isSidechain?: boolean; message?: { content?: unknown } };
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry.type !== 'user' || entry.isMeta || entry.isSidechain) continue;
    const content = entry.message?.content;
    const text =
      typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? content
              .filter((b): b is { type: 'text'; text: string } => typeof b === 'object' && b !== null && (b as { type?: string }).type === 'text' && typeof (b as { text?: unknown }).text === 'string')
              .map((b) => b.text)
              .join('\n')
          : '';
    if (text.trim()) out.push(text);
  }
  return out;
}

/**
 * The role a session was given by its first message ("Ты — EXECUTOR по протоколу agent-bridge…" or the resume message
 * "Продолжай … --role executor"). null = an ordinary session: the hook must not touch it.
 * The role words alone are not enough: the executor's prompt also mentions ORCHESTRATOR.
 */
export function detectRole(texts: string[]): Role | null {
  for (const t of texts) {
    const assigned = /(?:Ты|You)\s*[—–-]\s*(EXECUTOR|ORCHESTRATOR)\b/.exec(t);
    if (assigned) return assigned[1]!.toLowerCase() as Role;
    const flag = /--role[ =](executor|orchestrator)\b/i.exec(t);
    if (flag) return flag[1]!.toLowerCase() as Role;
  }
  return null;
}

export const fingerprintOf = (a: NextAction) => [a.turn, a.taskId ?? '-', a.write ?? '-', a.reason].join('|');

export function stopReason(a: NextAction, role: Role, n: number): string {
  const tail = `(напоминание ${n} из ${MAX_BLOCKS}; хук agent-bridge не пускает остановку, пока ход не у владельца)`;
  if (a.turn === role) {
    return [
      `agent-bridge: сейчас ВАШ ход (${role}), а вы пытаетесь закончить ответ. ${a.reason}`,
      a.read.length ? `Прочитайте: ${a.read.join(', ')}.` : '',
      a.write ? `Создайте: ${a.write}.` : '',
      `Сделайте работу цикла роли до конца без сообщения владельцу; записав файл, В ТОМ ЖЕ ХОДЕ вызовите \`${waitCommand(role)}\`.`,
      tail,
    ]
      .filter(Boolean)
      .join(' ');
  }
  return [
    `agent-bridge: ход ${a.turn}, не ваш (${a.reason}). Закончить ход сообщением в чат нельзя: STOP, DONE и escalate нет, значит владельцу писать рано.`,
    `Владелец НЕ запускает bridge:wait и не вводит его «на приём» — это делаете вы сами. Немедленно вызовите \`${waitCommand(role)}\``,
    '(таймаут инструмента 600 с; в Claude Code Bash — timeout: 600000 мс). Код выхода 3 — не ошибка, а «сторона ещё работает»: вызывайте снова.',
    'Итог своей работы в чат не пишите: он уже лежит в вашем файле (отчёт/вердикт/задача).',
    tail,
  ].join(' ');
}

/**
 * Should the agent be allowed to end its turn? Never when the turn is the other role's or its own (the owner's turn is only
 * STOP / DONE / escalate). Exceptions that keep the loop finite: a bounded number of refusals per unchanged mailbox state, and
 * the 6-timeouts rule (the other side silent for GIVE_UP_MINUTES) — except an orchestrator waiting for a live executor pulse.
 */
export function decideStop(args: { role: Role | null; action: NextAction; progress: Progress | null; prev: HookState | null; now: number }): StopDecision {
  const { role, action, progress, prev, now } = args;
  const fingerprint = fingerprintOf(action);
  const state: HookState = prev && prev.fingerprint === fingerprint ? { ...prev } : { fingerprint, since: now, blocks: 0 };
  if (!role || action.turn === 'human') return { block: false, state };

  const mine = action.turn === role;
  const executorAlive = role === 'orchestrator' && action.turn === 'executor' && progress !== null && progress.ageMinutes <= PROGRESS_FRESH_MINUTES;
  const silentTooLong = !mine && !executorAlive && now - state.since > GIVE_UP_MINUTES * 60_000;
  if (state.blocks >= MAX_BLOCKS || silentTooLong) return { block: false, state };

  state.blocks += 1;
  return { block: true, reason: stopReason(action, role, state.blocks), state };
}
