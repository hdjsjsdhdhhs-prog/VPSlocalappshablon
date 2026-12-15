import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { ProductImage } from '../api';
import { Gallery } from './Gallery';

const img = (n: number): ProductImage => ({ id: `i${n}`, storage_path: `shop/p/${n}.jpg`, alt_text: '', sort_order: n }) as ProductImage;

afterEach(cleanup);

describe('Gallery: the scroll area is reachable from the keyboard', () => {
  it('is a group named «Фото: <название>», described as a gallery, with a Tab stop of its own', () => {
    render(<Gallery images={[img(1), img(2), img(3)]} name="Чай" />);
    const area = screen.getByRole('group', { name: 'Фото: Чай' });
    expect(area).toHaveAttribute('aria-roledescription', 'галерея');
    expect(area).toHaveAttribute('tabindex', '0');
  });

  it('draws nothing at rest; the ring is an overlay inside the area, shown when the area has the keyboard focus (peer-focus-visible)', () => {
    render(<Gallery images={[img(1), img(2)]} name="Чай" />);
    const area = screen.getByRole('group', { name: 'Фото: Чай' });
    expect(area).toHaveClass('peer', 'focus-visible:outline-none');
    const ring = screen.getByTestId('gallery-focus-ring');
    expect(ring).toHaveAttribute('aria-hidden', 'true');
    // At rest it is `display: none` (no pixel of the old picture changes); the classes of the focused state are the only way to show it.
    expect(ring).toHaveClass('hidden', 'peer-focus-visible:block', 'ring-2', 'ring-inset', 'ring-ring', 'inset-0', 'absolute', 'pointer-events-none');
    expect(ring.previousElementSibling).toBe(area);
  });

  it('Tab reaches the area first, then the dots in order', async () => {
    const user = userEvent.setup();
    render(<Gallery images={[img(1), img(2), img(3)]} name="Чай" />);
    await user.tab();
    expect(screen.getByRole('group', { name: 'Фото: Чай' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Показать фото 1' })).toHaveFocus();
  });

  it('a single photo has nothing to scroll: no Tab stop', async () => {
    const user = userEvent.setup();
    render(<Gallery images={[img(1)]} name="Чай" />);
    const area = screen.getByRole('group', { name: 'Фото: Чай' });
    expect(area).not.toHaveAttribute('tabindex');
    await user.tab();
    expect(area).not.toHaveFocus();
  });
});
