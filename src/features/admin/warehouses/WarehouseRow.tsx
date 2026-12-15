import { ArrowDownIcon, ArrowUpIcon, MapPinIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Warehouse } from '@/domain/warehouses';
import { StatusChip } from '../hub/StatusChip';
import { LAST_ACTIVE_HINT } from '../warehouses-form';

/** What the row shows for the stock lying at the warehouse. */
export type WarehouseStockView = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; quantity: number };

const QUANTITY = new Intl.NumberFormat('ru-RU');
const formatWarehouseStock = (quantity: number): string => `${QUANTITY.format(quantity)}\u00A0шт.`;

interface WarehouseRowProps {
  warehouse: Warehouse;
  stock: WarehouseStockView;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canDisable: boolean;
  canEnable: boolean;
  /** A request of the block is running: nothing in the list is pressed meanwhile. */
  busy: boolean;
  onMove: (direction: 'up' | 'down') => void;
  /** The button is passed so the window can give the focus back to it when it closes. */
  onEdit: (opener: HTMLElement) => void;
  onToggleActive: () => void;
}

/**
 * One warehouse (design/03 §7.1). From 1024 px a single line; below it a card: the name and address with the chip and the
 * stock under them, the buttons on a line of their own (44 × 44, «Отключить» takes the rest of the line). The DOM order is the
 * Tab order: up, down, edit, switch off / on. A button that cannot act is `aria-disabled` (it stays reachable and says why).
 */
export function WarehouseRow({ warehouse: w, stock, canMoveUp, canMoveDown, canDisable, canEnable, busy, onMove, onEdit, onToggleActive }: WarehouseRowProps) {
  const details = [w.address, w.description].filter(Boolean).join(' · ');
  const hintId = `warehouse-hint-${w.id}`;
  const lastActive = w.isActive && !canDisable;
  const toggleBlocked = busy || (w.isActive ? !canDisable : !canEnable);

  const arrow = (label: string, enabled: boolean, onClick: () => void, icon: ReactNode) => (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="max-lg:size-11 aria-disabled:opacity-50"
      aria-label={label}
      aria-disabled={!enabled || undefined}
      onClick={() => enabled && onClick()}
    >
      {icon}
    </Button>
  );

  return (
    <li
      data-testid="warehouse-row"
      data-warehouse-id={w.id}
      data-active={w.isActive}
      className="flex flex-col gap-2 border-b py-4 first:pt-0 last:border-b-0"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3 lg:items-center">
          <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-lg border bg-muted text-muted-foreground">
            <MapPinIcon className="size-5" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:flex-row lg:items-center lg:gap-4">
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold" title={w.name} data-testid="warehouse-name">
                {w.name}
              </p>
              {details && (
                <p className="line-clamp-2 text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]" title={details} data-testid="warehouse-details">
                  {details}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <StatusChip status={w.isActive ? { tone: 'ok', text: 'Активен' } : { tone: 'neutral', text: 'Отключён' }} />
              <span className="min-w-14 text-[13px] tabular-nums text-muted-foreground lg:text-right" data-testid="warehouse-stock">
                {stock.kind === 'loading' && <Skeleton aria-hidden data-testid="warehouse-stock-skeleton" className="inline-block h-4 w-12 align-middle" />}
                {stock.kind === 'error' && (
                  <>
                    <span aria-hidden>—</span>
                    <span className="sr-only">Остаток не загружен</span>
                  </>
                )}
                {stock.kind === 'ready' && formatWarehouseStock(stock.quantity)}
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {arrow(`Поднять «${w.name}»`, canMoveUp && !busy, () => onMove('up'), <ArrowUpIcon aria-hidden />)}
          {arrow(`Опустить «${w.name}»`, canMoveDown && !busy, () => onMove('down'), <ArrowDownIcon aria-hidden />)}
          <Button type="button" variant="outline" size="icon" className="max-lg:size-11" aria-label={`Изменить «${w.name}»`} onClick={(e) => onEdit(e.currentTarget)}>
            <PencilSimpleIcon aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="max-lg:h-11 max-lg:flex-1 lg:min-w-28 aria-disabled:opacity-50"
            aria-label={`${w.isActive ? 'Отключить' : 'Включить'} «${w.name}»`}
            aria-disabled={toggleBlocked || undefined}
            aria-describedby={lastActive ? hintId : undefined}
            onClick={() => !toggleBlocked && onToggleActive()}
          >
            {w.isActive ? 'Отключить' : 'Включить'}
          </Button>
        </div>
      </div>
      {lastActive && (
        <p id={hintId} className="text-[13px] text-muted-foreground lg:text-right" data-testid="warehouse-last-active-hint">
          {LAST_ACTIVE_HINT}
        </p>
      )}
    </li>
  );
}
