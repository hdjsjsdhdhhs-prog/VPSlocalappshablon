// Guard for the touch targets and the clipped text of task 0064. It reads sources (as the guards of 0033/0062/0063 do) and does NOT
// replace the browser run of `pnpm ui:audit`: it only keeps the properties that run proved from being deleted by accident.
//
// 1. Below 1024 px every control of the admin pages of this task is ≥ 44 px: the fields and buttons say `max-lg:h-11`, the row of a switch
//    is a `label` with `max-lg:min-h-11` (the audit does not count a switch inside a label that is ≥ 44 high), and a `SelectItem` is
//    `max-lg:min-h-11`. From 1024 nothing changes (the classes are `max-lg:` only). The shared button / input / switch are not touched.
// 2. Two storefront texts must not be cut off by their box: the quick-add title wraps a word that is wider than the box (`break-words`),
//    the centred, clamped caption of a category icon is half a pixel wider than its 72 px column (the margin takes it back).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from './edge-functions';

const read = (path: string) => readFileSync(join(REPO_ROOT, path), 'utf8').replaceAll('\r\n', '\n');

/** The JSX opening tag that starts at the first occurrence of `anchor` (up to its closing `>` at the end of a line or the same line). */
function tagFrom(source: string, anchor: string): string {
  const at = source.indexOf(anchor);
  if (at < 0) throw new Error(`нет «${anchor}»`);
  const start = source.lastIndexOf('<', at);
  const end = source.indexOf('>', at);
  return source.slice(start, end + 1);
}

describe('SelectItem (the only change in components/ui for this task)', () => {
  const select = read('src/components/ui/select.tsx');
  const item = select.slice(select.indexOf('function SelectItem'), select.indexOf('function SelectSeparator'));

  it('an item is at least 44 px high below 1024 px and keeps its height from 1024', () => {
    expect(item).toContain('max-lg:min-h-11');
    expect(select.match(/max-lg:/g)).toHaveLength(1);
  });

  it('the trigger and the shared button / input / switch carry no `max-lg:` rule: they are used by the storefront too', () => {
    for (const file of ['button', 'input', 'switch']) expect(read(`src/components/ui/${file}.tsx`)).not.toContain('max-lg:');
  });
});

describe('the rows of the admin pages', () => {
  const fulfillment = read('src/features/admin/pages/FulfillmentPage.tsx');
  const store = read('src/features/admin/pages/StorePage.tsx');
  const categories = read('src/features/admin/pages/CategoriesPage.tsx');

  it('«Склады и получение»: both switch rows are labels that are 44 px high on a phone', () => {
    const labels = fulfillment.match(/<label className="[^"]*">/g) ?? [];
    expect(labels).toHaveLength(2);
    for (const label of labels) expect(label).toContain('max-lg:min-h-11');
    // The switch is inside the label (a click on the caption toggles it), not next to it.
    expect(fulfillment).toMatch(/<label[^>]*>\s*<Switch[\s\S]*?<\/label>/);
  });

  it('«Магазин и контакты»: the two block switches are labels of 44 px, every field is 44 px, the picture buttons are 44 px', () => {
    expect(store).toMatch(/<label key=\{k\} className="[^"]*max-lg:min-h-11[^"]*">\s*<Switch/);
    for (const anchor of ['id="s-name"', 'id={`i-${k}`}', 'id="i-channel-label"', 'id="i-channel-url"']) expect(tagFrom(store, anchor)).toContain('max-lg:h-11');
    for (const anchor of ['path={shop.logo_path}', 'path={shop.cover_path}']) expect(tagFrom(store, anchor)).toContain('max-lg:[&_button]:h-11');
  });

  it('«Категории»: the field and the button of the new-category form are 44 px', () => {
    expect(tagFrom(categories, 'id="new-cat"')).toContain('max-lg:h-11');
    expect(tagFrom(categories, '<Button type="submit"')).toContain('max-lg:h-11');
  });

  it('«Категории»: the delete dialog has no button or list without a phone height (0068: the list «Перенести товары в» and «В архив» were 36 px)', () => {
    const dialog = categories.slice(categories.indexOf('function DeleteCategoryDialog'), categories.indexOf('function CategoryRow'));
    // «Удалить навсегда» and «Отмена» are in the shared ConfirmDeleteDialog (`max-lg:h-11` there), the two controls below are this page's own.
    const own = dialog.match(/<(?:Button|SelectTrigger)\b[^>]*>/g) ?? [];
    expect(own).toHaveLength(2);
    expect(own[0]).toContain('data-testid="category-delete-archive"');
    expect(own[1]).toContain('data-testid="category-delete-target"');
    expect(own[0]).toContain('max-lg:h-11');
    // The trigger carries `data-[size=default]:h-9`: a bare `max-lg:h-11` would not win, so the rule names the size too.
    expect(own[1]).toContain('max-lg:data-[size=default]:h-11');
    expect(read('src/features/admin/components/ConfirmDeleteDialog.tsx').match(/max-lg:h-11/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe('«Все магазины платформы» at 1024–1279 px', () => {
  it('the mark buttons are a little narrower there only (so the four marks fit in two lines of the narrow column), nowhere else', () => {
    const page = read('src/features/admin/pages/PlatformShopsPage.tsx');
    const button = tagFrom(page, 'data-testid={`platform-mark-${o.id}`}');
    expect(button).toContain('lg:max-xl:px-2.5');
    // Below 1024 and from 1280 the padding is the old one.
    expect(button).toContain('max-lg:px-2');
    expect(button).not.toMatch(/(?<![\w:-])xl:px-/);
  });
});

describe('text that must not be cut off (storefront)', () => {
  it('the quick-add title wraps a word wider than its box', () => {
    const sheet = read('src/features/storefront/components/QuickAddSheet.tsx');
    const title = tagFrom(sheet, '<DialogTitle className=');
    expect(title).toContain('line-clamp-2');
    expect(title).toContain('break-words');
  });

  it('the caption of a category icon: two lines, the box is the column itself (`w-full`), so a long word wraps by letters instead of spilling onto the next caption (0067: the 0.5 px stretch that only silenced the audit is gone)', () => {
    const icons = read('src/features/storefront/components/CategoryIcons.tsx');
    const caption = tagFrom(icons, 'line-clamp-2');
    for (const cls of ['line-clamp-2', 'break-words', 'text-xs']) expect(caption).toContain(cls);
    // A definite width: without it the box grows to the longest word and `break-words` has nothing to break.
    expect(caption).toMatch(/(?<![\w-])w-full(?![\w-])/);
    // The «…» of a centred clamped caption sticks out by 2 px; the audit rule knows it (audit-dom.ts), the caption is not widened for it.
    for (const cls of ['-mx-[0.25px]', 'w-[calc(100%+0.5px)]']) expect(caption).not.toContain(cls);
  });
});
