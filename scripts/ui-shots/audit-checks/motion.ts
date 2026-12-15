// Модуль `motion`: соблюдает ли интерфейс `prefers-reduced-motion`. Два прохода по одному экрану (`reduce` и `no-preference`),
// классификация вычисленных стилей (анимации, переходы, бесконечные) и статический обзор исходников.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Page } from '@playwright/test';
import { shorten, type CheckRecordBase } from './types.ts';

export const MOTION_RULES_VERSION = 'm1';
/** Анимации и переходы короче этого порога (с) не считаются движением. */
export const MOTION_MIN_SECONDS = 0.05;
/** Переходы только по этим свойствам допустимы, если короче `COLOR_TRANSITION_MAX` (с). */
export const COLOR_PROPERTIES: ReadonlySet<string> = new Set(['color', 'background-color', 'border-color', 'opacity', 'box-shadow', 'text-decoration-color', 'outline-color', 'fill', 'stroke', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color']);
export const COLOR_TRANSITION_MAX = 0.2;

export interface MotionEntry {
  selector: string;
  kind: 'animation' | 'transition';
  /** Имя анимации или свойство перехода. */
  name: string;
  /** Длительность, секунды. */
  seconds: number;
  infinite: boolean;
  /** Элемент похож на индикатор загрузки (`animate-spin`, `role=status`, `aria-busy`). */
  spinner: boolean;
}

export interface MotionMeasure {
  entries: MotionEntry[];
  /** Сколько анимаций/переходов реально идёт сейчас (`document.getAnimations()`). */
  running: number;
  elements: number;
}

export type MotionFindingKind = 'animation' | 'infinite' | 'transition' | 'spinner';

export interface MotionFinding {
  kind: MotionFindingKind;
  selector: string;
  detail: string;
}

export interface MotionPass {
  /** Число нарушений по видам (spinner — не нарушение, а отдельная пометка). */
  counts: Record<MotionFindingKind, number>;
  /** До 10 образцов на вид. */
  samples: MotionFinding[];
  running: number;
  elements: number;
}

export interface MotionRecord extends CheckRecordBase {
  reduce: MotionPass;
  /** Для сравнения: сколько движется без `reduce` (чтобы видеть, что проверка не пуста). */
  noPreference: MotionPass;
}

const MAX_SAMPLES_PER_KIND = 10;

/** Классификация вычисленных стилей одного прохода. Чистая функция: `measure` берётся из `measureMotion` или из теста. */
export function classifyMotion(measure: MotionMeasure): MotionPass {
  const counts: Record<MotionFindingKind, number> = { animation: 0, infinite: 0, transition: 0, spinner: 0 };
  const samples: MotionFinding[] = [];
  const perKind = new Map<MotionFindingKind, number>();
  const add = (kind: MotionFindingKind, selector: string, detail: string) => {
    counts[kind] += 1;
    const n = perKind.get(kind) ?? 0;
    if (n < MAX_SAMPLES_PER_KIND) samples.push({ kind, selector, detail });
    perKind.set(kind, n + 1);
  };
  for (const e of measure.entries) {
    if (e.kind === 'animation') {
      if (e.seconds <= MOTION_MIN_SECONDS && !e.infinite) continue;
      if (e.spinner) {
        add('spinner', e.selector, `${e.name} ${e.seconds}s${e.infinite ? ' бесконечно' : ''}`);
        continue;
      }
      if (e.infinite) add('infinite', e.selector, `${e.name} ${e.seconds}s бесконечно`);
      else add('animation', e.selector, `${e.name} ${e.seconds}s`);
    } else {
      if (e.seconds <= MOTION_MIN_SECONDS) continue;
      const colorish = COLOR_PROPERTIES.has(e.name);
      if (colorish && e.seconds < COLOR_TRANSITION_MAX) continue;
      add('transition', e.selector, `${e.name} ${e.seconds}s`);
    }
  }
  return { counts, samples, running: measure.running, elements: measure.elements };
}

/** Число нарушений прохода (без индикаторов загрузки). */
export const violationsOf = (pass: MotionPass): number => pass.counts.animation + pass.counts.infinite + pass.counts.transition;

/** Выполняется в браузере: перечень анимаций и переходов по вычисленным стилям всех элементов. */
export function measureMotion(): MotionMeasure {
  const toSeconds = (v: string): number => {
    const t = v.trim();
    if (t.endsWith('ms')) return Number.parseFloat(t) / 1000;
    return Number.parseFloat(t) || 0;
  };
  const list = (v: string): string[] => v.split(',').map((s) => s.trim());
  const entries: Array<{ selector: string; kind: 'animation' | 'transition'; name: string; seconds: number; infinite: boolean; spinner: boolean }> = [];
  const all = document.querySelectorAll('*');
  for (const el of all) {
    const cs = getComputedStyle(el);
    const hasAnim = cs.animationName !== 'none' && cs.animationName !== '';
    const trDur = list(cs.transitionDuration);
    const hasTransition = trDur.some((d) => toSeconds(d) > 0);
    if (!hasAnim && !hasTransition) continue;
    const cls = typeof el.className === 'string' ? el.className : (el.getAttribute('class') ?? '');
    const short = cls.split(/\s+/).filter(Boolean).slice(0, 2).map((c) => `.${c}`).join('');
    const label = (el.getAttribute('aria-label') ?? '').slice(0, 24);
    const selector = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : short}${label ? ` «${label}»` : ''}`;
    const spinner = /(^|\s)animate-spin(\s|$)/.test(cls) || el.closest('[role=status], [aria-busy="true"]') !== null;
    if (hasAnim) {
      const names = list(cs.animationName);
      const durs = list(cs.animationDuration);
      const counts = list(cs.animationIterationCount);
      names.forEach((name, i) => {
        if (name === 'none') return;
        entries.push({ selector, kind: 'animation', name, seconds: toSeconds(durs[i % durs.length]!), infinite: counts[i % counts.length] === 'infinite', spinner });
      });
    }
    if (hasTransition) {
      const props = list(cs.transitionProperty);
      props.forEach((prop, i) => {
        const seconds = toSeconds(trDur[i % trDur.length]!);
        if (seconds > 0) entries.push({ selector, kind: 'transition', name: prop, seconds, infinite: false, spinner: false });
      });
    }
  }
  return { entries, running: document.getAnimations().length, elements: all.length };
}

/** Оба прохода на уже подготовленной странице (контекст харнесса открыт с `reduce`; для сравнения переключается на `no-preference` и обратно). */
export async function runMotion(page: Page): Promise<Pick<MotionRecord, 'reduce' | 'noPreference'>> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(100);
  const reduce = classifyMotion(await page.evaluate(measureMotion));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForTimeout(250);
  const noPreference = classifyMotion(await page.evaluate(measureMotion));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  return { reduce, noPreference };
}

// ---- статический обзор исходников -----------------------------------------------------------------------------------

export interface StaticPattern {
  pattern: string;
  total: number;
  files: Array<{ file: string; count: number }>;
}

export interface StaticMotionScan {
  patterns: StaticPattern[];
  /** Есть ли в стилях глобальное правило `@media (prefers-reduced-motion: reduce)` с обнулением анимаций/переходов. */
  globalRule: { found: boolean; file: string | null; excerpt: string };
  filesScanned: number;
}

export const STATIC_PATTERNS = ['prefers-reduced-motion', 'motion-reduce:', 'motion-safe:', '@keyframes', 'animate-'] as const;

const WALK_EXT = /\.(css|ts|tsx)$/;

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (name === 'node_modules' || name === 'assets') continue;
      walk(full, out);
    } else if (WALK_EXT.test(name) && !/\.test\.tsx?$/.test(name)) out.push(full);
  }
}

/** Ищет глобальное правило в тексте CSS: блок `@media (prefers-reduced-motion: reduce)`, где задано обнуление длительностей/анимаций. */
export function findGlobalReduceRule(css: string): { found: boolean; excerpt: string } {
  const re = /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    let depth = 1;
    let i = m.index + m[0].length;
    const start = i;
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') depth -= 1;
      i += 1;
    }
    const body = css.slice(start, i - 1);
    if (/(animation-duration|animation:\s*none|transition-duration|transition:\s*none|animation-iteration-count)/.test(body)) {
      return { found: true, excerpt: shorten(body, 220) };
    }
  }
  return { found: false, excerpt: '' };
}

/** `findstr /s /n` по `src\` и `src\styles\` в виде чистой функции от корня репозитория. */
export function scanMotionStatic(root: string): StaticMotionScan {
  const files: string[] = [];
  walk(join(root, 'src'), files);
  const counts = new Map<string, Map<string, number>>(STATIC_PATTERNS.map((p) => [p, new Map<string, number>()]));
  let globalRule: StaticMotionScan['globalRule'] = { found: false, file: null, excerpt: '' };
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const rel = relative(root, file).replace(/\\/g, '/');
    for (const pattern of STATIC_PATTERNS) {
      let n = 0;
      for (let at = text.indexOf(pattern); at !== -1; at = text.indexOf(pattern, at + pattern.length)) n += 1;
      if (n > 0) counts.get(pattern)!.set(rel, n);
    }
    if (file.endsWith('.css') && !globalRule.found) {
      const rule = findGlobalReduceRule(text);
      if (rule.found) globalRule = { found: true, file: rel, excerpt: rule.excerpt };
    }
  }
  return {
    patterns: STATIC_PATTERNS.map((pattern) => {
      const perFile = [...counts.get(pattern)!.entries()].map(([file, count]) => ({ file, count })).sort((a, b) => b.count - a.count || a.file.localeCompare(b.file));
      return { pattern, total: perFile.reduce((s, f) => s + f.count, 0), files: perFile };
    }),
    globalRule,
    filesScanned: files.length,
  };
}
