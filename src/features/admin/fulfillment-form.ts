import type { AdminShop } from './api';
import { isFormDirty } from './form-utils';

/** «Склады и получение»: the ways a buyer can receive an order. */
export interface FulfillmentFormState {
  delivery_enabled: boolean;
  pickup_enabled: boolean;
  pickup_instructions: string;
}

export const PICKUP_INSTRUCTIONS_MAX = 1000;

export function fulfillmentFormFromShop(shop: Pick<AdminShop, 'delivery_enabled' | 'pickup_enabled' | 'pickup_instructions'>): FulfillmentFormState {
  return { delivery_enabled: shop.delivery_enabled, pickup_enabled: shop.pickup_enabled, pickup_instructions: shop.pickup_instructions };
}

export function isFulfillmentFormDirty(form: FulfillmentFormState, saved: FulfillmentFormState): boolean {
  return isFormDirty(form, saved);
}

/** Both ways off: checkout cannot work. The page warns; saving stays possible (the server decides). */
export function hasNoFulfillment(form: FulfillmentFormState): boolean {
  return !form.delivery_enabled && !form.pickup_enabled;
}

/** The patch for `updateShopSettings`: only the three fulfillment columns. */
export function buildFulfillmentPatch(form: FulfillmentFormState): FulfillmentFormState {
  const pickupInstructions = form.pickup_instructions.trim();
  if (pickupInstructions.length > PICKUP_INSTRUCTIONS_MAX) throw new Error('Инструкция по самовывозу: не длиннее 1000 символов');
  return { delivery_enabled: form.delivery_enabled, pickup_enabled: form.pickup_enabled, pickup_instructions: pickupInstructions };
}
