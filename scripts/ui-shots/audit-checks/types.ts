// Общие типы модулей проверок аудита (`pnpm ui:audit --checks axe,keys,motion`, задача 0059). Браузера здесь нет.
import type { ThemeMode } from '../args.ts';

export const CHECK_MODULES = ['axe', 'keys', 'motion', 'texts'] as const;
export type CheckModule = (typeof CHECK_MODULES)[number];

/** Общие поля записи любого модуля: «экран × ширина × тема». */
export interface CheckRecordBase {
  screen: string;
  group: string;
  width: number;
  /** null — админка (тема не применяется). */
  theme: ThemeMode | null;
  /** Хеш «набора» (версия правил модуля + определение экрана + данные харнесса); по нему `--resume` решает, пересчитывать ли. */
  hash: string;
  notes: string[];
  measuredAt: string;
}

export interface CheckKey {
  screen: string;
  width: number;
  theme: ThemeMode | null;
}

export const checkKeyOf = (r: CheckKey): string => `${r.screen}|${r.width}|${r.theme ?? '-'}`;

/** `--checks axe,keys` / `all` → список модулей без повторов в порядке запуска (axe → motion → texts → keys: чистая страница раньше, чем клавиши меняют состояние). */
export function parseChecks(value: string): CheckModule[] {
  const parts = value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) throw new Error('--checks: укажите модули (axe, keys, motion, texts или all)');
  const wanted = new Set<CheckModule>();
  for (const part of parts) {
    if (part === 'all') {
      for (const m of CHECK_MODULES) wanted.add(m);
    } else if ((CHECK_MODULES as readonly string[]).includes(part)) {
      wanted.add(part as CheckModule);
    } else {
      throw new Error(`--checks: неизвестный модуль «${part}». Допустимо: ${CHECK_MODULES.join(', ')}, all`);
    }
  }
  const order: CheckModule[] = ['axe', 'motion', 'texts', 'keys'];
  return order.filter((m) => wanted.has(m));
}

/** Укоротить и склеить пробелы: образцы в записях не должны раздувать `_checks.json`. */
export const shorten = (text: string, max: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, Math.max(0, max - 1))}…` : flat;
};
