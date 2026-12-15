import { useRef, useState, type KeyboardEvent } from 'react';
import type { PublicWarehouse } from '@/domain/warehouses';
import { cn } from '@/lib/utils';
import { WarehouseOption } from './WarehouseOption';

/**
 * The cards of the warehouses as ONE radio group: Tab enters it at a single stop (the chosen card; roving tabindex),
 * the arrows move between the cards (wrapping round), Home / End jump to the ends, Space chooses, Enter confirms.
 *
 * `commitOn` tells what a choice means. 'enter' (the choice screen): a click or Space only chooses, the arrows choose as they
 * move (as native radios do), and Enter confirms — it is «Продолжить». 'any' (the sheet of the switcher): a click, Space or
 * Enter on a card applies it at once; the arrows only move the focus (a card is not applied until it is activated).
 */
export function WarehouseRadioGroup({
  warehouses,
  value,
  onSelect,
  onCommit,
  commitOn,
  labelledBy,
  label,
  className,
}: {
  warehouses: readonly PublicWarehouse[];
  /** The checked warehouse. */
  value: string;
  onSelect?: (id: string) => void;
  onCommit?: (id: string) => void;
  commitOn: 'enter' | 'any';
  labelledBy?: string;
  label?: string;
  className?: string;
}) {
  const nodes = useRef(new Map<string, HTMLButtonElement>());
  const [moved, setMoved] = useState(value);
  // Where the single Tab stop is: with 'enter' it is the chosen card, with 'any' the card the arrows reached last.
  const stop = commitOn === 'enter' ? value : warehouses.some((w) => w.id === moved) ? moved : value;

  const go = (index: number) => {
    const target = warehouses[(index + warehouses.length) % warehouses.length];
    if (!target) return;
    setMoved(target.id);
    if (commitOn === 'enter') onSelect?.(target.id);
    nodes.current.get(target.id)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: string) => {
    const index = warehouses.findIndex((w) => w.id === id);
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        event.preventDefault();
        go(index + 1);
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        event.preventDefault();
        go(index - 1);
        break;
      case 'Home':
        event.preventDefault();
        go(0);
        break;
      case 'End':
        event.preventDefault();
        go(warehouses.length - 1);
        break;
      case 'Enter':
        // A button turns Enter into a click on its own; this one is a confirmation, so it is handled here once.
        event.preventDefault();
        onSelect?.(id);
        onCommit?.(id);
        break;
    }
  };

  return (
    <div role="radiogroup" aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : label} className={cn('space-y-2.5', className)}>
      {warehouses.map((warehouse) => (
        <WarehouseOption
          key={warehouse.id}
          ref={(node) => {
            if (node) nodes.current.set(warehouse.id, node);
            else nodes.current.delete(warehouse.id);
          }}
          warehouse={warehouse}
          selected={warehouse.id === value}
          tabIndex={warehouse.id === stop ? 0 : -1}
          onClick={() => {
            setMoved(warehouse.id);
            onSelect?.(warehouse.id);
            if (commitOn === 'any') onCommit?.(warehouse.id);
          }}
          onKeyDown={(event) => onKeyDown(event, warehouse.id)}
        />
      ))}
    </div>
  );
}
