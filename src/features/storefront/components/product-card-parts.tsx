import { ShoppingCartIcon } from '@phosphor-icons/react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ProductDetail } from '../api';
import { quickAddLabel } from './product-availability';

/**
 * «В корзину» of the `list` and `large` catalog views. The same behaviour and look as the button of the grid card: it only opens
 * the quick flavor picker (never adds by itself), it is disabled when nothing is available, and it is a sibling of the card link,
 * not a child. `icon` is a 44 px square with the cart icon (the words appear from 640 px), `wide` fills its row with icon and words.
 */
export function QuickAddButton({
  product,
  inStock,
  onAddToCart,
  layout,
  className,
}: {
  product: ProductDetail;
  inStock: boolean;
  onAddToCart: (product: ProductDetail) => void;
  layout: 'icon' | 'wide';
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="secondary"
      size={layout === 'icon' ? 'icon' : 'sm'}
      disabled={!inStock}
      aria-haspopup="dialog"
      aria-label={quickAddLabel(product, inStock)}
      onClick={() => onAddToCart(product)}
      data-testid="quick-add"
      className={cn(
        'glass-transition glass-press pointer-events-auto relative border',
        // Soft accent glass derived from the shop tokens (no tenant colours here), as on the grid card.
        'border-(--glass-accent-edge) bg-(--glass-accent-fill-solid) bg-linear-to-b from-(--glass-pill-fill-top) to-transparent text-primary shadow-[inset_0_1px_0_var(--glass-highlight)] hover:border-primary hover:bg-(--glass-accent-fill-solid)',
        // Disabled keeps catching the tap, so it never falls through to the product link.
        'disabled:pointer-events-auto disabled:cursor-not-allowed disabled:border-(--glass-edge) disabled:bg-(--glass-pill-fill) disabled:text-muted-foreground',
        layout === 'icon' ? 'size-11 shrink-0 sm:w-auto sm:px-3.5' : 'h-11 w-full',
        className,
      )}
    >
      {layout === 'icon' ? (
        <>
          <ShoppingCartIcon aria-hidden />
          {inStock && <span className="hidden sm:inline">В корзину</span>}
        </>
      ) : (
        <>
          {inStock && <ShoppingCartIcon aria-hidden />}
          <span className="truncate">{inStock ? 'В корзину' : 'Нет в наличии'}</span>
        </>
      )}
    </Button>
  );
}

/** «Нет в наличии» over the photo of a card (the grid and `large` views); the `list` view says it in text under the name. */
export function SoldOutBadge() {
  return (
    <span className="absolute top-2 left-2 rounded-(--sf-radius-pill) border border-(--glass-edge) bg-background/85 px-2.5 py-0.5 text-xs font-medium">
      Нет в наличии
    </span>
  );
}
