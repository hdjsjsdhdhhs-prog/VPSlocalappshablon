// Guard for the focus of the storefront (task 0063).
//
// 1. Tailwind v4 `outline-none` (and `outline-hidden`) also sets the style variable to `none`, and `outline-2` / `outline-offset-*` /
//    `outline-<colour>` only set a width, an offset or a colour: the style is read from that variable. So an element with `outline-none`
//    and `focus-visible:outline-2 …` has a focus ring with a width and NO style, i.e. no ring at all (it hid the ring of the warehouse card).
//    The focused state must say the style itself: `focus-visible:outline-solid`. `focus-visible:outline-none` (switching a ring off) is fine.
// 2. The floating bottom nav of the storefront is `position: fixed`; `scroll-padding-bottom` on <html> keeps a focused field above it.
//    The admin has its own rule; the storefront rule must not reach pages of the admin (the builder preview would get the allowance twice).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from './edge-functions';

/** `outline-none` / `outline-hidden` without a variant prefix. */
const BARE_OFF = /(?<![\w:[-])outline-(?:none|hidden)(?![\w-])/;
/** A focus outline that sets a width, an offset or a colour (not a style, not «off»). */
const FOCUS_RING = /focus-visible:outline-(?!none\b|hidden\b|solid\b|dashed\b|dotted\b|double\b)[\w[(-]/;
/** A focus outline that says its style. */
const FOCUS_STYLE = /focus-visible:outline-(?:solid|dashed|dotted|double)(?![\w-])/;
const WINDOW = 4;

/** Lines with a bare `outline-none` whose neighbourhood has a focus-visible ring but no focus-visible style: `line:text`. */
export function findDeadFocusRing(source: string): string[] {
  const lines = source.split(/\r?\n/);
  const hits: string[] = [];
  lines.forEach((text, i) => {
    if (!BARE_OFF.test(text)) return;
    const near = lines.slice(Math.max(0, i - WINDOW), i + WINDOW + 1).join('\n');
    if (FOCUS_RING.test(near) && !FOCUS_STYLE.test(near)) hits.push(`${i + 1}:${text.trim()}`);
  });
  return hits;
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

describe('findDeadFocusRing', () => {
  it('flags the old class list of the warehouse card: outline-none with a ring that has no style', () => {
    const old = [
      "'glass-panel relative flex min-h-18 w-full text-left outline-none',",
      "'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',",
    ].join('\n');
    expect(findDeadFocusRing(old)).toEqual(["1:'glass-panel relative flex min-h-18 w-full text-left outline-none',"]);
  });

  it('accepts the same ring when the focused state says its style, and outline-hidden is treated like outline-none', () => {
    const fixed = "'text-left outline-none',\n'focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring',";
    expect(findDeadFocusRing(fixed)).toEqual([]);
    expect(findDeadFocusRing("'outline-hidden focus-visible:outline-2'")).toHaveLength(1);
  });

  it('leaves alone: a programmatic focus target (no ring next to it) and a ring that is switched off or has no outline-none', () => {
    expect(findDeadFocusRing("'fixed inset-x-0 bottom-0 z-50 rounded-t-lg border-b-0 outline-none'")).toEqual([]);
    expect(findDeadFocusRing("'after:inset-0 focus-visible:outline-none'")).toEqual([]);
    expect(findDeadFocusRing("'flex focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring'")).toEqual([]);
  });
});

describe('the focus ring of the storefront', () => {
  it('scans the storefront and cart components', () => {
    const files = sourceFiles().map(relOf);
    expect(files.length).toBeGreaterThan(15);
    expect(files).toContain('src/features/storefront/warehouses/WarehouseOption.tsx');
    expect(files).toContain('src/features/storefront/components/Gallery.tsx');
  });

  it('no component has outline-none together with a focus-visible ring that lacks a style', () => {
    const hits = sourceFiles().flatMap((f) => findDeadFocusRing(readFileSync(f, 'utf8')).map((h) => `${relOf(f)}:${h}`));
    expect(hits).toEqual([]);
  });

  it('the warehouse card says the style of its focus ring', () => {
    const src = readFileSync(join(REPO_ROOT, 'src/features/storefront/warehouses/WarehouseOption.tsx'), 'utf8');
    expect(src).toMatch(/focus-visible:outline-2/);
    expect(src).toMatch(/focus-visible:outline-solid/);
  });
});

describe('scroll-padding-bottom of the storefront (index.css)', () => {
  const css = readFileSync(join(REPO_ROOT, 'src/styles/index.css'), 'utf8').replaceAll('\r\n', '\n');
  const rule = (selector: string) => {
    const at = css.indexOf(selector);
    return at < 0 ? null : css.slice(at, css.indexOf('}', at) + 1);
  };

  it('has a rule on <html> for pages with the storefront scene that leaves out the admin', () => {
    const block = rule('html:has(.storefront-scene):not(:has(body.admin-theme))');
    expect(block).not.toBeNull();
    expect(block).toContain('scroll-padding-bottom');
  });

  it('the allowance is the one of `pb-nav`: panel + gap + safe area (+ breathing space), from the same variables', () => {
    const block = rule('html:has(.storefront-scene):not(:has(body.admin-theme))')!;
    for (const v of ['--bottom-nav-height', '--bottom-nav-gap', '--safe-bottom']) expect(block).toContain(`var(${v})`);
    expect(css).toMatch(/@utility pb-nav \{[^}]*var\(--bottom-nav-height\) \+ var\(--bottom-nav-gap\) \+ var\(--safe-bottom\)/);
  });

  it('the admin keeps its own rule, and nothing here is a bare `html` / `body` rule', () => {
    expect(rule('html:has(body.admin-theme) {\n  scroll-padding-top')).toContain('--admin-savebar-h');
    expect(css).toContain('scroll-padding-bottom: calc(var(--admin-bottomnav-h, 4rem)');
    expect(css).not.toMatch(/^\s*(?:html|body)\s*\{[^}]*scroll-padding-bottom/m);
  });
});
