import { isAvailable } from '@/domain/stock';
import type { ProductDetail } from '../api';

/** A product can be bought when at least one of its variants is available (the same rule as the grid card). */
export function hasStock(product: ProductDetail): boolean {
  return product.variants.some((v) => isAvailable(v.stock_status));
}

/** Name of the quick-add button for assistive tech; the visible text, if any, is only a part of it. */
export function quickAddLabel(product: ProductDetail, inStock: boolean): string {
  return inStock ? `В корзину — ${product.name}` : `Нет в наличии — ${product.name}`;
}

/** The glass card of the `list` and `large` catalog views; the same surface, radius and focus ring as the grid card. */
export const CARD_CLASSES =
  'glass-card glass-transition glass-lift group flex flex-col overflow-hidden rounded-(--sf-radius-card) text-card-foreground has-[a:focus-visible]:border-primary has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring';

/** The one link of a card; its ::after stretches over the card, the quick-add button stands above it (z-10), never inside. */
export const LINK_OVERLAY = "after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] focus-visible:outline-none";

/** Zoom of the photo on hover, only for pointers that hover and users who accept motion. */
export const PHOTO_ZOOM = '[&_img]:transition-transform [&_img]:duration-500 [&_img]:ease-(--ease-glass) motion-safe:group-hover:[&_img]:scale-[1.03]';
