import { PlusIcon, XIcon } from '@phosphor-icons/react';
import type { Dispatch, SetStateAction } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { newVariantRow, nextRowKey, rowTitle, warehouseFieldTexts, type RowError, type RowField, type VariantRowState } from '../product-draft';
import { liveTotal, stockFieldValues } from '../stock-grid';
import { DRAFT_COLUMNS, EDIT_COLUMNS_WAREHOUSES, VariantCard, VariantColumnsHeader, VariantField, VariantFooter } from './VariantLayout';
import type { WarehouseStockState } from './warehouse-stock/use-warehouse-stock';
import { StockBlock, StockBlockEmpty, StockBlockError, StockBlockSkeleton } from './warehouse-stock/StockBlock';

/**
 * The variants of a new product while it is a draft: one row per flavor/color with its starting stock. There is no
 * price here (one price per product) and the last row cannot be removed (a product always has a variant).
 * Nothing wide: up to 768 each row is a card, so the page never scrolls sideways (the look is VariantLayout's).
 * A shop with several warehouses (`warehouses` is not «off»): the single «Остаток» field is replaced by the block «Остатки по
 * складам» (the same one as in the editor of an existing product); what is typed lives in `row.warehouseStock`.
 */
export function DraftVariants({
  rows,
  setRows,
  errors,
  stockErrors = {},
  showErrors,
  disabled = false,
  warehouses,
}: {
  rows: VariantRowState[];
  setRows: Dispatch<SetStateAction<VariantRowState[]>>;
  errors: Record<string, RowError>;
  /** Shop with warehouses: row key → { warehouse id → message } (shown under the field after the first try, like `errors`). */
  stockErrors?: Record<string, Record<string, string>>;
  /** Problems are shown after the first try to create, not while the owner is still typing the first letters. */
  showErrors: boolean;
  disabled?: boolean;
  /** What the form knows about the warehouses; absent or «off» = the shop keeps one stock number per variant. */
  warehouses?: WarehouseStockState;
}) {
  const wh = warehouses && warehouses.status !== 'off' ? warehouses : null;
  const ready = warehouses?.status === 'ready' ? warehouses : null;
  const columns = wh ? EDIT_COLUMNS_WAREHOUSES : DRAFT_COLUMNS;
  const change = (key: string, patch: Partial<VariantRowState>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {wh
          ? 'Остатки ведутся по складам. «Всего» — то, что продаётся: отключённые склады не считаются.'
          : 'Каждое сочетание вкуса и цвета — отдельная позиция со своим остатком. Цена у всех вариантов одна — цена товара.'}
      </p>
      <VariantColumnsHeader columns={columns} warehouses={!!wh} />
      <ul className="space-y-3">
        {rows.map((row, i) => {
          const title = rowTitle(row, i);
          const error = showErrors ? errors[row.key] : undefined;
          const field = (name: RowField, label: string, props: { inputMode?: 'numeric'; testId?: string } = {}) => {
            const bad = error?.field === name;
            return (
              <VariantField
                id={`dv-${row.key}-${name}`}
                label={label}
                value={row[name]}
                inputMode={props.inputMode}
                disabled={disabled}
                aria-invalid={bad || undefined}
                aria-describedby={bad ? `dv-${row.key}-error` : undefined}
                data-testid={props.testId}
                onChange={(e) => change(row.key, { [name]: e.target.value })}
              />
            );
          };
          const texts = ready ? warehouseFieldTexts(ready.warehouses, row) : {};
          return (
            <li key={row.key} data-testid="draft-variant">
              <VariantCard columns={columns} title={title}>
                {field('flavor', 'Вкус')}
                {field('color', 'Цвет')}
                {wh ? <div className="col-span-2 md:col-span-1">{field('sku', 'SKU')}</div> : field('sku', 'SKU')}
                {!wh && field('stock', 'Остаток', { inputMode: 'numeric', testId: 'draft-variant-stock' })}
                {wh?.status === 'loading' && <StockBlockSkeleton />}
                {wh?.status === 'error' && <StockBlockError onRetry={wh.retry} />}
                {ready && ready.warehouses.length === 0 && <StockBlockEmpty />}
                {ready && ready.warehouses.length > 0 && (
                  <StockBlock
                    idPrefix={`dv-${row.key}-stock`}
                    variantName={title}
                    warehouses={ready.warehouses}
                    values={stockFieldValues(ready.warehouses, {}, row.warehouseStock ?? {})}
                    errors={showErrors ? (stockErrors[row.key] ?? {}) : {}}
                    total={liveTotal(texts, ready.warehouses, 0)}
                    disabled={disabled}
                    onChange={(warehouseId, text) => change(row.key, { warehouseStock: { ...row.warehouseStock, [warehouseId]: text } })}
                  />
                )}
                <VariantFooter stacked={!!wh}>
                  <label className="flex min-h-11 items-center gap-2 text-sm lg:min-h-9">
                    <Switch checked={row.isActive} disabled={disabled} onCheckedChange={(v) => change(row.key, { isActive: v })} />
                    <span className="md:sr-only">Активен</span>
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-11 text-muted-foreground hover:text-destructive-text lg:size-9"
                    aria-label={`Удалить вариант: ${title}`}
                    title={rows.length === 1 ? 'Нельзя удалить последний вариант' : 'Удалить вариант'}
                    disabled={disabled || rows.length === 1}
                    onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                  >
                    <XIcon aria-hidden />
                  </Button>
                </VariantFooter>
                {error && (
                  <p id={`dv-${row.key}-error`} className="col-span-2 text-sm text-destructive-text md:col-span-6" data-testid="draft-variant-error">
                    {error.message}
                  </p>
                )}
              </VariantCard>
            </li>
          );
        })}
      </ul>
      <Button
        type="button"
        variant="outline"
        className="w-full max-lg:h-11 sm:w-auto"
        disabled={disabled}
        onClick={() => setRows((prev) => [...prev, newVariantRow(nextRowKey())])}
      >
        <PlusIcon aria-hidden /> Добавить вариант
      </Button>
    </div>
  );
}
