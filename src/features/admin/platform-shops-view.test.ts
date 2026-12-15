import { describe, expect, it } from 'vitest';
import type { PlatformShop } from './functions-api';
import {
  DEFAULT_MARK_FILTER,
  DEFAULT_SORT_MODE,
  DEFAULT_TYPE_FILTER,
  MARK_FILTERS,
  SORT_MODES,
  TYPE_FILTERS,
  countPlatformShops,
  parseMarkFilter,
  parseSortMode,
  parseTypeFilter,
  selectPlatformShops,
  shopKind,
  shopMark,
} from './platform-shops-view';

let seq = 0;
/** Minimal shop: only the fields the module reads matter; the rest of PlatformShop is irrelevant here. */
function shop(over: Partial<Pick<PlatformShop, 'name' | 'slug' | 'mode' | 'status' | 'is_demo'>> & { emails?: Array<string | null>; mark?: unknown } = {}) {
  seq += 1;
  const { emails = [], ...rest } = over;
  return {
    name: `Shop ${seq}`,
    slug: `shop-${seq}`,
    mode: 'live' as PlatformShop['mode'],
    status: 'active' as PlatformShop['status'],
    is_demo: false,
    members: emails.map((email, i) => ({ user_id: `u${seq}-${i}`, email, role: 'owner' as const, since: '2026-01-01' })),
    ...rest,
  };
}
const names = (list: Array<{ name: string }>) => list.map((s) => s.name);

describe('shopKind', () => {
  it('maps every is_demo/mode combination; a DEMO in mode live is a DEMO, not "Опубликован"', () => {
    expect(shopKind({ is_demo: true, mode: 'preview', status: 'active' })).toBe('demo');
    expect(shopKind({ is_demo: true, mode: 'live', status: 'active' })).toBe('demo');
    expect(shopKind({ is_demo: false, mode: 'live', status: 'active' })).toBe('live');
    expect(shopKind({ is_demo: false, mode: 'preview', status: 'active' })).toBe('draft');
  });
  it('a suspended shop keeps its type', () => {
    expect(shopKind({ is_demo: false, mode: 'live', status: 'suspended' })).toBe('live');
    expect(shopKind({ is_demo: true, mode: 'preview', status: 'suspended' })).toBe('demo');
  });
  it('a shop being deleted has no type, whatever its mode and is_demo', () => {
    for (const is_demo of [true, false]) {
      for (const mode of ['live', 'preview'] as const) expect(shopKind({ is_demo, mode, status: 'deleting' })).toBeNull();
    }
  });
});

describe('labels and defaults', () => {
  it('exposes the four filters and four sort modes with the owner-approved labels', () => {
    expect(TYPE_FILTERS.map((f) => [f.value, f.label])).toEqual([
      ['all', 'Все'],
      ['live', 'Опубликованные'],
      ['demo', 'DEMO'],
      ['draft', 'Черновики'],
    ]);
    expect(SORT_MODES.map((m) => [m.value, m.label])).toEqual([
      ['new', 'Новые сначала'],
      ['name', 'По названию'],
      ['type', 'По типу'],
      ['mark', 'По пометке'],
    ]);
    expect(DEFAULT_TYPE_FILTER).toBe('all');
    expect(DEFAULT_SORT_MODE).toBe('new');
  });
});

describe('parseTypeFilter / parseSortMode', () => {
  it('accepts every known value', () => {
    for (const f of TYPE_FILTERS) expect(parseTypeFilter(f.value)).toBe(f.value);
    for (const m of SORT_MODES) expect(parseSortMode(m.value)).toBe(m.value);
  });
  it('falls back to the default for garbage, empty, null and undefined', () => {
    for (const raw of ['', 'LIVE', ' live', 'preview', 'drop table', '__proto__', 'constructor', null, undefined]) {
      expect(parseTypeFilter(raw)).toBe('all');
      expect(parseSortMode(raw)).toBe('new');
    }
    expect(parseTypeFilter('name')).toBe('all');
    expect(parseSortMode('live')).toBe('new');
  });
});

