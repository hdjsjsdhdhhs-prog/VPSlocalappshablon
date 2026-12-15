import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type FocusEvent, type MouseEvent, type PointerEvent, type SyntheticEvent } from 'react';
import { MemoryRouter } from 'react-router';
import { queryKeys } from '@/domain/query-keys';
import { BottomNav } from '@/features/storefront/components/BottomNav';
import { HomePage } from '@/features/storefront/pages/HomePage';
import { ShopContext } from '@/features/storefront/shop-context';
import { ThemeScope } from '@/features/theme/ThemeScope';
import { parsePreviewMessage, PREVIEW_READY_TYPE, type PreviewState } from './parse-preview-message';
import { PREVIEW_CATEGORIES, PREVIEW_PRODUCTS, PREVIEW_SHOP_ID, PREVIEW_SLUG, previewShop } from './preview-data';

const TITLE = 'Предпросмотр витрины';

/**
 * A query client that never reaches the network: both lists the storefront home reads are in its cache already, nothing goes
 * stale, nothing refetches. The default `queryFn` throws, so a request that would slip through shows up at once (and in tests).
 */
function createPreviewQueryClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: Infinity,
        gcTime: Infinity,
        retry: false,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        queryFn: () => {
          throw new Error('Предпросмотр не ходит в сеть');
        },
      },
    },
  });
  client.setQueryData(queryKeys.categories(PREVIEW_SHOP_ID), PREVIEW_CATEGORIES);
  client.setQueryData(queryKeys.products(PREVIEW_SHOP_ID, { categoryId: null, search: '' }), {
    pages: [{ items: PREVIEW_PRODUCTS, nextPage: null }],
    pageParams: [0],
  });
  return client;
}

/** Search stays a picture: the field takes no focus and no text (a query would ask the server for another list). */
const blockFocus = (e: FocusEvent<HTMLElement>) => {
  if (e.target instanceof HTMLInputElement) e.target.blur();
};
const blockInputPress = (e: MouseEvent<HTMLElement> | PointerEvent<HTMLElement>) => {
  if (e.target instanceof Element && e.target.closest('input')) e.preventDefault();
};
/** Links, buttons and forms do nothing (no navigation, no quick-add sheet); scrolling is untouched. */
const blockClick = (e: MouseEvent<HTMLElement>) => {
  if (e.target instanceof Element && e.target.closest('a, button, input, form, [role="button"]')) {
    e.preventDefault();
    e.stopPropagation();
  }
};
const blockSubmit = (e: SyntheticEvent<HTMLElement>) => {
  e.preventDefault();
  e.stopPropagation();
};

/**
 * The storefront home as the shop would show it, for the builder's live preview. It is the document of an `iframe` of the same
 * origin (so media queries see the frame's width and the theme variables stay in this document). It draws the real storefront
 * components on built-in data and whatever the parent window sent by `postMessage`; it makes no request of its own.
 */
export default function BuilderPreviewPage() {
  const [state, setState] = useState<PreviewState | null>(null);
  const [client] = useState(createPreviewQueryClient);
  const shop = useMemo(() => (state ? previewShop(state) : null), [state]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // Only the window that embeds this page, from the same origin; anything else is not ours.
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      const next = parsePreviewMessage(event.data);
      if (next) setState(next);
    };
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: PREVIEW_READY_TYPE }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    const previousTitle = document.title;
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex';
    document.head.append(robots);
    document.title = TITLE;
    return () => {
      robots.remove();
      document.title = previousTitle;
    };
  }, []);

  // The picture is not a page to use: nothing in it takes focus or is read out (the frame of the builder is `tabindex=-1`, and the
  // content inside would still be a second `main`, a second set of landmarks and focusable elements for assistive tech). `inert`
  // on the document body removes all of that, and leaves the document itself scrollable: the wheel and the finger over the frame
  // still scroll it (an `inert` on the `<iframe>` of the parent would take the scroll away).
  useEffect(() => {
    document.body.setAttribute('inert', '');
    return () => document.body.removeAttribute('inert');
  }, []);

  if (!shop) return null;
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/s/${PREVIEW_SLUG}/`]}>
        <ShopContext.Provider value={shop}>
          <ThemeScope theme={shop.theme}>
            <div
              className="pb-nav mx-auto min-h-dvh max-w-3xl"
              data-testid="builder-preview"
              onClickCapture={blockClick}
              onSubmitCapture={blockSubmit}
              onPointerDownCapture={blockInputPress}
              onMouseDownCapture={blockInputPress}
              onFocusCapture={blockFocus}
            >
              <HomePage />
              <BottomNav slug={PREVIEW_SLUG} cartCount={0} />
            </div>
          </ThemeScope>
        </ShopContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}
