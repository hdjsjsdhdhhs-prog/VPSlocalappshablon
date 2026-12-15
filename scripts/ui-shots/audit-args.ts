// Разбор аргументов `pnpm ui:audit` и выбор экранов из набора. Чистые функции: браузер и Vite здесь не запускаются.
import { join } from 'node:path';
import { CliError } from '../lib/cli.ts';
import type { AuditScreen, AuditTier } from './audit-set.ts';
import { parseChecks, type CheckModule } from './audit-checks/types.ts';

export const DEFAULT_AUDIT_OUT = join('agent-bridge', 'reports', 'shots', 'audit');

export interface AuditOptions {
  /** Пусто — все группы. */
  groups: string[];
  tier: 'all' | AuditTier;
  /** Пусто — все экраны выбранных групп и уровней. */
  screens: string[];
  /** Пусто — ширины по умолчанию для уровня экрана. */
  widths: number[];
  resume: boolean;
  list: boolean;
  out: string;
  /** Сколько кадров снимать одновременно (по умолчанию один). */
  jobs: number;
  /** Модули проверок в браузере (0059): пусто — обычный прогон 0058, `_audit.json`; иначе — только эти модули, результат в `_checks.json`. */
  checks: CheckModule[];
}

const VALUE_FLAGS = new Set(['group', 'tier', 'screens', 'widths', 'out', 'jobs', 'checks']);
const BOOLEAN_FLAGS = new Set(['resume', 'list']);

const splitList = (value: string): string[] =>
  value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/** `--group a,b --tier 1|2|all --screens a,b --widths 360,768 --resume --list --out <каталог> --jobs N`; форма `--флаг=значение` тоже допустима. */
export function parseAuditArgs(argv: readonly string[]): AuditOptions {
  const values = new Map<string, string>();
  const bools = new Set<string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (!arg.startsWith('--')) throw new CliError(`Неожиданный аргумент «${arg}». Формат: --флаг значение`);
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);
    if (BOOLEAN_FLAGS.has(name)) {
      if (inline !== undefined && inline !== 'true') throw new CliError(`Флаг --${name} не принимает значение`);
      bools.add(name);
    } else if (VALUE_FLAGS.has(name)) {
      const value = inline ?? argv[i + 1];
      if (value === undefined || (inline === undefined && value.startsWith('--'))) throw new CliError(`Укажите значение: --${name} <значение>`);
      if (inline === undefined) i += 1;
      values.set(name, value);
    } else {
      throw new CliError(`Неизвестный флаг --${name}. Допустимо: --group, --tier, --screens, --widths, --resume, --list, --out, --jobs, --checks`);
    }
  }

  const rawTier = values.get('tier') ?? 'all';
  if (rawTier !== '1' && rawTier !== '2' && rawTier !== 'all') throw new CliError(`--tier: 1, 2 или all (получено «${rawTier}»)`);
  const rawWidths = values.get('widths');
  const widths = rawWidths === undefined ? [] : splitList(rawWidths).map((w) => Number(w));
  if (rawWidths !== undefined && (widths.length === 0 || widths.some((w) => !Number.isInteger(w) || w < 280 || w > 3840))) {
    throw new CliError(`--widths: целые числа от 280 до 3840 через запятую (получено «${rawWidths}»)`);
  }
  const rawJobs = values.get('jobs');
  const jobs = rawJobs === undefined ? 1 : Number(rawJobs);
  if (!Number.isInteger(jobs) || jobs < 1 || jobs > 6) throw new CliError(`--jobs: целое число от 1 до 6 (получено «${rawJobs}»)`);
  const rawChecks = values.get('checks');
  let checks: CheckModule[] = [];
  if (rawChecks !== undefined) {
    try {
      checks = parseChecks(rawChecks);
    } catch (err) {
      throw new CliError(err instanceof Error ? err.message : String(err));
    }
  }
  return {
    checks,
    groups: splitList(values.get('group') ?? ''),
    tier: rawTier === 'all' ? 'all' : (Number(rawTier) as AuditTier),
    screens: splitList(values.get('screens') ?? ''),
    widths: [...new Set(widths)],
    resume: bools.has('resume'),
    list: bools.has('list'),
    out: values.get('out') ?? DEFAULT_AUDIT_OUT,
    jobs,
  };
}

/** Экраны набора под фильтры. Неизвестная группа или экран — ошибка с перечнем допустимого (опечатка не должна молча сужать прогон). */
export function selectAuditScreens(set: readonly AuditScreen[], opts: Pick<AuditOptions, 'groups' | 'tier' | 'screens'>): AuditScreen[] {
  const groups = [...new Set(set.map((s) => s.group))];
  const unknownGroups = opts.groups.filter((g) => !groups.includes(g));
  if (unknownGroups.length > 0) throw new CliError(`Неизвестные группы: ${unknownGroups.join(', ')}. Доступно: ${groups.join(', ')}`);
  const names = new Set(set.map((s) => s.name));
  const unknownScreens = opts.screens.filter((n) => !names.has(n));
  if (unknownScreens.length > 0) throw new CliError(`Экраны не входят в набор аудита: ${unknownScreens.join(', ')} (список — --list)`);
  return set.filter(
    (s) =>
      (opts.groups.length === 0 || opts.groups.includes(s.group)) &&
      (opts.tier === 'all' || s.tier === opts.tier) &&
      (opts.screens.length === 0 || opts.screens.includes(s.name)),
  );
}
