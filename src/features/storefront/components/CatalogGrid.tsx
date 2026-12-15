import type { CatalogStyle } from '@/domain/appearance';
import { ProductGridSkeleton } from '@/components/state-views';
import { Skeleton } from '@/components/ui/skeleton';
import type { ProductDetail } from '../api';
import { ProductCard } from './ProductCard';
import { ProductCardLarge } from './ProductCardLarge';
import { ProductRow } from './ProductRow';

/**
 * The product list of the shop home page in the view the shop chose (settings.appearance.catalog): `grid` (the default — the
 * original container and `ProductCard`, untouched), `list` (a row with a thumbnail) or `large` (big cards). The container keeps
 * `data-testid="product-grid"`; `list` and `large` also say their name in `data-catalog`.
 */
export function CatalogGrid({
  style,
  items,
  slug,
  currency,
  onAddToCart,
}: {
  style: CatalogStyle;
  items: ProductDetail[];
  slug: string;
  currency: string;
  onAddToCart: (product: ProductDetail) => void;
}) {
  switch (style) {
    case 'list':
      return (
        <div className="flex flex-col gap-3 px-4" data-testid="product-grid" data-catalog="list">
          {items.map((p) => (
            <ProductRow key={p.id} product={p} slug={slug} currency={currency} onAddToCart={onAddToCart} />
          ))}
        </div>
      );
    case 'large':
      return (
        <div className="grid grid-cols-1 gap-4 px-4 sm:grid-cols-2" data-testid="product-grid" data-catalog="large">
          {items.map((p) => (
            <ProductCardLarge key={p.id} product={p} slug={slug} currency={currency} onAddToCart={onAddToCart} />
          ))}
        </div>
      );
    default:
      return (
        <div className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-3 lg:grid-cols-4" data-testid="product-grid">
          {items.map((p) => (
            <ProductCard key={p.id} product={p} slug={slug} currency={currency} onAddToCart={onAddToCart} />
          ))}
        </div>
      );
  }
}

/** What stands in for the list while it loads: the shape of the chosen view, so the page does not jump when the products arrive. */
export function CatalogSkeleton({ style }: { style: CatalogStyle }) {
  switch (style) {
    case 'list':
      return (
        <div className="flex flex-col gap-3 px-4" aria-busy="true" aria-label="Загрузка">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="glass-card flex min-h-28 gap-3 rounded-(--sf-radius-card) p-3">
              <Skeleton className="size-22 shrink-0 rounded-lg" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <div className="mt-auto flex items-center justify-between gap-3">
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="size-11 shrink-0" />
                </div>
              </div>
            </div>
          ))}
        </div>
      );
    case 'large':
      return (
        <div className="grid grid-cols-1 gap-4 px-4 sm:grid-cols-2" aria-busy="true" aria-label="Загрузка">
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className="glass-card overflow-hidden rounded-(--sf-radius-card)">
              <Skeleton className="aspect-4/3 w-full rounded-none" />
              <div className="space-y-2 p-4">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-5 w-1/3" />
                <Skeleton className="h-11 w-full" />
              </div>
            </div>
          ))}
        </div>
      );
    default:
      return <ProductGridSkeleton count={4} />;
  }
}
