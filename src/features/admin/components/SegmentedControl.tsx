import type { ReactNode } from 'react';
import { ToggleGroup } from 'radix-ui';
import { cn } from '@/lib/utils';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  /** Phosphor icon (decorative: the label names the segment). */
  icon?: ReactNode;
  /** A mini picture of what the segment gives (decorative). */
  preview?: ReactNode;
  testId?: string;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentOption<T>[];
  'aria-label': string;
  className?: string;
}

/**
 * Two or three exclusive choices as one control (design spec §6.1): Radix `ToggleGroup` (`type="single"`) — arrows, Home/End and
 * a single Tab stop come from it. A click on the chosen segment does not clear the choice. A label may wrap onto two lines.
 */
export function SegmentedControl<T extends string>({ value, onValueChange, options, 'aria-label': ariaLabel, className }: SegmentedControlProps<T>) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      // Radix reports '' when the chosen item is clicked again: a segmented control always has a choice.
      onValueChange={(next) => {
        if (next) onValueChange(next as T);
      }}
      aria-label={ariaLabel}
      // Radix gives the group `tabIndex=0` and moves the focus on to a segment when the group gets it from Tab. After a click on the segment
      // that is already chosen it stops doing that (its «a click gave the focus» flag stays set), and the ringless group kept the focus:
      // one more, invisible, Tab stop. If the group still has the focus once Radix is done, pass it on to the chosen segment.
      onFocus={(event) => {
        const group = event.currentTarget;
        if (event.target !== group) return;
        queueMicrotask(() => {
          if (document.activeElement !== group) return;
          (group.querySelector<HTMLElement>('[role="radio"][data-state="on"]:not(:disabled)') ?? group.querySelector<HTMLElement>('[role="radio"]:not(:disabled)'))?.focus();
        });
      }}
      className={cn('flex w-full gap-1 rounded-lg border bg-muted p-1', className)}
    >
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          data-testid={o.testId}
          className={cn(
            'flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent px-2 py-1 text-center text-sm leading-tight font-medium text-muted-foreground transition-colors lg:min-h-10',
            'hover:bg-accent/60 active:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden',
            'disabled:cursor-not-allowed disabled:opacity-50',
            'data-[state=on]:border-border data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:hover:bg-card',
          )}
        >
          {o.icon && <span aria-hidden className="flex shrink-0 items-center [&_svg]:size-5">{o.icon}</span>}
          {o.preview && <span aria-hidden className="flex shrink-0 items-center">{o.preview}</span>}
          <span className="min-w-0 break-words">{o.label}</span>
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
