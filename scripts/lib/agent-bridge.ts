/* File mailbox between two AI agents working in the same checkout (see agent-bridge/README.md).
 * ORCHESTRATOR writes agent-bridge/tasks/*.md and agent-bridge/reviews/*.md; EXECUTOR writes agent-bridge/reports/*.md.
 * Nothing here talks to the network, Git or the VPS: it only reads the mailbox and says whose turn it is. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BRIDGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'agent-bridge');
/** A file counts only when it ends with this marker: a half-written message is never acted on. */
export const END_MARKER = '<!-- END -->';
/** After this many "revise" verdicts for one task it is closed as failed and the ORCHESTRATOR decides what to do next. */
export const MAX_ATTEMPTS = 3;

export type Role = 'executor' | 'orchestrator';
export type Verdict = 'accept' | 'revise' | 'blocked' | 'escalate';
export type Turn = Role | 'human';

export interface Message {
  file: string;
  attempt: number;
  meta: Record<string, string>;
}
export interface TaskThread {
  id: string;
  file: string;
  meta: Record<string, string>;
  reports: Message[];
  reviews: Message[];
}
export interface NextAction {
  turn: Turn;
  taskId: string | null;
  /** Files the agent in turn must read first (repo-relative, forward slashes). */
  read: string[];
  /** File the agent in turn must create (repo-relative); null when it only reports to the human. */
  write: string | null;
  reason: string;
}

export function parseFrontMatter(text: string): Record<string, string> {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text.replace(/^\uFEFF/, ''));
  const meta: Record<string, string> = {};
  if (!m) return meta;
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*?)\s*$/.exec(line);
    if (kv) meta[kv[1]!] = kv[2]!.replace(/^["']|["']$/g, '');
  }
  return meta;
}

/** The owner's kill switch: an `agent-bridge/STOP` file (any content) makes every agent stop and report to the human. */
export const stopRequested = (root = BRIDGE_DIR) => existsSync(join(root, 'STOP'));

/** Written by the ORCHESTRATOR when every goal is finished and its final report to the owner is ready: both agents stop. */
export const doneRequested = (root = BRIDGE_DIR) => existsSync(join(root, 'DONE'));

export const isComplete = (text: string) => text.trimEnd().endsWith(END_MARKER);

/** Executor's running notes for the current task (`agent-bridge/PROGRESS.md`, no END marker, never part of the turn logic). */
export const PROGRESS_FILE = 'PROGRESS.md';
/** A pulse older than this means the executor session probably died (a long CI run or release rarely goes quiet longer). */
export const PROGRESS_FRESH_MINUTES = 45;

export interface Progress {
  /** Minutes since the file was last written. */
  ageMinutes: number;
  /** Last non-empty lines of the file, oldest first. */
  lines: string[];
}

/**
 * The executor's "heartbeat": the age and the tail of PROGRESS.md. It only informs the other role (and a restarted session of
 * the same role); it never changes whose turn it is. null when the file does not exist or is empty.
 */
export function readProgress(root = BRIDGE_DIR, now = Date.now(), tail = 8): Progress | null {
  const file = join(root, PROGRESS_FILE);
  if (!existsSync(file)) return null;
  const lines = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== '');
  if (lines.length === 0) return null;
  return { ageMinutes: Math.max(0, Math.round((now - statSync(file).mtimeMs) / 60_000)), lines: lines.slice(-tail) };
}

/** One short block for `bridge:status`; `all` prints the whole tail (for the executor resuming), otherwise only the last line. */
export function formatProgress(p: Progress, all = false): string {
  const stale = p.ageMinutes > PROGRESS_FRESH_MINUTES;
  const head = `пульс исполнителя (${PROGRESS_FILE}): обновлён ${p.ageMinutes} мин назад${stale ? ` — старше ${PROGRESS_FRESH_MINUTES} мин, сессия исполнителя, возможно, оборвалась` : ' — исполнитель работает, это не молчание'}`;
  const body = (all ? p.lines : p.lines.slice(-1)).map((l) => `  ${l.length > 220 ? `${l.slice(0, 217)}...` : l}`);
  return [head, ...body].join('\n');
}

function list(dir: string): string[] {
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')).sort() : [];
}