describe('selectPlatformShops: filter', () => {
  const live = shop({ name: 'Live', mode: 'live' });
  const draft = shop({ name: 'Draft', mode: 'preview' });
  const demo = shop({ name: 'Demo', is_demo: true, mode: 'live' });
  const demoPreview = shop({ name: 'Demo preview', is_demo: true, mode: 'preview' });
  const all = [live, draft, demo, demoPreview];

  it('"all" and the default keep everything in the server order', () => {
    expect(selectPlatformShops(all, { type: 'all' })).toEqual(all);
    expect(selectPlatformShops(all)).toEqual(all);
    expect(selectPlatformShops(all, {})).toEqual(all);
  });
  it('"live" keeps only published non-demo shops', () => {
    expect(names(selectPlatformShops(all, { type: 'live' }))).toEqual(['Live']);
  });
  it('"demo" keeps every DEMO regardless of mode', () => {
    expect(names(selectPlatformShops(all, { type: 'demo' }))).toEqual(['Demo', 'Demo preview']);
  });
  it('"draft" keeps only non-demo preview shops', () => {
    expect(names(selectPlatformShops(all, { type: 'draft' }))).toEqual(['Draft']);
  });
  it('an empty list and a filter that matches nothing give an empty array', () => {
    expect(selectPlatformShops([], { type: 'demo', query: 'x', sort: 'name' })).toEqual([]);
    expect(selectPlatformShops([live, draft], { type: 'demo' })).toEqual([]);
  });
});

describe('selectPlatformShops: a shop being deleted', () => {
  const gone = shop({ name: 'Gone', slug: 'gone-demo', status: 'deleting', is_demo: true, mode: 'live' });
  const live = shop({ name: 'Live' });
  it('passes every type filter', () => {
    for (const f of TYPE_FILTERS) expect(selectPlatformShops([live, gone], { type: f.value })).toContain(gone);
  });
  it('is still cut by the search', () => {
    for (const f of TYPE_FILTERS) expect(selectPlatformShops([live, gone], { type: f.value, query: 'live' })).not.toContain(gone);
    expect(selectPlatformShops([live, gone], { type: 'draft', query: 'gone' })).toEqual([gone]);
  });
  it('goes last when sorted by type', () => {
    const first = shop({ name: 'Draft', mode: 'preview' });
    expect(names(selectPlatformShops([gone, first, live], { sort: 'type' }))).toEqual(['Live', 'Draft', 'Gone']);
  });
});

describe('selectPlatformShops: search', () => {
  const a = shop({ name: 'Noir Vapor', slug: 'noir', emails: ['Owner@Example.com', null] });
  const b = shop({ name: 'Mint', slug: 'mint-lab', mode: 'preview', emails: ['other@mail.test'] });
  it('searches name, slug and members e-mails, case-insensitively; an e-mail of null does not break it', () => {
    expect(selectPlatformShops([a, b], { query: 'NOIR' })).toEqual([a]);
    expect(selectPlatformShops([a, b], { query: 'mint-lab' })).toEqual([b]);
    expect(selectPlatformShops([a, b], { query: 'owner@example' })).toEqual([a]);
    expect(selectPlatformShops([a, b], { query: '   ' })).toEqual([a, b]);
  });
  it('combines with the filter: both must hold', () => {
    expect(selectPlatformShops([a, b], { query: 'mint', type: 'live' })).toEqual([]);
    expect(selectPlatformShops([a, b], { query: 'mint', type: 'draft' })).toEqual([b]);
    expect(selectPlatformShops([a, b], { query: 'test', type: 'draft', sort: 'name' })).toEqual([b]);
  });
});

