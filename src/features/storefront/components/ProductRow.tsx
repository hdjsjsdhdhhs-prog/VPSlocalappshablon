import { memo } from 'react';
import { Link } from 'react-router';
import { ProductImage } from '@/components/product-image';
import { productOldPriceMinor, productPriceMinor } from '@/domain/pricing';
import { cn } from '@/lib/utils';
import type { ProductDetail } from '../api';
import { Price } from './Price';
import { CARD_CLASSES, hasStock, LINK_OVERLAY, PHOTO_ZOOM } from './product-availability';
import { QuickAddButton } from './product-card-parts';

/**
 * A product as a row of the `list` catalog view: an 88 px thumbnail, the name (up to two lines) and, on the bottom line, the price
 * with the cart button at the right. One link per card (stretched over it), the button is a sibling above it, never inside.
 * The button is absolutely placed in the corner of the card so that it stays outside the link; the price line leaves room for it.
 */
export const ProductRow = memo(function ProductRow({
  product,
  slug,
  currency,
  onAddToCart,
}: {
  product: ProductDetail;
  slug: string;
  currency: string;
  /** Opens the quick flavor picker. Never adds anything by itself. */
  onAddToCart: (product: ProductDetail) => void;
}) {
  const inStock = hasStock(product);
  const image = product.images[0];
  return (
    <div className={cn(CARD_CLASSES, 'min-h-28 flex-row p-3')} data-testid="product-card">
      <Link to={`/s/${slug}/product/${product.id}`} className={cn('flex min-w-0 flex-1 gap-3', LINK_OVERLAY)} data-testid="product-card-link">
        {/* self-start: the thumbnail keeps its 88×88 when the text column is taller than that. */}
        <div className="shrink-0 self-start" data-testid="product-card-thumb">
          <ProductImage
            path={image?.storage_path}
            alt={image?.alt_text || product.name}
            sizes="88px"
            className={cn('size-22 rounded-lg', PHOTO_ZOOM)}
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h3 className="line-clamp-2 text-sm leading-snug font-medium">{product.name}</h3>
          {!inStock && (
            <p className="text-xs text-muted-foreground" data-testid="product-card-soldout">
              Нет в наличии
            </p>
          )}
          {/* One fixed price per product, a discount shows the old price struck; the right padding keeps it clear of the button. */}
          <p
            className="mt-auto flex min-h-11 items-center pr-14 text-[0.9375rem] font-semibold tracking-tight tabular-nums sm:pr-36"
            data-testid="product-card-price"
          >
            <Price priceMinor={productPriceMinor(product)} oldPriceMinor={productOldPriceMinor(product)} currency={currency} />
          </p>
        </div>
      </Link>
      <QuickAddButton product={product} inStock={inStock} onAddToCart={onAddToCart} layout="icon" className="absolute right-3 bottom-3 z-10" />
    </div>
  );
});
