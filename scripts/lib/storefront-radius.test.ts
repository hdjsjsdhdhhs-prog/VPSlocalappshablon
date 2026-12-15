// Guard for the storefront corner radii: every corner on the storefront must follow the shop's --radius token
// (shops.theme_config.radius), so the "Прямой интерфейс" setting (radius 0) really makes the storefront square.
// Hard-coded steps (rounded-xl = radius + 4 px, rounded-2xl = 16 px, rounded-full = always a circle) ignore the token.
// Use rounded-(--sf-radius-card|panel|pill) instead; a shape that must stay round by design (indicator dots, avatar,
// spinner) carries the marker `round-ok` on the same line.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cn } from '../../src/lib/utils';
import { REPO_ROOT } from './edge-functions';

/** rounded-xl / 2xl / 3xl / full, also with a side (rounded-t-2xl) or a variant prefix (after:rounded-full). */
const HARD_RADIUS = /\brounded-(?:(?:t|b|l|r|s|e|tl|tr|bl|br)-)?(?:xl|2xl|3xl|full)(?![\w-])/;
const ROUND_OK = 'round-ok';

/** Lines with a hard-coded radius and no `round-ok` marker: `line:text`. */
export function findHardRadius(source: string): string[] {
  return source
    .split(/\r?\n/)
    .map((text, i) => ({ text, line: i + 1 }))
    .filter(({ text }) => HARD_RADIUS.test(text) && !text.includes(ROUND_OK))
    .map(({ text, line }) => `${line}:${text.trim()}`);
}

/** The text of the `.glass-dock` rule blocks of a stylesheet. */
export function glassDockBlocks(css: string): string[] {
  return [...css.matchAll(/[^{}]*\.glass-dock[^{}]*\{[^{}]*\}/g)].map((m) => m[0]);
}

const SOURCE_DIRS = ['src/features/storefront', 'src/features/cart'];

function sourceFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.tsx') && !/\.test\./.test(name)) out.push(path);
    }
  };
  for (const d of SOURCE_DIRS) walk(join(REPO_ROOT, d));
  return out;
}

const relOf = (f: string) => relative(REPO_ROOT, f).replaceAll('\\', '/');

describe('storefront radii follow the --radius token', () => {
  it('scans the storefront and cart components', () => {
    const files = sourceFiles().map(relOf);
    expect(files.length).toBeGreaterThan(15);
    expect(files).toContain('src/features/storefront/components/CategoryTiles.tsx');
    expect(files).toContain('src/features/cart/CheckoutForm.tsx');
  });

  it('no component uses rounded-xl / 2xl / 3xl / full without a round-ok marker', () => {
    const hits = sourceFiles().flatMap((f) => findHardRadius(readFileSync(f, 'utf8')).map((h) => `${relOf(f)}:${h}`));
    expect(hits).toEqual([]);
  });

  it('index.css has no hard-coded steps and the dock radius does not clamp to 20-26 px', () => {
    const css = readFileSync(join(REPO_ROOT, 'src/styles/index.css'), 'utf8');
    expect(findHardRadius(css)).toEqual([]);
    const blocks = glassDockBlocks(css);
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) expect(block).not.toContain('clamp(20px');
    expect(blocks.join('\n')).toContain('var(--sf-radius-dock)');
  });

  it('declares the five --sf-radius-* tokens from --radius on :root and on .storefront-scene', () => {
    const css = readFileSync(join(REPO_ROOT, 'src/styles/index.css'), 'utf8').replaceAll('\r', '');
    const rule = css.match(/:root,\s*\.storefront-scene\s*\{([^{}]*)\}/);
    expect(rule, 'a shared :root, .storefront-scene rule').not.toBeNull();
    const body = rule?.[1] ?? '';
    const formulas = {
      '--sf-radius-card': 'calc(var(--radius) * 9 / 7)', // 18 px at 14
      '--sf-radius-panel': 'calc(var(--radius) * 8 / 7)', // 16 px at 14
      '--sf-radius-pill': 'calc(var(--radius) * 100)', // 0 -> square, > 0 -> pill
      '--sf-radius-dock': 'min(calc(var(--radius) * 11 / 7), 26px)', // 22 px at 14, at most 26 px
      '--sf-radius-nav-item': 'min(calc(var(--radius) * 8 / 7), 18px)', // 16 px at 14, at most 18 px
    };
    for (const [name, value] of Object.entries(formulas)) expect(body, name).toContain(`${name}: ${value};`);
    // Numbers behind the formulas: the default radius 14 px must give the pre-token values.
    expect([(14 * 9) / 7, (14 * 8) / 7, Math.min((14 * 11) / 7, 26), Math.min((14 * 8) / 7, 18)]).toEqual([18, 16, 22, 16]);
    // The dock and its items use the tokens.
    expect(css).toContain('--nav-item-radius: var(--sf-radius-nav-item);');
  });

  it('cn() (tailwind-merge) lets rounded-(--sf-radius-pill) replace the rounded-full of ui/badge at the call site', () => {
    // ui/badge.tsx is not imported (scripts are type-checked without JSX): its base classes are read from the source.
    const badgeSource = readFileSync(join(REPO_ROOT, 'src/components/ui/badge.tsx'), 'utf8');
    const badgeBase = /cva\(\s*"([^"]+)"/.exec(badgeSource)?.[1] ?? '';
    expect(badgeBase).toContain('rounded-full');
    const merged = cn(badgeBase, 'rounded-(--sf-radius-pill)');
    expect(merged).toContain('rounded-(--sf-radius-pill)');
    expect(merged).not.toMatch(/\brounded-full\b/);
    expect(cn('rounded-full', 'rounded-(--sf-radius-pill)')).toBe('rounded-(--sf-radius-pill)');
    // Same for the logo: its own card radius yields to the avatar's round-ok circle, not the other way round.
    expect(cn('rounded-(--sf-radius-card)', 'rounded-full')).toBe('rounded-full');
    expect(cn('rounded-lg', 'rounded-t-(--sf-radius-panel)')).toContain('rounded-t-(--sf-radius-panel)');
  });

  it('the guard itself recognises the forbidden classes (mutation check)', () => {
    for (const cls of ['rounded-xl', 'rounded-2xl', 'rounded-t-2xl', 'rounded-3xl', 'rounded-full', 'after:rounded-full', 'md:rounded-xl']) {
      expect(findHardRadius(`<div className="a ${cls} b" />`), cls).toHaveLength(1);
    }
    for (const ok of ['rounded-(--sf-radius-card)', 'rounded-lg', 'rounded-md', 'rounded-[inherit]', 'after:rounded-[inherit]', 'rounded-t-(--sf-radius-panel)']) {
      expect(findHardRadius(`<div className="a ${ok} b" />`), ok).toEqual([]);
    }
    expect(findHardRadius('<span className="rounded-full" /* round-ok */ />')).toEqual([]);
    expect(findHardRadius('a\n<div className="rounded-xl" />')).toEqual(['2:<div className="rounded-xl" />']);
    expect(glassDockBlocks('.glass-bar.glass-dock { border-radius: clamp(20px, 1px, 26px); }')[0]).toContain('clamp(20px');
  });
});