describe('selectPlatformShops: sort', () => {
  it('"new" does not change the server order', () => {
    const list = [shop({ name: 'Я' }), shop({ name: 'А' }), shop({ name: 'Б', mode: 'preview' })];
    expect(names(selectPlatformShops(list, { sort: 'new' }))).toEqual(['Я', 'А', 'Б']);
  });
  it('"name" orders by name, ignoring case, with Russian letters', () => {
    const list = [shop({ name: 'яблоко' }), shop({ name: 'Берёза' }), shop({ name: 'арбуз' }), shop({ name: 'Вишня' }), shop({ name: 'Mint' })];
    // In the ru collation Cyrillic names come first, Latin ones after them.
    expect(names(selectPlatformShops(list, { sort: 'name' }))).toEqual(['арбуз', 'Берёза', 'Вишня', 'яблоко', 'Mint']);
  });
  it('"name": case differences are ignored and "ё" is not mixed up with other letters', () => {
    const list = [shop({ name: 'ёлка' }), shop({ name: 'Арбуз' }), shop({ name: 'арбуз' }), shop({ name: 'Яблоко' }), shop({ name: 'Берёза' }), shop({ name: 'береза' })];
    expect(names(selectPlatformShops(list, { sort: 'name' }))).toEqual(['Арбуз', 'арбуз', 'береза', 'Берёза', 'ёлка', 'Яблоко']);
  });
  it('"name" is stable: equal names keep their input order', () => {
    const x1 = shop({ name: 'Same', slug: 'x1' });
    const x2 = shop({ name: 'same', slug: 'x2' });
    const x3 = shop({ name: 'SAME', slug: 'x3' });
    const before = shop({ name: 'Alpha', slug: 'a' });
    expect(selectPlatformShops([x3, x1, before, x2], { sort: 'name' }).map((s) => s.slug)).toEqual(['a', 'x3', 'x1', 'x2']);
  });
  it('"type" orders Опубликован → DEMO → Черновик and is stable inside a type', () => {
    const d1 = shop({ name: 'D1', is_demo: true, slug: 'd1' });
    const p1 = shop({ name: 'P1', mode: 'preview', slug: 'p1' });
    const l1 = shop({ name: 'L1', slug: 'l1' });
    const d2 = shop({ name: 'D2', is_demo: true, mode: 'preview', slug: 'd2' });
    const l2 = shop({ name: 'L2', slug: 'l2' });
    const p2 = shop({ name: 'P2', mode: 'preview', slug: 'p2' });
    expect(selectPlatformShops([d1, p1, l1, d2, l2, p2], { sort: 'type' }).map((s) => s.slug)).toEqual(['l1', 'l2', 'd1', 'd2', 'p1', 'p2']);
  });
  it('sorting and filtering work together', () => {
    const list = [shop({ name: 'B', is_demo: true }), shop({ name: 'A', is_demo: true }), shop({ name: 'C' })];
    expect(names(selectPlatformShops(list, { type: 'demo', sort: 'name' }))).toEqual(['A', 'B']);
  });
});

describe('selectPlatformShops: purity', () => {
  it('does not modify the input array or its items, and returns a new array even for the default view', () => {
    const list = [shop({ name: 'B', mode: 'preview' }), shop({ name: 'A' }), shop({ name: 'C', is_demo: true })];
    const snapshot = structuredClone(list);
    const refs = [...list];
    for (const sort of ['new', 'name', 'type'] as const) {
      const out = selectPlatformShops(list, { sort, type: 'all' });
      expect(out).not.toBe(list);
      expect(out).toHaveLength(3);
    }
    expect(list).toEqual(snapshot);
    expect(list.every((s, i) => s === refs[i])).toBe(true);
  });
  it('keeps the exact objects (and their extra fields) of the input', () => {
    const rich = { ...shop({ name: 'Rich' }), id: 'abc', extra: 42 };
    const [out] = selectPlatformShops([rich]);
    expect(out).toBe(rich);
    expect(out!.extra).toBe(42);
  });
});

describe('countPlatformShops', () => {
  it('counts total, live, preview and demo by mode / is_demo (a DEMO in mode live counts in both)', () => {
    const list = [
      shop({ mode: 'live' }),
      shop({ mode: 'live', is_demo: true }),
      shop({ mode: 'preview' }),
      shop({ mode: 'preview', is_demo: true }),
      shop({ mode: 'live', status: 'deleting' }),
    ];
    expect(countPlatformShops(list)).toEqual({ total: 5, live: 3, preview: 2, demo: 2 });
  });
  it('is all zeros for an empty list and does not depend on filter or search', () => {
    expect(countPlatformShops([])).toEqual({ total: 0, live: 0, preview: 0, demo: 0 });
    const list = [shop({ mode: 'preview' }), shop({ is_demo: true })];
    const shown = selectPlatformShops(list, { type: 'draft' });
    expect(shown).toHaveLength(1);
    expect(countPlatformShops(list).total).toBe(2);
  });
});

