import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { ProductDetail } from '../api';
import { CatalogGrid, CatalogSkeleton } from './CatalogGrid';

const item = (n: number): ProductDetail => ({
  id: `p${n}`,
  name: `Товар ${n}`,
  description: '',
  basePriceMinor: 10000 * n,
  categoryId: 'c1',
  categoryName: 'Чай',
  categorySlug: 'tea',
  images: [],
  variants: [{ id: `v${n}`, flavor: null, color: null, stock_status: 'in_stock', is_active: true, sort_order: 0 }],
});
const items = [item(1), item(2), item(3)];

function renderGrid(style: 'grid' | 'list' | 'large') {
  return render(
    <MemoryRouter>
      <CatalogGrid style={style} items={items} slug="demo" currency="RUB" onAddToCart={() => {}} />
    </MemoryRouter>,
  );
}

describe('CatalogGrid — one container per view', () => {
  it('grid is the original markup: two columns up to four, no data-catalog', () => {
    renderGrid('grid');
    const box = screen.getByTestId('product-grid');
    expect(box.className).toBe('grid grid-cols-2 gap-3 px-4 sm:grid-cols-3 lg:grid-cols-4');
    expect(box).not.toHaveAttribute('data-catalog');
    expect(screen.getAllByTestId('product-card')).toHaveLength(3);
    // The grid card has the cart button inside a full-width wrapper and no thumbnail test id.
    expect(screen.queryByTestId('product-card-thumb')).not.toBeInTheDocument();
    expect(screen.queryByTestId('product-card-photo')).not.toBeInTheDocument();
  });

  it('list is one column of rows on every width', () => {
    renderGrid('list');
    const box = screen.getByTestId('product-grid');
    expect(box).toHaveAttribute('data-catalog', 'list');
    expect(box).toHaveClass('flex', 'flex-col', 'gap-3', 'px-4');
    expect(box.className).not.toMatch(/grid-cols/);
    expect(screen.getAllByTestId('product-card')).toHaveLength(3);
    expect(screen.getAllByTestId('product-card-thumb')).toHaveLength(3);
  });

  it('large is one column up to 640 px and two from there', () => {
    renderGrid('large');
    const box = screen.getByTestId('product-grid');
    expect(box).toHaveAttribute('data-catalog', 'large');
    expect(box.className).toBe('grid grid-cols-1 gap-4 px-4 sm:grid-cols-2');
    expect(screen.getAllByTestId('product-card')).toHaveLength(3);
    expect(screen.getAllByTestId('product-card-photo')).toHaveLength(3);
  });

  it('every view keeps one link and one cart button per product, in the order of the list', () => {
    for (const style of ['grid', 'list', 'large'] as const) {
      const { unmount } = renderGrid(style);
      expect(screen.getAllByTestId('product-card-link').map((a) => a.getAttribute('href'))).toEqual(['/s/demo/product/p1', '/s/demo/product/p2', '/s/demo/product/p3']);
      expect(screen.getAllByTestId('quick-add')).toHaveLength(3);
      unmount();
    }
  });
});

describe('CatalogSkeleton — the shape of the chosen view', () => {
  const bars = (container: HTMLElement) => container.querySelectorAll('[data-slot="skeleton"]');

  it('list: four rows, each with an 88 px thumbnail, two text bars, a price bar and a 44 px square', () => {
    const { container } = render(<CatalogSkeleton style="list" />);
    expect(container.querySelectorAll('.glass-card')).toHaveLength(4);
    expect(container.querySelectorAll('.size-22[data-slot="skeleton"]')).toHaveLength(4);
    expect(container.querySelectorAll('.size-11[data-slot="skeleton"]')).toHaveLength(4);
    expect(bars(container)).toHaveLength(4 * 5);
    expect(container.firstElementChild).toHaveAttribute('aria-busy', 'true');
  });

  it('large: two cards, each with a 4:3 block, a name bar, a price bar and a 44 px button bar', () => {
    const { container } = render(<CatalogSkeleton style="large" />);
    expect(container.querySelectorAll('.glass-card')).toHaveLength(2);
    expect(container.querySelectorAll('.aspect-4\\/3[data-slot="skeleton"]')).toHaveLength(2);
    expect(container.querySelectorAll('.h-11[data-slot="skeleton"]')).toHaveLength(2);
    expect(bars(container)).toHaveLength(2 * 4);
    expect(container.firstElementChild).toHaveClass('sm:grid-cols-2');
  });

  it('grid: the former product-grid skeleton, four cards', () => {
    const { container } = render(<CatalogSkeleton style="grid" />);
    expect(container.querySelectorAll('.aspect-square')).toHaveLength(4);
    expect(container.querySelectorAll('.glass-card')).toHaveLength(0);
    expect(container.firstElementChild).toHaveClass('grid-cols-2', 'sm:grid-cols-3', 'lg:grid-cols-4');
  });
});
