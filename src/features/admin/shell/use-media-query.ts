import { useCallback, useSyncExternalStore } from 'react';

/** The sidebar replaces the bottom bar from this width (Tailwind `lg`). */
export const DESKTOP_QUERY = '(min-width: 1024px)';

const hasMatchMedia = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

/**
 * `matchMedia(query).matches`, kept up to date. Where `window.matchMedia` does not exist (jsdom in tests, very old
 * WebViews) the answer is `false`, which for the shell means «a phone» — the narrowest, safest layout.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!hasMatchMedia()) return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => (hasMatchMedia() ? window.matchMedia(query).matches : false),
    () => false,
  );
}

/** ≥ 1024 px: sidebar layout; below: bottom bar. */
export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_QUERY);
}
