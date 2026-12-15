/** The longest warehouse name shown inside a sentence (the server allows 60; a sentence must stay one short paragraph). */
export const WAREHOUSE_NAME_SHORT_MAX = 60;

/** The name as it stands in a sentence: edge spaces off, cut by characters (not by halves of a pair) to the limit with «…». */
export function shortWarehouseName(name: string): string {
  const chars = Array.from(name.trim());
  return chars.length > WAREHOUSE_NAME_SHORT_MAX ? `${chars.slice(0, WAREHOUSE_NAME_SHORT_MAX).join('')}…` : chars.join('');
}
