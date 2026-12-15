import { ArrowClockwiseIcon, MapPinIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import type { Warehouse } from '@/domain/warehouses';
import { cn } from '@/lib/utils';

/** The block takes the whole row of the variant card (both columns of a phone card, all columns from 768). */
const SPAN = 'col-span-full';

export interface StockBlockProps {
  /** Unique per row: the ids of the fields. */
  idPrefix: string;
  /** Name of the variant, for the names of the fields. */
  variantName: string;
  /** Active warehouses first, disabled ones last. */
  warehouses: readonly Warehouse[];
  /** The text of every field by warehouse id. */
  values: Readonly<Record<string, string>>;
  errors: Readonly<Record<string, string | undefined>>;
  /** The «Всего» chip: what is sold (active warehouses only). */
  total: number;
  /** The fields cannot be changed (the new-product form after the variants were written). */
  disabled?: boolean;
  onChange: (warehouseId: string, text: string) => void;
}

/**
 * «Остатки по складам» of one variant (design/03 §7.2): a field per warehouse and the chip «Всего N». Up to 640 px a row is
 * plaque · name (up to two lines) · field; from 640 a cell is the name over the field and the cells fill the width (2…5 in a line). A disabled
 * warehouse stays in the list (its stock is visible and may be changed) and says «не продаётся».
 */
export function StockBlock({ idPrefix, variantName, warehouses, values, errors, total, disabled = false, onChange }: StockBlockProps) {
  return (
    <div role="group" aria-label={`Остатки по складам: ${variantName}`} className={cn(SPAN, 'space-y-2')} data-testid="stock-block">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">Остатки по складам</p>
        <span className="rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums" data-testid="stock-total">
          Всего {total}
        </span>
      </div>
      <ul className="grid gap-2 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]">
        {warehouses.map((w) => {
          const id = `${idPrefix}-${w.id}`;
          const errorId = `${id}-error`;
          const error = errors[w.id];
          return (
            <li
              key={w.id}
              data-testid="stock-cell"
              data-warehouse-id={w.id}
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-background px-3 py-2 sm:flex-col sm:items-stretch sm:gap-y-1.5"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:w-full sm:flex-none">
                <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                  <MapPinIcon className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="line-clamp-2 text-sm font-medium break-words sm:line-clamp-none sm:truncate" title={w.name}>
                    {w.name}
                  </p>
                  {!w.isActive && <p className="text-xs text-muted-foreground">не продаётся</p>}
                </div>
              </div>
              <Input
                id={id}
                value={values[w.id] ?? ''}
                onChange={(e) => onChange(w.id, e.target.value)}
                inputMode="numeric"
                autoComplete="off"
                disabled={disabled}
                aria-label={`Остаток: ${variantName}, ${w.name}`}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                data-testid="stock-field"
                className="w-24 tabular-nums max-lg:h-11 sm:w-full"
              />
              {error && (
                <p id={errorId} className="basis-full text-xs text-destructive-text" data-testid="stock-field-error">
                  {error}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Same height class as a block of three warehouses, so the row does not jump when the numbers arrive. */
export function StockBlockSkeleton() {
  return (
    <div role="status" aria-label="Загрузка остатков" className={cn(SPAN, 'space-y-2')} data-testid="stock-block-loading">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-6 w-20 rounded-full" />
      </div>
      <div className="grid gap-2 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[3.75rem] w-full rounded-lg sm:h-[5.5rem]" />
        ))}
      </div>
    </div>
  );
}

export function StockBlockError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className={cn(SPAN, 'flex flex-col items-center gap-3 rounded-lg border px-4 py-5 text-center')} data-testid="stock-block-error">
      <WarningCircleIcon aria-hidden className="size-8 text-destructive" />
      <p className="text-sm font-medium">Не удалось загрузить остатки</p>
      <Button type="button" variant="outline" size="sm" className="max-lg:h-11" onClick={onRetry}>
        <ArrowClockwiseIcon aria-hidden /> Повторить
      </Button>
    </div>
  );
}

/** The server always has a warehouse while the option is on; this is only the answer to a list that came back empty. */
export function StockBlockEmpty() {
  return (
    <p className={cn(SPAN, 'rounded-lg border px-4 py-3 text-sm text-muted-foreground')} data-testid="stock-block-empty">
      Склады не найдены
    </p>
  );
}
