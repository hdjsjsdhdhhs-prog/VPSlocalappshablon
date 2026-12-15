import { memo } from 'react';
import { Link } from 'react-router';
import { ProductImage } from '@/components/product-image';
import { productOldPriceMinor, productPriceMinor } from '@/domain/pricing';
import { cn } from '@/lib/utils';
import type { ProductDetail } from '../api';
import { Price } from './Price';
import { CARD_CLASSES, hasStock, LINK_OVERLAY, PHOTO_ZOOM } from './product-availability';
import { QuickAddButton, SoldOutBadge } from './product-card-parts';

/**
 * A product as a large card of the `large` catalog view: a 4:3 photo across the card, the name (up to two lines) and the price
 * under it, a full-width 44 px «В корзину» below. Two sibling interactive areas, never nested: the link (photo, name, price and,
 * through its stretched ::after, the rest of the card) opens the product page; the button above it only opens the quick picker.
 */
export const ProductCardLarge = memo(function ProductCardLarge({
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
    <div className={CARD_CLASSES} data-testid="product-card">
      <Link to={`/s/${slug}/product/${product.id}`} className={cn('flex flex-1 flex-col', LINK_OVERLAY)} data-testid="product-card-link">
        <div className="relative border-b border-(--glass-edge)" data-testid="product-card-photo">
          <ProductImage
            path={image?.storage_path}
            alt={image?.alt_text || product.name}
            sizes="(min-width: 640px) 50vw, 100vw"
            className={cn('aspect-4/3', PHOTO_ZOOM)}
          />
          {!inStock && <SoldOutBadge />}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 px-4 pt-4 pb-3">
          <h3 className="line-clamp-2 text-base leading-snug font-medium">{product.name}</h3>
          {/* One fixed price per product, a discount shows the old price struck. */}
          <p className="mt-auto text-lg font-semibold tracking-tight tabular-nums" data-testid="product-card-price">
            <Price priceMinor={productPriceMinor(product)} oldPriceMinor={productOldPriceMinor(product)} currency={currency} />
          </p>
        </div>
      </Link>
      {/* The wrapper lets taps on the padding fall through to the card link; only the button itself is interactive. */}
      <div className="pointer-events-none relative z-10 px-4 pb-4">
        <QuickAddButton product={product} inStock={inStock} onAddToCart={onAddToCart} layout="wide" />
      </div>
    </div>
  );
});
