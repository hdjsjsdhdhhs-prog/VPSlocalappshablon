import { ArrowClockwiseIcon, CaretDownIcon, InfoIcon, PlusIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Collapsible } from 'radix-ui';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { queryKeys } from '@/domain/query-keys';
import { activeWarehouses, canAddWarehouse, WAREHOUSE_LIMIT, type Warehouse } from '@/domain/warehouses';
import { useAdminShop } from '../admin-context';
import { refreshShopQueries } from '../form-utils';
import { shopBasePath } from '../shell/sections';
import { warehouseTotals } from '../stock-grid';
import { fetchWarehouses, fetchWarehouseStock, reorderWarehouses, setMultiWarehouse, setWarehouseActive, WarehouseError } from '../warehouses-api';
import {
  DISABLE_WAREHOUSES_DIALOG,
  ENABLE_WAREHOUSES_DIALOG,
  describeWarehouseError,
  enableWarehousesDialog,
  moveWarehouse,
  warehouseActions,
} from '../warehouses-form';
import { MultiWarehouseDialog } from './MultiWarehouseDialog';
import { refreshWarehouses } from './refresh';
import { WarehouseDialog } from './WarehouseDialog';
import { WarehouseRow, type WarehouseStockView } from './WarehouseRow';

const errorText = (error: unknown): string =>
  error instanceof WarehouseError ? describeWarehouseError(error.code, error.details) : describeWarehouseError('');

const LIMIT_TEXT = 'Больше пяти складов нельзя.';
const STALE_MS = 30_000;

/**
 * «Несколько складов» (design/03 §7.1): the option, the warehouses of the shop and the windows around them. Every action is its
 * own server operation and applies at once (no save bar). With the option off nothing is requested until the window «Включить»
 * is opened; the flag is the shop's own (`multi_warehouse`), never local state, so «Отмена» leaves the switch where it was.
 */
