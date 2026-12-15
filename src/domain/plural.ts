const RULES = new Intl.PluralRules('ru');

/**
 * Russian plural form for an integer count: `plural(1, 'товар', 'товара', 'товаров')` → «товар»,
 * 2 → «товара», 5 → «товаров», 11 → «товаров», 21 → «товар».
 */
export function plural(n: number, one: string, few: string, many: string): string {
  switch (RULES.select(Math.abs(n))) {
    case 'one':
      return one;
    case 'few':
      return few;
    default:
      return many;
  }
}
