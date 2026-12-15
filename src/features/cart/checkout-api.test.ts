import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CartLine } from './cart-store';
import { checkoutKeyFor, clearCheckoutKey, orderWarehouseLine, submitCheckout } from './checkout-api';

vi.mock('@/lib/supabase', () => ({ functionsUrl: (name: string) => `https://fn.test/${name}` }));
vi.mock('@/lib/env', () => ({ env: { supabaseAnonKey: 'anon-test-key' } }));

const line = (id: string, quantity: number): CartLine => ({
  variantId: id,
  productId: `p-${id}`,
  name: id,
  variantLabel: '',
  unitPriceMinor: 10_000,
  imagePath: null,
  quantity,
  maxQuantity: 99,
});
const LINES = [line('v1', 2), line('v2', 1)];
const PICKUP = { fulfillment: { method: 'pickup' } as const, comment: 'hi' };
const DELIVERY = { fulfillment: { method: 'delivery', address: ' Street 1 ' } as const, comment: ' hi ' };

/** The request body and the stored fingerprint of a shop WITHOUT a warehouse, taken from the code BEFORE this task (constants «до»). */
const BODY_BEFORE =
  '{"shopSlug":"demo","currency":"RUB","idempotencyKey":"k-1","expectedTotalMinor":30000,"items":[{"variantId":"v1","quantity":2},{"variantId":"v2","quantity":1}],"fulfillment":{"method":"pickup"},"comment":"hi"}';
const FINGERPRINT_BEFORE = '[["v1:2","v2:1"],"delivery","Street 1","hi"]';

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ replayed: false, order: {} }) });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const sentBody = () => (fetchMock.mock.calls[0]![1] as { body: string }).body;
const base = { shopSlug: 'demo', currency: 'RUB', idempotencyKey: 'k-1', lines: LINES, expectedTotalMinor: 30_000, ...PICKUP };

describe('submitCheckout: the body', () => {
  it('without a warehouse the body is, byte for byte, the one that was sent before warehouses existed', async () => {
    await submitCheckout('init', base);
    expect(sentBody()).toBe(BODY_BEFORE);
  });

  it.each([null, undefined])('a warehouse of %s adds no key', async (warehouseId) => {
    await submitCheckout('init', { ...base, warehouseId });
    expect(sentBody()).toBe(BODY_BEFORE);
    expect(sentBody()).not.toContain('warehouseId');
  });

  it('with a warehouse the key comes last and nothing else changes', async () => {
    await submitCheckout('init', { ...base, warehouseId: 'w-2' });
    expect(sentBody()).toBe(`${BODY_BEFORE.slice(0, -1)},"warehouseId":"w-2"}`);
  });
});

describe('checkoutKeyFor', () => {
  const stored = () => JSON.parse(sessionStorage.getItem('tma-checkout-key:shop-1')!) as { f: string; k: string };

  it('without a warehouse the fingerprint is the old one', () => {
    checkoutKeyFor('shop-1', LINES, DELIVERY);
    expect(stored().f).toBe(FINGERPRINT_BEFORE);
    sessionStorage.clear();
    checkoutKeyFor('shop-1', LINES, DELIVERY, null);
    expect(stored().f).toBe(FINGERPRINT_BEFORE);
  });

  it('the same cart gives the same key again', () => {
    expect(checkoutKeyFor('shop-1', LINES, DELIVERY)).toBe(checkoutKeyFor('shop-1', LINES, DELIVERY));
  });

  it('with a warehouse the fingerprint grows by its id (last), the key differs from the one without, and is stable on a retry', () => {
    const without = checkoutKeyFor('shop-1', LINES, DELIVERY);
    const first = checkoutKeyFor('shop-1', LINES, DELIVERY, 'w-2');
    expect(stored().f).toBe(`${FINGERPRINT_BEFORE.slice(0, -1)},"w-2"]`);
    expect(first).not.toBe(without);
    expect(checkoutKeyFor('shop-1', LINES, DELIVERY, 'w-2')).toBe(first);
  });

  it('another warehouse is another key (the server hashes the warehouse too)', () => {
    const a = checkoutKeyFor('shop-1', LINES, DELIVERY, 'w-1');
    const b = checkoutKeyFor('shop-1', LINES, DELIVERY, 'w-2');
    expect(a).not.toBe(b);
  });

  it('clearCheckoutKey still forgets the key', () => {
    checkoutKeyFor('shop-1', LINES, DELIVERY, 'w-2');
    clearCheckoutKey('shop-1');
    expect(sessionStorage.getItem('tma-checkout-key:shop-1')).toBeNull();
  });
});

describe('orderWarehouseLine', () => {
  it('«Склад: <название>» with the address after the separator', () => {
    const order = { warehouse: { name: 'Склад на Заводской', address: 'ул. Заводская, 5' } };
    expect(orderWarehouseLine(order, ', ')).toBe('Склад: Склад на Заводской, ул. Заводская, 5');
    expect(orderWarehouseLine(order, ' · ')).toBe('Склад: Склад на Заводской · ул. Заводская, 5');
  });

  it('without an address only the name', () => {
    expect(orderWarehouseLine({ warehouse: { name: 'Основной', address: null } }, ', ')).toBe('Склад: Основной');
    expect(orderWarehouseLine({ warehouse: { name: 'Основной', address: '  ' } }, ' · ')).toBe('Склад: Основной');
  });

  it('an order without a warehouse (or with a nameless one) gives null', () => {
    expect(orderWarehouseLine({}, ', ')).toBeNull();
    expect(orderWarehouseLine({ warehouse_id: null, warehouse: null }, ', ')).toBeNull();
    expect(orderWarehouseLine({ warehouse: { name: '  ', address: 'x' } }, ', ')).toBeNull();
    expect(orderWarehouseLine(null, ', ')).toBeNull();
  });

  it('reads the snapshot of the order, never anything live', () => {
    expect(orderWarehouseLine({ warehouse_snapshot: { name: 'Снимок', address: null }, warehouse: { name: 'Другой', address: null } }, ', ')).toBe('Склад: Снимок');
  });
});
