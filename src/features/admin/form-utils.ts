import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/domain/query-keys';

/** Shared by the shop-settings pages («Оформление», «Магазин и контакты», «Склады и получение»). */

/** JSON with sorted keys: two objects with the same content give the same string whatever their key order. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** The form differs from the stored state: the save bar's «dirty». Both sides are built by the page's own `…FromShop`. */
export function isFormDirty(form: unknown, saved: unknown): boolean {
  return stableStringify(form) !== stableStringify(saved);
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR.test(value);
}

/** What «Сохранить» will do, said under the label of the bar. */
export function settingsSaveHint(mode: string): string {
  return mode === 'live' ? 'Изменения сразу видны покупателям' : 'Витрина в режиме предпросмотра: покупатели изменений не видят';
}

/** A JSON column of the shop as a plain object (anything else counts as empty). */
export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** After a save: re-read the shop in the admin and on the storefront. */
export async function refreshShopQueries(qc: QueryClient, slug: string): Promise<void> {
  await qc.invalidateQueries({ queryKey: queryKeys.adminShop(slug) });
  await qc.invalidateQueries({ queryKey: queryKeys.shop(slug) });
}
