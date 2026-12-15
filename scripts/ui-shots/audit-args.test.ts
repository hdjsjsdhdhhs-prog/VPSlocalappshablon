import { describe, expect, it } from 'vitest';
import { CliError } from '../lib/cli.ts';
import { parseAuditArgs, selectAuditScreens } from './audit-args.ts';
import type { AuditScreen } from './audit-set.ts';

describe('parseAuditArgs', () => {
  it('без аргументов — все группы, все уровни, без --resume, один поток', () => {
    expect(parseAuditArgs([])).toMatchObject({ groups: [], tier: 'all', screens: [], widths: [], resume: false, list: false, jobs: 1 });
  });

  it('значения и формы --флаг=значение', () => {
    const o = parseAuditArgs(['--group', 'products,builder', '--tier=1', '--screens', 'a,b', '--widths', '360,768', '--resume', '--jobs', '3', '--out', 'x/y']);
    expect(o).toMatchObject({ groups: ['products', 'builder'], tier: 1, screens: ['a', 'b'], widths: [360, 768], resume: true, jobs: 3, out: 'x/y' });
  });

  it('ошибки: неизвестный флаг, плохой уровень, ширина вне диапазона, лишний аргумент, флаг без значения', () => {
    expect(() => parseAuditArgs(['--wat'])).toThrow(CliError);
    expect(() => parseAuditArgs(['--tier', '3'])).toThrow(/--tier/);
    expect(() => parseAuditArgs(['--widths', '100'])).toThrow(/--widths/);
    expect(() => parseAuditArgs(['--jobs', '0'])).toThrow(/--jobs/);
    expect(() => parseAuditArgs(['abc'])).toThrow(CliError);
    expect(() => parseAuditArgs(['--group'])).toThrow(/Укажите значение/);
  });
});

describe('selectAuditScreens', () => {
  const set: AuditScreen[] = [
    { name: 'a', group: 'g1', tier: 1, themes: ['dark'] },
    { name: 'b', group: 'g1', tier: 1, themes: ['dark'] },
    { name: 'c', group: 'other-admin', tier: 2, themes: ['dark'] },
  ];
  const opts = (patch: Partial<Parameters<typeof selectAuditScreens>[1]> = {}) => ({ groups: [], tier: 'all' as const, screens: [], ...patch });

  it('фильтры по группе, уровню и именам', () => {
    expect(selectAuditScreens(set, opts()).map((s) => s.name)).toEqual(['a', 'b', 'c']);
    expect(selectAuditScreens(set, opts({ groups: ['g1'] })).map((s) => s.name)).toEqual(['a', 'b']);
    expect(selectAuditScreens(set, opts({ tier: 2 })).map((s) => s.name)).toEqual(['c']);
    expect(selectAuditScreens(set, opts({ screens: ['b'] })).map((s) => s.name)).toEqual(['b']);
  });

  it('неизвестная группа или экран — ошибка, а не молчаливое сужение', () => {
    expect(() => selectAuditScreens(set, opts({ groups: ['nope'] }))).toThrow(/Неизвестные группы: nope/);
    expect(() => selectAuditScreens(set, opts({ screens: ['zzz'] }))).toThrow(/не входят в набор/);
  });
});