describe('shopMark', () => {
  it('reads the three marks as they are', () => {
    for (const mark of ['interested', 'declined', 'ready_to_ship'] as const) expect(shopMark({ mark })).toBe(mark);
  });
  it('no mark, a missing field and any unfamiliar value read as null', () => {
    expect(shopMark({})).toBeNull();
    expect(shopMark({ mark: null })).toBeNull();
    expect(shopMark({ mark: undefined })).toBeNull();
    for (const odd of ['', 'weird', 'INTERESTED', ' declined', 'none', 'all', 7, true, {}, ['interested'], '__proto__', 'constructor']) {
      expect(shopMark({ mark: odd }), JSON.stringify(odd)).toBeNull();
    }
  });
});

describe('MARK_FILTERS / parseMarkFilter', () => {
  it('lists Все, Без пометки and the three marks with the owner-approved names; the default is "all"', () => {
    expect(MARK_FILTERS.map((f) => [f.value, f.label])).toEqual([
      ['all', 'Все'],
      ['none', 'Без пометки'],
      ['interested', 'Заинтересовало'],
      ['declined', 'Отказ'],
      ['ready_to_ship', 'Готов к отправке'],
    ]);
    expect(DEFAULT_MARK_FILTER).toBe('all');
  });
  it('accepts every known value; garbage, empty, null and undefined give the default', () => {
    for (const f of MARK_FILTERS) expect(parseMarkFilter(f.value)).toBe(f.value);
    for (const raw of ['', 'NONE', ' none', 'live', 'name', 'weird', '__proto__', 'constructor', null, undefined]) {
      expect(parseMarkFilter(raw), String(raw)).toBe('all');
    }
  });
});

describe('selectPlatformShops: filter by mark', () => {
  const missing = shop({ name: 'Missing field', slug: 'missing' });
  const nul = shop({ name: 'Null mark', slug: 'nul', mark: null });
  const odd = shop({ name: 'Unfamiliar mark', slug: 'odd', mark: 'weird' });
  const interested = shop({ name: 'Interested', slug: 'int', mark: 'interested' });
  const declined = shop({ name: 'Declined demo', slug: 'dec', mark: 'declined', is_demo: true });
  const ready = shop({ name: 'Ready draft', slug: 'rdy', mark: 'ready_to_ship', mode: 'preview' });
  const gone = shop({ name: 'Gone', slug: 'gone', mark: 'declined', status: 'deleting' });
  const all = [missing, nul, odd, interested, declined, ready, gone];

  it('"all" and the default keep everything in the server order', () => {
    expect(selectPlatformShops(all, { mark: 'all' })).toEqual(all);
    expect(selectPlatformShops(all, {})).toEqual(all);
  });
  it.each([
    ['interested', [interested, gone]],
    ['declined', [declined, gone]],
    ['ready_to_ship', [ready, gone]],
  ] as const)('"%s" keeps the shops with that mark; a shop being deleted stays visible', (mark, expected) => {
    expect(selectPlatformShops(all, { mark })).toEqual(expected);
  });
  it('"none" catches a missing field, null and an unfamiliar value (all read as no mark), and the shop being deleted', () => {
    expect(selectPlatformShops(all, { mark: 'none' })).toEqual([missing, nul, odd, gone]);
  });
  it('a shop being deleted passes every mark filter but is still cut by the search', () => {
    for (const f of MARK_FILTERS) {
      expect(selectPlatformShops(all, { mark: f.value })).toContain(gone);
      expect(selectPlatformShops(all, { mark: f.value, query: 'interested' })).not.toContain(gone);
    }
    expect(selectPlatformShops(all, { mark: 'ready_to_ship', query: 'gone' })).toEqual([gone]);
  });
  it('combines with the type filter and the search: all three must hold (the deleting shop passes the two filters)', () => {
    expect(selectPlatformShops(all, { mark: 'declined', type: 'demo' })).toEqual([declined, gone]);
    expect(selectPlatformShops(all, { mark: 'declined', type: 'live' })).toEqual([gone]);
    expect(selectPlatformShops(all, { mark: 'ready_to_ship', type: 'draft', query: 'ready' })).toEqual([ready]);
    expect(selectPlatformShops(all, { mark: 'none', type: 'draft', query: 'ready' })).toEqual([]);
    expect(selectPlatformShops(all, { mark: 'interested', query: 'declined' })).toEqual([]);
  });
  it('keeps the input order, returns a new array and does not touch the input', () => {
    const copy = [...all];
    const out = selectPlatformShops(all, { mark: 'none' });
    expect(out).not.toBe(all);
    expect(all).toEqual(copy);
    expect(out.map((s) => s.slug)).toEqual(['missing', 'nul', 'odd', 'gone']);
  });
  it('an empty list and a filter that matches nothing give an empty array', () => {
    expect(selectPlatformShops([], { mark: 'declined' })).toEqual([]);
    expect(selectPlatformShops([missing, nul], { mark: 'ready_to_ship' })).toEqual([]);
  });
});