export function WarehousesCard() {
  const shop = useAdminShop();
  const qc = useQueryClient();
  const multi = shop.multi_warehouse === true;
  const [optionDialog, setOptionDialog] = useState<'enable' | 'disable' | null>(null);
  const [editing, setEditing] = useState<{ id: string | null } | null>(null);

  // Radix returns the focus only to a Trigger; the windows here are opened by buttons, so the card keeps the opener itself.
  const opener = useRef<HTMLElement | null>(null);
  const restoreFocus = (event: Event) => {
    event.preventDefault();
    const target = opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>('[data-testid="warehouse-add"]');
    target?.focus();
  };

  // Off: asked only while the enabling window is open (to name the warehouse the stock goes to). On: always.
  const warehouses = useQuery({
    queryKey: queryKeys.adminWarehouses(shop.id),
    queryFn: () => fetchWarehouses(shop.id),
    enabled: multi || optionDialog === 'enable',
    staleTime: STALE_MS,
  });
  const stock = useQuery({
    queryKey: queryKeys.adminWarehouseStock(shop.id),
    queryFn: () => fetchWarehouseStock(shop.id),
    enabled: multi,
    staleTime: STALE_MS,
  });

  const list: Warehouse[] = warehouses.data ?? [];
  const totals = useMemo(() => (stock.data ? warehouseTotals(stock.data) : null), [stock.data]);
  const stockView = (id: string): WarehouseStockView => {
    if (stock.isError) return { kind: 'error' };
    if (!totals) return { kind: 'loading' };
    return { kind: 'ready', quantity: totals.get(id) ?? 0 };
  };

  const switchOption = useMutation({
    mutationFn: (enabled: boolean) => setMultiWarehouse(shop.id, enabled),
    onSuccess: async (_result, enabled) => {
      await refreshShopQueries(qc, shop.slug);
      await refreshWarehouses(qc, shop.id, 'all');
      setOptionDialog(null);
      toast.success(enabled ? 'Несколько складов включены' : 'Несколько складов выключены');
    },
  });
  const toggleActive = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => setWarehouseActive(v.id, v.active),
    onSuccess: () => refreshWarehouses(qc, shop.id, 'all'),
    onError: (error) => {
      toast.error(errorText(error));
      void refreshWarehouses(qc, shop.id, 'list');
    },
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => reorderWarehouses(shop.id, ids),
    onSuccess: () => refreshWarehouses(qc, shop.id, 'list'),
    onError: (error) => {
      toast.error(errorText(error));
      void refreshWarehouses(qc, shop.id, 'list');
    },
  });
  const busy = toggleActive.isPending || reorder.isPending;

  const askSwitch = (next: boolean) => {
    opener.current = document.getElementById('multi-warehouse-switch');
    switchOption.reset();
    setOptionDialog(next ? 'enable' : 'disable');
  };

  const firstActive = activeWarehouses(list)[0]?.name;
  const enableText = enableWarehousesDialog(firstActive);
  const switchError = switchOption.isError ? errorText(switchOption.error) : null;
  const blockedByOrders = switchOption.error instanceof WarehouseError && switchOption.error.code === 'open_warehouse_orders';
  const pendingText = switchOption.isPending ? (switchOption.variables ? 'Включаем…' : 'Выключаем…') : null;

  const editedWarehouse = editing?.id ? (list.find((w) => w.id === editing.id) ?? null) : null;
  const addAllowed = canAddWarehouse(list);

  return (
    <Card data-testid="warehouses-card">
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <CardTitle id="multi-warehouse-title">Несколько складов</CardTitle>
            <p className="text-[13px] text-muted-foreground">Изменения складов применяются сразу</p>
          </div>
          <label htmlFor="multi-warehouse-switch" className="-my-2 flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-end gap-2">
            {pendingText && (
              <span role="status" className="text-sm text-muted-foreground" data-testid="multi-warehouse-pending">
                {pendingText}
              </span>
            )}
            <Switch
              id="multi-warehouse-switch"
              aria-labelledby="multi-warehouse-title"
              aria-describedby="multi-warehouse-description"
              checked={multi}
              disabled={switchOption.isPending}
              onCheckedChange={askSwitch}
              data-testid="multi-warehouse-switch"
            />
          </label>
        </div>
        <p id="multi-warehouse-description" className="text-sm text-muted-foreground">
          Остатки ведутся по каждому складу. Покупатель выбирает склад и видит товары, которые есть именно там.
        </p>
      </CardHeader>

      <CardContent className="space-y-4">
        {!multi && (
          <Collapsible.Root data-testid="warehouses-explainer">
            <Collapsible.Trigger className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden">
              <span className="flex items-center gap-2">
                <InfoIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                Что произойдёт при включении
              </span>
              <CaretDownIcon aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
            </Collapsible.Trigger>
            <Collapsible.Content>
              <p className="px-2 pt-1 pb-2 text-sm text-muted-foreground">{ENABLE_WAREHOUSES_DIALOG.description}</p>
            </Collapsible.Content>
          </Collapsible.Root>
        )}

        {multi && (
          <>
            {warehouses.isPending && (
              <div className="space-y-4" role="status" aria-label="Загрузка складов" data-testid="warehouses-loading">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="size-11 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <Skeleton className="h-4 w-2/5" />
                      <Skeleton className="h-3 w-3/5" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {warehouses.isError && (
              <div role="alert" className="flex flex-col items-center gap-3 py-6 text-center" data-testid="warehouses-error">
                <WarningCircleIcon aria-hidden className="size-10 text-destructive" />
                <p className="font-semibold">Не удалось загрузить склады</p>
                <Button type="button" variant="outline" className="max-lg:h-11" onClick={() => void warehouses.refetch()}>
                  <ArrowClockwiseIcon aria-hidden /> Повторить
                </Button>
              </div>
            )}

            {warehouses.isSuccess && (
              <>
                {list.length === 0 ? (
                  <p className="text-sm text-muted-foreground" data-testid="warehouses-empty">
                    Добавьте первый склад
                  </p>
                ) : (
                  <ul aria-label="Склады" data-testid="warehouse-list">
                    {list.map((w, index) => {
                      const actions = warehouseActions(w, { totalQuantity: totals ? (totals.get(w.id) ?? 0) : null, list });
                      return (
                        <WarehouseRow
                          key={w.id}
                          warehouse={w}
                          stock={stockView(w.id)}
                          canMoveUp={index > 0}
                          canMoveDown={index < list.length - 1}
                          canDisable={actions.canDisable}
                          canEnable={actions.canEnable}
                          busy={busy}
                          onMove={(direction) => reorder.mutate(moveWarehouse(list.map((x) => x.id), w.id, direction))}
                          onEdit={(button) => {
                            opener.current = button;
                            setEditing({ id: w.id });
                          }}
                          onToggleActive={() => toggleActive.mutate({ id: w.id, active: !w.isActive })}
                        />
                      );
                    })}
                  </ul>
                )}

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                  <Button
                    type="button"
                    className="max-lg:h-11 max-sm:w-full aria-disabled:opacity-50"
                    aria-disabled={!addAllowed || undefined}
                    aria-describedby={addAllowed ? undefined : 'warehouse-limit-note'}
                    onClick={(e) => {
                      if (!addAllowed) return;
                      opener.current = e.currentTarget;
                      setEditing({ id: null });
                    }}
                    data-testid="warehouse-add"
                  >
                    <PlusIcon aria-hidden /> Добавить склад
                  </Button>
                  <p className="text-sm text-muted-foreground max-sm:text-center" data-testid="warehouse-count">
                    {list.length} из {WAREHOUSE_LIMIT}
                    {!addAllowed && (
                      <>
                        {'. '}
                        <span id="warehouse-limit-note">{LIMIT_TEXT}</span>
                      </>
                    )}
                  </p>
                </div>
              </>
            )}
          </>
        )}
      </CardContent>

      {optionDialog && (
        <MultiWarehouseDialog
          mode={optionDialog}
          text={optionDialog === 'enable' ? enableText : DISABLE_WAREHOUSES_DIALOG}
          waiting={optionDialog === 'enable' && warehouses.isPending}
          pending={switchOption.isPending}
          error={switchError}
          ordersHref={blockedByOrders ? `${shopBasePath(shop.slug)}/orders?status=active` : null}
          onConfirm={() => switchOption.mutate(optionDialog === 'enable')}
          onClose={() => setOptionDialog(null)}
          onCloseAutoFocus={restoreFocus}
        />
      )}

      {editing && (editing.id === null || editedWarehouse) && (
        <WarehouseDialog
          warehouse={editedWarehouse}
          list={list}
          totalQuantity={editedWarehouse && totals ? (totals.get(editedWarehouse.id) ?? 0) : null}
          onClose={() => setEditing(null)}
          onCloseAutoFocus={restoreFocus}
        />
      )}
    </Card>
  );
}
