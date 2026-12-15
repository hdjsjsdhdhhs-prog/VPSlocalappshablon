import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '@/domain/theme';

/**
 * The admin is always one graphite theme (`.admin-theme` in index.css). Text colours are tokens there; this test reads them from the
 * file and checks WCAG 1.4.3 (4.5:1) on every surface that text of that colour sits on. A token edited back to the old
 * `#d94040`-ish red (or the emerald-600 badge) fails here, without a browser.
 */
const CSS = readFileSync(join(process.cwd(), 'src', 'styles', 'index.css'), 'utf8');

function adminTokens(): Record<string, string> {
  const start = CSS.search(/^\.admin-theme \{/m);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = CSS.indexOf('\n}', start);
  const block = CSS.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, '');
  const tokens: Record<string, string> = {};
  for (const m of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) tokens[m[1]!] = m[2]!.trim();
  return tokens;
}

const tokens = adminTokens();
const hex = (name: string): string => {
  const value = tokens[name];
  expect(value, `--${name} in .admin-theme`).toMatch(/^#[0-9a-f]{6}$/i);
  return value!;
};

/** `fg` at `alpha` over `bg` (what `bg-destructive/60` makes on a surface). */
function over(fg: string, bg: string, alpha: number): string {
  const channel = (i: number) => Math.round(parseInt(fg.slice(i, i + 2), 16) * alpha + parseInt(bg.slice(i, i + 2), 16) * (1 - alpha));
  return `#${[1, 3, 5].map((i) => channel(i).toString(16).padStart(2, '0')).join('')}`;
}

/** The surfaces text of the admin sits on: the page, cards, popovers and dialogs, wells, hover/selected rows, secondary buttons. */
const SURFACES = ['background', 'card', 'popover', 'muted', 'accent', 'secondary'] as const;

describe('.admin-theme: контраст текстовых токенов (WCAG 1.4.3, 4,5:1)', () => {
  it.each(['destructive-text', 'warning', 'success', 'foreground', 'muted-foreground'])('--%s на каждой поверхности админки ≥ 4,5:1', (name) => {
    for (const surface of SURFACES) expect(contrastRatio(hex(name), hex(surface)), `${name} on ${surface}`).toBeGreaterThanOrEqual(4.5);
  });

  it('бейдж «Подключён»: --success-strong-foreground на --success-strong ≥ 4,5:1 (было белое на emerald-600 = 3,65:1)', () => {
    expect(contrastRatio(hex('success-strong-foreground'), hex('success-strong'))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#ffffff', '#009966')).toBeLessThan(4.5);
  });

  it('красная кнопка «Удалить»: белый текст на --destructive/60 (так её рисует dark:bg-destructive/60) ≥ 4,5:1 на каждой поверхности — вторая роль токена цела', () => {
    for (const surface of SURFACES) {
      expect(contrastRatio(hex('destructive-foreground'), over(hex('destructive'), hex(surface), 0.6)), `button on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('текст предупреждения Alert в админке читается с --destructive-text: правило есть в CSS, внутри .admin-theme, для самого Alert и его описания', () => {
    expect(CSS).toMatch(/\.admin-theme \[data-slot='alert'\]\.text-destructive \{\s*color: var\(--destructive-text\);\s*\}/);
    expect(CSS).toMatch(/\.admin-theme \[data-slot='alert'\]\.text-destructive > \[data-slot='alert-description'\] \{\s*color: color-mix\(in oklab, var\(--destructive-text\) 90%, transparent\);\s*\}/);
  });

  it('оба токена бейджа заведены в @theme (иначе bg-success-strong и text-success-strong-foreground — пустые классы)', () => {
    expect(CSS).toContain('--color-success-strong: var(--success-strong);');
    expect(CSS).toContain('--color-success-strong-foreground: var(--success-strong-foreground);');
  });

  it('страницы «Бот» и «Уведомления» берут цвет бейджа из токенов, а не из #009966 (bg-emerald-600)', () => {
    for (const file of ['BotConnectionPage.tsx', 'NotificationsPage.tsx']) {
      const source = readFileSync(join(process.cwd(), 'src', 'features', 'admin', 'pages', file), 'utf8');
      expect(source, file).toContain('bg-success-strong text-success-strong-foreground');
      expect(source, file).not.toContain('bg-emerald-600');
    }
  });
});
