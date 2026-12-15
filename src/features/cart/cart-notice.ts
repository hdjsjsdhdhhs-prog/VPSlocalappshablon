import { useSyncExternalStore } from 'react';

/**
 * Two tiny in-memory stores per shop (nothing is persisted: a notice is about what just happened, and a fitting runs in this page):
 *  - the NOTICE shown at the top of the cart after the cart was fitted to another warehouse (text or null);
 *  - the FITTING flag: true while the stock of the new warehouse is being read, so the checkout button waits.
 * Built like cart-store: `useSyncExternalStore` over a map of listeners.
 */
type Listener = () => void;

function createStore<T>(initial: T) {
  const listeners = new Map<string, Set<Listener>>();
  const values = new Map<string, T>();
  const get = (shopId: string): T => (values.has(shopId) ? (values.get(shopId) as T) : initial);
  return {
    get,
    set(shopId: string, value: T): void {
      if (Object.is(get(shopId), value)) return;
      if (Object.is(value, initial)) values.delete(shopId);
      else values.set(shopId, value);
      listeners.get(shopId)?.forEach((l) => l());
    },
    subscribe(shopId: string, listener: Listener): () => void {
      let set = listeners.get(shopId);
      if (!set) listeners.set(shopId, (set = new Set()));
      set.add(listener);
      return () => set.delete(listener);
    },
    reset(): void {
      values.clear();
    },
  };
}

const notices = createStore<string | null>(null);
const fitting = createStore<boolean>(false);

/** Replaces the notice of the shop (the next fitting replaces the previous one). */
export function setCartNotice(shopId: string, message: string): void {
  notices.set(shopId, message);
}

export function dismissCartNotice(shopId: string): void {
  notices.set(shopId, null);
}

export function useCartNotice(shopId: string): string | null {
  return useSyncExternalStore(
    (l) => notices.subscribe(shopId, l),
    () => notices.get(shopId),
    () => notices.get(shopId),
  );
}

export function setCartFitting(shopId: string, value: boolean): void {
  fitting.set(shopId, value);
}

/** True while the cart is being checked against the stock of the new warehouse. */
export function useCartFitting(shopId: string): boolean {
  return useSyncExternalStore(
    (l) => fitting.subscribe(shopId, l),
    () => fitting.get(shopId),
    () => fitting.get(shopId),
  );
}

/** Test helper. */
export function _resetCartNotices(): void {
  notices.reset();
  fitting.reset();
}
