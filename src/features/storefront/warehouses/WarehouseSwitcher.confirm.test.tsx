import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicWarehouse } from '@/domain/warehouses';
import { cartStore } from '@/features/cart/cart-store';
import type { Shop } from '../api';
import { ShopContext } from '../shop-context';
import { StorefrontWarehouseContext, type StorefrontWarehouse } from './warehouse-context';
import { WarehouseSwitcher } from './WarehouseSwitcher';

const SHOP = 'shop-1';
const wh = (n: number): PublicWarehouse => ({ id: `w${n}`, shopId: SHOP, name: `Склад ${n}`, address: null, description: null, sortOrder: n, isActive: true });
const THREE = [wh(1), wh(2), wh(3)];

function mount({ lines = 0, select = vi.fn() }: { lines?: number; select?: StorefrontWarehouse['select'] } = {}) {
  for (let i = 0; i < lines; i += 1) {
    cartStore.add(SHOP, { variantId: `v${i}`, productId: `p${i}`, name: `Товар ${i}`, variantLabel: '', unitPriceMinor: 100, imagePath: null, maxQuantity: 99 }, 1);
  }
  const value: StorefrontWarehouse = { warehouseId: 'w2', warehouse: THREE[1]!, warehouses: THREE, canSwitch: true, select };
  const view = render(
    <ShopContext.Provider value={{ id: SHOP } as Shop}>
      <StorefrontWarehouseContext.Provider value={value}>
        <WarehouseSwitcher />
      </StorefrontWarehouseContext.Provider>
    </ShopContext.Provider>,
  );
  return { select, ...view };
}

const scrollTo = vi.fn();
beforeEach(() => {
  cartStore._resetCache();
  scrollTo.mockReset();
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
});
afterEach(() => vi.restoreAllMocks());

const pick = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
  await user.click(screen.getByTestId('warehouse-switcher'));
  await user.click(await screen.findByRole('radio', { name }));
};
const confirm = () => screen.findByRole('dialog', { name: 'Сменить склад?' });

describe('WarehouseSwitcher with a cart: the window «Сменить склад?»', () => {
  it('another warehouse and lines in the cart: the sheet closes, the window opens, nothing is applied yet', async () => {
    const user = userEvent.setup();
    const { select } = mount({ lines: 2 });
    await pick(user, /Склад 3/);
    const dialog = await confirm();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Склад' })).not.toBeInTheDocument());
    expect(select).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(within(dialog).getByText('Корзина привязана к складу. Проверим наличие на «Склад 3»: чего нет — уберём, чего меньше — уменьшим.')).toBeInTheDocument();
  });

  it('the window: a title, a description, two buttons of 44 px (Сменить, Остаться), no cross, not in a portal, glass tokens', async () => {
    const user = userEvent.setup();
    const { container } = mount({ lines: 1 });
    await pick(user, /Склад 1/);
    const dialog = await confirm();
    expect(container.contains(dialog)).toBe(true);
    expect(dialog.className).toContain('glass-sheet');
    expect(dialog.className).toContain('max-w-sm');
    expect(dialog.className).toContain('rounded-(--sf-radius-panel)');
    expect(dialog.className).toContain('z-50');
    const buttons = within(dialog).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Сменить', 'Остаться']);
    for (const b of buttons) {
      expect(b.className).toContain('h-11');
      expect(b.className).toContain('w-full');
    }
    expect(within(dialog).queryByRole('button', { name: 'Закрыть' })).not.toBeInTheDocument();
    expect(dialog).toHaveAccessibleDescription(/Проверим наличие на «Склад 1»/);
  });

  it('«Остаться»: closes, the warehouse stays, nothing scrolls, the focus is on the button of the warehouse', async () => {
    const user = userEvent.setup();
    const { select } = mount({ lines: 1 });
    await pick(user, /Склад 3/);
    const dialog = await confirm();
    await user.click(within(dialog).getByRole('button', { name: 'Остаться' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(select).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('warehouse-switcher')).toHaveFocus());
  });

  it('Esc does the same as «Остаться»', async () => {
    const user = userEvent.setup();
    const { select } = mount({ lines: 1 });
    await pick(user, /Склад 3/);
    await confirm();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(select).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('warehouse-switcher')).toHaveFocus());
  });

  it('the dimmed background does the same as «Остаться»', async () => {
    const user = userEvent.setup();
    const { select } = mount({ lines: 1 });
    await pick(user, /Склад 3/);
    await confirm();
    const overlay = document.querySelector('[data-slot="dialog-overlay"]') as HTMLElement;
    await user.click(overlay);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(select).not.toHaveBeenCalled();
  });

  it('«Сменить»: select with the new id exactly once, one scroll to the top, the window closes, the focus returns to the button', async () => {
    const user = userEvent.setup();
    const { select } = mount({ lines: 3 });
    await pick(user, /Склад 3/);
    const dialog = await confirm();
    await user.click(within(dialog).getByRole('button', { name: 'Сменить' }));
    expect(select).toHaveBeenCalledExactlyOnceWith('w3');
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByTestId('warehouse-switcher')).toHaveFocus());
  });

  it('the safe choice has the focus when the window opens', async () => {
    const user = userEvent.setup();
    mount({ lines: 1 });
    await pick(user, /Склад 3/);
    const dialog = await confirm();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Остаться' })).toHaveFocus());
  });

  it('keyboard: Tab goes between the two buttons only (the page behind is out of reach)', async () => {
    const user = userEvent.setup();
    mount({ lines: 1 });
    await pick(user, /Склад 3/);
    const dialog = await confirm();
    const stay = within(dialog).getByRole('button', { name: 'Остаться' });
    const change = within(dialog).getByRole('button', { name: 'Сменить' });
    await waitFor(() => expect(stay).toHaveFocus());
    await user.tab();
    expect(change).toHaveFocus();
    await user.tab();
    expect(stay).toHaveFocus();
  });
});

describe('WarehouseSwitcher without lines in the cart: as in 0052, no window', () => {
  it('empty cart: select at once, one scroll, no window', async () => {
    const user = userEvent.setup();
    const { select } = mount({ lines: 0 });
    await pick(user, /Склад 3/);
    expect(select).toHaveBeenCalledExactlyOnceWith('w3');
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Сменить склад?' })).not.toBeInTheDocument();
  });

  it('the same warehouse with lines in the cart: nothing to ask, nothing scrolls', async () => {
    const user = userEvent.setup();
    const { select } = mount({ lines: 2 });
    await pick(user, /Склад 2/);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByText('Сменить склад?')).not.toBeInTheDocument();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(select).toHaveBeenCalledWith('w2');
  });

  it('the cart of ANOTHER shop does not count', async () => {
    cartStore.add('another-shop', { variantId: 'x', productId: 'x', name: 'x', variantLabel: '', unitPriceMinor: 1, imagePath: null, maxQuantity: 9 }, 1);
    const user = userEvent.setup();
    const { select } = mount({ lines: 0 });
    await pick(user, /Склад 3/);
    expect(select).toHaveBeenCalledExactlyOnceWith('w3');
    expect(screen.queryByText('Сменить склад?')).not.toBeInTheDocument();
  });
});