/** Reads the mailbox. Returns the task threads and the names of files ignored because they look unfinished or misnamed. */
export function scanBridge(root = BRIDGE_DIR): { threads: TaskThread[]; ignored: string[] } {
  const ignored: string[] = [];
  const rel = (sub: string, f: string) => `agent-bridge/${sub}/${f}`;
  const load = (sub: string, f: string) => {
    const text = readFileSync(join(root, sub, f), 'utf8');
    if (!isComplete(text)) {
      ignored.push(`${rel(sub, f)} (нет ${END_MARKER})`);
      return null;
    }
    return parseFrontMatter(text);
  };
  const byId = new Map<string, TaskThread>();
  for (const f of list(join(root, 'tasks'))) {
    const m = /^(\d{4})-[a-z0-9-]+\.md$/.exec(f);
    const meta = m && load('tasks', f);
    if (!m) ignored.push(`${rel('tasks', f)} (имя не NNNN-slug.md)`);
    if (m && meta) byId.set(m[1]!, { id: m[1]!, file: rel('tasks', f), meta, reports: [], reviews: [] });
  }
  for (const [sub, key] of [['reports', 'reports'], ['reviews', 'reviews']] as const) {
    for (const f of list(join(root, sub))) {
      const m = /^(\d{4})-[a-z0-9-]+\.a(\d+)\.md$/.exec(f);
      if (!m) {
        ignored.push(`${rel(sub, f)} (имя не NNNN-slug.aK.md)`);
        continue;
      }
      const meta = load(sub, f);
      const thread = byId.get(m[1]!);
      if (!meta) continue;
      if (!thread) ignored.push(`${rel(sub, f)} (нет задачи ${m[1]})`);
      else thread[key].push({ file: rel(sub, f), attempt: Number(m[2]), meta });
    }
  }
  const threads = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  for (const t of threads) {
    t.reports.sort((a, b) => a.attempt - b.attempt);
    t.reviews.sort((a, b) => a.attempt - b.attempt);
  }
  return { threads, ignored };
}

