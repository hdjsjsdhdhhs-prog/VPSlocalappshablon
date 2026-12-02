/**
 * What "Все магазины платформы" shows: type of a shop, filter, sort and counters. Pure functions (no React, no network),
 * in the manner of shop-search.ts, so the screen only wires them to the UI and the logic is covered by unit tests.
 */
import { NO_MARK_LABEL, SHOP_MARKS, type PlatformShop, type ShopMark } from './functions-api';
import { matchesShopSearch } from './shop-search';

/** DEMO: is_demo. Опубликован: not demo and mode live. Черновик: not demo and mode preview. */
export type ShopKind = 'live' | 'demo' | 'draft';

/**
 * The only fields of a shop this module reads (a full PlatformShop satisfies it). `mark` is typed `unknown` on purpose:
 * it comes from the server, and an unfamiliar value must read as "no mark" (see shopMark) instead of breaking the list.
 */
type ShopFields = Pick<PlatformShop, 'name' | 'slug' | 'mode' | 'status' | 'is_demo' | 'members'> & { mark?: unknown };

/** The personal mark of a shop; no mark, a missing field and any value that is not one of the three read as null. */
export function shopMark(shop: { mark?: unknown }): ShopMark | null {
  return SHOP_MARKS.find((m) => m.value === shop.mark)?.value ?? null;
}

/**
 * Type of a shop; null for a shop whose deletion has started (status 'deleting'): it belongs to no type.
 * A DEMO shop is a DEMO even in mode 'live'.
 */
export function shopKind(shop: Pick<PlatformShop, 'mode' | 'status' | 'is_demo'>): ShopKind | null {
  if (shop.status === 'deleting') return null;
  if (shop.is_demo) return 'demo';
  return shop.mode === 'live' ? 'live' : 'draft';
}

export const TYPE_FILTERS = [
  { value: 'all', label: 'Все' },
  { value: 'live', label: 'Опубликованные' },
  { value: 'demo', label: 'DEMO' },
  { value: 'draft', label: 'Черновики' },
] as const;
export type TypeFilter = (typeof TYPE_FILTERS)[number]['value'];
export const DEFAULT_TYPE_FILTER: TypeFilter = 'all';

/** Filter by the personal mark: all, none (no mark) or one of the three marks. */
export type MarkFilter = 'all' | 'none' | ShopMark;
/** «Все», «Без пометки» and the three marks — the names come from SHOP_MARKS / NO_MARK_LABEL, never retyped here. */
export const MARK_FILTERS: ReadonlyArray<{ value: MarkFilter; label: string }> = [
  { value: 'all', label: 'Все' },
  { value: 'none', label: NO_MARK_LABEL },
  ...SHOP_MARKS,
];
export const DEFAULT_MARK_FILTER: MarkFilter = 'all';

export const SORT_MODES = [
  { value: 'new', label: 'Новые сначала' },
  { value: 'name', label: 'По названию' },
  { value: 'type', label: 'По типу' },
  { value: 'mark', label: 'По пометке' },
] as const;
export type SortMode = (typeof SORT_MODES)[number]['value'];
/** 'new' keeps the server order (created_at desc, slug) untouched. */
export const DEFAULT_SORT_MODE: SortMode = 'new';

/** Reads a filter from an address parameter or localStorage; anything unknown falls back to the default. */
export function parseTypeFilter(raw: string | null | undefined): TypeFilter {
  return TYPE_FILTERS.find((f) => f.value === raw)?.value ?? DEFAULT_TYPE_FILTER;
}

/** Reads a sort mode from an address parameter or localStorage; anything unknown falls back to the default. */
export function parseSortMode(raw: string | null | undefined): SortMode {
  return SORT_MODES.find((m) => m.value === raw)?.value ?? DEFAULT_SORT_MODE;
}

/** Reads a mark filter from an address parameter; anything unknown falls back to the default. */
export function parseMarkFilter(raw: string | null | undefined): MarkFilter {
  return MARK_FILTERS.find((f) => f.value === raw)?.value ?? DEFAULT_MARK_FILTER;
}

export interface PlatformShopsView {
  /** Free-text search over name, slug and members' e-mails (same fields as before the filter existed). */
  query?: string;
  type?: TypeFilter;
  /** Filter by the personal mark; combines with type and search. */
  mark?: MarkFilter;
  sort?: SortMode;
}

/** Order of the types for the 'type' sort; a shop without a type (being deleted) goes last. */
const KIND_RANK: Record<ShopKind, number> = { live: 0, demo: 1, draft: 2 };
const rankOf = (shop: ShopFields) => {
  const kind = shopKind(shop);
  return kind === null ? 3 : KIND_RANK[kind];
};

/** Order for the 'mark' sort: ready to ship, interested, no mark, declined; a shop being deleted goes last. */
const MARK_RANK: Record<ShopMark | 'none', number> = { ready_to_ship: 0, interested: 1, none: 2, declined: 3 };
const markRankOf = (shop: ShopFields) => (shop.status === 'deleting' ? 4 : MARK_RANK[shopMark(shop) ?? 'none']);

/**
 * Filtered and sorted copy of the list; the input is never modified. A shop being deleted has no type and no mark: it
 * passes every type filter and every mark filter (its "continue deletion" action must stay reachable) but is still
 * subject to the search. Every sort is stable: equal items keep the order they had in the input.
 */
export function selectPlatformShops<T extends ShopFields>(shops: readonly T[], view: PlatformShopsView = {}): T[] {
  const { query = '', type = DEFAULT_TYPE_FILTER, mark = DEFAULT_MARK_FILTER, sort = DEFAULT_SORT_MODE } = view;
  const matched = shops
    .map((shop, index) => ({ shop, index }))
    .filter(({ shop }) => {
      if (!matchesShopSearch(query, shop.name, shop.slug, ...shop.members.map((m) => m.email))) return false;
      const kind = shopKind(shop);
      if (!(type === 'all' || kind === null || kind === type)) return false;
      if (mark === 'all' || shop.status === 'deleting') return true;
      const own = shopMark(shop);
      return mark === 'none' ? own === null : own === mark;
    });
  if (sort === 'name') {
    matched.sort(
      (a, b) =>
        a.shop.name.localeCompare(b.shop.name, 'ru', { sensitivity: 'accent' }) || a.index - b.index,
    );
  } else if (sort === 'type') {
    matched.sort((a, b) => rankOf(a.shop) - rankOf(b.shop) || a.index - b.index);
  } else if (sort === 'mark') {
    matched.sort((a, b) => markRankOf(a.shop) - markRankOf(b.shop) || a.index - b.index);
  }
  return matched.map(({ shop }) => shop);
}

export interface PlatformShopCounts {
  total: number;
  live: number;
  preview: number;
  demo: number;
}

/** Numbers of the summary line, by the mode/is_demo fields (so a DEMO in mode 'live' counts in both live and demo). */
export function countPlatformShops(shops: readonly Pick<PlatformShop, 'mode' | 'is_demo'>[]): PlatformShopCounts {
  return {
    total: shops.length,
    live: shops.filter((s) => s.mode === 'live').length,
    preview: shops.filter((s) => s.mode === 'preview').length,
    demo: shops.filter((s) => s.is_demo).length,
  };
}
