// Request hash of the checkout Edge Function (runtime-agnostic: Deno and Node have the same Web Crypto).
// The hash is stored with the order (orders.request_hash) and compared on an idempotent replay: the same key with another
// request is idempotency_conflict. The payload layout is therefore a CONTRACT: a request that does not name a warehouse must
// hash exactly as it did before warehouses existed (a retry started before a release and repeated after it must be a replay,
// not a conflict), so the warehouse field `w` is appended ONLY when a warehouse is named.

export interface CheckoutHashInput {
  shopSlug: string;
  items: ReadonlyArray<{ variantId: string; quantity: number }>;
  method: 'delivery' | 'pickup';
  address: string | null;
  comment: string;
  currency: string;
  /** The warehouse the buyer chose; absent / null for a shop without the option (and for older clients). */
  warehouseId?: string | null;
}

/** The exact string that is hashed. Items are sorted by variant id, so the order of the cart lines does not matter. */
export function checkoutRequestPayload(input: CheckoutHashInput): string {
  const canonicalItems = input.items
    .map((i) => [i.variantId, i.quantity] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify({
    s: input.shopSlug,
    i: canonicalItems,
    f: input.method,
    a: input.address,
    c: input.comment,
    cur: input.currency,
    ...(input.warehouseId ? { w: input.warehouseId.toLowerCase() } : {}),
  });
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function checkoutRequestHash(input: CheckoutHashInput): Promise<string> {
  return sha256Hex(checkoutRequestPayload(input));
}
