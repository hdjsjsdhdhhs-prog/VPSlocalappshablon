import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProductImage } from '../api';
import { Gallery } from './Gallery';

const img = (n: number): ProductImage => ({ id: `i${n}`, storage_path: `shop/p/${n}.jpg`, alt_text: n === 2 ? 'Вид сбоку' : '', sort_order: n }) as ProductImage;

afterEach(cleanup);

describe('Gallery: what a buyer gets (characterization)', () => {
  it('names the scroll area «Фото: <название>» and calls it a gallery', () => {
    const { container } = render(<Gallery images={[img(1), img(2), img(3)]} name="Чай" />);
    const area = container.querySelector('[aria-roledescription="галерея"]');
    expect(area).not.toBeNull();
    expect(area).toHaveAttribute('aria-label', 'Фото: Чай');
  });

  it('every slide is named «N из M» and the picture takes its alt text or the product name', () => {
    render(<Gallery images={[img(1), img(2), img(3)]} name="Чай" />);
    expect(screen.getByLabelText('1 из 3')).toBeInTheDocument();
    expect(screen.getByLabelText('2 из 3')).toBeInTheDocument();
    expect(screen.getByLabelText('3 из 3')).toBeInTheDocument();
    expect(screen.getByAltText('Вид сбоку')).toBeInTheDocument();
    expect(screen.getAllByAltText('Чай')).toHaveLength(2);
  });

  it('one dot button per photo, the first is current; a click scrolls the area by whole widths', () => {
    const { container } = render(<Gallery images={[img(1), img(2), img(3)]} name="Чай" />);
    const dots = screen.getAllByRole('button', { name: /^Показать фото \d$/ });
    expect(dots).toHaveLength(3);
    expect(dots[0]).toHaveAttribute('aria-current', 'true');
    expect(dots[1]).toHaveAttribute('aria-current', 'false');

    const area = container.querySelector('[aria-roledescription="галерея"]') as HTMLElement;
    Object.defineProperty(area, 'clientWidth', { configurable: true, value: 300 });
    const scrollTo = vi.fn();
    area.scrollTo = scrollTo as unknown as typeof area.scrollTo;
    fireEvent.click(dots[2]!);
    expect(scrollTo).toHaveBeenCalledWith({ left: 600, behavior: 'smooth' });
  });

  it('a scroll moves the current dot', () => {
    const { container } = render(<Gallery images={[img(1), img(2), img(3)]} name="Чай" />);
    const area = container.querySelector('[aria-roledescription="галерея"]') as HTMLElement;
    Object.defineProperty(area, 'clientWidth', { configurable: true, value: 300 });
    area.scrollLeft = 300;
    fireEvent.scroll(area);
    expect(screen.getByRole('button', { name: 'Показать фото 2' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Показать фото 1' })).toHaveAttribute('aria-current', 'false');
  });

  it('one photo: no dots; no photos: a single placeholder and no scroll area', () => {
    const { container, rerender } = render(<Gallery images={[img(1)]} name="Чай" />);
    expect(screen.queryByRole('button', { name: /Показать фото/ })).not.toBeInTheDocument();
    rerender(<Gallery images={[]} name="Чай" />);
    expect(container.querySelector('[aria-roledescription="галерея"]')).toBeNull();
  });
});
