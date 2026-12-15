import { describe, expect, it } from 'vitest';
import { checkoutRequestHash, checkoutRequestPayload, sha256Hex, type CheckoutHashInput } from './checkout-request-hash';

const A = '0b5f6f3e-2f3c-4a53-9d0e-1a1a1a1a1a01';
const B = 'f1d2c3b4-a596-4877-8695-a4b3c2d1e0f9';
const W1 = '9c8d7e6f-1111-4222-8333-444455556666';
const W2 = '9c8d7e6f-1111-4222-8333-444455557777';

const pickup: CheckoutHashInput = {
  shopSlug: 'mint-shop',
  items: [
    { variantId: B, quantity: 1 },
    { variantId: A, quantity: 2 },
  ],
  method: 'pickup',
  address: null,
  comment: '',
  currency: 'RUB',
};
const delivery: CheckoutHashInput = { ...pickup, method: 'delivery', address: 'ул. Ленина, 1', comment: 'позвоните' };

describe('checkout request hash', () => {
  // The two literals below were produced by the code that existed BEFORE warehouses (the same JSON.stringify of the six keys,
  // items sorted by variant id) and hashed with SHA-256: a request without a warehouse must keep hashing exactly like this.
  it('a request without a warehouse hashes byte for byte as before warehouses existed', async () => {
    expect(checkoutRequestPayload(pickup)).toBe(
      `{"s":"mint-shop","i":[["${A}",2],["${B}",1]],"f":"pickup","a":null,"c":"","cur":"RUB"}`,
    );
    expect(await checkoutRequestHash(pickup)).toBe('699cba4dace9f50dc1c049a12fc355bd7be7e9397b99b905c8890b3989084513');
    expect(await checkoutRequestHash(delivery)).toBe('8778e024b18914fbf3b981b5fbe9221458fec862b4bc408e2ee3b3677239a70f');
  });

  it('null, undefined and an absent warehouse are the same request (an old client and a shop without the option)', async () => {
    const plain = await checkoutRequestHash(pickup);
    expect(await checkoutRequestHash({ ...pickup, warehouseId: null })).toBe(plain);
    expect(await checkoutRequestHash({ ...pickup, warehouseId: undefined })).toBe(plain);
    expect(checkoutRequestPayload({ ...pickup, warehouseId: null })).not.toContain('"w"');
  });

  it('a named warehouse is part of the request: another warehouse, or none, is another request', async () => {
    const withW1 = await checkoutRequestHash({ ...pickup, warehouseId: W1 });
    expect(checkoutRequestPayload({ ...pickup, warehouseId: W1 })).toBe(
      `{"s":"mint-shop","i":[["${A}",2],["${B}",1]],"f":"pickup","a":null,"c":"","cur":"RUB","w":"${W1}"}`,
    );
    expect(withW1).not.toBe(await checkoutRequestHash(pickup));
    expect(withW1).not.toBe(await checkoutRequestHash({ ...pickup, warehouseId: W2 }));
    expect(withW1).toBe(await checkoutRequestHash({ ...pickup, warehouseId: W1 }));
  });

  it('the case of the warehouse id does not matter; the order of cart lines does not matter', async () => {
    expect(await checkoutRequestHash({ ...pickup, warehouseId: W1.toUpperCase() })).toBe(await checkoutRequestHash({ ...pickup, warehouseId: W1 }));
    expect(await checkoutRequestHash({ ...pickup, items: [...pickup.items].reverse() })).toBe(await checkoutRequestHash(pickup));
  });

  it('sha256Hex is the plain lowercase hex SHA-256', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
