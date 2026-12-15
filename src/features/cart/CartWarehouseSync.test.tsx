import { act, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StockStatus } from '@/domain/stock';
import type { PublicWarehouse } from '@/domain/warehouses';
import { StorefrontWarehouseContext, WAREHOUSE_OFF, type StorefrontWarehouse } from '@/features/storefront/warehouses/warehouse-context';
import { _resetCartNotices, useCartFitting, useCartNotice } from './cart-notice';
import { cartStore, type CartLine } from './cart-store';
import { CartWarehouseSync } from './CartWarehouseSync';
import { cartWarehouseStorageKey, readCartWarehouse, writeCartWarehouse } from './cart-warehouse';

const api = vi.hoisted(() => ({ fetchWarehouseStatuses: vi.fn() }));
vi.mock('@/features/storefront/warehouses/api', () => api);

const SHOP = 'shop-1';
const wh = (n: number): PublicWarehouse => ({ id: `w${n}`, shopId: SHOP, name: `Склад ${n}`, address: null, description: null, sortOrder: n, isActive: true });
const ctx = (n: number): StorefrontWarehouse => ({ warehouseId: `w${n}`, warehouse: wh(n), warehouses: [wh(1), wh(2), wh(3)], canSwitch: true, select: () => {} });
const line = (id: string, quantity: number): CartLine => ({
  variantId: id,
  productId: `p-${id}`,
  name: `Товар ${id}`,
  variantLabel: '',
  unitPriceMinor: 10_000,
  imagePath: null,
  quantity,
  maxQuantity: 99,
});
const addLine = (id: string, quantity: number) => cartStore.add(SHOP, line(id, quantity), quantity);
const quantities = () => cartStore.getLines(SHOP).map((l) => [l.variantId, l.quantity]);

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function Probe() {
  const fitting = useCartFitting(SHOP);
  const notice = useCartNotice(SHOP);
  return (
    <>
      <p data-testid="fitting">{String(fitting)}</p>
      <p data-testid="notice">{notice ?? ''}</p>
    </>
  );
}
const tree = (value: StorefrontWarehouse) => (
  <StorefrontWarehouseContext.Provider value={value}>
    <CartWarehouseSync shopId={SHOP} />
    <Probe />
  </StorefrontWarehouseContext.Provider>
);

beforeEach(() => {
  cartStore._resetCache();
  _resetCartNotices();
  api.fetchWarehouseStatuses.mockReset().mockResolvedValue({});
});
afterEach(() => vi.restoreAllMocks());

