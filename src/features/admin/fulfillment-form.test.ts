import { describe, expect, it } from 'vitest';
import type { AdminShop } from './api';
import { buildFulfillmentPatch, fulfillmentFormFromShop, hasNoFulfillment, isFulfillmentFormDirty } from './fulfillment-form';

const row = (patch: Partial<AdminShop> = {}): AdminShop =>
  ({ delivery_enabled: true, pickup_enabled: false, pickup_instructions: 'Самовывоз по адресу', ...patch }) as AdminShop;

describe('fulfillmentFormFromShop', () => {
  it('значения берутся из строки магазина', () => {
    expect(fulfillmentFormFromShop(row())).toEqual({ delivery_enabled: true, pickup_enabled: false, pickup_instructions: 'Самовывоз по адресу' });
  });
});

describe('isFulfillmentFormDirty', () => {
  const saved = fulfillmentFormFromShop(row());

  it('та же форма — не изменена', () => {
    expect(isFulfillmentFormDirty(fulfillmentFormFromShop(row()), saved)).toBe(false);
  });

  it.each([
    ['доставка', { ...saved, delivery_enabled: false }],
    ['самовывоз', { ...saved, pickup_enabled: true }],
    ['инструкция по самовывозу', { ...saved, pickup_instructions: '' }],
  ])('изменено: %s', (_name, form) => {
    expect(isFulfillmentFormDirty(form, saved)).toBe(true);
  });

  it('сравнивается с ТЕКУЩЕЙ строкой: после сохранения новая строка делает ту же форму чистой', () => {
    const edited = { ...saved, pickup_enabled: true };
    expect(isFulfillmentFormDirty(edited, saved)).toBe(true);
    expect(isFulfillmentFormDirty(edited, fulfillmentFormFromShop(row({ pickup_enabled: true })))).toBe(false);
  });
});

describe('hasNoFulfillment / buildFulfillmentPatch', () => {
  it('предупреждение, когда выключены оба способа', () => {
    expect(hasNoFulfillment({ delivery_enabled: false, pickup_enabled: false, pickup_instructions: '' })).toBe(true);
    expect(hasNoFulfillment({ delivery_enabled: true, pickup_enabled: false, pickup_instructions: '' })).toBe(false);
  });

  it('в патче только три столбца способов получения, инструкция обрезана по краям', () => {
    const patch = buildFulfillmentPatch({ delivery_enabled: false, pickup_enabled: true, pickup_instructions: '  ул. Мира, 1  ' });
    expect(patch).toEqual({ delivery_enabled: false, pickup_enabled: true, pickup_instructions: 'ул. Мира, 1' });
    expect(Object.keys(patch).sort()).toEqual(['delivery_enabled', 'pickup_enabled', 'pickup_instructions']);
  });

  it('сохранение при обоих выключенных способах остаётся возможным (как раньше: предупреждение не блокирует)', () => {
    expect(() => buildFulfillmentPatch({ delivery_enabled: false, pickup_enabled: false, pickup_instructions: '' })).not.toThrow();
  });

  it('инструкция длиннее 1000 символов — прежний текст ошибки', () => {
    expect(() => buildFulfillmentPatch({ delivery_enabled: true, pickup_enabled: true, pickup_instructions: 'я'.repeat(1001) })).toThrowError(
      'Инструкция по самовывозу: не длиннее 1000 символов',
    );
    expect(() => buildFulfillmentPatch({ delivery_enabled: true, pickup_enabled: true, pickup_instructions: 'я'.repeat(1000) })).not.toThrow();
  });
});
