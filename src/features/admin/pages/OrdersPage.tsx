import { MapPinIcon, PhoneIcon, TelegramLogoIcon } from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { EmptyState, ErrorState } from '@/components/state-views';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { formatMoney } from '@/domain/money';
import { isOrderStatus, ORDER_STATUS_LABELS, ORDER_TRANSITIONS, type OrderStatus } from '@/domain/order-status';
import { queryKeys } from '@/domain/query-keys';
import { cn } from '@/lib/utils';
import { useAdminShop } from '../admin-context';
import { fetchAdminOrders, setOrderStatus, type AdminOrder } from '../api';
import {
  ALL_ORDER_WAREHOUSES,
  cancelDescription,
  ordersParams,
  orderWarehouseFilterArg,
  orderWarehouseLines,
  ORDERS_WITHOUT_WAREHOUSE,
  parseOrderWarehouseFilter,
} from '../orders-view';
import { orderForStock } from '../stock-grid';
import { fetchWarehouses } from '../warehouses-api';

const FILTERS: Array<{ value: OrderStatus | 'active' | 'all'; label: string }> = [
  { value: 'active', label: 'В работе' },
  { value: 'new', label: 'Новые' },
  { value: 'confirmed', label: 'Подтверждённые' },
  { value: 'ready', label: 'Готовы' },
  { value: 'completed', label: 'Завершённые' },
  { value: 'cancelled', label: 'Отменённые' },
  { value: 'all', label: 'Все' },
];

const ACTION_LABELS: Record<OrderStatus, string> = {
  new: 'Новый',
  confirmed: 'Подтвердить',
  ready: 'Готов к выдаче',
  completed: 'Завершить',
  cancelled: 'Отменить',
};

/** A contact link: an inline underlined link from 1024 (as it always was), a 44 px button with an icon below it. */
const CONTACT_LINK =
  'underline max-lg:inline-flex max-lg:h-11 max-lg:max-w-full max-lg:items-center max-lg:gap-2 max-lg:rounded-md max-lg:border max-lg:px-3 max-lg:no-underline';

