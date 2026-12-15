/* File mailbox for SEVERAL AI agents in one checkout (see agent-bridge-multi/README.md). This is a separate system: the
 * two-agent mailbox in agent-bridge/ (scripts/lib/agent-bridge.ts) is not imported, not changed and not affected.
 *
 * Roles: LEAD writes tasks and verdicts; WORKER (one per lane) writes code and reports; VERIFIER writes check results;
 * SCOUT answers analysis requests with proposals. Everything is decided from files by pure functions below: whose turn it is,
 * which tasks may run in parallel (declared `touches` / `resources` must not overlap), who may write which path.
 * Nothing here talks to the network, Git or the VPS (the git snapshot lives in multi-bridge-git.ts). */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MULTI_DIR_NAME = 'agent-bridge-multi';
export const MULTI_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', MULTI_DIR_NAME);
/** A file counts only when it ends with this marker: a half-written message is never acted on. */
export const END_MARKER = '<!-- END -->';
/** After this many `revise` verdicts the task is closed as failed and LEAD decides what to do next. */
export const MAX_ATTEMPTS = 3;
/** A lane pulse older than this means the worker session probably died. */
export const PULSE_FRESH_MINUTES = 45;
/** Task numbers 0001-0099 belong to the old bridge (its screenshot folders live in agent-bridge/reports/shots/NNNN/). */
export const FIRST_TASK_ID = '0100';

export const ROLES = ['lead', 'worker', 'verifier', 'scout'] as const;
export type Role = (typeof ROLES)[number];
export const isRole = (v: unknown): v is Role => typeof v === 'string' && (ROLES as readonly string[]).includes(v);

// ---------------------------------------------------------------------------------------------------------------------------
// Text helpers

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

export const isComplete = (text: string) => text.trimEnd().endsWith(END_MARKER);

/** `a, b ,c` -> ['a','b','c']; empty / `none` / `-` -> []. */
export function parseList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '' && s.toLowerCase() !== 'none' && s !== '-');
}

const truthy = (v: string | undefined) => v !== undefined && /^(true|yes|1)$/i.test(v.trim());

// ---------------------------------------------------------------------------------------------------------------------------
// Globs: `*` one path segment, `**` any depth, `?` one character. No braces / classes (rejected by validation).

export const normalizePath = (p: string) => p.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '');
export const isLiteral = (glob: string) => !/[*?]/.test(glob);

