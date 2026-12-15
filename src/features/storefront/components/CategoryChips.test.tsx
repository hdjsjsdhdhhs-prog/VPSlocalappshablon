import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Category } from '../api';
import { CategoryChips, CategoryChipsSkeleton } from './CategoryChips';
import { revealPressed } from './reveal-pressed';

const categories: Category[] = [
  { id: 'c1', name: 'Чай', slug: 'tea', imagePath: 'demo/tea.jpg' },
  { id: 'c2', name: 'Кофе', slug: 'coffee', imagePath: null },
  { id: 'c3', name: 'Электроэнцефалографические аксессуары для настоящих ценителей', slug: 'long', imagePath: 'demo/long.jpg' },
];

const chips = () => screen.getAllByTestId('category-chip');

describe('CategoryChips', () => {
  it('is one list named «Категории» with «Все» first and every category after it', () => {
    render(<CategoryChips categories={categories} selected={null} onSelect={() => {}} />);
    const lists = screen.getAllByRole('list');
    expect(lists).toHaveLength(1);
    expect(lists[0]).toHaveAccessibleName('Категории');
    expect(chips().map((c) => c.textContent)).toEqual(['Все', 'Чай', 'Кофе', 'Электроэнцефалографические аксессуары для настоящих ценителей']);
    for (const chip of chips()) expect(chip.tagName).toBe('BUTTON');
  });

  it('«Все» is pressed without a selection; with one, only that chip is pressed', () => {
    const { rerender } = render(<CategoryChips categories={categories} selected={null} onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: 'Все' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Чай' })).toHaveAttribute('aria-pressed', 'false');
    rerender(<CategoryChips categories={categories} selected="coffee" onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: 'Все' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Кофе' })).toHaveAttribute('aria-pressed', 'true');
    expect(chips().filter((c) => c.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
  });

  it('a category chip calls onSelect(slug), «Все» calls onSelect(null); the active chip stays active when tapped again', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<CategoryChips categories={categories} selected="tea" onSelect={onSelect} />);
    await user.click(screen.getByRole('button', { name: 'Кофе' }));
    expect(onSelect).toHaveBeenLastCalledWith('coffee');
    await user.click(screen.getByRole('button', { name: 'Все' }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
    // A filter, not a toggle: tapping the active chip asks for the same category again, never for «none».
    await user.click(screen.getByRole('button', { name: 'Чай' }));
    expect(onSelect).toHaveBeenLastCalledWith('tea');
  });

  it('is a single line 44 px high without a picture; a long name is truncated and keeps the full name in title', () => {
    render(<CategoryChips categories={categories} selected={null} onSelect={() => {}} />);
    for (const chip of chips()) {
      expect(chip).toHaveClass('h-11', 'whitespace-nowrap');
      expect(within(chip).queryByRole('img')).not.toBeInTheDocument();
      expect(chip.querySelector('img')).toBeNull();
    }
    const long = screen.getByRole('button', { name: /Электроэнцефало/ });
    expect(long).toHaveAttribute('title', categories[2]!.name);
    expect(long).toHaveClass('max-w-64');
    expect(long.querySelector('.truncate')).not.toBeNull();
    // No category photo is requested by this view at all.
    expect(document.querySelector('img')).toBeNull();
  });

  it('selection changes colours only: both states share size, padding and weight; the active one is the --primary fill', () => {
    const { rerender } = render(<CategoryChips categories={categories} selected={null} onSelect={() => {}} />);
    const sizing = (el: HTMLElement) => ['h-11', 'px-4', 'text-sm', 'font-medium', 'border'].every((c) => el.classList.contains(c));
    const tea = () => screen.getByRole('button', { name: 'Чай' });
    expect(sizing(tea())).toBe(true);
    expect(tea()).not.toHaveClass('bg-primary');
    rerender(<CategoryChips categories={categories} selected="tea" onSelect={() => {}} />);
    expect(sizing(tea())).toBe(true);
    expect(tea()).toHaveClass('bg-primary', 'text-primary-foreground', 'border-primary');
  });

  it('uses the pill radius token, not a hard-coded radius', () => {
    render(<CategoryChips categories={categories} selected={null} onSelect={() => {}} />);
    for (const chip of chips()) expect(chip.className).toContain('rounded-(--sf-radius-pill)');
  });

  it('draws nothing when the shop has no categories (not even «Все»)', () => {
    const { container } = render(<CategoryChips categories={[]} selected={null} onSelect={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('the strip scrolls inside itself: own overflow, hidden scroll bar, snap, contained overscroll, px-4 edges', () => {
    render(<CategoryChips categories={categories} selected={null} onSelect={() => {}} />);
    const list = screen.getByRole('list', { name: 'Категории' });
    expect(list).toHaveClass('overflow-x-auto', 'overscroll-x-contain', 'snap-x', 'snap-proximity', 'scroll-px-4', 'scrollbar-none', 'px-4');
  });

  it('the loading shape is four pills of the final height and no real chips', () => {
    const { container } = render(<CategoryChipsSkeleton />);
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(4);
    for (const bar of container.querySelectorAll('[data-slot="skeleton"]')) expect(bar).toHaveClass('h-11');
    expect(screen.queryAllByTestId('category-chip')).toHaveLength(0);
  });
});

describe('revealPressed (the strip brings the pressed item into view without scrolling the page)', () => {
  const box = (left: number, right: number) => ({ left, right, top: 0, bottom: 44, width: right - left, height: 44, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;

  function rail(itemLeft: number, itemRight: number, scrollLeft = 100) {
    const ul = document.createElement('ul');
    ul.innerHTML = '<li><button aria-pressed="false"></button></li><li><button aria-pressed="true"></button></li>';
    Object.defineProperty(ul, 'scrollLeft', { value: scrollLeft, writable: true });
    ul.getBoundingClientRect = () => box(0, 360);
    ul.querySelector<HTMLElement>('[aria-pressed="true"]')!.getBoundingClientRect = () => box(itemLeft, itemRight);
    return ul;
  }

  it('scrolls right by the missing amount plus the 16 px edge when the item sticks out on the right', () => {
    const ul = rail(300, 460);
    revealPressed(ul);
    expect(ul.scrollLeft).toBe(100 + (460 - 360) + 16);
  });

  it('scrolls left when the item sticks out on the left', () => {
    const ul = rail(-50, 60);
    revealPressed(ul);
    expect(ul.scrollLeft).toBe(100 + (-50 - 0 - 16));
  });

  it('does nothing when the item is already inside, or when nothing is pressed', () => {
    const inside = rail(40, 160);
    revealPressed(inside);
    expect(inside.scrollLeft).toBe(100);
    const none = rail(500, 600);
    none.querySelector('[aria-pressed="true"]')!.setAttribute('aria-pressed', 'false');
    revealPressed(none);
    expect(none.scrollLeft).toBe(100);
  });
});

describe('the strip reveals the pressed chip on mount and when the selection changes', () => {
  const original = Element.prototype.getBoundingClientRect;
  const scroll = new WeakMap<Element, number>();
  afterEach(() => {
    Element.prototype.getBoundingClientRect = original;
    // @ts-expect-error — remove the test double
    delete HTMLUListElement.prototype.scrollLeft;
  });

  it('moves scrollLeft of the list only, for a chip far to the right', () => {
    Object.defineProperty(HTMLUListElement.prototype, 'scrollLeft', {
      configurable: true,
      get() {
        return scroll.get(this) ?? 0;
      },
      set(v: number) {
        scroll.set(this, v);
      },
    });
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this.tagName === 'UL') return { left: 0, right: 360, top: 0, bottom: 44, width: 360, height: 44, x: 0, y: 0, toJSON: () => ({}) };
      if (this.getAttribute('aria-pressed') === 'true') return { left: 700, right: 800, top: 0, bottom: 44, width: 100, height: 44, x: 700, y: 0, toJSON: () => ({}) };
      return original.call(this);
    };
    const { rerender } = render(<CategoryChips categories={categories} selected={null} onSelect={() => {}} />);
    const list = screen.getByRole('list', { name: 'Категории' });
    // «Все» is pressed and its mocked box is at 700…800, so the list was scrolled on mount.
    expect(scroll.get(list)).toBe(800 - 360 + 16);
    scroll.set(list, 0);
    rerender(<CategoryChips categories={categories} selected="coffee" onSelect={() => {}} />);
    expect(scroll.get(list)).toBe(800 - 360 + 16);
  });
});
