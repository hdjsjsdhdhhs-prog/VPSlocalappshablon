import { CheckCircleIcon } from '@phosphor-icons/react';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface OptionCardOption {
  value: string;
  label: string;
  /** Under the name: «по умолчанию», «Своя». */
  note?: string;
  /** The mini picture (decorative; the name says it). */
  preview: ReactNode;
}

interface OptionCardGroupProps {
  /** The chosen value; `null` = nothing is chosen (a «Своя» theme). */
  value: string | null;
  onValueChange: (value: string) => void;
  options: readonly OptionCardOption[];
  'aria-label': string;
  /** Layout of the cards (grid columns); the cards themselves are rows on a phone and tiles from 768 (unless `layout="tile"`). */
  className?: string;
  /** `auto` (default): a row on a phone, a tile from 768. `tile`: a tile (picture over name) at every width. */
  layout?: OptionCardLayout;
}

export type OptionCardLayout = 'auto' | 'tile';

/**
 * A choice of one of several pictures (design spec §6.2): `role="radiogroup"` of `role="radio"` cards with one Tab stop (roving
 * tabindex). Arrows only move focus; Space / Enter choose — like the segments, and an arrow press never rewrites a «Своя» theme.
 * The chosen card has a 2 px `primary` border AND a tick, so the choice is not told by colour alone.
 */
export function OptionCardGroup({ value, onValueChange, options, 'aria-label': ariaLabel, className, layout = 'auto' }: OptionCardGroupProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const [active, setActive] = useState<string | null>(null);
  const checkedIndex = options.findIndex((o) => o.value === value);
  // One Tab stop: the card that last had focus, else the chosen one, else the first.
  const stopValue = (options.some((o) => o.value === active) ? active : null) ?? options[checkedIndex]?.value ?? options[0]?.value;

  const move = (from: number, delta: number | 'first' | 'last') => {
    const n = options.length;
    const to = delta === 'first' ? 0 : delta === 'last' ? n - 1 : (from + delta + n) % n;
    refs.current[to]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const key = e.key;
    if (key === 'ArrowRight' || key === 'ArrowDown') move(index, 1);
    else if (key === 'ArrowLeft' || key === 'ArrowUp') move(index, -1);
    else if (key === 'Home') move(index, 'first');
    else if (key === 'End') move(index, 'last');
    else return;
    e.preventDefault();
  };

  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('grid gap-2', className)}>
      {options.map((o, i) => (
        <OptionCard
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          option={o}
          checked={o.value === value}
          layout={layout}
          tabStop={o.value === stopValue}
          onSelect={() => onValueChange(o.value)}
          onFocus={() => setActive(o.value)}
          onKeyDown={(e) => onKeyDown(e, i)}
        />
      ))}
    </div>
  );
}

interface OptionCardProps {
  option: OptionCardOption;
  checked: boolean;
  layout?: OptionCardLayout;
  tabStop: boolean;
  onSelect: () => void;
  onFocus: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
  ref: React.Ref<HTMLButtonElement>;
}

/** One card of the group: a row (picture, name, tick) on a phone, a tile (picture over name) from 768; `layout="tile"` — a tile always. */
export function OptionCard({ option, checked, layout = 'auto', tabStop, onSelect, onFocus, onKeyDown, ref }: OptionCardProps) {
  const tile = layout === 'tile';
  return (
    <button
      ref={ref}
      type="button"
      role="radio"
      aria-checked={checked}
      tabIndex={tabStop ? 0 : -1}
      onClick={onSelect}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      className={cn(
        'relative flex min-w-0 cursor-pointer rounded-lg border bg-card text-left text-card-foreground transition-colors',
        tile
          ? 'min-h-11 flex-col items-stretch gap-2 p-1.5 sm:p-2.5'
          : 'min-h-14 items-center gap-3 p-2 pr-10 md:min-h-11 md:flex-col md:items-stretch md:gap-2 md:p-2.5 md:pr-2.5',
        'hover:border-foreground/40 active:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-hidden',
        checked && 'border-primary ring-1 ring-primary hover:border-primary',
      )}
    >
      <span aria-hidden className={tile ? 'block' : 'flex shrink-0 md:block'}>{option.preview}</span>
      <span className="block min-w-0">
        <span className={cn('block text-sm leading-tight font-medium break-words', tile && 'text-[13px] sm:text-sm')}>{option.label}</span>
        {option.note && <span className="block text-[13px] leading-tight text-muted-foreground">{option.note}</span>}
      </span>
      {checked && (
        <CheckCircleIcon
          aria-hidden
          weight="fill"
          className={cn(
            'absolute size-5 rounded-full bg-card text-primary',
            tile ? 'top-3 right-3 sm:top-3.5 sm:right-3.5' : 'top-1/2 right-3 -translate-y-1/2 md:top-2 md:right-2 md:translate-y-0',
          )}
        />
      )}
    </button>
  );
}