export function globToRegExp(glob: string): RegExp {
  const g = normalizePath(glob);
  let re = '';
  for (let i = 0; i < g.length; i += 1) {
    const c = g[i]!;
    if (c === '*') {
      if (g[i + 1] === '*') {
        if (g[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`, 'i');
}

export function matchesGlob(glob: string, path: string): boolean {
  const g = normalizePath(glob);
  const p = normalizePath(path);
  return isLiteral(g) ? g.toLowerCase() === p.toLowerCase() : globToRegExp(g).test(p);
}

const staticPrefix = (glob: string): string[] => {
  const out: string[] = [];
  for (const seg of normalizePath(glob).split('/')) {
    if (/[*?]/.test(seg)) break;
    out.push(seg.toLowerCase());
  }
  return out;
};

/**
 * Can two path sets share a file? Exact for literal paths; for two wildcard patterns it is deliberately CONSERVATIVE
 * (same directory prefix = overlap): a false "overlap" only delays a task, a false "no overlap" would let two agents edit one file.
 */
export function globsOverlap(a: string, b: string): boolean {
  const na = normalizePath(a);
  const nb = normalizePath(b);
  const la = isLiteral(na);
  const lb = isLiteral(nb);
  if (la && lb) return na.toLowerCase() === nb.toLowerCase();
  if (la) return matchesGlob(nb, na);
  if (lb) return matchesGlob(na, nb);
  const pa = staticPrefix(na);
  const pb = staticPrefix(nb);
  for (let i = 0; i < Math.min(pa.length, pb.length); i += 1) if (pa[i] !== pb[i]) return false;
  return true;
}

/** Is a task's `touches` pattern inside the lane's `allow` list? (touch text is matched as a literal string against each allow glob) */
export const globWithin = (touch: string, allow: string[]) => allow.some((a) => matchesGlob(a, touch));

export const anyOverlap = (xs: string[], ys: string[]) => xs.some((x) => ys.some((y) => globsOverlap(x, y)));

// ---------------------------------------------------------------------------------------------------------------------------
// Lanes configuration

export interface Lane {
  title: string;
  /** Globs a task of this lane may declare in `touches`. */
  allow: string[];
}
export interface LanesConfig {
  lanes: Record<string, Lane>;
  /** Exclusive resources: two open tasks that declare the same one never run together. name -> why. */
  resources: Record<string, string>;
  problems: string[];
}

export function loadLanes(root = MULTI_DIR): LanesConfig {
  const cfg: LanesConfig = { lanes: {}, resources: {}, problems: [] };
  const file = join(root, 'LANES.json');
  if (!existsSync(file)) {
    cfg.problems.push('нет agent-bridge-multi/LANES.json');
    return cfg;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    cfg.problems.push(`LANES.json не разобран: ${e instanceof Error ? e.message : String(e)}`);
    return cfg;
  }
  const obj = (raw ?? {}) as { lanes?: Record<string, { title?: unknown; allow?: unknown }>; resources?: Record<string, unknown> };
  for (const [id, lane] of Object.entries(obj.lanes ?? {})) {
    if (!/^[a-z][a-z0-9-]*$/.test(id)) {
      cfg.problems.push(`lane «${id}»: имя только a-z, 0-9, дефис`);
      continue;
    }
    const allow = Array.isArray(lane?.allow) ? lane.allow.filter((x): x is string => typeof x === 'string') : [];
    if (allow.length === 0) cfg.problems.push(`lane «${id}»: пустой allow`);
    cfg.lanes[id] = { title: typeof lane?.title === 'string' ? lane.title : id, allow };
  }
  for (const [name, why] of Object.entries(obj.resources ?? {})) cfg.resources[name] = typeof why === 'string' ? why : '';
  return cfg;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Mailbox

export interface Message {
  file: string;
  attempt: number;
  meta: Record<string, string>;
}
export interface Thread {
  id: string;
  slug: string;
  file: string;
  meta: Record<string, string>;
  lane: string;
  dependsOn: string[];
  touches: string[];
  resources: string[];
  /** Runs alone: waits for every earlier open task and blocks every later one (full `pnpm check`, release, manifest regeneration). */
  barrier: boolean;
  /** VERIFIER must write a check for the report before LEAD reviews it. */
  verify: boolean;
  reports: Message[];
  checks: Message[];
  /** Attempt 0 is the cancel verdict: LEAD closes a task nobody started (or that can never start). */
  reviews: Message[];
}
export interface ScoutRequest {
  id: string;
  slug: string;
  file: string;
  answered: boolean;
  answerFile: string;
}

const list = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')).sort() : []);

export function scanMailbox(root = MULTI_DIR): { threads: Thread[]; requests: ScoutRequest[]; ignored: string[] } {
  const ignored: string[] = [];
  const rel = (sub: string, f: string) => `${MULTI_DIR_NAME}/${sub}/${f}`;
  const load = (sub: string, f: string) => {
    const text = readFileSync(join(root, sub, f), 'utf8');
    if (!isComplete(text)) {
      ignored.push(`${rel(sub, f)} (нет ${END_MARKER})`);
      return null;
    }
    return parseFrontMatter(text);
  };
  const byId = new Map<string, Thread>();
  for (const f of list(join(root, 'tasks'))) {
    const m = /^(\d{4})-([a-z0-9-]+)\.md$/.exec(f);
    if (!m) {
      ignored.push(`${rel('tasks', f)} (имя не NNNN-slug.md)`);
      continue;
    }
    const meta = load('tasks', f);
    if (!meta) continue;
    const barrier = truthy(meta.barrier);
    byId.set(m[1]!, {
      id: m[1]!,
      slug: m[2]!,
      file: rel('tasks', f),
      meta,
      lane: meta.lane ?? '',
      dependsOn: parseList(meta.depends_on),
      touches: barrier ? ['**'] : parseList(meta.touches).map(normalizePath),
      resources: parseList(meta.resources),
      barrier,
      verify: truthy(meta.verify),
      reports: [],
      checks: [],
      reviews: [],
    });
  }
  for (const sub of ['reports', 'checks', 'reviews'] as const) {
    for (const f of list(join(root, sub))) {
      const m = /^(\d{4})-[a-z0-9-]+\.a(\d+)\.md$/.exec(f);
      if (!m) {
        ignored.push(`${rel(sub, f)} (имя не NNNN-slug.aK.md)`);
        continue;
      }
      const meta = load(sub, f);
      if (!meta) continue;
      const thread = byId.get(m[1]!);
      if (!thread) ignored.push(`${rel(sub, f)} (нет задачи ${m[1]})`);
      else thread[sub].push({ file: rel(sub, f), attempt: Number(m[2]), meta });
    }
  }
  const threads = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  for (const t of threads) for (const k of ['reports', 'checks', 'reviews'] as const) t[k].sort((a, b) => a.attempt - b.attempt);

  const requests: ScoutRequest[] = [];
  const answers = new Map<string, string>();
  for (const f of list(join(root, 'proposals'))) {
    const m = /^(\d{3})-[a-z0-9-]+\.md$/.exec(f);
    if (!m) {
      ignored.push(`${rel('proposals', f)} (имя не NNN-slug.md)`);
      continue;
    }
    if (load('proposals', f)) answers.set(m[1]!, rel('proposals', f));
  }
  for (const f of list(join(root, 'requests'))) {
    const m = /^(\d{3})-([a-z0-9-]+)\.md$/.exec(f);
    if (!m) {
      ignored.push(`${rel('requests', f)} (имя не NNN-slug.md)`);
      continue;
    }
    if (!load('requests', f)) continue;
    requests.push({ id: m[1]!, slug: m[2]!, file: rel('requests', f), answered: answers.has(m[1]!), answerFile: answers.get(m[1]!) ?? `${MULTI_DIR_NAME}/proposals/${m[1]}-${m[2]}.md` });
  }
  return { threads, requests, ignored };
}

export const stopRequested = (root = MULTI_DIR) => existsSync(join(root, 'STOP'));
export const doneRequested = (root = MULTI_DIR) => existsSync(join(root, 'DONE'));

// ---------------------------------------------------------------------------------------------------------------------------
// Task validation and phases

export function validateThread(t: Thread, threads: Thread[], cfg: LanesConfig): string[] {
  const p: string[] = [];
  if (t.id < FIRST_TASK_ID) p.push(`номер ${t.id} < ${FIRST_TASK_ID}: 0001–0099 заняты старым мостом`);
  const lane = cfg.lanes[t.lane];
  if (!t.lane) p.push('нет поля lane');
  else if (!lane) p.push(`lane «${t.lane}» не описана в LANES.json`);
  if (!t.barrier) {
    if (t.touches.length === 0) p.push('touches пуст: перечислите файлы/маски, которые задача меняет');
    for (const g of t.touches) {
      if (/[[\]{}]/.test(g)) p.push(`touches «${g}»: скобки [] {} не поддерживаются`);
      else if (lane && !globWithin(g, lane.allow)) p.push(`touches «${g}» вне allow lane «${t.lane}»`);
    }
  }
  for (const r of t.resources) if (!(r in cfg.resources)) p.push(`ресурс «${r}» не описан в LANES.json`);
  for (const d of t.dependsOn) {
    if (!threads.some((x) => x.id === d)) p.push(`depends_on ${d}: такой задачи нет`);
    else if (d >= t.id) p.push(`depends_on ${d}: зависимость должна иметь меньший номер`);
  }
  return p;
}

export type Phase = 'work' | 'check' | 'review' | 'closed' | 'human';
export type Outcome = 'accepted' | 'blocked' | 'exhausted' | 'cancelled';

export interface Entry {
  thread: Thread;
  phase: Phase;
  /** work: attempt of the report to write; check/review: attempt of the report being examined. */
  attempt: number;
  outcome?: Outcome;
  /** work only: dependencies still open / closed without success / missing. */
  waitingFor: string[];
  failedDeps: string[];
  /** work only: earlier open tasks whose touches/resources overlap (or a barrier). */
  blockedBy: string[];
  problems: string[];
  runnable: boolean;
  reason?: string;
}

export function phaseOf(t: Thread): { phase: Phase; attempt: number; outcome?: Outcome; reason?: string } {
  const lastReport = t.reports.at(-1);
  if (!lastReport) {
    const cancel = t.reviews.find((r) => r.attempt === 0);
    if (cancel?.meta.verdict === 'cancel') return { phase: 'closed', attempt: 0, outcome: 'cancelled' };
    return { phase: 'work', attempt: 1 };
  }
  const lastReview = t.reviews.at(-1);
  if (!lastReview || lastReview.attempt < lastReport.attempt) {
    const checked = t.checks.some((c) => c.attempt >= lastReport.attempt);
    return { phase: t.verify && !checked ? 'check' : 'review', attempt: lastReport.attempt };
  }
  const verdict = lastReview.meta.verdict;
  if (verdict === 'accept') return { phase: 'closed', attempt: lastReview.attempt, outcome: 'accepted' };
  if (verdict === 'blocked') return { phase: 'closed', attempt: lastReview.attempt, outcome: 'blocked' };
  if (verdict === 'revise') {
    return lastReview.attempt >= MAX_ATTEMPTS
      ? { phase: 'closed', attempt: lastReview.attempt, outcome: 'exhausted' }
      : { phase: 'work', attempt: lastReview.attempt + 1 };
  }
  const why = verdict === 'escalate' ? 'вердикт escalate (конфликт с безопасностью или правилами репозитория)' : `неизвестный вердикт «${verdict ?? ''}»`;
  return { phase: 'human', attempt: lastReview.attempt, reason: `Задача ${t.id}: ${why}, нужно решение владельца.` };
}

export const conflicts = (a: Thread, b: Thread) => a.barrier || b.barrier || anyOverlap(a.touches, b.touches) || a.resources.some((r) => b.resources.includes(r));

/**
 * The scheduler. Pure function of the mailbox. Among open tasks the LOWER number wins: a task may start only when no earlier open
 * task conflicts with it (overlapping `touches`, shared `resources`, or a barrier on either side) and all `depends_on` are accepted.
 * A task holds its files until it is closed (accepted / blocked / exhausted / cancelled), because a `revise` would reopen them.
 */
export function plan(threads: Thread[], cfg: LanesConfig): Entry[] {
  const sorted = [...threads].sort((a, b) => a.id.localeCompare(b.id));
  const base = sorted.map((thread) => ({ thread, ...phaseOf(thread) }));
  const state = new Map(base.map((e) => [e.thread.id, e]));
  return base.map((e): Entry => {
    const t = e.thread;
    const problems = validateThread(t, sorted, cfg);
    const entry: Entry = { thread: t, phase: e.phase, attempt: e.attempt, outcome: e.outcome, reason: e.reason, waitingFor: [], failedDeps: [], blockedBy: [], problems, runnable: false };
    if (e.phase !== 'work') return entry;
    for (const d of t.dependsOn) {
      const dep = state.get(d);
      if (!dep) entry.failedDeps.push(d);
      else if (dep.phase === 'closed' && dep.outcome !== 'accepted') entry.failedDeps.push(d);
      else if (dep.phase !== 'closed' || dep.outcome !== 'accepted') entry.waitingFor.push(d);
    }
    for (const other of base) {
      if (other.thread.id >= t.id || other.phase === 'closed' || t.dependsOn.includes(other.thread.id)) continue;
      if (conflicts(t, other.thread)) entry.blockedBy.push(other.thread.id);
    }
    entry.runnable = problems.length === 0 && entry.waitingFor.length === 0 && entry.failedDeps.length === 0 && entry.blockedBy.length === 0;
    return entry;
  });
}

// ---------------------------------------------------------------------------------------------------------------------------
// Whose turn it is

export type Turn = 'go' | 'wait' | 'human';
export interface Decision {
  role: Role;
  lane: string | null;
  turn: Turn;
  taskId: string | null;
  /** Repo-relative files to read first. */
  read: string[];
  /** Repo-relative file to create; null when nothing is written (wait / human). */
  write: string | null;
  reason: string;
  /** Extra facts: idle lanes, parked tasks, mailbox problems. */
  notes: string[];
}

export interface Pulse {
  lane: string;
  ageMinutes: number;
  lastLine: string;
}

export function readPulses(root = MULTI_DIR, now = Date.now()): Pulse[] {
  const dir = join(root, 'progress');
  if (!existsSync(dir)) return [];
  const out: Pulse[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.md')).sort()) {
    const lines = readFileSync(join(dir, f), 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter((l) => l.trim() !== '');
    if (lines.length === 0) continue;
    out.push({ lane: f.replace(/\.md$/, ''), ageMinutes: Math.max(0, Math.round((now - statSync(join(dir, f)).mtimeMs) / 60_000)), lastLine: lines.at(-1)! });
  }
  return out;
}

export interface World {
  entries: Entry[];
  requests: ScoutRequest[];
  cfg: LanesConfig;
  stop: boolean;
  done: boolean;
}

export function readWorld(root = MULTI_DIR): World & { ignored: string[] } {
  const { threads, requests, ignored } = scanMailbox(root);
  const cfg = loadLanes(root);
  return { entries: plan(threads, cfg), requests, cfg, stop: stopRequested(root), done: doneRequested(root), ignored };
}

const reportPath = (t: Thread, attempt: number) => `${MULTI_DIR_NAME}/reports/${t.id}-${t.slug}.a${attempt}.md`;
const reviewPath = (t: Thread, attempt: number) => `${MULTI_DIR_NAME}/reviews/${t.id}-${t.slug}.a${attempt}.md`;
const checkPath = (t: Thread, attempt: number) => `${MULTI_DIR_NAME}/checks/${t.id}-${t.slug}.a${attempt}.md`;

const isOpen = (e: Entry) => e.phase !== 'closed';

function leadNotes(w: World): string[] {
  const notes: string[] = [];
  const open = w.entries.filter(isOpen);
  const idle = Object.keys(w.cfg.lanes).filter((l) => !open.some((e) => e.thread.lane === l));
  if (idle.length) notes.push(`lane без задач (можно загрузить): ${idle.join(', ')}`);
  const closedBad = w.entries.filter((e) => e.phase === 'closed' && e.outcome !== 'accepted');
  if (closedBad.length) notes.push(`закрыты без результата: ${closedBad.map((e) => `${e.thread.id} (${e.outcome})`).join('; ')} — реши сам или внеси в очередь владельца`);
  for (const p of w.cfg.problems) notes.push(`LANES.json: ${p}`);
  return notes;
}

export function decide(role: Role, lane: string | null, w: World): Decision {
  const d = (turn: Turn, taskId: string | null, read: string[], write: string | null, reason: string, notes: string[] = []): Decision => ({ role, lane, turn, taskId, read, write, reason, notes });
  if (w.stop) return d('human', null, [], null, `Владелец создал ${MULTI_DIR_NAME}/STOP: остановиться и сообщить ему.`);
  if (w.done) return d('human', null, [], null, `Все цели выполнены (${MULTI_DIR_NAME}/DONE): lead выдаёт владельцу итог и очередь «нужно от вас», остальные останавливаются.`);
  const human = w.entries.find((e) => e.phase === 'human');
  if (human) return d('human', human.thread.id, [human.thread.reviews.at(-1)?.file ?? human.thread.file], null, human.reason ?? 'Нужно решение владельца.');

  const open = w.entries.filter(isOpen);
  if (role === 'lead') {
    const rev = open.find((e) => e.phase === 'review');
    if (rev) {
      const t = rev.thread;
      const lastReport = t.reports.at(-1)!;
      const check = t.checks.at(-1);
      return d('go', t.id, [t.file, lastReport.file, ...(check ? [check.file] : [])], reviewPath(t, rev.attempt), `Отчёт ${lastReport.file} ждёт вердикта${check ? ` (проверка verifier: ${check.meta.check ?? '?'})` : ''}.`, leadNotes(w));
    }
    const stuck = open.find((e) => e.phase === 'work' && (e.problems.length > 0 || e.failedDeps.length > 0));
    if (stuck) {
      const why = [...stuck.problems, ...stuck.failedDeps.map((x) => `зависимость ${x} закрыта без результата или отсутствует`)].join('; ');
      return d('go', stuck.thread.id, [stuck.thread.file], `${MULTI_DIR_NAME}/reviews/${stuck.thread.id}-${stuck.thread.slug}.a0.md`, `Задача ${stuck.thread.id} не может стартовать: ${why}. Отмени её вердиктом cancel (a0) и напиши исправленную задачу под новым номером.`, leadNotes(w));
    }
    if (open.length === 0) {
      const last = w.entries.at(-1);
      const nextId = String(Math.max(Number(FIRST_TASK_ID) - 1, last ? Number(last.thread.id) : 0) + 1).padStart(4, '0');
      return d(
        'go',
        null,
        [`${MULTI_DIR_NAME}/CONTEXT.md`, `${MULTI_DIR_NAME}/GOALS.md`],
        `${MULTI_DIR_NAME}/tasks/${nextId}-<slug>.md`,
        last ? `Открытых задач нет: напиши следующие по дорожной карте (по одной на каждую свободную lane); если все цели достигнуты — итог владельцу и файл ${MULTI_DIR_NAME}/DONE.` : 'Задач ещё нет: нужен первый пакет задач.',
        leadNotes(w),
      );
    }
    const waiting = open.map((e) => `${e.thread.id}:${e.phase === 'work' ? (e.runnable ? 'у worker' : 'ждёт') : e.phase === 'check' ? 'у verifier' : e.phase}`).join(', ');
    return d('wait', null, [], null, `Отчётов к вердикту нет, задачи в работе: ${waiting}.`, leadNotes(w));
  }

  if (role === 'worker') {
    if (!lane) return d('wait', null, [], null, 'Для роли worker нужен --lane <id>.', ['укажите --lane из LANES.json']);
    if (!(lane in w.cfg.lanes)) return d('wait', null, [], null, `lane «${lane}» не описана в LANES.json.`, [`известные lane: ${Object.keys(w.cfg.lanes).join(', ') || '—'}`]);
    const mine = open.filter((e) => e.thread.lane === lane && e.phase === 'work');
    const go = mine.find((e) => e.runnable);
    if (go) {
      const t = go.thread;
      const read = [t.file];
      for (const dep of t.dependsOn) {
        const r = w.entries.find((e) => e.thread.id === dep)?.thread.reports.at(-1);
        if (r) read.push(r.file);
      }
      if (go.attempt > 1) {
        const rv = t.reviews.at(-1);
        if (rv) read.push(rv.file);
      }
      return d('go', t.id, read, reportPath(t, go.attempt), go.attempt > 1 ? `Задача ${t.id} возвращена на доработку (попытка ${go.attempt}).` : `Задача ${t.id} ждёт lane «${lane}».`);
    }
    if (mine.length === 0) return d('wait', null, [], null, `Для lane «${lane}» задач нет (или все у verifier/lead).`);
    const why = mine.map((e) => `${e.thread.id}: ${[...(e.problems.length ? ['ошибки в задаче — ждёт lead'] : []), ...(e.waitingFor.length ? [`ждёт ${e.waitingFor.join(',')}`] : []), ...(e.blockedBy.length ? [`занято ${e.blockedBy.join(',')}`] : [])].join('; ') || 'ждёт'}`).join(' | ');
    return d('wait', null, [], null, `Задачи lane «${lane}» ещё не могут стартовать: ${why}.`);
  }

  if (role === 'verifier') {
    const chk = open.find((e) => e.phase === 'check');
    if (!chk) return d('wait', null, [], null, 'Отчётов, ждущих проверки, нет.');
    const t = chk.thread;
    return d('go', t.id, [t.file, t.reports.at(-1)!.file], checkPath(t, chk.attempt), `Отчёт ${t.reports.at(-1)!.file} ждёт независимой проверки.`);
  }

  const req = w.requests.find((r) => !r.answered);
  if (!req) return d('wait', null, [], null, 'Запросов на анализ нет.');
  return d('go', null, [req.file], req.answerFile, `Запрос ${req.file} ждёт предложений.`);
}

// ---------------------------------------------------------------------------------------------------------------------------
// Output for agents

export const waitCommand = (role: Role, lane: string | null) => `pnpm mbridge:wait --role ${role}${lane ? ` --lane ${lane}` : ''}`;
const who = (role: Role, lane: string | null) => (lane ? `${role}/${lane}` : role);

export function formatNextStep(d: Decision): string {
  if (d.turn === 'human') {
    return 'ДАЛЬШЕ: цикл окончен — здесь (и только здесь) можно писать владельцу: коротко, что произошло (STOP / DONE с итогом / escalate).';
  }
  const cmd = waitCommand(d.role, d.lane);
  if (d.turn === 'go') {
    return `ДАЛЬШЕ: работайте по циклу роли до конца. Записав свой файл — В ТОМ ЖЕ ХОДЕ, без сообщения владельцу, вызовите \`${cmd}\`. Закончить ход чатом нельзя.`;
  }
  return [
    `ДАЛЬШЕ БЕЗ ОСТАНОВКИ: немедленно вызовите \`${cmd}\` (таймаут инструмента 600 с; run_command — 600, Bash в Claude Code — 600000 мс).`,
    'Код выхода 3 — не ошибка, а «ход не ваш, остальные ещё работают»: вызовите команду снова. Владельцу не пишите и «на приём» его не просите.',
    'Остановка — только при коде 4 (STOP / DONE / escalate) или после 6 таймаутов подряд без пульса.',
  ].join('\n');
}

export function formatDecision(d: Decision): string {
  const head = d.turn === 'go' ? `ВАШ ХОД (${who(d.role, d.lane)})` : d.turn === 'human' ? 'ХОД ВЛАДЕЛЬЦА — агентам остановиться и сообщить ему' : `НЕ ВАШ ХОД (${who(d.role, d.lane)}) — ждите`;
  return [
    head,
    `причина: ${d.reason}`,
    ...(d.turn === 'go' ? [`прочитать: ${d.read.join(', ')}`, ...(d.write ? [`создать: ${d.write}`] : [])] : []),
    ...d.notes.map((n) => `заметка: ${n}`),
  ].join('\n');
}

export const formatPulse = (p: Pulse) => {
  const stale = p.ageMinutes > PULSE_FRESH_MINUTES;
  const line = p.lastLine.length > 160 ? `${p.lastLine.slice(0, 157)}...` : p.lastLine;
  return `  ${p.lane}: ${p.ageMinutes} мин назад${stale ? ' (старше 45 мин: сессия, возможно, оборвалась)' : ''} — ${line}`;
};

export function formatBoard(w: World, pulses: Pulse[]): string {
  const rows = w.entries.map((e) => {
    const t = e.thread;
    const state =
      e.phase === 'closed'
        ? `закрыта: ${e.outcome}`
        : e.phase === 'work'
          ? e.runnable
            ? `в работе у lane ${t.lane} (попытка ${e.attempt})`
            : `ждёт: ${[...e.problems.map((p) => `ошибка: ${p}`), ...(e.waitingFor.length ? [`зависит от ${e.waitingFor.join(',')}`] : []), ...(e.failedDeps.length ? [`зависимость провалена: ${e.failedDeps.join(',')}`] : []), ...(e.blockedBy.length ? [`занято задачей ${e.blockedBy.join(',')}`] : [])].join('; ')}`
          : e.phase === 'check'
            ? 'у verifier'
            : e.phase === 'review'
              ? 'у lead (вердикт)'
              : 'нужен владелец';
    return `${t.id} ${t.slug} [${t.lane || '?'}${t.barrier ? ', barrier' : ''}] — ${state}`;
  });
  const out = [rows.length ? rows.join('\n') : '(задач нет)'];
  if (pulses.length) out.push('пульсы:', ...pulses.map(formatPulse));
  const unanswered = w.requests.filter((r) => !r.answered);
  if (unanswered.length) out.push(`запросы к scout без ответа: ${unanswered.map((r) => r.id).join(', ')}`);
  return out.join('\n');
}

// ---------------------------------------------------------------------------------------------------------------------------
// Who may write what (used by the PreToolUse hook of Duo CLI; see scripts/multi-bridge-guard.ts)

/** Never writable through edit tools by any role: secrets, Git, rule files, the old bridge, protocol documents. */
export const ALWAYS_DENIED: string[] = [
  '.git/**',
  '.env',
  '.env.*',
  '**/.env',
  '**/.env.*',
  'CLAUDE.md',
  'AGENTS.md',
  '.claude/**',
  '.gitlab/**',
  'agent-bridge/**',
  `${MULTI_DIR_NAME}/README.md`,
  `${MULTI_DIR_NAME}/ANALYSIS.md`,
  `${MULTI_DIR_NAME}/KICKOFF.md`,
  `${MULTI_DIR_NAME}/GOALS.md`,
  `${MULTI_DIR_NAME}/LANES.json`,
  `${MULTI_DIR_NAME}/ROLE-*.md`,
  `${MULTI_DIR_NAME}/templates/**`,
];

export function writableGlobs(role: Role, lane: string | null, entries: Entry[]): string[] {
  const m = (p: string) => `${MULTI_DIR_NAME}/${p}`;
  switch (role) {
    case 'lead':
      return [m('tasks/**'), m('reviews/**'), m('requests/**'), m('design/**'), m('CONTEXT.md'), m('DONE'), m('progress/lead.md')];
    case 'verifier':
      return [m('checks/**'), m('progress/verifier.md')];
    case 'scout':
      return [m('proposals/**'), m('progress/scout.md')];
    case 'worker': {
      if (!lane) return [];
      const globs = [m(`progress/${lane}.md`)];
      for (const e of entries) {
        if (e.thread.lane !== lane || e.phase !== 'work' || !e.runnable) continue;
        globs.push(m(`reports/${e.thread.id}-${e.thread.slug}.a*.md`), ...e.thread.touches);
      }
      return globs;
    }
  }
}

export interface WriteDecision {
  allow: boolean;
  reason?: string;
}

/** `relPath` is repo-relative (forward slashes) or an escape (`../x`), which is always refused. */
export function checkWrite(relPath: string, role: Role, lane: string | null, entries: Entry[]): WriteDecision {
  const p = normalizePath(relPath);
  if (p === '' || p.startsWith('../') || p === '..' || /^[a-z]:/i.test(p) || p.startsWith('/')) {
    return { allow: false, reason: `agent-bridge-multi: путь «${relPath}» вне репозитория.` };
  }
  const denied = ALWAYS_DENIED.find((g) => matchesGlob(g, p));
  if (denied) return { allow: false, reason: `agent-bridge-multi: «${p}» защищён (${denied}); правит только владелец.` };
  const allowed = writableGlobs(role, lane, entries);
  if (allowed.some((g) => matchesGlob(g, p))) return { allow: true };
  const hint =
    role === 'worker'
      ? allowed.length > 1
        ? `ваши touches: ${allowed.filter((g) => !g.startsWith(MULTI_DIR_NAME)).join(', ') || '—'}`
        : 'у lane нет задачи, которой сейчас можно работать (вызовите bridge:wait)'
      : `роль ${role} пишет только: ${allowed.join(', ')}`;
  return { allow: false, reason: `agent-bridge-multi: «${p}» вне разрешённых путей для ${who(role, lane)}. ${hint}. Нужен другой путь — отчёт/запрос к lead, а не обход.` };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Audit of the shared working tree (git snapshot in multi-bridge-git.ts)

/** path -> content hash or 'DELETED'. A path that is absent equals the committed version. */
export type Snapshot = Map<string, string>;
export const SAME_AS_HEAD = 'HEAD';

const valueOf = (s: Snapshot, p: string) => s.get(p) ?? SAME_AS_HEAD;

export function diffSnapshots(base: Snapshot, cur: Snapshot): string[] {
  const paths = new Set([...base.keys(), ...cur.keys()]);
  return [...paths].filter((p) => valueOf(base, p) !== valueOf(cur, p)).sort();
}

export interface AuditResult {
  /** changed path -> ids of open tasks whose touches cover it */
  covered: Record<string, string[]>;
  /** changed paths no open task claims (and not the mailbox itself) */
  violations: string[];
}

export function classifyChanges(changed: string[], entries: Entry[]): AuditResult {
  const open = entries.filter((e) => e.phase !== 'closed');
  const covered: Record<string, string[]> = {};
  const violations: string[] = [];
  for (const p of changed) {
    if (p === MULTI_DIR_NAME || p.startsWith(`${MULTI_DIR_NAME}/`)) continue;
    const owners = open.filter((e) => e.thread.touches.some((g) => matchesGlob(g, p))).map((e) => e.thread.id);
    if (owners.length) covered[p] = owners;
    else violations.push(p);
  }
  return { covered, violations };
}

/**
 * The new baseline after LEAD accepted a task: everything now on disk becomes the reference EXCEPT files an open task still
 * claims (their in-flight edits must stay visible to the next audit). Refuse to call it while `classifyChanges` has violations.
 */
export function refreshBaseline(old: Snapshot, cur: Snapshot, claimed: (path: string) => boolean): Snapshot {
  const next: Snapshot = new Map();
  for (const p of new Set([...old.keys(), ...cur.keys()])) {
    const v = claimed(p) ? valueOf(old, p) : valueOf(cur, p);
    if (v !== SAME_AS_HEAD) next.set(p, v);
  }
  return next;
}
