/* The few side-effecting helpers of agent-bridge-multi: a read-only git snapshot of the working tree, the baseline file inside
 * `.git` (never tracked, never in `git status`), and a read-only look at the old two-agent bridge. Pure logic is in multi-bridge.ts. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MULTI_DIR, type Snapshot } from './multi-bridge.ts';

export const REPO_ROOT = resolve(MULTI_DIR, '..');

const git = (repo: string, args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const nulList = (s: string) => s.split('\0').filter((x) => x !== '');

/**
 * Content hashes of every path that differs from HEAD: modified, untracked (not ignored) and deleted. Read-only for Git
 * (`ls-files` only). Paths come with forward slashes, relative to the repository root.
 */
export function snapshotTree(repo = REPO_ROOT): Snapshot {
  const changed = new Set(nulList(git(repo, ['ls-files', '-m', '-o', '--exclude-standard', '-z'])));
  const deleted = new Set(nulList(git(repo, ['ls-files', '-d', '-z'])));
  const snap: Snapshot = new Map();
  for (const p of changed) {
    if (deleted.has(p)) continue;
    try {
      const full = join(repo, p);
      if (statSync(full).isFile()) snap.set(p, createHash('sha1').update(readFileSync(full)).digest('hex'));
    } catch {
      // vanished between the two calls: the next snapshot will show it as deleted
    }
  }
  for (const p of deleted) snap.set(p, 'DELETED');
  return snap;
}

export const baselineFile = (repo = REPO_ROOT) => join(git(repo, ['rev-parse', '--absolute-git-dir']).trim(), 'mbridge-baseline.json');

export function loadBaseline(repo = REPO_ROOT): Snapshot | null {
  const file = baselineFile(repo);
  if (!existsSync(file)) return null;
  const raw = JSON.parse(readFileSync(file, 'utf8')) as { files?: Record<string, string> };
  return new Map(Object.entries(raw.files ?? {}));
}

export function saveBaseline(snap: Snapshot, repo = REPO_ROOT): string {
  const file = baselineFile(repo);
  writeFileSync(file, JSON.stringify({ version: 1, createdAt: new Date().toISOString(), files: Object.fromEntries([...snap].sort(([a], [b]) => a.localeCompare(b))) }));
  return file;
}

/**
 * Why the old bridge (agent-bridge/) counts as running, or null. Two bridges editing one tree without a common scheduler is
 * exactly what this system exists to prevent, so the new CLI stops (exit 4) until the old one is STOPped or finished (DONE).
 * `MBRIDGE_ALLOW_LEGACY=1` overrides it for an owner who has made sure the file sets are disjoint. Never throws.
 */
export async function legacyBridgeOpen(): Promise<string | null> {
  if (process.env.MBRIDGE_ALLOW_LEGACY === '1') return null;
  try {
    const { currentAction } = await import('./agent-bridge.ts');
    const { action } = currentAction();
    return action.turn === 'human' ? null : action.reason;
  } catch {
    return null;
  }
}

export const legacyMessage = (reason: string) =>
  [
    `ХОД ВЛАДЕЛЬЦА — старый мост agent-bridge ещё не остановлен (${reason})`,
    'Два моста в одном каталоге без общего планировщика конфликтуют. Остановите старый: создайте пустой файл agent-bridge/STOP (удалите его, чтобы вернуть старый мост).',
    'Если вы уверены, что наборы файлов не пересекаются, задайте MBRIDGE_ALLOW_LEGACY=1 для всех сессий нового моста.',
    'ДАЛЬШЕ: цикл окончен — здесь (и только здесь) можно писать владельцу: коротко, что нужно сделать.',
  ].join('\n');
