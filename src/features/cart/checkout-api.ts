import { parseOrderWarehouse } from '@/domain/warehouses';
import { functionsUrl } from '@/lib/supabase';
import { env } from '@/lib/env';
import type { CartLine } from './cart-store';
import type { CheckoutFulfillment } from './checkout-schema';

export interface OrderItemDto {
  id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  variant_label: string;
  flavor: string | null;
  color: string | null;
  /** Price charged for one unit (snapshot taken by the server when the order was created). */
  unit_price_minor: number;
  /** List price of the unit when it was sold with a discount; null / absent otherwise and for older orders. */
  original_unit_price_minor?: number | null;
  quantity: number;
  line_total_minor: number;
}

export interface OrderDto {
  id: string;
  shop_id: string;
  order_number: number;
  status: string;
  currency: string;
  total_minor: number;
  /** Legacy orders only (the form no longer asks for a name/phone). */
  contact_name: string | null;
  contact_phone: string | null;
  comment: string | null;
  fulfillment_method: 'delivery' | 'pickup' | null;
  delivery_address: string | null;
  is_test: boolean;
  created_at: string;
  items: OrderItemDto[];
  /** Only an order placed at a warehouse has these two (order_to_json): the id and the SNAPSHOT of the name and address at that moment. */
  warehouse_id?: string | null;
  warehouse?: { name: string; address: string | null } | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: unknown,
  ) {
    super(code);
  }
}

export async function callFunction<T>(name: string, initData: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(functionsUrl(name), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.supabaseAnonKey,
        Authorization: `Bearer ${env.supabaseAnonKey}`,
        'X-Telegram-Init-Data': initData,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'network_error', null);
  }
  const json = (await res.json().catch(() => null)) as { error?: { code: string; details: unknown } } | null;
  if (!res.ok) throw new ApiError(res.status, json?.error?.code ?? 'unknown_error', json?.error?.details ?? null);
  return json as T;
}

export interface CheckoutInput {
  shopSlug: string;
  currency: string;
  idempotencyKey: string;
  lines: readonly CartLine[];
  expectedTotalMinor: number;
  fulfillment: CheckoutFulfillment;
  comment: string;
  /** The warehouse the buyer shops at; absent / null for a shop without the option (then the body has no such key at all). */
  warehouseId?: string | null;
}

export function submitCheckout(initData: string, input: CheckoutInput) {
  return callFunction<{ replayed: boolean; order: OrderDto }>('checkout', initData, {
    shopSlug: input.shopSlug,
    currency: input.currency,
    idempotencyKey: input.idempotencyKey,
    expectedTotalMinor: input.expectedTotalMinor,
    items: input.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
    fulfillment: input.fulfillment,
    comment: input.comment,
    // Last, and only when there is one: the body of a shop without the option stays what it always was.
    ...(input.warehouseId ? { warehouseId: input.warehouseId } : {}),
  });
}

/**
 * «Склад: <название>» (+ the address after `separator`) for an order placed at a warehouse, from the SNAPSHOT in the order itself
 * (never the live warehouse), or null for an order without one. The screen after the checkout and the order card share it.
 */
export function orderWarehouseLine(order: unknown, separator: ', ' | ' · '): string | null {
  const warehouse = parseOrderWarehouse(order);
  if (!warehouse) return null;
  return `Склад: ${warehouse.name}${warehouse.address ? `${separator}${warehouse.address}` : ''}`;
}

export function fetchMyOrders(initData: string, shopSlug: string) {
  return callFunction<{ user: { id: number; first_name: string | null; username: string | null }; orders: OrderDto[] }>(
    'my-orders',
    initData,
    { shopSlug },
  );
}

/**
 * One idempotency key per (shop, cart content). Retrying the same cart (e.g. after a timeout)
 * reuses the key, so the server returns the original order instead of creating a duplicate.
 */
export function checkoutKeyFor(
  shopId: string,
  lines: readonly CartLine[],
  order: Pick<CheckoutInput, 'fulfillment' | 'comment'>,
  warehouseId?: string | null,
): string {
  // Must cover everything the server hashes (items + fulfillment + comment + the warehouse when named), otherwise a retry with an
  // edited address/comment/warehouse would reuse the key and be rejected as idempotency_conflict.
  const fingerprint = JSON.stringify([
    [...lines].map((l) => `${l.variantId}:${l.quantity}`).sort(),
    order.fulfillment.method,
    order.fulfillment.method === 'delivery' ? order.fulfillment.address.trim() : null,
    order.comment.trim(),
    // Last and only when named: without a warehouse the fingerprint, and so the stored key, is the old one.
    ...(warehouseId ? [warehouseId] : []),
  ]);
  const storageKey = `tma-checkout-key:${shopId}`;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as { f: string; k: string } | null;
    if (saved?.f === fingerprint) return saved.k;
    const k = crypto.randomUUID();
    sessionStorage.setItem(storageKey, JSON.stringify({ f: fingerprint, k }));
    return k;
  } catch {
    return crypto.randomUUID();
  }
}

export function clearCheckoutKey(shopId: string): void {
  try {
    sessionStorage.removeItem(`tma-checkout-key:${shopId}`);
  } catch {
    /* ignore */
  }
}
