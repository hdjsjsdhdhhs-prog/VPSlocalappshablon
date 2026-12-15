import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { revealPressed } from './reveal-pressed';

/**
 * Shared strip of the `chips` and `icons` category views: one named list that scrolls sideways inside itself (the page never does),
 * scroll bar hidden, snaps loosely to the items, `px-4` so the first and the last item line up with the rest of the page.
 * The vertical padding (cancelled by the negative margins, so the rhythm of the page is the same) keeps the focus ring and the
 * shadows of the items from being cut by the strip's own overflow clipping.
 */
export function CategoryRail({ selected, className, children }: { selected: string | null; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  // On mount (a deep link with ?category=) and whenever the selection changes: bring the pressed item into view, instantly.
  useEffect(() => {
    if (ref.current) revealPressed(ref.current);
  }, [selected]);
  return (
    <ul
      ref={ref}
      aria-label="Категории"
      className={cn(
        'scrollbar-none -mt-2 -mb-4 flex snap-x snap-proximity scroll-px-4 overflow-x-auto overscroll-x-contain px-4 pt-2 pb-4',
        className,
      )}
    >
      {children}
    </ul>
  );
}
