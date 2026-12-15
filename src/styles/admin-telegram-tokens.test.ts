import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The blues of Telegram in the admin (the logo on «Подключение бота», «Рассылка», «Уведомления» and the Premium Emoji sparkle) are
 * tokens of `.admin-theme`, not literals in components (0066, P4). The storefront has its own `--telegram-*` in another scope.
 */
const ROOT = process.cwd();
const CSS = readFileSync(join(ROOT, 'src', 'styles', 'index.css'), 'utf8');

function adminBlock(): string {
  const start = CSS.search(/^\.admin-theme \{/m);
  expect(start).toBeGreaterThanOrEqual(0);
  // Without the comments: a note may name `--telegram-*` to explain what this scope does not own.
  return CSS.slice(start, CSS.indexOf('\n}', start)).replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Components of the admin: every `.ts`/`.tsx` under `src/features/admin`, tests excluded (they may name a colour in an assertion). */
function adminSources(dir = join(ROOT, 'src', 'features', 'admin')): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return adminSources(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : [];
  });
}

describe('admin: цвета Telegram — токены, а не значения в компонентах', () => {
  it('токены --brand-telegram и --brand-telegram-soft заведены в .admin-theme с прежними значениями', () => {
    const block = adminBlock();
    expect(block).toMatch(/--brand-telegram:\s*#2aabee;/);
    expect(block).toMatch(/--brand-telegram-soft:\s*#6ab3f3;/);
  });

  it('токены витрины --telegram-* не тронуты и не заведены под другим именем в области админки', () => {
    expect(CSS).toMatch(/--telegram-blue:\s*#2aabee;/);
    expect(adminBlock()).not.toMatch(/--telegram-/);
  });

  it('в src/features/admin (без тестов) нет #2aabee и #6ab3f3', () => {
    const offenders = adminSources().filter((file) => /#(2aabee|6ab3f3)\b/i.test(readFileSync(file, 'utf8')));
    expect(offenders.map((f) => f.slice(ROOT.length + 1))).toEqual([]);
  });

  it.each([
    ['src/features/admin/pages/BotConnectionPage.tsx', 'text-(--brand-telegram)'],
    ['src/features/admin/pages/BroadcastPage.tsx', 'text-(--brand-telegram)'],
    ['src/features/admin/pages/NotificationsPage.tsx', 'text-(--brand-telegram)'],
    ['src/features/admin/components/PremiumEmoji.tsx', 'text-(--brand-telegram-soft)'],
    ['src/features/admin/components/TelegramPreview.tsx', 'text-(--brand-telegram-soft)'],
  ])('%s рисует цвет классом %s', (file, cls) => {
    expect(readFileSync(join(ROOT, file), 'utf8')).toContain(cls);
  });
});
