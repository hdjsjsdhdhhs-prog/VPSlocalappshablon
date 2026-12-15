import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EmptyState } from './state-views';

afterEach(cleanup);

describe('EmptyState', () => {
  it('the title is a paragraph by default: no heading appears on the pages that already have one', () => {
    const { container } = render(<EmptyState title="Ничего не найдено" description="Нет магазинов." />);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    const title = screen.getByText('Ничего не найдено');
    expect(title.tagName).toBe('P');
    expect(title).toHaveClass('font-semibold');
    expect(container.querySelectorAll('p')).toHaveLength(2);
  });

  it('titleAs="h1" makes the title the level-one heading and keeps the classes, the text and the place', () => {
    render(<EmptyState title="Заказ №17 отправлен" description="Сумма 200 ₽." titleAs="h1" />);
    const title = screen.getByRole('heading', { level: 1, name: 'Заказ №17 отправлен' });
    expect(title).toHaveClass('font-semibold');
    expect(title.parentElement).toHaveClass('space-y-1');
    expect(title.nextElementSibling?.textContent).toBe('Сумма 200 ₽.');
  });
});
