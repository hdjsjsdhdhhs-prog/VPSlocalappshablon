import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicWarehouse } from '@/domain/warehouses';
import { StorefrontWarehouseContext, type StorefrontWarehouse } from './warehouse-context';
import { WarehouseSwitcher } from './WarehouseSwitcher';

const wh = (n: number): PublicWarehouse => ({ id: `w${n}`, shopId: 'shop-1', name: `Склад ${n}`, address: null, description: null, sortOrder: n, isActive: true });
const THREE = [wh(1), wh(2), wh(3)];

function mount(select = vi.fn()) {
  const value: StorefrontWarehouse = { warehouseId: 'w2', warehouse: THREE[1]!, warehouses: THREE, canSwitch: true, select };
  render(
    <StorefrontWarehouseContext.Provider value={value}>
      <WarehouseSwitcher />
    </StorefrontWarehouseContext.Provider>,
  );
  return select;
}

const scrollTo = vi.fn();
beforeEach(() => {
  scrollTo.mockReset();
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
});
afterEach(() => vi.unstubAllGlobals());

describe('WarehouseSwitcher: the page goes back to the top when the warehouse changes', () => {
  it('another warehouse: select once, the sheet closes, the window scrolls to the top once', async () => {
    const user = userEvent.setup();
    const select = mount();
    await user.click(screen.getByTestId('warehouse-switcher'));
    await user.click(await screen.findByRole('radio', { name: /Склад 3/ }));
    expect(select).toHaveBeenCalledExactlyOnceWith('w3');
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('the same warehouse again: the sheet closes, nothing scrolls', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByTestId('warehouse-switcher'));
    await user.click(await screen.findByRole('radio', { name: /Склад 2/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('closing the sheet without a choice (Esc) does not scroll', async () => {
    const user = userEvent.setup();
    const select = mount();
    await user.click(screen.getByTestId('warehouse-switcher'));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(select).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('smooth by default, without animation when the buyer asks for reduced motion', async () => {
    const user = userEvent.setup();
    const matches = { value: false };
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') && matches.value, media: q, addEventListener() {}, removeEventListener() {} }));
    mount();
    await user.click(screen.getByTestId('warehouse-switcher'));
    await user.click(await screen.findByRole('radio', { name: /Склад 1/ }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    matches.value = true;
    await user.click(screen.getByTestId('warehouse-switcher'));
    await user.click(await screen.findByRole('radio', { name: /Склад 3/ }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'auto' });
  });
});
