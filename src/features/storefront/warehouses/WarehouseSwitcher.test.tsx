import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { PublicWarehouse } from '@/domain/warehouses';
import { StorefrontWarehouseContext, WAREHOUSE_OFF, type StorefrontWarehouse } from './warehouse-context';
import { WarehouseSwitcher } from './WarehouseSwitcher';

const wh = (n: number, extra: Partial<PublicWarehouse> = {}): PublicWarehouse => ({
  id: `w${n}`,
  shopId: 'shop-1',
  name: `Склад ${n}`,
  address: `ул. Номер ${n}, 1`,
  description: null,
  sortOrder: n,
  isActive: true,
  ...extra,
});
const THREE = [wh(1), wh(2), wh(3)];

function ctx(over: Partial<StorefrontWarehouse> = {}): StorefrontWarehouse {
  return { warehouseId: 'w2', warehouse: THREE[1]!, warehouses: THREE, canSwitch: true, select: () => {}, ...over };
}
const withContext = (value: StorefrontWarehouse, ui: ReactNode = <WarehouseSwitcher />) => (
  <StorefrontWarehouseContext.Provider value={value}>{ui}</StorefrontWarehouseContext.Provider>
);

describe('WarehouseSwitcher draws nothing unless the buyer can switch', () => {
  it('without a provider: null (the container stays empty)', () => {
    const { container } = render(<WarehouseSwitcher />);
    expect(container).toBeEmptyDOMElement();
  });

  it('option off: null', () => {
    const { container } = render(withContext(WAREHOUSE_OFF));
    expect(container).toBeEmptyDOMElement();
  });

  it('one active warehouse (canSwitch false): null', () => {
    const { container } = render(withContext(ctx({ warehouseId: 'w1', warehouse: THREE[0]!, warehouses: [THREE[0]!], canSwitch: false })));
    expect(container).toBeEmptyDOMElement();
  });

  it('canSwitch but no warehouse object: null (never a button without a name)', () => {
    const { container } = render(withContext(ctx({ warehouse: null })));
    expect(container).toBeEmptyDOMElement();
  });
});

describe('WarehouseSwitcher with two or more warehouses', () => {
  it('a full-width button 44 px high with the name, labelled «Склад: <название>. Сменить», that opens a dialog', () => {
    render(withContext(ctx()));
    const button = screen.getByRole('button', { name: 'Склад: Склад 2. Сменить' });
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveTextContent('Склад 2');
    expect(button.className).toContain('h-11');
    expect(button.className).toContain('w-full');
    expect(button.className).toContain('rounded-(--sf-radius-pill)');
    expect(button.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2);
  });

  it('a long name is cut with «…» inside the button (truncate, min-w-0), the label keeps the full name', () => {
    const name = 'Центральныйраспределительныйскладкрупногабаритныхтоваровбезпробелов'.slice(0, 60);
    render(withContext(ctx({ warehouse: wh(2, { name }) })));
    const button = screen.getByRole('button', { name: `Склад: ${name}. Сменить` });
    const label = button.querySelector('span')!;
    expect(label.className).toContain('truncate');
    expect(label.className).toContain('min-w-0');
  });

  it('opening shows the sheet «Склад» with a description for readers, a close cross of 44 px and the cards, the current one checked', async () => {
    const user = userEvent.setup();
    render(withContext(ctx()));
    await user.click(screen.getByRole('button', { name: /Сменить/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Склад' });
    expect(within(dialog).getByText('Выберите склад, чтобы видеть товары в наличии')).toBeInTheDocument();
    const cross = within(dialog).getByRole('button', { name: 'Закрыть' });
    expect(cross.className).toContain('size-11');
    const radios = within(dialog).getAllByRole('radio');
    expect(radios).toHaveLength(3);
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(within(dialog).queryByRole('button', { name: 'Продолжить' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Сменить/, hidden: true })).toHaveAttribute('aria-expanded', 'true');
  });

  it('a card applies at once and closes the sheet; the focus goes back to the button', async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(withContext(ctx({ select })));
    const button = screen.getByRole('button', { name: /Сменить/ });
    await user.click(button);
    await user.click(await screen.findByRole('radio', { name: /Склад 3/ }));
    expect(select).toHaveBeenCalledExactlyOnceWith('w3');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });

  it('Esc closes without choosing anything and returns the focus', async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(withContext(ctx({ select })));
    const button = screen.getByRole('button', { name: /Сменить/ });
    await user.click(button);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(select).not.toHaveBeenCalled();
    expect(button).toHaveFocus();
  });

  it('the cross closes it without choosing', async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(withContext(ctx({ select })));
    await user.click(screen.getByRole('button', { name: /Сменить/ }));
    await user.click(await screen.findByRole('button', { name: 'Закрыть' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(select).not.toHaveBeenCalled();
  });

  it('the dimmed background closes it', async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(withContext(ctx({ select })));
    await user.click(screen.getByRole('button', { name: /Сменить/ }));
    await screen.findByRole('dialog');
    const overlay = document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement;
    expect(overlay).not.toBeNull();
    await user.click(overlay);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(select).not.toHaveBeenCalled();
  });

  it('keyboard in the sheet: the arrows only move the focus, Enter on a card applies it and closes', async () => {
    const user = userEvent.setup();
    const select = vi.fn();
    render(withContext(ctx({ select })));
    await user.click(screen.getByRole('button', { name: /Сменить/ }));
    const dialog = await screen.findByRole('dialog');
    const radios = within(dialog).getAllByRole('radio');
    radios[1]!.focus();
    await user.keyboard('{ArrowDown}');
    expect(radios[2]).toHaveFocus();
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect(select).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(select).toHaveBeenCalledExactlyOnceWith('w3');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('is not rendered through a portal: the sheet stays next to the button (inside the shop scene)', async () => {
    const user = userEvent.setup();
    const { container } = render(withContext(ctx()));
    await user.click(screen.getByRole('button', { name: /Сменить/ }));
    const dialog = await screen.findByRole('dialog');
    expect(container.contains(dialog)).toBe(true);
    expect(dialog.className).toContain('glass-sheet');
    expect(dialog.className).toContain('rounded-t-(--sf-radius-panel)');
  });
});