function OrderCard({ order, onChange }: { order: AdminOrder; onChange: (s: OrderStatus) => void }) {
  const status = isOrderStatus(order.status) ? order.status : 'new';
  const actions = ORDER_TRANSITIONS[status];
  // From the snapshot taken when the order was placed (never the live warehouse: a rename does not rewrite the order); none — no line.
  const warehouse = orderWarehouseLines(order);
  const snapshot = order.customer_snapshot as { username?: string | null; first_name?: string | null };
  return (
    <li className="space-y-3 rounded-lg border bg-card p-4" data-testid="admin-order">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Заказ №{order.order_number}</span>
        <Badge variant={status === 'cancelled' ? 'destructive' : 'secondary'}>{ORDER_STATUS_LABELS[status]}</Badge>
        {order.is_test && <Badge variant="outline">тестовый</Badge>}
        {/* On a phone the date is its own line under the title, left; from 640 it sits at the right end of the title line. */}
        <span className="text-sm text-muted-foreground max-sm:basis-full sm:ml-auto" data-testid="admin-order-date">
          {new Date(order.created_at).toLocaleString('ru-RU')}
        </span>
      </div>
      <div className="space-y-1 text-sm">
        {/* One markup for every width: from 1024 the old inline text «name · phone · @username»; below it the name on its own line
            and the contacts under it as buttons of 44 px (links stay links: the same href, target and rel). */}
        <p className="max-lg:flex max-lg:flex-wrap max-lg:gap-2" data-testid="admin-order-contact">
          {/* New orders: verified Telegram name only; legacy orders also carry the typed name/phone. */}
          <span className="max-lg:basis-full max-lg:break-words">{order.contact_name ?? snapshot.first_name ?? 'Покупатель'}</span>
          {order.contact_phone && (
            <>
              <span aria-hidden className="max-lg:hidden"> · </span>
              <a className={CONTACT_LINK} href={`tel:${order.contact_phone}`} title={order.contact_phone} data-testid="admin-order-contact-link">
                <PhoneIcon aria-hidden className="size-4 shrink-0 lg:hidden" />
                <span className="max-lg:min-w-0 max-lg:truncate">{order.contact_phone}</span>
              </a>
            </>
          )}
          {snapshot.username && (
            <>
              <span aria-hidden className="max-lg:hidden"> · </span>
              <a className={CONTACT_LINK} href={`https://t.me/${snapshot.username}`} target="_blank" rel="noreferrer" title={`@${snapshot.username}`} data-testid="admin-order-contact-link">
                <TelegramLogoIcon aria-hidden className="size-4 shrink-0 lg:hidden" />
                <span className="max-lg:min-w-0 max-lg:truncate">@{snapshot.username}</span>
              </a>
            </>
          )}
        </p>
        {order.fulfillment_method === 'delivery' && (
          <p data-testid="admin-order-fulfillment">
            <span className="text-muted-foreground">Доставка:</span> <span className="break-words">{order.delivery_address}</span>
          </p>
        )}
        {order.fulfillment_method === 'pickup' && (
          <p data-testid="admin-order-fulfillment">
            <span className="text-muted-foreground">Получение:</span> самовывоз
          </p>
        )}
        {warehouse && (
          <div className="flex items-start gap-1.5" data-testid="admin-order-warehouse">
            <MapPinIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <p>
                <span className="text-muted-foreground">Склад:</span> <span className="break-words">{warehouse.name}</span>
              </p>
              {warehouse.address && (
                <p className="line-clamp-2 text-[13px] break-words text-muted-foreground" title={warehouse.address} data-testid="admin-order-warehouse-address">
                  {warehouse.address}
                </p>
              )}
            </div>
          </div>
        )}
        {order.comment && <p className="text-muted-foreground">«{order.comment}»</p>}
      </div>
      <ul className="divide-y rounded-md border text-sm">
        {order.order_items.map((i) => (
          <li key={i.id} className="flex justify-between gap-2 px-3 py-2">
            <span>
              {i.product_name}
              {i.variant_label && <span className="text-muted-foreground"> · {i.variant_label}</span>}
              <span className="text-muted-foreground">
                {' · '}
                {/* The charged price is the snapshot taken at checkout; a discounted line also keeps its list price. */}
                {i.original_unit_price_minor != null && <s className="mr-1">{formatMoney(i.original_unit_price_minor, order.currency)}</s>}
                {formatMoney(i.unit_price_minor, order.currency)} × {i.quantity}
              </span>
            </span>
            <span className="tabular-nums">{formatMoney(i.line_total_minor, order.currency)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold tabular-nums max-sm:basis-full" data-testid="admin-order-total">
          Итого {formatMoney(order.total_minor, order.currency)}
        </span>
        {/* No row at all for a closed order (nothing to do). On a phone: the whole width, the actions share it equally. */}
        {actions.length > 0 && (
          <div
            className="ml-auto flex flex-wrap gap-2 max-sm:ml-0 max-sm:grid max-sm:w-full max-sm:auto-cols-fr max-sm:grid-flow-col max-sm:gap-3"
            data-testid="admin-order-actions"
          >
            {actions.map((to) => (
              <Button key={to} size="sm" variant={to === 'cancelled' ? 'outline' : 'default'} className="max-lg:h-11 max-sm:min-w-0" onClick={() => onChange(to)}>
                {ACTION_LABELS[to]}
              </Button>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/** Three cards of about the height of a real one while the orders load: the page does not jump when they arrive. */
function OrdersSkeleton() {
  return (
    <div role="status" aria-label="Загрузка заказов" className="space-y-3" data-testid="orders-loading">
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <Skeleton className="h-20 w-full" />
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-11 w-full sm:ml-auto sm:w-44 lg:h-8" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The text of a choice of the field «Склад»: «Все склады», «Без склада», a name, or «Название · отключён». */
function warehouseChoiceLabel(list: ReadonlyArray<{ id: string; name: string; isActive: boolean }>, selected: string): string {
  if (selected === ALL_ORDER_WAREHOUSES) return 'Все склады';
  if (selected === ORDERS_WITHOUT_WAREHOUSE) return 'Без склада';
  const w = list.find((x) => x.id === selected);
  if (!w) return 'Все склады';
  return w.isActive ? w.name : `${w.name} · отключён`;
}

export function OrdersPage() {
  const shop = useAdminShop();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const raw = params.get('status') ?? 'active';
  const filter = (FILTERS.find((f) => f.value === raw)?.value ?? 'active') as OrderStatus | 'active' | 'all';

  // The filter «Склад» exists only in a shop with the option «Несколько складов»; the warehouses are asked for only then (the key is the
  // one of the other warehouse screens, so the cache is shared; the stock numbers are not needed here).
  const optionOn = shop.multi_warehouse === true;
  const warehousesQuery = useQuery({ queryKey: queryKeys.adminWarehouses(shop.id), queryFn: () => fetchWarehouses(shop.id), enabled: optionOn, staleTime: 30_000 });
  const warehouseData = warehousesQuery.data;
  const warehouseList = useMemo(() => (warehouseData ? orderForStock(warehouseData) : undefined), [warehouseData]);
  const rawWarehouse = params.get('warehouse');
  // Only a known list can vouch for an id: while the warehouses load or failed, the list shows every warehouse and nothing is sent.
  const warehouseFilter = parseOrderWarehouseFilter(rawWarehouse, optionOn ? warehouseList : undefined);
  // What a change of another parameter writes back: with the option off nothing; unknown yet — the raw text as it is; known — the parsed one.
  const keptWarehouse = !optionOn ? null : warehouseList ? warehouseFilter : rawWarehouse;
  const warehouseArg = orderWarehouseFilterArg(warehouseFilter);
  const setWarehouse = (warehouse: string | null) => setParams(ordersParams(params, { warehouse }), { replace: true });

  const orders = useQuery({
    queryKey: queryKeys.adminOrders(shop.id, filter, warehouseArg),
    queryFn: () => fetchAdminOrders(shop.id, filter, warehouseArg),
    refetchInterval: 30_000,
  });
  const [confirmCancel, setConfirmCancel] = useState<AdminOrder | null>(null);

  // The plates are a strip that scrolls inside itself: the chosen one must be in view when the screen opens by a link and after a change.
  const selectedTab = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedTab.current?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  }, [filter]);

  const change = useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrderStatus }) => setOrderStatus(id, status),
    onSuccess: () => {
      toast.success('Статус обновлён');
      void qc.invalidateQueries({ queryKey: ['admin', 'shop', shop.id] });
      void qc.invalidateQueries({ queryKey: ['shop', shop.id] });
    },
    onError: (e) => toast.error((e as Error).message === 'invalid_transition' ? 'Такой переход статуса недопустим' : (e as Error).message),
  });

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Фильтр заказов" className="scrollbar-none flex gap-2 overflow-x-auto">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            ref={filter === f.value ? selectedTab : undefined}
            role="tab"
            aria-selected={filter === f.value}
            onClick={() => setParams(ordersParams(params, { status: f.value, warehouse: keptWarehouse }), { replace: true })}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm whitespace-nowrap focus-visible:-outline-offset-2 max-lg:h-11 max-lg:px-4',
              filter === f.value ? 'border-foreground bg-foreground text-background' : 'bg-card',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      {optionOn && (
        <div className="space-y-1.5 sm:max-w-64" data-testid="orders-warehouse-field">
          {!warehouseList && !warehousesQuery.isError && (
            <>
              <Label>Склад</Label>
              {/* The height of the Select, so the page does not jump when the warehouses arrive. */}
              <Skeleton role="status" aria-label="Загрузка складов" className="h-11 w-full lg:h-9" data-testid="orders-warehouse-loading" />
            </>
          )}
          {!warehouseList && warehousesQuery.isError && (
            <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="orders-warehouse-error">
              <p className="text-[13px] text-muted-foreground">Склады не загрузились.</p>
              <Button type="button" variant="outline" size="sm" className="max-lg:h-11" onClick={() => void warehousesQuery.refetch()}>
                Повторить
              </Button>
            </div>
          )}
          {warehouseList && (
            <>
              <Label htmlFor="o-warehouse">Склад</Label>
              <Select value={warehouseFilter} onValueChange={(v) => setWarehouse(v)}>
                <SelectTrigger id="o-warehouse" className="w-full max-lg:data-[size=default]:h-11" data-testid="orders-warehouse-filter">
                  {/* Written out here so that a long name ends with «…» instead of being cut in the middle of a letter. */}
                  <SelectValue>
                    <span className="min-w-0 truncate">{warehouseChoiceLabel(warehouseList, warehouseFilter)}</span>
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_ORDER_WAREHOUSES}>Все склады</SelectItem>
                  {warehouseList.map((w) => (
                    <SelectItem key={w.id} value={w.id} title={w.name}>
                      {w.isActive ? w.name : `${w.name} · отключён`}
                    </SelectItem>
                  ))}
                  <SelectItem value={ORDERS_WITHOUT_WAREHOUSE}>Без склада</SelectItem>
                </SelectContent>
              </Select>
            </>
          )}
        </div>
      )}
      {orders.isPending ? (
        <OrdersSkeleton />
      ) : orders.isError ? (
        <ErrorState onRetry={() => void orders.refetch()} />
      ) : orders.data.length === 0 ? (
        <EmptyState
          title="Заказов нет"
          // Only where a new order is what the owner waits for; a status that simply has none yet says nothing more. With a warehouse chosen — no hint.
          description={warehouseFilter === ALL_ORDER_WAREHOUSES && (filter === 'active' || filter === 'new') ? 'Новые заказы появятся здесь.' : undefined}
          action={
            warehouseFilter !== ALL_ORDER_WAREHOUSES ? (
              <Button type="button" variant="outline" className="max-lg:h-11" onClick={() => setWarehouse(null)}>
                Показать все склады
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-3">
          {orders.data.map((o) => (
            <OrderCard
              key={o.id}
              order={o}
              onChange={(status) => (status === 'cancelled' ? setConfirmCancel(o) : change.mutate({ id: o.id, status }))}
            />
          ))}
        </ul>
      )}
      <Dialog open={!!confirmCancel} onOpenChange={(o) => !o && setConfirmCancel(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Отменить заказ №{confirmCancel?.order_number}?</DialogTitle>
            <DialogDescription>{cancelDescription(confirmCancel)}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="max-lg:h-11" onClick={() => setConfirmCancel(null)}>
              Назад
            </Button>
            <Button
              variant="destructive"
              className="max-lg:h-11"
              onClick={() => {
                if (confirmCancel) change.mutate({ id: confirmCancel.id, status: 'cancelled' });
                setConfirmCancel(null);
              }}
            >
              Отменить заказ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
