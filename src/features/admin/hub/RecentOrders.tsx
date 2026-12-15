import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatMoney } from '@/domain/money';
import { isOrderStatus, ORDER_STATUS_LABELS } from '@/domain/order-status';
import type { RecentOrder } from '../api';
import { RECENT_ORDERS_LIMIT } from './use-hub-data';

interface Props {
  allOrdersTo: string;
  orders: RecentOrder[] | undefined;
  failed: boolean;
  onRetry: () => void;
}

function buyerName(o: RecentOrder): string {
  return o.contact_name ?? (o.customer_snapshot as { first_name?: string | null } | null)?.first_name ?? 'Покупатель';
}

/** «Последние заказы»: the newest five. A list of cards on a phone, plain rows from 768 px; no horizontal scroll either way. */
export function RecentOrders({ allOrdersTo, orders, failed, onRetry }: Props) {
  return (
    <section data-testid="hub-recent-orders" aria-labelledby="hub-recent-orders-title" className="rounded-xl border bg-card p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="hub-recent-orders-title" className="text-base font-semibold">
          Последние заказы
        </h2>
        <Link to={allOrdersTo} className="inline-flex min-h-11 items-center rounded-md px-2 text-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden lg:min-h-8">
          Все заказы
        </Link>
      </div>
      {failed ? (
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <p>Не удалось загрузить.</p>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            Повторить
          </Button>
        </div>
      ) : !orders ? (
        <div className="mt-2 space-y-2" aria-hidden>
          {Array.from({ length: RECENT_ORDERS_LIMIT }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full md:h-10" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Заказов пока нет.</p>
      ) : (
        <ul className="mt-2 space-y-2 md:space-y-0 md:divide-y">
          {orders.map((o) => (
            <li
              key={o.id}
              data-testid="hub-recent-order"
              className="flex min-w-0 flex-col gap-1 rounded-lg border p-3 text-sm md:flex-row md:items-center md:justify-between md:gap-3 md:rounded-none md:border-0 md:px-0 md:py-2.5"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate" title={buyerName(o)}>
                  №{o.order_number} · {buyerName(o)}
                  {o.fulfillment_method && ` · ${o.fulfillment_method === 'delivery' ? 'доставка' : 'самовывоз'}`}
                </span>
                {o.is_test && (
                  <Badge variant="outline" className="shrink-0">
                    тест
                  </Badge>
                )}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="tabular-nums">{formatMoney(o.total_minor, o.currency)}</span>
                <Badge variant="secondary">{isOrderStatus(o.status) ? ORDER_STATUS_LABELS[o.status] : o.status}</Badge>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
