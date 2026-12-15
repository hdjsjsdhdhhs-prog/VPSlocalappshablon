import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PublicWarehouse } from '@/domain/warehouses';
import { WarehouseChoiceScreen, WarehouseChoiceSkeleton } from './WarehouseChoiceScreen';

const wh = (n: number, extra: Partial<PublicWarehouse> = {}): PublicWarehouse => ({
  id: `w${n}`,
  shopId: 'shop-1',
  name: `Склад ${n}`,
  address: `ул. Номер ${n}, 1`,
  description: 'ежедневно 10:00–20:00',
  sortOrder: n,
  isActive: true,
  ...extra,
});
const THREE = [wh(1), wh(2), wh(3)];

const radios = () => screen.getAllByRole('radio');
const checked = () => radios().filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => within(r).getByTestId('warehouse-option-name').textContent);

describe('WarehouseChoiceScreen', () => {
  it('the title, the sentence under it, a radio group labelled by the title, «Продолжить»', () => {
    render(<WarehouseChoiceScreen warehouses={THREE} onContinue={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Выберите склад' })).toBeInTheDocument();
    expect(screen.getByText('Покажем товары, которые есть в наличии именно там.')).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Выберите склад' })).toBeInTheDocument();
    expect(radios()).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Продолжить' })).toBeEnabled();
  });

  it('the first warehouse is chosen in advance and is the only Tab stop (roving tabindex)', () => {
    render(<WarehouseChoiceScreen warehouses={THREE} onContinue={() => {}} />);
    expect(checked()).toEqual(['Склад 1']);
    expect(radios().map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
  });

  it('each card: the name, the address and the hours, with the full text in the title; an icon hidden from readers; a check on the chosen one', () => {
    render(<WarehouseChoiceScreen warehouses={THREE} onContinue={() => {}} />);
    const first = radios()[0]!;
    expect(within(first).getByTestId('warehouse-option-address')).toHaveAttribute('title', 'ул. Номер 1, 1');
    expect(within(first).getByTestId('warehouse-option-hours')).toHaveTextContent('ежедневно 10:00–20:00');
    // The pin and the check on the chosen card; the others have only the pin. Every icon is hidden from readers (itself or by its plate).
    expect(first.querySelectorAll('svg')).toHaveLength(2);
    expect(radios()[1]!.querySelectorAll('svg')).toHaveLength(1);
    for (const svg of radios().flatMap((r) => [...r.querySelectorAll('svg')])) expect(svg.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('a click chooses, and only «Продолжить» continues, with the chosen id', async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<WarehouseChoiceScreen warehouses={THREE} onContinue={onContinue} />);
    await user.click(radios()[2]!);
    expect(checked()).toEqual(['Склад 3']);
    expect(onContinue).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Продолжить' }));
    expect(onContinue).toHaveBeenCalledExactlyOnceWith('w3');
  });

  it('arrows move the choice and the focus (wrapping round); Home and End jump to the ends', async () => {
    const user = userEvent.setup();
    render(<WarehouseChoiceScreen warehouses={THREE} onContinue={() => {}} />);
    await user.tab();
    expect(radios()[0]).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(radios()[1]).toHaveFocus();
    expect(checked()).toEqual(['Склад 2']);
    await user.keyboard('{ArrowRight}');
    expect(checked()).toEqual(['Склад 3']);
    await user.keyboard('{ArrowDown}');
    expect(checked()).toEqual(['Склад 1']);
    await user.keyboard('{ArrowUp}');
    expect(checked()).toEqual(['Склад 3']);
    await user.keyboard('{ArrowLeft}');
    expect(checked()).toEqual(['Склад 2']);
    await user.keyboard('{End}');
    expect(checked()).toEqual(['Склад 3']);
    await user.keyboard('{Home}');
    expect(checked()).toEqual(['Склад 1']);
    expect(radios().map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
  });

  it('Space chooses the focused card and does not continue', async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<WarehouseChoiceScreen warehouses={THREE} onContinue={onContinue} />);
    radios()[1]!.focus();
    await user.keyboard(' ');
    expect(checked()).toEqual(['Склад 2']);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('Enter on a card chooses it and continues (the same as «Продолжить»), once', async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<WarehouseChoiceScreen warehouses={THREE} onContinue={onContinue} />);
    radios()[1]!.focus();
    await user.keyboard('{Enter}');
    expect(onContinue).toHaveBeenCalledExactlyOnceWith('w2');
  });

  it('Tab leaves the group for «Продолжить» in one step', async () => {
    const user = userEvent.setup();
    render(<WarehouseChoiceScreen warehouses={THREE} onContinue={() => {}} />);
    await user.tab();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Продолжить' })).toHaveFocus();
  });

  it('five warehouses: five cards', () => {
    render(<WarehouseChoiceScreen warehouses={[1, 2, 3, 4, 5].map((n) => wh(n))} onContinue={() => {}} />);
    expect(radios()).toHaveLength(5);
  });

  it('long name, address and hours: cut at two lines with the full text in the title, the name is allowed to break anywhere', () => {
    const name = 'Центральныйраспределительныйскладкрупногабаритныхтоваровбезпробелов'.slice(0, 60);
    const address = 'Улицаоченьдлинногоназваниябезпробеловдомстроениекорпус'.repeat(4).slice(0, 200);
    render(<WarehouseChoiceScreen warehouses={[wh(1, { name, address, description: address }), wh(2)]} onContinue={() => {}} />);
    const first = radios()[0]!;
    const nameNode = within(first).getByTestId('warehouse-option-name');
    expect(nameNode).toHaveTextContent(name);
    expect(nameNode.className).toContain('break-words');
    for (const id of ['warehouse-option-address', 'warehouse-option-hours']) {
      const node = within(first).getByTestId(id);
      expect(node.className).toContain('line-clamp-2');
      expect(node.className).toContain('break-words');
      // `block` would override the `display: -webkit-box` of line-clamp and the text would not be cut (seen on the first screenshots).
      expect(node.className).not.toMatch(/(^|\s)(block|flex|inline-block)(\s|$)/);
      expect(node).toHaveAttribute('title', address);
    }
  });

  it('a warehouse with no address and no hours shows just the name', () => {
    render(<WarehouseChoiceScreen warehouses={[wh(1, { address: null, description: null }), wh(2)]} onContinue={() => {}} />);
    expect(within(radios()[0]!).queryByTestId('warehouse-option-address')).not.toBeInTheDocument();
    expect(within(radios()[0]!).queryByTestId('warehouse-option-hours')).not.toBeInTheDocument();
  });

  it('the footer is sticky at the bottom edge and padded by the safe area; «Продолжить» is 48 px high and full width', () => {
    render(<WarehouseChoiceScreen warehouses={THREE} onContinue={() => {}} />);
    const footer = screen.getByTestId('warehouse-choice-footer');
    expect(footer.className).toContain('sticky');
    expect(footer.className).toContain('bottom-0');
    expect(footer.className).toContain('var(--safe-bottom)');
    const button = screen.getByTestId('warehouse-continue');
    expect(button.className).toContain('h-12');
    expect(button.className).toContain('w-full');
  });

  it('a card is at least 72 px high and has no hard-coded radius or colour', () => {
    const { container } = render(<WarehouseChoiceScreen warehouses={THREE} onContinue={() => {}} />);
    for (const radio of radios()) {
      expect(radio.className).toContain('min-h-18');
      expect(radio.className).toContain('rounded-(--sf-radius-card)');
    }
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(container.innerHTML).not.toMatch(/rounded-(xl|2xl|3xl|full)/);
  });
});

describe('WarehouseChoiceSkeleton', () => {
  it('is a status area «Загрузка складов» with the title and three cards, and no buttons', () => {
    const { container } = render(<WarehouseChoiceSkeleton />);
    expect(screen.getByRole('status', { name: 'Загрузка складов' })).toBeInTheDocument();
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(5);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
