import { LOW_STOCK_MAX, type StockStatus } from '@/domain/stock';
import { shortWarehouseName } from '@/features/storefront/warehouses/short-name';
import type { CartLine } from './cart-store';

/**
 * What changed in a cart when it moved to another warehouse. Both lists hold the lines AS THEY WERE before the change (the report
 * counts and names; the new cart is the other half of the result).
 */
export interface FitReport {
  removed: CartLine[];
  reduced: CartLine[];
}

/**
 * Fits a cart to the stock STATUSES of a warehouse (the buyer never learns a quantity). `statuses` are the rows of that warehouse:
 * NO ENTRY MEANS «нет в наличии» — the stock table is sparse and a missing row is a zero. out_of_stock → the line goes;
 * low_stock → at most LOW_STOCK_MAX (a line that is already within it is not «reduced»); in_stock → untouched. Order, prices and
 * every other field of the lines stay as they were. Deliberately NOT `cartStore.reconcile`: its «in_stock → one less» belongs to a
 * refusal of the server, here it would corrupt a cart that is simply available.
 */
export function fitCartToWarehouse(
  lines: readonly CartLine[],
  statuses: Readonly<Record<string, StockStatus>>,
): { lines: CartLine[]; report: FitReport } {
  const removed: CartLine[] = [];
  const reduced: CartLine[] = [];
  const next: CartLine[] = [];
  for (const line of lines) {
    const status: StockStatus = Object.hasOwn(statuses, line.variantId) ? statuses[line.variantId]! : 'out_of_stock';
    if (status === 'out_of_stock') {
      removed.push(line);
    } else if (status === 'low_stock' && line.quantity > LOW_STOCK_MAX) {
      reduced.push(line);
      next.push({ ...line, quantity: LOW_STOCK_MAX });
    } else {
      next.push(line);
    }
  }
  return { lines: next, report: { removed, reduced } };
}

/**
 * The notice for the buyer after the fitting, or null when nothing changed (no notice then). `cartIsEmpty`: the cart has no lines
 * left after the fitting.
 */
export function describeFit(report: FitReport, warehouseName: string, cartIsEmpty: boolean): string | null {
  const name = shortWarehouseName(warehouseName);
  const removed = report.removed.length;
  const reduced = report.reduced.length;
  if (removed === 0 && reduced === 0) return null;
  if (cartIsEmpty) return `На складе «${name}» нет этих товаров — корзина пуста.`;
  if (removed > 0 && reduced > 0) {
    return `На складе «${name}» нет части товаров: убрано позиций — ${removed}, уменьшено — ${reduced}. Проверьте корзину.`;
  }
  if (removed > 0) return `На складе «${name}» нет части товаров: убрано позиций — ${removed}. Проверьте корзину.`;
  return `На складе «${name}» товаров меньше: уменьшено позиций — ${reduced}. Проверьте корзину.`;
}

/** The notice when the stock of the warehouse could not be read: the cart stays as it is, the shop checks it at the checkout. */
export function describeFitFailure(warehouseName: string): string {
  return `Не удалось проверить наличие на складе «${shortWarehouseName(warehouseName)}». Магазин проверит корзину при оформлении.`;
}
