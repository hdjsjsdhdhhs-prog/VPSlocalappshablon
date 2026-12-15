import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { ProductDetail } from '../api';
import { ProductCardLarge } from './ProductCardLarge';
import { ProductRow } from './ProductRow';
import { hasStock, quickAddLabel } from './product-availability';

const variant = (id: string, status: 'in_stock' | 'low_stock' | 'out_of_stock') => ({ id, flavor: id, color: null, stock_status: status, is_active: true, sort_order: 0 });

const product = (over: Partial<ProductDetail> = {}): ProductDetail => ({
  id: 'p1',
  name: 'Чай зелёный листовой',
  description: '',
  basePriceMinor: 59000,
  discountPriceMinor: null,
  categoryId: 'c1',
  categoryName: 'Чай',
  categorySlug: 'tea',
  images: [{ id: 'i1', storage_path: 'demo/tea.jpg', is_primary: true, sort_order: 0, alt_text: 'Пачка чая' }],
  variants: [variant('a', 'in_stock'), variant('b', 'low_stock')],
  ...over,
});

const SOLD_OUT = product({ id: 'p2', name: 'Кофе молотый', variants: [variant('a', 'out_of_stock')] });
const DISCOUNTED = product({ id: 'p3', name: 'Мёд липовый', basePriceMinor: 59000, discountPriceMinor: 49000 });
const NO_PHOTO = product({ id: 'p4', name: 'Чашка без фото', images: [] });

function LocationProbe() {
  return <output data-testid="location">{useLocation().pathname}</output>;
}

