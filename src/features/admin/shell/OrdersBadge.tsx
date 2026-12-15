import { cn } from '@/lib/utils';
import { formatNewOrders } from './sections';

/**
 * What assistive tech hears after the visible «Заказы»: « N новых» (the real number, not «99+»). The link's name is then built
 * from its content — «Заказы 3 новых» — and starts with the visible words, so no `aria-label` replaces them.
 */
export function OrdersCountText({ count }: { count: number | undefined }) {
  if (!count || count <= 0) return null;
  // The space is its own text node: between two flex items it draws nothing, but a name computed from inline content keeps it.
  return (
    <>
      {' '}
      <span className="sr-only">{count} новых</span>
    </>
  );
}

/**
 * The counter of new orders: 12/600 on the primary colour, «99+» above 99. Decorative for assistive tech — the number is read
 * by `OrdersCountText` next to the label (or by the `aria-label` of the folded sidebar, where no label is on screen).
 */
export function OrdersBadge({ count, className }: { count: number | undefined; className?: string }) {
  if (!count || count <= 0) return null;
  return (
    <span
      aria-hidden
      data-testid="orders-badge"
      className={cn(
        'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs leading-none font-semibold text-primary-foreground tabular-nums',
        className,
      )}
    >
      {formatNewOrders(count)}
    </span>
  );
}
