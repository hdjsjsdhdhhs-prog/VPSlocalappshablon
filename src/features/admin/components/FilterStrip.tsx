import { useEffect, useRef, type ReactNode } from 'react';
import { useStripHasMore } from '../strip-overflow';

/**
 * One group of filter buttons with its caption («Тип», «Пометка», «Сортировка»). Below 1024 the caption is a line of its own
 * and the buttons are a strip that scrolls inside itself (the page does not scroll sideways); the pressed button is brought
 * into view when the strip first shows and after a change, and a fade at the right edge says the strip goes on — only when
 * it really does. From 1024 it is a wrapping row, as it always was. The group keeps its role, its name and `aria-pressed`
 * buttons: the caller renders the buttons and tells which value is pressed (`selected`).
 */
export function FilterStrip({
  labelId,
  label,
  testId,
  selected,
  children,
}: {
  labelId: string;
  label: string;
  testId: string;
  selected: string;
  children: ReactNode;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const more = useStripHasMore(strip);
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  }, [selected]);
  return (
    <div className="flex flex-col gap-1.5 lg:flex-row lg:flex-wrap lg:items-center lg:gap-2">
      <span id={labelId} className="text-sm text-muted-foreground">
        {label}
      </span>
      <div className="relative min-w-0 lg:contents">
        {/* The padding (taken back by the margin) leaves room for the focus ring, which an inner scroll would cut. */}
        <div
          ref={strip}
          role="group"
          aria-labelledby={labelId}
          className="scrollbar-none -m-1 flex gap-1.5 overflow-x-auto p-1 lg:m-0 lg:flex-wrap lg:overflow-visible lg:p-0"
          data-testid={testId}
        >
          {children}
        </div>
        {more && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-background to-transparent lg:hidden"
            data-testid="filter-strip-fade"
          />
        )}
      </div>
    </div>
  );
}