function renderCard(card: ReactElement) {
  return render(
    <MemoryRouter initialEntries={['/s/demo/']}>
      <Routes>
        <Route path="/s/:slug" element={<>{card}<LocationProbe /></>} />
        <Route path="/s/:slug/product/:productId" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

const views = [
  ['list (ProductRow)', ProductRow],
  ['large (ProductCardLarge)', ProductCardLarge],
] as const;

describe.each(views)('%s — what both new catalog views share', (_name, Card) => {
  const mount = (p: ProductDetail, onAddToCart = vi.fn()) => {
    renderCard(<Card product={p} slug="demo" currency="RUB" onAddToCart={onAddToCart} />);
    return onAddToCart;
  };

  it('is one card with the name as an h3 inside its only link to the product page', () => {
    mount(product());
    const card = screen.getByTestId('product-card');
    const links = within(card).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toBe(within(card).getByTestId('product-card-link'));
    expect(links[0]).toHaveAttribute('href', '/s/demo/product/p1');
    expect(within(links[0]!).getByRole('heading', { level: 3, name: 'Чай зелёный листовой' })).toBeInTheDocument();
    expect(within(links[0]!).getByTestId('product-card-price')).toBeInTheDocument();
  });

  it('shows one fixed price per product, never «от»', () => {
    mount(product());
    expect(screen.getByTestId('product-card-price')).toHaveTextContent(/590/);
    expect(screen.getByTestId('product-card-price')).not.toHaveTextContent(/от/);
    expect(screen.queryByTestId('price-discounted')).not.toBeInTheDocument();
  });

  it('a discount shows the price charged first and the list price struck through', () => {
    mount(DISCOUNTED);
    const price = screen.getByTestId('product-card-price');
    expect(within(price).getByTestId('price-current')).toHaveTextContent(/490/);
    const old = within(price).getByTestId('price-old');
    expect(old.tagName).toBe('S');
    expect(old).toHaveTextContent(/590/);
  });

  it('the cart button is named after the product, opens the quick picker with the product and never follows the link', async () => {
    const onAddToCart = mount(product());
    const button = screen.getByTestId('quick-add');
    expect(button).toHaveAccessibleName('В корзину — Чай зелёный листовой');
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(onAddToCart).toHaveBeenCalledTimes(1);
    expect(onAddToCart).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/s\/demo\/$/);
  });

  it('the link and the button are siblings, never nested in each other', () => {
    mount(product());
    const link = screen.getByTestId('product-card-link');
    const button = screen.getByTestId('quick-add');
    expect(link).not.toContainElement(button);
    expect(button.closest('a')).toBeNull();
    expect(button.querySelector('a')).toBeNull();
    // The button follows the link in the document, so Tab goes link → button.
    expect(link.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Both are inside the one card.
    expect(screen.getByTestId('product-card')).toContainElement(button);
  });

  it('a product with nothing in stock has a disabled button named «Нет в наличии — …» and still opens the page through the link', async () => {
    const onAddToCart = mount(SOLD_OUT);
    const button = screen.getByTestId('quick-add');
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleName('Нет в наличии — Кофе молотый');
    await userEvent.click(button);
    expect(onAddToCart).not.toHaveBeenCalled();
    // The words are text, not only colour: on the card (the list says it under the name, the large card on the photo and the button).
    expect(screen.getAllByText('Нет в наличии').length).toBeGreaterThan(0);
    expect(screen.getByTestId('product-card-link')).toHaveAttribute('href', '/s/demo/product/p2');
  });

  it('an available product has no «Нет в наличии» text anywhere', () => {
    mount(product());
    expect(screen.queryByText('Нет в наличии')).not.toBeInTheDocument();
  });

  it('a product without a photo still renders: a placeholder named after it, same card', () => {
    mount(NO_PHOTO);
    expect(screen.getByTestId('product-card')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Чашка без фото: нет фото' })).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  it('the photo carries the alt text of the image, or the product name when there is none', () => {
    mount(product());
    expect(screen.getByRole('img', { name: 'Пачка чая' })).toBeInTheDocument();
  });

  it('uses the radius tokens: the card the card radius, nothing hard-coded', () => {
    mount(product());
    expect(screen.getByTestId('product-card').className).toContain('rounded-(--sf-radius-card)');
    expect(document.body.innerHTML).not.toMatch(/rounded-(?:xl|2xl|3xl|full)\b/);
  });
});

describe('ProductRow (list)', () => {
  const mount = (p: ProductDetail) => renderCard(<ProductRow product={p} slug="demo" currency="RUB" onAddToCart={() => {}} />);

  it('is a row with an 88 px thumbnail and a card at least 112 px tall by its classes', () => {
    mount(product());
    const thumb = screen.getByTestId('product-card-thumb');
    expect(thumb.firstElementChild).toHaveClass('size-22', 'rounded-lg');
    // The wrapper does not stretch to a taller text column: the thumbnail stays 88 px high.
    expect(thumb).toHaveClass('self-start', 'shrink-0');
    expect(screen.getByTestId('product-card')).toHaveClass('flex-row', 'min-h-28', 'p-3');
    expect(screen.getByTestId('product-card')).not.toHaveClass('flex-col');
  });

  it('the cart button is a 44 px square with the icon; the words «В корзину» appear from 640 px only (the name is an aria-label)', () => {
    mount(product());
    const button = screen.getByTestId('quick-add');
    expect(button).toHaveClass('size-11', 'shrink-0', 'sm:w-auto');
    expect(button.querySelector('svg')).not.toBeNull();
    const words = within(button).getByText('В корзину');
    expect(words).toHaveClass('hidden', 'sm:inline');
    // Placed in the corner of the card, above the link overlay.
    expect(button).toHaveClass('absolute', 'right-3', 'bottom-3', 'z-10');
  });

  it('the price line leaves room for the button so the two never overlap', () => {
    mount(product());
    expect(screen.getByTestId('product-card-price')).toHaveClass('pr-14', 'sm:pr-36', 'min-h-11');
  });

  it('without stock the list says so under the name and has no badge on the thumbnail', () => {
    mount(SOLD_OUT);
    const text = screen.getByTestId('product-card-soldout');
    expect(text).toHaveTextContent('Нет в наличии');
    expect(text).toHaveClass('text-xs', 'text-muted-foreground');
    expect(screen.getByTestId('product-card-thumb')).not.toHaveTextContent('Нет в наличии');
    // The disabled button shows only the (dimmed) icon: no words.
    expect(within(screen.getByTestId('quick-add')).queryByText('В корзину')).not.toBeInTheDocument();
  });

  it('the name is clamped to two lines', () => {
    mount(product());
    expect(screen.getByRole('heading', { level: 3 })).toHaveClass('line-clamp-2', 'leading-snug', 'font-medium');
  });
});

describe('ProductCardLarge (large)', () => {
  const mount = (p: ProductDetail) => renderCard(<ProductCardLarge product={p} slug="demo" currency="RUB" onAddToCart={() => {}} />);

  it('has a 4:3 photo (not the square default), a text part with the name and the price, and a full-width 44 px button', () => {
    mount(product());
    const photo = screen.getByTestId('product-card-photo').firstElementChild as HTMLElement;
    expect(photo).toHaveClass('aspect-4/3');
    expect(photo).not.toHaveClass('aspect-square');
    expect(screen.getByRole('heading', { level: 3 })).toHaveClass('text-base', 'line-clamp-2');
    expect(screen.getByTestId('product-card-price')).toHaveClass('text-lg', 'font-semibold');
    const button = screen.getByTestId('quick-add');
    expect(button).toHaveClass('h-11', 'w-full');
    expect(within(button).getByText('В корзину')).toBeInTheDocument();
    expect(button.querySelector('svg')).not.toBeNull();
  });

  it('a product without stock gets the badge on the photo and a disabled «Нет в наличии» button without the cart icon', () => {
    mount(SOLD_OUT);
    expect(within(screen.getByTestId('product-card-photo')).getByText('Нет в наличии')).toBeInTheDocument();
    const button = screen.getByTestId('quick-add');
    expect(button).toBeDisabled();
    expect(within(button).getByText('Нет в наличии')).toBeInTheDocument();
    expect(button.querySelector('svg')).toBeNull();
    expect(screen.queryByTestId('product-card-soldout')).not.toBeInTheDocument();
  });

  it('the wrapper of the button lets taps on the padding fall through to the link', () => {
    mount(product());
    expect(screen.getByTestId('quick-add').parentElement).toHaveClass('pointer-events-none', 'relative', 'z-10');
    expect(screen.getByTestId('quick-add')).toHaveClass('pointer-events-auto');
  });
});

describe('product-availability', () => {
  it('hasStock: any available variant; none at all or only sold-out ones is no stock', () => {
    expect(hasStock(product())).toBe(true);
    expect(hasStock(product({ variants: [variant('a', 'low_stock')] }))).toBe(true);
    expect(hasStock(SOLD_OUT)).toBe(false);
    expect(hasStock(product({ variants: [] }))).toBe(false);
  });

  it('quickAddLabel names the product in both states', () => {
    expect(quickAddLabel(product(), true)).toBe('В корзину — Чай зелёный листовой');
    expect(quickAddLabel(product(), false)).toBe('Нет в наличии — Чай зелёный листовой');
  });
});
