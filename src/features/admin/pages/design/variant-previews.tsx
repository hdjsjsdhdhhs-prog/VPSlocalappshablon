import type { ReactNode } from 'react';
import type { CatalogStyle, CategoryStyle, HeaderStyle, TitleFont } from '@/domain/appearance';
import { cn } from '@/lib/utils';

/**
 * Mini pictures of the variant cards: plain `span`s in the colours of the ADMIN (`bg-muted`, `bg-foreground/…`, `border`), no
 * images and no SVG files. Decorative (`OptionCard` hides them from assistive tech): the card's name says what it is.
 * Each one is a ~56 px frame that shows the gist of the variant, not the storefront itself.
 */

/** The frame every picture sits in: full width of the card, 56 px high. */
function Frame({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('relative flex h-14 w-full overflow-hidden rounded-md border bg-muted', className)}>{children}</span>;
}

const bar = 'block h-1 rounded-full';

/** Classic: a cover strip, then the logo on the left and two lines. */
function ClassicHeader() {
  return (
    <Frame className="flex-col">
      <span className="block h-4 w-full shrink-0 bg-foreground/10" />
      <span className="flex flex-1 items-center gap-1.5 px-2">
        <span className="block size-4 shrink-0 rounded-full bg-foreground/40" />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={cn(bar, 'w-full max-w-9 bg-foreground/50')} />
          <span className={cn(bar, 'w-3/5 max-w-6 bg-foreground/25')} />
        </span>
      </span>
    </Frame>
  );
}

/** Centered: a cover strip, the logo in the middle and the lines centred under it. */
function CenteredHeader() {
  return (
    <Frame className="flex-col items-center">
      <span className="block h-4 w-full shrink-0 bg-foreground/10" />
      <span className="-mt-2 block size-4 shrink-0 rounded-full border border-muted bg-foreground/40" />
      <span className="mt-1 flex flex-col items-center gap-1">
        <span className={cn(bar, 'w-9 bg-foreground/50')} />
        <span className={cn(bar, 'w-6 bg-foreground/25')} />
      </span>
    </Frame>
  );
}

/** Banner: a cover with a dark band at the bottom carrying one light line. */
function BannerHeader() {
  return (
    <Frame className="flex-col justify-between">
      <span className="block h-5 w-full bg-foreground/10" />
      <span className="flex h-6 w-full flex-col justify-center gap-1 bg-background px-2">
        <span className={cn(bar, 'w-3/5 max-w-10 bg-foreground')} />
        <span className={cn(bar, 'w-2/5 max-w-6 bg-foreground/40')} />
      </span>
    </Frame>
  );
}

const HEADER_PICTURES: Record<HeaderStyle, () => ReactNode> = { classic: ClassicHeader, centered: CenteredHeader, banner: BannerHeader };

export function HeaderPreview({ id }: { id: HeaderStyle }) {
  const Picture = HEADER_PICTURES[id];
  return <Picture />;
}

/** Tiles with a photo: two big rounded squares side by side. */
function TilesCategories() {
  return (
    <Frame className="gap-1.5 p-2">
      {[0, 1].map((i) => (
        <span key={i} className="flex flex-1 flex-col justify-end rounded-md border bg-foreground/15 p-1">
          <span className={cn(bar, 'w-3/4 bg-foreground/50')} />
        </span>
      ))}
    </Frame>
  );
}

/** Chips: pills of different widths, no pictures. */
function ChipsCategories() {
  return (
    <Frame className="flex-wrap content-center items-center gap-1.5 px-2">
      <span className="block h-3 w-9 rounded-full bg-foreground/45" />
      <span className="block h-3 w-6 rounded-full bg-foreground/20" />
      <span className="block h-3 w-7 rounded-full bg-foreground/20" />
    </Frame>
  );
}

/** Icons with a photo: three circles, each with a caption line. */
function IconsCategories() {
  return (
    <Frame className="items-center justify-center gap-1.5 px-1.5">
      {/* The three columns share the frame, so the circles shrink on a narrow card instead of being cut off by it. */}
      {[0, 1, 2].map((i) => (
        <span key={i} className="flex min-w-0 max-w-8 flex-1 flex-col items-center gap-1">
          <span className="block aspect-square w-full max-w-6 rounded-full border bg-foreground/20" />
          <span className={cn(bar, 'w-3/4 bg-foreground/40')} />
        </span>
      ))}
    </Frame>
  );
}

const CATEGORY_PICTURES: Record<CategoryStyle, () => ReactNode> = { tiles: TilesCategories, chips: ChipsCategories, icons: IconsCategories };

export function CategoriesPreview({ id }: { id: CategoryStyle }) {
  const Picture = CATEGORY_PICTURES[id];
  return <Picture />;
}

/** Grid: 2×2 cards, each with a picture and a line. */
function GridCatalog() {
  return (
    <Frame className="flex-wrap content-center gap-1.5 p-2">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="flex h-4 w-[calc(50%-0.1875rem)] gap-1 rounded-sm border bg-foreground/15 p-0.5">
          <span className="block h-full w-2 shrink-0 rounded-[2px] bg-foreground/30" />
          <span className={cn(bar, 'mt-0.5 w-full bg-foreground/40')} />
        </span>
      ))}
    </Frame>
  );
}

/** List: rows, each with a square on the left and two lines. */
function ListCatalog() {
  return (
    <Frame className="flex-col justify-center gap-1 px-2">
      {[0, 1, 2].map((i) => (
        <span key={i} className="flex items-center gap-1.5">
          <span className="block size-4 shrink-0 rounded-sm bg-foreground/30" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className={cn(bar, 'w-full max-w-10 bg-foreground/50')} />
            <span className={cn(bar, 'w-3/5 max-w-6 bg-foreground/25')} />
          </span>
        </span>
      ))}
    </Frame>
  );
}

/** Large cards: one big picture block and a line under it. */
function LargeCatalog() {
  return (
    <Frame className="flex-col gap-1 p-2">
      <span className="block h-8 w-full rounded-md bg-foreground/25" />
      <span className="flex items-center justify-between gap-2">
        <span className={cn(bar, 'w-3/5 bg-foreground/50')} />
        <span className={cn(bar, 'w-1/5 bg-foreground/30')} />
      </span>
    </Frame>
  );
}

const CATALOG_PICTURES: Record<CatalogStyle, () => ReactNode> = { grid: GridCatalog, list: ListCatalog, large: LargeCatalog };

export function CatalogPreview({ id }: { id: CatalogStyle }) {
  const Picture = CATALOG_PICTURES[id];
  return <Picture />;
}

/**
 * The sample of a title font: «Аа Кофе» in that face. Benzin is the class `font-brand` (as in `ShopHeader`), the other four are the
 * `data-title-font` rules of `index.css` (their own family and weight; the size rule there is beaten with `text-[15px]!`: the sample
 * keeps one size on every screen, the storefront's viewport-bound size would not fit a card). 15 px is the largest size at which the
 * widest faces (Benzin, Unbounded) still fit the ~88 px frame of the narrowest card (five columns at 1280).
 */
export function TitleFontPreview({ id }: { id: TitleFont }) {
  return (
    <Frame className="items-center justify-center">
      <span data-title-font={id} className={cn('block text-[15px]! leading-none whitespace-nowrap', id === 'benzin' && 'font-brand font-semibold')}>
        Аа Кофе
      </span>
    </Frame>
  );
}
