import { PlusIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { ALL_CATEGORIES, ALL_WAREHOUSES, parseSortMode, parseStatusFilter, SORT_MODES, STATUS_FILTERS, type ProductsView } from '../products-view';

export interface CategoryChip {
  id: string;
  name: string;
  count: number;
}

/** What the «Склад» field shows: not there (the option is off), loading, failed, or ready with its choices. */
export type WarehouseControl =
  | { status: 'loading' }
  | { status: 'error'; onRetry: () => void }
  | { status: 'ready'; /** Active warehouses first, disabled ones last. */ options: ReadonlyArray<{ id: string; name: string; isActive: boolean }> };

/** The three fields of the panel share a row: one line from 640, up to 640 «Склад» has a line of its own. */
const FIELD = 'min-w-0 flex-1 basis-36 space-y-1.5 lg:max-w-52 lg:flex-none lg:basis-52';
const WAREHOUSE_FIELD = 'min-w-0 flex-1 basis-full space-y-1.5 sm:basis-36 lg:max-w-52 lg:flex-none lg:basis-52';

/** The text of a choice of the «Склад» field: «Все склады», a name, or «Название · отключён». */
function warehouseLabel(options: ReadonlyArray<{ id: string; name: string; isActive: boolean }>, selected: string): string {
  const w = options.find((o) => o.id === selected);
  if (!w) return 'Все склады';
  return w.isActive ? w.name : `${w.name} · отключён`;
}

/** A chip of the category strip: «Название N»; the pressed one is filled. */
function Chip({ label, count, pressed, onClick }: { label: string; count: number; pressed: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      data-testid="category-chip"
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors outline-none lg:min-h-9',
        'hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        'aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background',
      )}
    >
      {label} <span className="tabular-nums">{count}</span>
    </button>
  );
}

/**
 * The control panel of the list. The order in the DOM is the order of Tab: search, categories, [warehouse,] status, sort, «Только нет
 * в наличии», «Сбросить», «Новый товар». The grid puts «Новый товар» next to the search, at the top right.
 * `warehouses` is given only to a shop with the option «Несколько складов»; without it the panel is what it always was.
 */
export function ProductsToolbar({
  view,
  text,
  onText,
  onChange,
  allCount,
  chips,
  canReset,
  onReset,
  shownText,
  warehouses,
}: {
  view: ProductsView;
  /** What is typed in the search box (the address keeps it trimmed; the box must not). */
  text: string;
  onText: (text: string) => void;
  onChange: (patch: Partial<ProductsView>) => void;
  allCount: number;
  chips: CategoryChip[];
  canReset: boolean;
  onReset: () => void;
  /** «Показано N из M» or an empty string; the live region is always there, so a change is announced. */
  shownText: string;
  warehouses?: WarehouseControl;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-3" data-testid="products-toolbar">
      <div className="col-start-1 row-start-1 min-w-0 space-y-1.5">
        <Label htmlFor="p-search">Поиск</Label>
        <Input id="p-search" type="search" value={text} onChange={(e) => onText(e.target.value)} placeholder="Название, артикул, категория" className="max-lg:h-11" />
      </div>

      <div role="group" aria-label="Категории" className="col-span-2 row-start-2 flex gap-2 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible" data-testid="category-chips">
        <Chip label="Все" count={allCount} pressed={view.category === ALL_CATEGORIES} onClick={() => onChange({ category: ALL_CATEGORIES })} />
        {chips.map((c) => (
          <Chip key={c.id} label={c.name} count={c.count} pressed={view.category === c.id} onClick={() => onChange({ category: c.id })} />
        ))}
      </div>

      <div className="col-span-2 row-start-3 flex flex-wrap items-end gap-x-3 gap-y-2">
        {warehouses?.status === 'loading' && (
          <div className={WAREHOUSE_FIELD} data-testid="warehouse-filter-loading">
            <Label>Склад</Label>
            {/* The height of the Select, so the panel does not jump when the warehouses arrive. */}
            <Skeleton role="status" aria-label="Загрузка складов" className="h-11 w-full lg:h-9" />
          </div>
        )}
        {warehouses?.status === 'error' && (
          <div role="alert" className={cn(WAREHOUSE_FIELD, 'flex flex-wrap items-center gap-x-3 gap-y-1 self-center')} data-testid="warehouse-filter-error">
            <p className="text-[13px] text-muted-foreground">Остатки по складам не загрузились.</p>
            <Button type="button" variant="outline" size="sm" className="max-lg:h-11" onClick={warehouses.onRetry}>
              Повторить
            </Button>
          </div>
        )}
        {warehouses?.status === 'ready' && (
          <div className={WAREHOUSE_FIELD}>
            <Label htmlFor="p-warehouse">Склад</Label>
            <Select value={view.warehouse} onValueChange={(v) => onChange({ warehouse: v })}>
              <SelectTrigger id="p-warehouse" className="w-full max-lg:data-[size=default]:h-11" data-testid="warehouse-filter">
                {/* Written out here, not left to the Select: a long name then ends with «…» instead of being cut in the middle of a letter. */}
                <SelectValue>
                  <span className="min-w-0 truncate">{warehouseLabel(warehouses.options, view.warehouse)}</span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_WAREHOUSES}>Все склады</SelectItem>
                {warehouses.options.map((w) => (
                  <SelectItem key={w.id} value={w.id} title={w.name}>
                    {w.isActive ? w.name : `${w.name} · отключён`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className={FIELD}>
          <Label htmlFor="p-status">Статус</Label>
          <Select value={view.status} onValueChange={(v) => onChange({ status: parseStatusFilter(v) })}>
            <SelectTrigger id="p-status" className="w-full max-lg:data-[size=default]:h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_FILTERS.map((f) => (
                <SelectItem key={f.value} value={f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className={FIELD}>
          <Label htmlFor="p-sort">Сортировка</Label>
          <Select value={view.sort} onValueChange={(v) => onChange({ sort: parseSortMode(v) })}>
            <SelectTrigger id="p-sort" className="w-full max-lg:data-[size=default]:h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_MODES.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm lg:min-h-9">
          <Switch checked={view.stock === 'out'} onCheckedChange={(on) => onChange({ stock: on ? 'out' : 'all' })} /> Только нет в наличии
        </label>
        {canReset && (
          <Button type="button" variant="ghost" size="sm" className="max-lg:h-11" onClick={onReset}>
            Сбросить
          </Button>
        )}
      </div>

      <p aria-live="polite" data-testid="products-shown" className="col-span-2 row-start-4 min-h-5 text-[13px] text-muted-foreground">
        {shownText}
      </p>

      <Button asChild className="col-start-2 row-start-1 self-end max-lg:h-11 max-sm:min-w-11 max-sm:px-0">
        <Link to="new">
          <PlusIcon aria-hidden /> <span className="max-sm:sr-only">Новый товар</span>
        </Link>
      </Button>
    </div>
  );
}