describe('selectPlatformShops: sort by mark', () => {
  const plain1 = shop({ name: 'Plain 1', slug: 'plain1' });
  const declined1 = shop({ name: 'Declined 1', slug: 'declined1', mark: 'declined' });
  const ready1 = shop({ name: 'Ready 1', slug: 'ready1', mark: 'ready_to_ship' });
  const nul = shop({ name: 'Plain null', slug: 'plain-null', mark: null });
  const interested1 = shop({ name: 'Interested 1', slug: 'interested1', mark: 'interested' });
  const ready2 = shop({ name: 'Ready 2', slug: 'ready2', mark: 'ready_to_ship' });
  const goneReady = shop({ name: 'Gone ready', slug: 'gone-ready', mark: 'ready_to_ship', status: 'deleting' });
  const odd = shop({ name: 'Plain odd', slug: 'plain-odd', mark: 'weird' });
  const interested2 = shop({ name: 'Interested 2', slug: 'interested2', mark: 'interested' });
  const input = [plain1, declined1, ready1, goneReady, nul, interested1, ready2, odd, interested2];
  const slugs = (list: Array<{ slug: string }>) => list.map((s) => s.slug);

  it('orders: ready to ship → interested → no mark → declined → a shop being deleted, stable inside each group', () => {
    expect(slugs(selectPlatformShops(input, { sort: 'mark' }))).toEqual([
      'ready1',
      'ready2',
      'interested1',
      'interested2',
      'plain1',
      'plain-null',
      'plain-odd',
      'declined1',
      'gone-ready',
    ]);
  });
  it('a shop being deleted is last even when its stored mark is the best one', () => {
    expect(slugs(selectPlatformShops(input, { sort: 'mark' })).at(-1)).toBe('gone-ready');
  });
  it('the input array is not modified, a new array is returned', () => {
    const before = [...input];
    const out = selectPlatformShops(input, { sort: 'mark' });
    expect(out).not.toBe(input);
    expect(input).toEqual(before);
  });
  it('combines with the filters: the mark filter narrows, the sort orders what is left', () => {
    expect(slugs(selectPlatformShops(input, { sort: 'mark', mark: 'none' }))).toEqual(['plain1', 'plain-null', 'plain-odd', 'gone-ready']);
    expect(slugs(selectPlatformShops(input, { sort: 'mark', query: 'ready' }))).toEqual(['ready1', 'ready2', 'gone-ready']);
  });
  it('the other sorts behave as before whatever the marks are ("new" keeps the server order)', () => {
    expect(slugs(selectPlatformShops(input, { sort: 'new' }))).toEqual(slugs(input));
    expect(slugs(selectPlatformShops(input, { sort: 'type' }))).toEqual(slugs(input).filter((s) => s !== 'gone-ready').concat('gone-ready'));
    expect(slugs(selectPlatformShops(input, { sort: 'name' }))).toEqual(
      [...input].sort((a, b) => a.name.localeCompare(b.name, 'ru', { sensitivity: 'accent' })).map((s) => s.slug),
    );
  });
});
