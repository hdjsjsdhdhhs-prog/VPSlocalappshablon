import type { ComponentProps, ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * The look of a variant row, shared by the draft of a new product (DraftVariants) and the editor of an existing one
 * (VariantsEditor). Up to 768 a row is a card of two columns (flavor · color / SKU · stock / «Активен» and the actions);
 * from 768 it is one line of columns under common headings. Nothing here scrolls sideways.
 * Columns: flavor · color · SKU · stock · active · actions. The actions column is as wide as the actions need.
 */
export const DRAFT_COLUMNS = 'md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_5.5rem_4rem_2.75rem]';
export const EDIT_COLUMNS = 'md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_5rem_3.5rem_9rem]';

/**
 * An existing variant of a shop with several warehouses (design/03 §7.2): the row is flavor · color · SKU on one line, under it the
 * block «Остатки по складам», under that «Активен» and the actions (`VariantFooter stacked`). No «Остаток» column: the stock is
 * per warehouse.
 */
export const EDIT_COLUMNS_WAREHOUSES = 'md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]';

/**
 * The headings over the list; only from 768 (on a card every field has its own label). Read by nobody: the fields name themselves.
 * `warehouses`: only flavor, color and SKU (see EDIT_COLUMNS_WAREHOUSES).
 */
export function VariantColumnsHeader({ columns, warehouses = false }: { columns: string; warehouses?: boolean }) {
  return (
    <div aria-hidden className={cn('hidden gap-3 px-3 text-xs font-medium text-muted-foreground md:grid', columns)}>
      <span>Вкус</span>
      <span>Цвет</span>
      <span>SKU</span>
      {!warehouses && (
        <>
          <span>Остаток</span>
          <span>Активен</span>
          <span />
        </>
      )}
    </div>
  );
}

/** One row: a group named after the variant. Its children are the title, four fields, `VariantFooter`. */
export function VariantCard({ columns, title, className, children, ...rest }: { columns: string; title: string } & Omit<ComponentProps<'div'>, 'title'>) {
  return (
    <div
      role="group"
      aria-label={title}
      className={cn('grid grid-cols-2 items-end gap-x-3 gap-y-3 rounded-lg border bg-card p-3 md:items-center', columns, className)}
      {...rest}
    >
      <p className="col-span-2 truncate font-medium md:hidden">{title}</p>
      {children}
    </div>
  );
}

/** A labelled text field of a row. The label is seen on a card and read-only from 768, where the heading above says it. */
export function VariantField({
  id,
  label,
  ariaLabel,
  ...input
}: { id: string; label: string; /** The accessible name when it must differ from the label (the row for a new variant). */ ariaLabel?: string } & Omit<ComponentProps<typeof Input>, 'id'>) {
  return (
    <div className="min-w-0 space-y-1 md:space-y-0">
      <Label htmlFor={id} className="text-xs text-muted-foreground md:sr-only">
        {label}
      </Label>
      <Input id={id} aria-label={ariaLabel} className="max-lg:h-11" {...input} />
    </div>
  );
}

/**
 * «Активен» and the actions of a row: one line across both columns of a card, two grid cells from 768.
 * `stacked` (a shop with several warehouses): one line across the whole row on every width, under the stock block.
 */
export function VariantFooter({ children, stacked = false }: { children: ReactNode; stacked?: boolean }) {
  return <div className={stacked ? 'col-span-full flex items-center justify-between gap-2' : 'col-span-2 flex items-center justify-between gap-2 md:contents'}>{children}</div>;
}
