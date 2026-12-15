import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { diffSnapshots, refreshBaseline } from './multi-bridge.ts';
import { baselineFile, legacyBridgeOpen, loadBaseline, saveBaseline, snapshotTree } from './multi-bridge-io.ts';

let repo: string;
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.email=t@example.invalid', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd: repo, encoding: 'utf8' });

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'mbridge-git-'));
  git('init', '-q');
  writeFileSync(join(repo, 'a.ts'), 'one');
  writeFileSync(join(repo, 'c.ts'), 'three');
  mkdirSync(join(repo, 'src'));
  writeFileSync(join(repo, 'src', 'кириллица.ts'), 'x');
  writeFileSync(join(repo, '.gitignore'), 'ignored.log\n');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe('git snapshot and baseline file', () => {
  it('sees modified, untracked and deleted files, skips ignored ones, and keeps clean files out', () => {
    expect(snapshotTree(repo).size).toBe(0);
    writeFileSync(join(repo, 'a.ts'), 'changed');
    writeFileSync(join(repo, 'b.ts'), 'new');
    writeFileSync(join(repo, 'ignored.log'), 'noise');
    rmSync(join(repo, 'c.ts'));
    writeFileSync(join(repo, 'src', 'кириллица.ts'), 'y');
    const snap = snapshotTree(repo);
    expect([...snap.keys()].sort()).toEqual(['a.ts', 'b.ts', 'c.ts', 'src/кириллица.ts']);
    expect(snap.get('c.ts')).toBe('DELETED');
    expect(snap.get('a.ts')).toMatch(/^[0-9a-f]{40}$/);
  });

  it('a baseline round-trips through .git and the diff finds only what changed after it', () => {
    writeFileSync(join(repo, 'a.ts'), 'before');
    const base = snapshotTree(repo);
    const file = saveBaseline(base, repo);
    expect(file).toBe(baselineFile(repo));
    expect(git('status', '--porcelain')).not.toContain('mbridge-baseline');
    expect(loadBaseline(repo)).toEqual(base);
    expect(diffSnapshots(loadBaseline(repo)!, snapshotTree(repo))).toEqual([]);
    writeFileSync(join(repo, 'a.ts'), 'after');
    writeFileSync(join(repo, 'new.ts'), 'n');
    expect(diffSnapshots(loadBaseline(repo)!, snapshotTree(repo))).toEqual(['a.ts', 'new.ts']);
    // refresh: new.ts is unclaimed (absorbed), a.ts is still claimed by an open task (stays visible)
    const next = refreshBaseline(loadBaseline(repo)!, snapshotTree(repo), (p) => p === 'a.ts');
    expect(diffSnapshots(next, snapshotTree(repo))).toEqual(['a.ts']);
  });

  it('no baseline file means null, not a crash', () => {
    expect(loadBaseline(repo)).toBeNull();
  });
});

describe('old bridge guard', () => {
  it('MBRIDGE_ALLOW_LEGACY=1 switches the check off', async () => {
    const prev = process.env.MBRIDGE_ALLOW_LEGACY;
    process.env.MBRIDGE_ALLOW_LEGACY = '1';
    try {
      expect(await legacyBridgeOpen()).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.MBRIDGE_ALLOW_LEGACY;
      else process.env.MBRIDGE_ALLOW_LEGACY = prev;
    }
  });
});