describe('CartWarehouseSync: the rules, one by one', () => {
  it('no warehouse (option off or none active): nothing — no request, the binding stays as it was', () => {
    addLine('a', 2);
    writeCartWarehouse(SHOP, 'w9');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');
    render(tree(WAREHOUSE_OFF));
    expect(api.fetchWarehouseStatuses).not.toHaveBeenCalled();
    expect(readCartWarehouse(SHOP)).toBe('w9');
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  });

  it('an empty cart erases the binding, without a request', () => {
    writeCartWarehouse(SHOP, 'w1');
    render(tree(ctx(1)));
    expect(readCartWarehouse(SHOP)).toBeNull();
    expect(api.fetchWarehouseStatuses).not.toHaveBeenCalled();
  });

  it('the binding is this warehouse: nothing happens (no request, no write)', () => {
    addLine('a', 2);
    writeCartWarehouse(SHOP, 'w1');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    render(tree(ctx(1)));
    expect(api.fetchWarehouseStatuses).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(readCartWarehouse(SHOP)).toBe('w1');
  });

  it('no binding: this warehouse is written WITHOUT a request, the cart is untouched', () => {
    addLine('a', 2);
    render(tree(ctx(2)));
    expect(readCartWarehouse(SHOP)).toBe('w2');
    expect(api.fetchWarehouseStatuses).not.toHaveBeenCalled();
    expect(quantities()).toEqual([['a', 2]]);
    expect(screen.getByTestId('notice')).toBeEmptyDOMElement();
  });

  it('the binding is another warehouse: ONE request with the warehouse and the variant ids; then the cart is fitted, the binding moves, the notice appears', async () => {
    addLine('a', 1);
    addLine('b', 6);
    addLine('c', 2);
    writeCartWarehouse(SHOP, 'w1');
    const answer = deferred<Record<string, StockStatus>>();
    api.fetchWarehouseStatuses.mockReturnValue(answer.promise);
    render(tree(ctx(2)));
    expect(api.fetchWarehouseStatuses).toHaveBeenCalledExactlyOnceWith('w2', ['a', 'b', 'c']);
    expect(screen.getByTestId('fitting')).toHaveTextContent('true');
    expect(readCartWarehouse(SHOP)).toBe('w1');
    await act(async () => answer.resolve({ b: 'low_stock', c: 'in_stock' }));
    expect(quantities()).toEqual([
      ['b', 2],
      ['c', 2],
    ]);
    expect(readCartWarehouse(SHOP)).toBe('w2');
    expect(screen.getByTestId('fitting')).toHaveTextContent('false');
    expect(screen.getByTestId('notice')).toHaveTextContent('На складе «Склад 2» нет части товаров: убрано позиций — 1, уменьшено — 1. Проверьте корзину.');
    expect(api.fetchWarehouseStatuses).toHaveBeenCalledTimes(1);
  });

  it('everything is available there: the binding moves, the cart is as it was, and there is no notice', async () => {
    addLine('a', 3);
    writeCartWarehouse(SHOP, 'w1');
    api.fetchWarehouseStatuses.mockResolvedValue({ a: 'in_stock' });
    render(tree(ctx(2)));
    await waitFor(() => expect(readCartWarehouse(SHOP)).toBe('w2'));
    expect(quantities()).toEqual([['a', 3]]);
    expect(screen.getByTestId('notice')).toBeEmptyDOMElement();
    expect(screen.getByTestId('fitting')).toHaveTextContent('false');
  });

  it('nothing of the cart is there: the cart becomes empty, the binding is erased, the notice says so', async () => {
    addLine('a', 1);
    writeCartWarehouse(SHOP, 'w1');
    api.fetchWarehouseStatuses.mockResolvedValue({});
    render(tree(ctx(2)));
    await waitFor(() => expect(screen.getByTestId('notice')).toHaveTextContent('На складе «Склад 2» нет этих товаров — корзина пуста.'));
    expect(quantities()).toEqual([]);
    expect(readCartWarehouse(SHOP)).toBeNull();
  });

  it('the next fitting replaces the previous notice; a fitting with no change removes it', async () => {
    addLine('a', 1);
    addLine('b', 1);
    writeCartWarehouse(SHOP, 'w1');
    api.fetchWarehouseStatuses.mockResolvedValueOnce({ b: 'in_stock' });
    const view = render(tree(ctx(2)));
    await waitFor(() => expect(screen.getByTestId('notice')).toHaveTextContent('убрано позиций — 1'));
    api.fetchWarehouseStatuses.mockResolvedValueOnce({ b: 'in_stock' });
    view.rerender(tree(ctx(3)));
    await waitFor(() => expect(readCartWarehouse(SHOP)).toBe('w3'));
    expect(screen.getByTestId('notice')).toBeEmptyDOMElement();
  });
});

