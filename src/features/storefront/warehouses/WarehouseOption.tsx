import { CheckCircleIcon, MapPinIcon } from '@phosphor-icons/react';
import type { KeyboardEventHandler, Ref } from 'react';
import type { PublicWarehouse } from '@/domain/warehouses';
import { cn } from '@/lib/utils';

/**
 * One warehouse as a card of a radio group: an icon plate, the name, the address and «Часы и как найти» (each cut at two lines,
 * the full text in the title). The chosen card has a 2 px edge in the primary colour (the border plus an outline inside it, so
 * the card does not change size) and a check mark. Used by the choice screen and by the sheet of the switcher.
 */
export function WarehouseOption({
  warehouse,
  selected,
  tabIndex,
  onClick,
  onKeyDown,
  ref,
}: {
  warehouse: PublicWarehouse;
  selected: boolean;
  tabIndex: 0 | -1;
  onClick: () => void;
  onKeyDown: KeyboardEventHandler<HTMLButtonElement>;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={tabIndex}
      onClick={onClick}
      onKeyDown={onKeyDown}
      data-testid="warehouse-option"
      className={cn(
        'glass-panel glass-transition glass-press relative flex min-h-18 w-full items-start gap-3 rounded-(--sf-radius-card) p-3 pr-11 text-left outline-none',
        // `outline-none` of Tailwind v4 also sets the style variable to `none`, which `outline-2` reads: without `outline-solid` the focus
        // ring would have a width and no style, i.e. be invisible. Only the focused state gets the style: the rest is as it was.
        'focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring',
        selected ? 'border-primary outline outline-1 -outline-offset-1 outline-primary' : 'hover:border-(--glass-edge-strong)',
      )}
    >
      <span
        aria-hidden
        className="flex size-11 shrink-0 items-center justify-center rounded-(--sf-radius-panel) bg-(--glass-pill-fill) text-primary ring-1 ring-(--glass-edge)"
      >
        <MapPinIcon className="size-5" />
      </span>
      <span className="min-w-0 flex-1 space-y-0.5 py-0.5">
        <span className="block text-base leading-snug font-semibold break-words" data-testid="warehouse-option-name">
          {warehouse.name}
        </span>
        {warehouse.address && (
          <span className="line-clamp-2 text-[13px] leading-snug break-words text-muted-foreground" title={warehouse.address} data-testid="warehouse-option-address">
            {warehouse.address}
          </span>
        )}
        {warehouse.description && (
          <span className="line-clamp-2 text-[13px] leading-snug break-words text-muted-foreground" title={warehouse.description} data-testid="warehouse-option-hours">
            {warehouse.description}
          </span>
        )}
      </span>
      {selected && <CheckCircleIcon aria-hidden weight="fill" className="absolute top-3 right-3 size-6 text-primary" />}
    </button>
  );
}
