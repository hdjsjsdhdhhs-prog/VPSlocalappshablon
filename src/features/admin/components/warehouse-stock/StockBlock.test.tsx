import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Warehouse } from '@/domain/warehouses';
import { StockBlock } from './StockBlock';

const wh = (id: string, name: string, isActive = true): Warehouse => ({ id, shopId: 'shop', name, address: null, description: null, sortOrder: 0, isActive });
const LONG = 'Ч'.repeat(60);

function renderBlock(over: Partial<React.ComponentProps<typeof StockBlock>> = {}) {
  return render(
    <StockBlock
      idPrefix="t"
      variantName="Жасмин"
      warehouses={[wh('a', LONG), wh('b', 'Склад на Заводской', false)]}
      values={{ a: '3', b: '0' }}
      errors={{}}
      total={3}
      onChange={vi.fn()}
      {...over}
    />,
  );
}

describe('StockBlock — the names of the warehouses', () => {
  it('a name is up to two lines on a phone (and one line, cut with «…», from 640), may break inside a word, and is whole in the title', () => {
    renderBlock();
    const name = within(screen.getAllByTestId('stock-cell')[0]!).getByText(LONG);
    expect(name).toHaveClass('line-clamp-2', 'break-words', 'sm:line-clamp-none', 'sm:truncate');
    expect(name).toHaveAttribute('title', LONG);
  });

  it('the field is 96 px wide on a phone so the name keeps the room, and the full width of the cell from 640', () => {
    renderBlock();
    const field = screen.getByRole('textbox', { name: `Остаток: Жасмин, ${LONG}` });
    expect(field).toHaveClass('w-24', 'sm:w-full');
    expect(field).not.toHaveClass('w-28');
  });

  it('the fields can be switched off together', () => {
    renderBlock({ disabled: true });
    for (const input of screen.getAllByTestId('stock-field')) expect(input).toBeDisabled();
  });

  it('by default the fields are enabled', () => {
    renderBlock();
    for (const input of screen.getAllByTestId('stock-field')) expect(input).toBeEnabled();
  });
});
