import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilterStrip } from './FilterStrip';

const original = Element.prototype.scrollIntoView;
const scrollIntoView = vi.fn();

/** jsdom has no layout: the sizes of the strip are put on the element by hand. */
function measure(el: HTMLElement, sizes: { scrollWidth: number; clientWidth: number; scrollLeft?: number }) {
  Object.defineProperty(el, 'scrollWidth', { configurable: true, value: sizes.scrollWidth });
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: sizes.clientWidth });
  Object.defineProperty(el, 'scrollLeft', { configurable: true, writable: true, value: sizes.scrollLeft ?? 0 });
}

function Demo({ initial = 'a' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <FilterStrip labelId="demo-label" label="Тип" testId="demo-strip" selected={value}>
      {['a', 'b', 'c'].map((v) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => setValue(v)}>
          {v}
        </button>
      ))}
    </FilterStrip>
  );
}

beforeEach(() => {
  scrollIntoView.mockClear();
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
  Element.prototype.scrollIntoView = original;
});

describe('FilterStrip', () => {
  it('is a named group of buttons; the caption names it and the pressed one says so', () => {
    render(<Demo />);
    const group = screen.getByRole('group', { name: 'Тип' });
    expect(group).toHaveAttribute('data-testid', 'demo-strip');
    expect(screen.getByRole('button', { name: 'a' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'b' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('scrolls inside itself below 1024 and wraps from 1024', () => {
    render(<Demo />);
    const group = screen.getByRole('group', { name: 'Тип' });
    for (const part of ['overflow-x-auto', 'scrollbar-none', 'lg:flex-wrap', 'lg:overflow-visible']) expect(group.className).toContain(part);
  });

  it('brings the pressed button into view when it first shows and again after a change', async () => {
    render(<Demo initial="b" />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole('button', { name: 'b' }));
    expect(scrollIntoView).toHaveBeenLastCalledWith({ inline: 'nearest', block: 'nearest' });

    await userEvent.click(screen.getByRole('button', { name: 'c' }));
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(screen.getByRole('button', { name: 'c' }));
  });

  it('a browser without the method does not break it', async () => {
    Element.prototype.scrollIntoView = undefined as unknown as typeof Element.prototype.scrollIntoView;
    render(<Demo />);
    await userEvent.click(screen.getByRole('button', { name: 'b' }));
    expect(screen.getByRole('button', { name: 'b' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('no fade while the strip fits its window (the last button must not fade)', () => {
    render(<Demo />);
    const group = screen.getByRole('group', { name: 'Тип' });
    act(() => {
      measure(group, { scrollWidth: 300, clientWidth: 300 });
      group.dispatchEvent(new Event('scroll'));
    });
    expect(screen.queryByTestId('filter-strip-fade')).not.toBeInTheDocument();
  });

  it('a fade, hidden from readers and from the pointer, while the strip goes on to the right; gone at the end', () => {
    render(<Demo />);
    const group = screen.getByRole('group', { name: 'Тип' });
    act(() => {
      measure(group, { scrollWidth: 520, clientWidth: 300 });
      group.dispatchEvent(new Event('scroll'));
    });
    const fade = screen.getByTestId('filter-strip-fade');
    expect(fade).toHaveAttribute('aria-hidden', 'true');
    expect(fade.className).toContain('pointer-events-none');
    expect(fade.className).toContain('lg:hidden');

    act(() => {
      measure(group, { scrollWidth: 520, clientWidth: 300, scrollLeft: 220 });
      group.dispatchEvent(new Event('scroll'));
    });
    expect(screen.queryByTestId('filter-strip-fade')).not.toBeInTheDocument();
  });
});
