import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Category } from '../api';
import { CategoryIcons, CategoryIconsSkeleton } from './CategoryIcons';

const categories: Category[] = [
  { id: 'c1', name: 'Чай', slug: 'tea', imagePath: 'demo/tea.jpg' },
  { id: 'c2', name: 'кофе', slug: 'coffee', imagePath: null },
  { id: 'c3', name: 'Электроэнцефалографические аксессуары для настоящих ценителей', slug: 'long', imagePath: 'demo/long.jpg' },
];

const icons = () => screen.getAllByTestId('category-icon');

describe('CategoryIcons', () => {
  it('is one list named «Категории» with a button per category, named by its caption; there is no «Все»', () => {
    render(<CategoryIcons categories={categories} selected={null} onSelect={() => {}} />);
    const lists = screen.getAllByRole('list');
    expect(lists).toHaveLength(1);
    expect(lists[0]).toHaveAccessibleName('Категории');
    expect(icons()).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Чай' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'кофе' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Все' })).not.toBeInTheDocument();
  });

  it('aria-pressed marks the selected category only', () => {
    const { rerender } = render(<CategoryIcons categories={categories} selected={null} onSelect={() => {}} />);
    for (const icon of icons()) expect(icon).toHaveAttribute('aria-pressed', 'false');
    rerender(<CategoryIcons categories={categories} selected="coffee" onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: 'кофе' })).toHaveAttribute('aria-pressed', 'true');
    expect(icons().filter((i) => i.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
  });

  it('calls onSelect(slug); tapping the active one asks for the same category again (a filter, not a toggle)', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<CategoryIcons categories={categories} selected="tea" onSelect={onSelect} />);
    await user.click(screen.getByRole('button', { name: 'кофе' }));
    expect(onSelect).toHaveBeenLastCalledWith('coffee');
    await user.click(screen.getByRole('button', { name: 'Чай' }));
    expect(onSelect).toHaveBeenLastCalledWith('tea');
  });

  it('an item is a 72 px column with a 64 px picture in the pill radius; the picture is decorative', () => {
    render(<CategoryIcons categories={categories} selected={null} onSelect={() => {}} />);
    const tea = screen.getByRole('button', { name: 'Чай' });
    expect(tea).toHaveClass('w-18', 'flex-col');
    const picture = tea.querySelector('span[aria-hidden="true"]')!;
    expect(picture).toHaveClass('size-16');
    expect(picture.className).toContain('rounded-(--sf-radius-pill)');
    const img = within(tea).queryByRole('img', { hidden: true });
    // The photo is hidden from assistive tech: the caption names the button.
    expect(img === null || img.closest('[aria-hidden="true"]') !== null).toBe(true);
    expect(tea.querySelector('img')).not.toBeNull();
  });

  it('a category without a photo gets a plate of the same size and form with its first letter, capitalised, on --muted', () => {
    render(<CategoryIcons categories={categories} selected={null} onSelect={() => {}} />);
    const coffee = screen.getByRole('button', { name: 'кофе' });
    expect(coffee.querySelector('img')).toBeNull();
    const letter = within(coffee).getByTestId('category-icon-letter');
    expect(letter).toHaveTextContent(/^К$/);
    expect(letter).toHaveClass('size-16', 'bg-muted', 'text-muted-foreground', 'font-semibold');
    expect(coffee.querySelector('span[aria-hidden="true"]')).toHaveClass('size-16', 'overflow-hidden');
    // The photo categories have no plate.
    expect(within(screen.getByRole('button', { name: 'Чай' })).queryByTestId('category-icon-letter')).not.toBeInTheDocument();
  });

  it('the caption is centred and clamped to two lines with long words broken', () => {
    render(<CategoryIcons categories={categories} selected={null} onSelect={() => {}} />);
    const long = screen.getByRole('button', { name: /Электроэнцефало/ });
    const caption = within(long).getByText(categories[2]!.name);
    expect(caption).toHaveClass('line-clamp-2', 'break-words', 'text-xs');
    expect(long).toHaveClass('text-center');
  });

  it('selection changes the ring and the text colour, not the size or the weight', () => {
    const { rerender } = render(<CategoryIcons categories={categories} selected={null} onSelect={() => {}} />);
    const ringOf = () => screen.getByRole('button', { name: 'Чай' }).querySelector('span[aria-hidden="true"]')!;
    expect(ringOf()).toHaveClass('ring-1');
    expect(ringOf()).not.toHaveClass('ring-2');
    rerender(<CategoryIcons categories={categories} selected="tea" onSelect={() => {}} />);
    expect(ringOf()).toHaveClass('ring-2', 'ring-(--primary)', 'size-16');
    expect(ringOf()).not.toHaveClass('ring-1');
    expect(ringOf()).not.toHaveClass('ring-(--glass-edge)');
    expect(screen.getByRole('button', { name: 'Чай' })).toHaveClass('text-foreground');
  });

  it('draws nothing when the shop has no categories', () => {
    const { container } = render(<CategoryIcons categories={[]} selected={null} onSelect={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('the loading shape is five round pictures with a caption bar and no real items', () => {
    const { container } = render(<CategoryIconsSkeleton />);
    expect(container.querySelectorAll('.size-16')).toHaveLength(5);
    expect(screen.queryAllByTestId('category-icon')).toHaveLength(0);
  });
});
