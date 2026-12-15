// Модуль `axe`: автоматическая проверка доступности (axe-core через @axe-core/playwright, только в dev-инструментах).
// Чистая часть — разбор результатов axe в дефект/замечание/«не определено» и список подавленного шума; браузерная — `runAxe`.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { shorten, type CheckRecordBase } from './types.ts';

/** Версия правил модуля: смена тегов, порогов или списка шума меняет хеш, и `--resume` пересчитывает экраны. */
export const AXE_RULES_VERSION = 'a2';

/** Теги WCAG, которые считаются нарушением (по влиянию); `best-practice` идёт отдельной графой, только замечаниями. */
export const AXE_WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] as const;
export const AXE_TAGS = [...AXE_WCAG_TAGS, 'best-practice'] as const;
const WCAG = new Set<string>(AXE_WCAG_TAGS);

export type AxeImpact = 'critical' | 'serious' | 'moderate' | 'minor';
/** `defect` — WCAG и влияние critical/serious; `note` — WCAG и moderate/minor; `best-practice` — правило без WCAG-тега. */
export type AxeKind = 'defect' | 'note' | 'best-practice';

export interface AxeRawNode {
  target: unknown[];
  html: string;
  failureSummary?: string;
}
export interface AxeRawRule {
  id: string;
  impact?: string | null;
  help: string;
  tags: string[];
  nodes: AxeRawNode[];
}
export interface AxeRawResults {
  violations: AxeRawRule[];
  incomplete: AxeRawRule[];
}

export interface AxeSample {
  target: string;
  html: string;
  summary: string;
}
export interface AxeRuleOut {
  id: string;
  impact: AxeImpact;
  kind: AxeKind;
  help: string;
  nodes: number;
  samples: AxeSample[];
}
export interface AxeIncompleteOut {
  id: string;
  help: string;
  nodes: number;
  samples: AxeSample[];
}
export interface AxeSuppressed {
  rule: string;
  reason: string;
  nodes: number;
}

/** Шум, вызванный особенностью харнесса (не продукта): правило + необязательный шаблон селектора + обязательная причина. */
export interface KnownNoise {
  rule: string;
  /** Регулярное выражение (текст) по селектору узла; без него подавляются все узлы правила. */
  target?: string;
  /** Регулярное выражение (текст) по HTML узла; вместе с `target` должны совпасть оба. */
  html?: string;
  reason: string;
}

/**
 * Узел, скрытый библиотекой `aria-hidden` (её вызывает Radix, пока открыто модальное окно/список): она ставит `aria-hidden="true"`
 * вместе с маркером `data-aria-hidden="true"`. Обычный `aria-hidden` без маркера в исключение не попадает.
 */
export const RADIX_HIDDEN_MARKER = 'data-aria-hidden="true"';

/**
 * Подавленное видно в `_checks.md` с причиной и числом узлов. Если после прогона что-то шумит из-за харнесса или из-за известного
 * поведения библиотеки, его вносят сюда **с причиной**, а не отключают правило.
 */
export const KNOWN_NOISE: readonly KnownNoise[] = [
  {
    rule: 'aria-hidden-focus',
    html: RADIX_HIDDEN_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    reason:
      'Открытый Select (Radix) скрывает остальную страницу через aria-hidden (hideOthers) и держит фокус внутри списка (FocusScope, Tab наружу не уходит), ' +
      'поэтому «фокусируемое внутри aria-hidden» недостижимо с клавиатуры, пока список открыт; axe такой список за модальное окно не считает. ' +
      'Исключение действует только на узлы с маркером библиотеки data-aria-hidden="true" — обычный aria-hidden на ссылке или кнопке остаётся дефектом.',
  },
];

export interface AxeRecord extends CheckRecordBase {
  rules: AxeRuleOut[];
  /** `incomplete` axe: проверку нельзя довести до конца (контраст на градиенте/стекле) — не дефект. */
  incomplete: AxeIncompleteOut[];
  suppressed: AxeSuppressed[];
}

const IMPACTS: readonly AxeImpact[] = ['critical', 'serious', 'moderate', 'minor'];
const asImpact = (value: string | null | undefined): AxeImpact => (IMPACTS as readonly string[]).includes(value ?? '') ? (value as AxeImpact) : 'minor';

export function kindOf(tags: readonly string[], impact: AxeImpact): AxeKind {
  if (tags.some((t) => WCAG.has(t))) return impact === 'critical' || impact === 'serious' ? 'defect' : 'note';
  return 'best-practice';
}

const targetText = (target: unknown[]): string =>
  target
    .map((t) => (Array.isArray(t) ? t.join(' ') : String(t)))
    .join(' ')
    .trim();

const sampleOf = (node: AxeRawNode): AxeSample => ({
  target: shorten(targetText(node.target), 120),
  html: shorten(node.html, 120),
  summary: shorten(node.failureSummary ?? '', 160),
});

const MAX_SAMPLES = 5;

/** Разбор сырого результата axe: классификация, образцы (до 5), подавление шума. Пустой результат даёт пустые списки. */
export function classifyAxe(raw: AxeRawResults, noise: readonly KnownNoise[] = KNOWN_NOISE): Pick<AxeRecord, 'rules' | 'incomplete' | 'suppressed'> {
  const suppressed = new Map<string, AxeSuppressed>();
  const rules: AxeRuleOut[] = [];
  for (const rule of raw.violations) {
    const kept: AxeRawNode[] = [];
    for (const node of rule.nodes) {
      const text = targetText(node.target);
      const hit = noise.find((n) => n.rule === rule.id && (n.target === undefined || new RegExp(n.target).test(text)) && (n.html === undefined || new RegExp(n.html).test(node.html)));
      if (hit) {
        const key = `${hit.rule}|${hit.target ?? ''}|${hit.html ?? ''}`;
        const entry = suppressed.get(key) ?? { rule: hit.rule, reason: hit.reason, nodes: 0 };
        entry.nodes += 1;
        suppressed.set(key, entry);
      } else kept.push(node);
    }
    if (kept.length === 0) continue;
    const impact = asImpact(rule.impact);
    rules.push({ id: rule.id, impact, kind: kindOf(rule.tags, impact), help: shorten(rule.help, 120), nodes: kept.length, samples: kept.slice(0, MAX_SAMPLES).map(sampleOf) });
  }
  const incomplete: AxeIncompleteOut[] = raw.incomplete
    .filter((r) => r.nodes.length > 0)
    .map((r) => ({ id: r.id, help: shorten(r.help, 120), nodes: r.nodes.length, samples: r.nodes.slice(0, 2).map(sampleOf) }));
  const order = (r: AxeRuleOut) => IMPACTS.indexOf(r.impact);
  rules.sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id));
  incomplete.sort((a, b) => a.id.localeCompare(b.id));
  return { rules, incomplete, suppressed: [...suppressed.values()].sort((a, b) => a.rule.localeCompare(b.rule)) };
}

/** Прогон axe по уже подготовленной странице (после готовности экрана, анимации выключены контекстом). */
export async function runAxe(page: Page): Promise<AxeRawResults> {
  const results = await new AxeBuilder({ page }).withTags([...AXE_TAGS]).options({ resultTypes: ['violations', 'incomplete'] }).analyze();
  const pick = (rules: typeof results.violations): AxeRawRule[] =>
    rules.map((r) => ({
      id: r.id,
      impact: r.impact ?? null,
      help: r.help,
      tags: r.tags,
      nodes: r.nodes.map((n) => ({ target: n.target as unknown[], html: n.html, failureSummary: n.failureSummary })),
    }));
  return { violations: pick(results.violations), incomplete: pick(results.incomplete) };
}
