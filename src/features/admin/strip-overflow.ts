import { useEffect, useState, type RefObject } from 'react';

/** The metrics of a strip that scrolls inside itself (the part of `HTMLElement` that matters here). */
export interface StripMetrics {
  scrollWidth: number;
  clientWidth: number;
  scrollLeft: number;
}

/**
 * True when the strip is really longer than its window and there is still something to the right of what is shown.
 * A strip that fits (or is scrolled to its end) has nothing to hint at: its last button must not fade. One pixel of slack
 * absorbs the sub-pixel rounding of the browser.
 */
export function hasMoreToTheRight({ scrollWidth, clientWidth, scrollLeft }: StripMetrics): boolean {
  return scrollWidth - clientWidth - scrollLeft > 1;
}

/** Follows the strip: re-measured on mount, on scroll and when the strip is resized (where the browser can say so). */
export function useStripHasMore(ref: RefObject<HTMLElement | null>): boolean {
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setMore(hasMoreToTheRight(el));
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [ref]);
  return more;
}