const slugOf = (t: TaskThread) => t.file.replace(/^agent-bridge\/tasks\//, '').replace(/\.md$/, '');

/**
 * Whose turn it is. Pure function of the mailbox: the first task that is still open decides.
 * A task is closed by `accept`, by `blocked` (needs the owner's input: it goes to the owner's final list, work continues)
 * or by exhausting MAX_ATTEMPTS. Only `escalate` and an unknown verdict hand the turn to the human mid-run.
 */
export function nextAction(threads: TaskThread[]): NextAction {
  const closedWithoutResult: string[] = [];
  for (const t of threads) {
    const lastReport = t.reports.at(-1);
    const lastReview = t.reviews.at(-1);
    const slug = slugOf(t);
    const out = (turn: Turn, read: string[], write: string | null, reason: string): NextAction => ({ turn, taskId: t.id, read, write, reason });
    if (!lastReport) {
      return out('executor', [t.file], `agent-bridge/reports/${slug}.a1.md`, `Задача ${t.id} ждёт исполнителя.`);
    }
    if (!lastReview || lastReview.attempt < lastReport.attempt) {
      return out(
        'orchestrator',
        [t.file, lastReport.file],
        `agent-bridge/reviews/${slug}.a${lastReport.attempt}.md`,
        `Отчёт ${lastReport.file} ждёт проверки (результат: ${lastReport.meta.result ?? '?'}).`,
      );
    }
    const verdict = lastReview.meta.verdict as Verdict | undefined;
    if (verdict === 'accept') continue;
    if (verdict === 'blocked') {
      closedWithoutResult.push(`${t.id} (blocked: ждёт данных владельца)`);
      continue;
    }
    if (verdict === 'revise') {
      if (lastReview.attempt >= MAX_ATTEMPTS) {
        closedWithoutResult.push(`${t.id} (${MAX_ATTEMPTS} попытки исчерпаны)`);
        continue;
      }
      return out(
        'executor',
        [t.file, lastReview.file],
        `agent-bridge/reports/${slug}.a${lastReview.attempt + 1}.md`,
        `Задача ${t.id} возвращена на доработку (попытка ${lastReview.attempt + 1}).`,
      );
    }
    const why = verdict === 'escalate' ? 'вердикт escalate (конфликт с безопасностью или правилами репозитория)' : `неизвестный вердикт «${lastReview.meta.verdict ?? ''}»`;
    return out('human', [lastReview.file], null, `Задача ${t.id}: ${why}, нужно решение владельца.`);
  }
  const last = threads.at(-1);
  const nextId = String((last ? Number(last.id) : 0) + 1).padStart(4, '0');
  const unresolved = closedWithoutResult.length
    ? ` Закрыты без результата: ${closedWithoutResult.join('; ')} — реши сам (новая задача другим путём) или внеси в очередь для владельца.`
    : '';
  return {
    turn: 'orchestrator',
    taskId: null,
    read: ['agent-bridge/CONTEXT.md', ...(last?.reviews.at(-1) ? [last.reviews.at(-1)!.file] : [])],
    write: `agent-bridge/tasks/${nextId}-<slug>.md`,
    reason: last
      ? `Открытых задач нет: напиши следующую по дорожной карте; если все цели из GOALS.md достигнуты — итог владельцу и файл agent-bridge/DONE.${unresolved}`
      : 'Задач ещё нет: нужна первая задача.',
  };
}

/** Whose turn it is right now, including the owner's `STOP` / `DONE` files (shared by the CLI and the Stop hook). */
export function currentAction(root = BRIDGE_DIR): { action: NextAction; ignored: string[] } {
  const { threads, ignored } = scanBridge(root);
  if (stopRequested(root)) {
    return { ignored, action: { turn: 'human', taskId: null, read: [], write: null, reason: 'Владелец создал agent-bridge/STOP: остановиться и сообщить ему.' } };
  }
  if (doneRequested(root)) {
    return {
      ignored,
      action: {
        turn: 'human',
        taskId: null,
        read: [],
        write: null,
        reason: 'Все цели выполнены (agent-bridge/DONE): orchestrator выдаёт владельцу итог и очередь «нужно от вас», executor останавливается.',
      },
    };
  }
  return { ignored, action: nextAction(threads) };
}

/** The one command that ends every agent turn. 600 s of a tool timeout; Claude Code's Bash tool takes milliseconds (600000). */
export const waitCommand = (role: Role) => `pnpm bridge:wait --role ${role}`;

/**
 * The last lines of `bridge:status`/`bridge:wait`: the agent reads them right where it decides "stop or go on", so they say
 * it in an order, not a hint. Exit code 3 of `bridge:wait` (timeout) is not an error: the other side is just still working.
 */
export function formatNextStep(a: NextAction, role: Role): string {
  if (a.turn === 'human') {
    return 'ДАЛЬШЕ: цикл окончен — здесь (и только здесь) можно писать владельцу: коротко, что произошло (STOP / DONE с итогом / escalate).';
  }
  if (a.turn === role) {
    return `ДАЛЬШЕ: работайте по циклу роли до конца. Записав свой файл — В ТОМ ЖЕ ХОДЕ, без сообщения владельцу, вызовите \`${waitCommand(role)}\`. Закончить ход чатом нельзя.`;
  }
  return [
    `ДАЛЬШЕ БЕЗ ОСТАНОВКИ: немедленно вызовите \`${waitCommand(role)}\` (таймаут инструмента 600 с; в Claude Code Bash — timeout: 600000 мс).`,
    'Код выхода 3 — не ошибка, а «сторона ещё работает»: вызовите команду снова. Владельцу не пишите и «на приём» его не просите:',
    'команду вызываете вы сами. Остановка — только при коде 4 (STOP / DONE / escalate) или после 6 таймаутов подряд без пульса.',
  ].join('\n');
}

export function formatAction(a: NextAction, role: Role): string {
  const mine = a.turn === role;
  const head = mine ? `ВАШ ХОД (${role})` : a.turn === 'human' ? 'ХОД ВЛАДЕЛЬЦА — агентам остановиться и сообщить ему' : `НЕ ВАШ ХОД — сейчас ${a.turn}`;
  return [
    head,
    `причина: ${a.reason}`,
    ...(mine ? [`прочитать: ${a.read.join(', ')}`, ...(a.write ? [`создать: ${a.write}`] : [])] : []),
  ].join('\n');
}
