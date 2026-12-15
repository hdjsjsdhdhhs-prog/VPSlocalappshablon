import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { isRecord } from '@/domain/appearance';
import type { ShopTheme } from '@/domain/theme';
import type { AdminShop } from '../api';
import type { DesignAppearance } from '../design-form';
import { buildPreviewMessage, PREVIEW_READY_TYPE } from './parse-preview-message';

/** The window the storefront sees inside the frame (CSS px): its media queries are worked out from this width. */
const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 780;
/** Narrowest window the storefront is drawn in (a 320 px phone). */
const MIN_WIDTH = 320;
/** The frame's own border (CSS px); the window sits inside it. */
const BEZEL = 4;
/** How long the frame may stay silent before the screen says it did not load. */
const LOAD_TIMEOUT_MS = 5000;
/** Room above the frame on a desktop (save bar, gap, the caption) — the frame is shrunk to fit under it. */
const DESKTOP_TOP_ROOM = 168;
const MIN_SCALE = 0.5;

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return;
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}

function useWindowHeight(): number {
  const [height, setHeight] = useState(() => window.innerHeight);
  useEffect(() => {
    const update = () => setHeight(window.innerHeight);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return height;
}

/** The width of the box, as it changes (a hidden box reports 0 and is ignored: the last width stays). */
function useBoxWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = (w: number) => {
      if (w > 0) setWidth(Math.floor(w));
    };
    read(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => read(entries[0]?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

interface LivePreviewProps {
  /** The unsaved theme and variants of the form. */
  theme: ShopTheme;
  appearance: DesignAppearance;
  /** The saved shop: its name, description, pictures and channel link are drawn as they are stored. */
  shop: Pick<AdminShop, 'name' | 'description' | 'logo_path' | 'cover_path' | 'info' | 'settings'>;
  /** Placement classes of the caller (a column on a desktop, a tab on a phone). */
  className?: string;
}

/**
 * The live preview of «Оформление»: the real storefront home in an `iframe` of the same origin (`/builder-preview`), in a phone
 * frame. The page sends the unsaved theme and variants after every change; the frame answers `ready` once it listens.
 * The window is 390 × 780 (that is what the storefront's media queries see); a narrower column shrinks the whole frame with
 * `transform: scale`, a phone narrower than 398 px gives the window its width (not below 320) instead.
 */
export function LivePreview({ theme, appearance, shop, className }: LivePreviewProps) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [boxRef, available] = useBoxWidth();
  const desktop = useMediaQuery('(min-width: 1024px)');
  const windowHeight = useWindowHeight();
  // `readyAt` counts the `ready` messages of the current frame; 0 = the frame is silent.
  const [readyAt, setReadyAt] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const message = useMemo(
    () =>
      buildPreviewMessage(theme, appearance, {
        name: shop.name,
        description: shop.description,
        logoPath: shop.logo_path,
        coverPath: shop.cover_path,
        info: shop.info,
        settings: shop.settings,
      }),
    [theme, appearance, shop.name, shop.description, shop.logo_path, shop.cover_path, shop.info, shop.settings],
  );

  // The frame says it listens: only our own frame, from our own origin.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = frameRef.current?.contentWindow;
      if (!frame || event.source !== frame || event.origin !== window.location.origin) return;
      if (isRecord(event.data) && event.data.type === PREVIEW_READY_TYPE) setReadyAt((n) => n + 1);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // One message per commit: when the frame is ready (the answer to `ready`) and after every change of the form.
  useEffect(() => {
    if (readyAt === 0) return;
    frameRef.current?.contentWindow?.postMessage(message, window.location.origin);
  }, [readyAt, message]);

  useEffect(() => {
    if (readyAt > 0) return;
    const timer = window.setTimeout(() => setTimedOut(true), LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [readyAt, attempt]);

  const retry = () => {
    setTimedOut(false);
    setReadyAt(0);
    setAttempt((n) => n + 1);
  };

  // Size: a desktop keeps the 390 window and shrinks the frame; a phone gives the window the room it has (320…390).
  const windowWidth = desktop ? PHONE_WIDTH : Math.min(PHONE_WIDTH, Math.max(MIN_WIDTH, available - 2 * BEZEL));
  const outerWidth = windowWidth + 2 * BEZEL;
  const outerHeight = PHONE_HEIGHT + 2 * BEZEL;
  let scale = available > 0 ? Math.min(1, available / outerWidth) : 1;
  // A desktop screen is lower than the frame: shrink it to fit under the save bar, so it is seen whole.
  if (desktop) scale = Math.max(MIN_SCALE, Math.min(scale, (windowHeight - DESKTOP_TOP_ROOM) / outerHeight));

  const loading = readyAt === 0 && !timedOut;
  const failed = readyAt === 0 && timedOut;

  return (
    <aside aria-label="Предпросмотр витрины" className={className}>
      <p className="hidden text-sm font-medium lg:block">Предпросмотр</p>
      <div ref={boxRef} className="w-full" data-testid="live-preview-box">
        {/* The wrapper has the REAL (scaled) size: a transform alone would leave the column as wide as the unscaled frame. */}
        <div className="mx-auto" style={{ width: outerWidth * scale, height: outerHeight * scale }}>
          <div
            data-testid="live-preview-frame"
            data-scale={scale.toFixed(3)}
            className="relative overflow-hidden rounded-4xl border-4 border-foreground/25 bg-card"
            style={{ width: outerWidth, height: outerHeight, transform: scale < 1 ? `scale(${scale})` : undefined, transformOrigin: 'top left' }}
          >
            <iframe
              key={attempt}
              ref={frameRef}
              src="/builder-preview"
              title="Предпросмотр витрины"
              loading="eager"
              tabIndex={-1}
              className="block rounded-3xl border-0 bg-background"
              style={{ width: windowWidth, height: PHONE_HEIGHT }}
            />
            {loading && (
              <div role="status" className="absolute inset-0 z-10 flex flex-col gap-3 bg-card p-4">
                <Skeleton className="h-32 w-full" />
                <Skeleton className="h-6 w-2/3" />
                <div className="grid grid-cols-2 gap-3">
                  <Skeleton className="h-36" />
                  <Skeleton className="h-36" />
                </div>
                <p className="text-center text-sm text-muted-foreground">Загрузка предпросмотра…</p>
              </div>
            )}
            {failed && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-card p-6 text-center">
                <p className="text-sm">Предпросмотр не загрузился</p>
                <Button type="button" variant="outline" className="min-h-11 min-w-11" onClick={retry}>
                  Повторить
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