describe('CartWarehouseSync: the moving parts', () => {
  it('a STALE answer (the buyer moved on to a third warehouse) is dropped; the newest request decides', async () => {
    addLine('a', 1);
    addLine('b', 1);
    writeCartWarehouse(SHOP, 'w1');
    const first = deferred<Record<string, StockStatus>>();
    const second = deferred<Record<string, StockStatus>>();
    api.fetchWarehouseStatuses.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const view = render(tree(ctx(2)));
    view.rerender(tree(ctx(3)));
    expect(api.fetchWarehouseStatuses.mock.calls.map((c) => c[0])).toEqual(['w2', 'w3']);
    // the answer for w2 arrives first: it would remove everything, but nobody is at w2 any more
    await act(async () => first.resolve({}));
    expect(quantities()).toEqual([['a', 1], ['b', 1]]);
    expect(readCartWarehouse(SHOP)).toBe('w1');
    expect(screen.getByTestId('fitting')).toHaveTextContent('true');
    await act(async () => second.resolve({ a: 'in_stock', b: 'in_stock' }));
    expect(quantities()).toEqual([['a', 1], ['b', 1]]);
    expect(readCartWarehouse(SHOP)).toBe('w3');
    expect(screen.getByTestId('fitting')).toHaveTextContent('false');
  });

  it('back to the warehouse of the binding while the request runs: its answer is dropped, nothing changes', async () => {
    addLine('a', 1);
    writeCartWarehouse(SHOP, 'w1');
    const answer = deferred<Record<string, StockStatus>>();
    api.fetchWarehouseStatuses.mockReturnValue(answer.promise);
    const view = render(tree(ctx(2)));
    expect(screen.getByTestId('fitting')).toHaveTextContent('true');
    view.rerender(tree(ctx(1)));
    expect(screen.getByTestId('fitting')).toHaveTextContent('false');
    await act(async () => answer.resolve({}));
    expect(quantities()).toEqual([['a', 1]]);
    expect(readCartWarehouse(SHOP)).toBe('w1');
    expect(screen.getByTestId('notice')).toBeEmptyDOMElement();
  });

  it('a failed request: the cart is left whole, the binding moves anyway, the notice says the check failed', async () => {
    addLine('a', 4);
    writeCartWarehouse(SHOP, 'w1');
    api.fetchWarehouseStatuses.mockRejectedValue(new Error('offline'));
    render(tree(ctx(2)));
    await waitFor(() => expect(readCartWarehouse(SHOP)).toBe('w2'));
    expect(quantities()).toEqual([['a', 4]]);
    expect(screen.getByTestId('notice')).toHaveTextContent('Не удалось проверить наличие на складе «Склад 2». Магазин проверит корзину при оформлении.');
    expect(screen.getByTestId('fitting')).toHaveTextContent('false');
    expect(api.fetchWarehouseStatuses).toHaveBeenCalledTimes(1);
  });

  it('a line added while the request ran is not touched (it was not asked about); the others are fitted', async () => {
    addLine('a', 1);
    writeCartWarehouse(SHOP, 'w1');
    const answer = deferred<Record<string, StockStatus>>();
    api.fetchWarehouseStatuses.mockReturnValue(answer.promise);
    render(tree(ctx(2)));
    act(() => {
      addLine('late', 5);
    });
    await act(async () => answer.resolve({}));
    expect(quantities()).toEqual([['late', 5]]);
    expect(readCartWarehouse(SHOP)).toBe('w2');
    // the cart changed meanwhile, but the request for w2 was not started a second time
    expect(api.fetchWarehouseStatuses).toHaveBeenCalledTimes(1);
  });

  it('the buyer empties the cart while the request runs: the binding is not written, the answer changes nothing', async () => {
    addLine('a', 1);
    writeCartWarehouse(SHOP, 'w1');
    const answer = deferred<Record<string, StockStatus>>();
    api.fetchWarehouseStatuses.mockReturnValue(answer.promise);
    render(tree(ctx(2)));
    act(() => cartStore.clear(SHOP));
    expect(readCartWarehouse(SHOP)).toBeNull();
    await act(async () => answer.resolve({}));
    expect(quantities()).toEqual([]);
    expect(readCartWarehouse(SHOP)).toBeNull();
    expect(screen.getByTestId('fitting')).toHaveTextContent('false');
  });

  it('under StrictMode (the effect runs twice) the request is sent once', async () => {
    addLine('a', 1);
    writeCartWarehouse(SHOP, 'w1');
    api.fetchWarehouseStatuses.mockResolvedValue({ a: 'in_stock' });
    render(<StrictMode>{tree(ctx(2))}</StrictMode>);
    await waitFor(() => expect(readCartWarehouse(SHOP)).toBe('w2'));
    expect(api.fetchWarehouseStatuses).toHaveBeenCalledTimes(1);
  });

  it('a storage that refuses does not break the component', async () => {
    addLine('a', 1);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key) => {
      if (key === cartWarehouseStorageKey(SHOP)) throw new Error('denied');
      return null;
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key) => {
      if (key === cartWarehouseStorageKey(SHOP)) throw new Error('denied');
    });
    expect(() => render(tree(ctx(1)))).not.toThrow();
    expect(api.fetchWarehouseStatuses).not.toHaveBeenCalled();
  });
});
