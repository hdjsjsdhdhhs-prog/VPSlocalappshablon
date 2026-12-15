import { describe, expect, it } from 'vitest';
import type { Warehouse } from '@/domain/warehouses';
import {
  charCount,
  counterState,
  DEFAULT_WAREHOUSE_NAME,
  DELETE_HINT,
  describeWarehouseError,
  DISABLE_WAREHOUSES_DIALOG,
  ENABLE_WAREHOUSES_DIALOG,
  enableWarehousesDialog,
  moveWarehouse,
  normalizeWarehouseDraft,
  validateWarehouseDraft,
  warehouseActions,
  warehouseTileStatus,
  WAREHOUSE_ERROR_FALLBACK,
} from './warehouses-form';

const wh = (id: string, over: Partial<Warehouse> = {}): Warehouse => ({
  id,
  shopId: 's1',
  name: `Склад ${id}`,
  address: null,
  description: null,
  sortOrder: 0,
  isActive: true,
  ...over,
});

const draft = (over: Partial<{ name: string; address: string; description: string }> = {}) => ({
  name: 'Основной склад',
  address: '',
  description: '',
  ...over,
});

describe('normalizeWarehouseDraft', () => {
  it('trims and turns an empty address / hours into null', () => {
    expect(normalizeWarehouseDraft({ name: '  Склад  ', address: '   ', description: '' })).toEqual({
      name: 'Склад',
      address: null,
      description: null,
    });
    expect(normalizeWarehouseDraft({ name: 'А', address: ' ул. 1 ', description: ' Пн–Пт ' })).toEqual({
      name: 'А',
      address: 'ул. 1',
      description: 'Пн–Пт',
    });
  });
});

describe('validateWarehouseDraft', () => {
  it('is null for a good draft, with and without the optional fields', () => {
    expect(validateWarehouseDraft(draft())).toBeNull();
    expect(validateWarehouseDraft(draft({ address: 'ул. Тестовая, 1', description: 'Пн–Пт 10–19' }))).toBeNull();
  });

  it('requires a name (blank counts as empty)', () => {
    expect(validateWarehouseDraft(draft({ name: '' }))).toEqual({ name: 'Введите название.' });
    expect(validateWarehouseDraft(draft({ name: '   ' }))).toEqual({ name: 'Введите название.' });
  });

  it('allows exactly the limits and refuses one more character, after trimming', () => {
    expect(validateWarehouseDraft(draft({ name: 'а'.repeat(60) }))).toBeNull();
    expect(validateWarehouseDraft(draft({ name: `  ${'а'.repeat(60)}  ` }))).toBeNull();
    expect(validateWarehouseDraft(draft({ name: 'а'.repeat(61) }))).toEqual({ name: 'Не больше 60 символов.' });
    expect(validateWarehouseDraft(draft({ address: 'а'.repeat(200) }))).toBeNull();
    expect(validateWarehouseDraft(draft({ address: 'а'.repeat(201) }))).toEqual({ address: 'Не больше 200 символов.' });
    expect(validateWarehouseDraft(draft({ description: 'а'.repeat(200) }))).toBeNull();
    expect(validateWarehouseDraft(draft({ description: 'а'.repeat(201) }))).toEqual({ description: 'Не больше 200 символов.' });
  });

  it('reports every wrong field at once', () => {
    expect(validateWarehouseDraft({ name: '', address: 'а'.repeat(201), description: 'а'.repeat(201) })).toEqual({
      name: 'Введите название.',
      address: 'Не больше 200 символов.',
      description: 'Не больше 200 символов.',
    });
  });

  it('counts characters like PostgreSQL does: an emoji is one character, not two', () => {
    expect(charCount('😀')).toBe(1);
    expect(charCount('😀'.repeat(60))).toBe(60);
    expect(validateWarehouseDraft(draft({ name: '😀'.repeat(60) }))).toBeNull();
    expect(validateWarehouseDraft(draft({ name: '😀'.repeat(61) }))).toEqual({ name: 'Не больше 60 символов.' });
  });
});

describe('counterState', () => {
  it('shows the counter only above 80 % of the limit', () => {
    expect(counterState('а'.repeat(48), 60).visible).toBe(false);
    expect(counterState('а'.repeat(49), 60).visible).toBe(true);
    expect(counterState('', 60).visible).toBe(false);
    expect(counterState('а'.repeat(160), 200).visible).toBe(false);
    expect(counterState('а'.repeat(161), 200).visible).toBe(true);
  });

  it('reports the length, the text and when the limit is exceeded', () => {
    expect(counterState('абв', 60)).toEqual({ length: 3, max: 60, visible: false, over: false, text: '3 / 60' });
    expect(counterState('а'.repeat(60), 60)).toMatchObject({ over: false, visible: true });
    expect(counterState('а'.repeat(61), 60)).toMatchObject({ over: true, visible: true, text: '61 / 60' });
  });
});

describe('describeWarehouseError', () => {
  it.each([
    ['warehouse_name_taken', 'Склад с таким названием уже есть.'],
    ['warehouse_limit', 'Больше пяти складов нельзя.'],
    ['last_active_warehouse', 'Нужен хотя бы один активный склад.'],
    ['warehouse_in_use', 'Есть заказы с этого склада. Отключите его вместо удаления.'],
    ['warehouse_has_stock', 'На складе есть остаток. Перенесите его на другой склад или отключите склад.'],
    ['use_warehouses', 'При нескольких складах остатки меняются по складам.'],
    ['warehouse_not_found', 'Не найдено. Обновите страницу.'],
    ['variant_not_found', 'Не найдено. Обновите страницу.'],
    ['shop_not_found', 'Не найдено. Обновите страницу.'],
  ])('%s → дословный текст', (code, text) => {
    expect(describeWarehouseError(code)).toBe(text);
  });

  it('describes every code the server raises with its own text, not the generic one', () => {
    for (const code of [
      'invalid_name',
      'invalid_address',
      'invalid_description',
      'multi_warehouse_disabled',
      'invalid_transfer',
      'invalid_quantity',
      'invalid_order',
      'open_warehouse_orders',
      'insufficient_stock',
    ]) {
      expect(describeWarehouseError(code)).not.toBe(WAREHOUSE_ERROR_FALLBACK);
    }
  });

  it('gives the generic text for an unknown code, an empty code and a network failure', () => {
    expect(WAREHOUSE_ERROR_FALLBACK).toBe('Не удалось выполнить действие. Попробуйте ещё раз.');
    expect(describeWarehouseError('something_new')).toBe(WAREHOUSE_ERROR_FALLBACK);
    expect(describeWarehouseError('')).toBe(WAREHOUSE_ERROR_FALLBACK);
    expect(describeWarehouseError('Failed to fetch')).toBe(WAREHOUSE_ERROR_FALLBACK);
    expect(describeWarehouseError('invalid_argument')).toBe(WAREHOUSE_ERROR_FALLBACK);
  });

  it('open_warehouse_orders names the number of orders with the right Russian form', () => {
    expect(describeWarehouseError('open_warehouse_orders', { count: 1 })).toBe('Есть 1 открытый заказ со склада. Завершите или отмените его.');
    expect(describeWarehouseError('open_warehouse_orders', { count: 2 })).toBe('Есть 2 открытых заказа со склада. Завершите или отмените их.');
    expect(describeWarehouseError('open_warehouse_orders', { count: 5 })).toBe('Есть 5 открытых заказов со склада. Завершите или отмените их.');
    expect(describeWarehouseError('open_warehouse_orders', { count: 11 })).toBe('Есть 11 открытых заказов со склада. Завершите или отмените их.');
    expect(describeWarehouseError('open_warehouse_orders', { count: 21 })).toBe('Есть 21 открытый заказ со склада. Завершите или отмените их.');
  });

  it('open_warehouse_orders without a usable count does not invent a number', () => {
    const text = 'Есть открытые заказы со склада. Завершите или отмените их.';
    expect(describeWarehouseError('open_warehouse_orders')).toBe(text);
    expect(describeWarehouseError('open_warehouse_orders', {})).toBe(text);
    expect(describeWarehouseError('open_warehouse_orders', { count: 'many' })).toBe(text);
    expect(describeWarehouseError('open_warehouse_orders', { count: -1 })).toBe(text);
    expect(describeWarehouseError('open_warehouse_orders', { count: Number.NaN })).toBe(text);
  });

  it('insufficient_stock tells how many are there', () => {
    expect(describeWarehouseError('insufficient_stock', { available: 7 })).toBe('На складе только 7 шт.');
    expect(describeWarehouseError('insufficient_stock', { available: 0 })).toBe('На складе только 0 шт.');
    expect(describeWarehouseError('insufficient_stock', {})).toBe('На складе не хватает остатка.');
    expect(describeWarehouseError('insufficient_stock', { available: 'x' })).toBe('На складе не хватает остатка.');
  });
});

describe('warehouseActions', () => {
  const a = wh('a');
  const b = wh('b', { isActive: false });
  const list = [a, b, wh('c')];

  it('an active warehouse with others active can be disabled, not enabled, not deleted', () => {
    expect(warehouseActions(a, { totalQuantity: 0, list })).toEqual({
      canDisable: true,
      canEnable: false,
      canDelete: false,
      deleteHint: DELETE_HINT,
    });
  });

  it('the last active warehouse cannot be disabled (flag or list)', () => {
    expect(warehouseActions(a, { totalQuantity: 0, isLastActive: true, list }).canDisable).toBe(false);
    expect(warehouseActions(a, { totalQuantity: 5, list: [a, b] }).canDisable).toBe(false);
    expect(warehouseActions(a, { totalQuantity: 5, isLastActive: false, list: [a, b] }).canDisable).toBe(true);
  });

  it('a disabled warehouse can be enabled and cannot be disabled again', () => {
    expect(warehouseActions(b, { totalQuantity: 3, list })).toMatchObject({ canDisable: false, canEnable: true });
  });

  it('delete: only a disabled warehouse without stock', () => {
    expect(warehouseActions(b, { totalQuantity: 0, list })).toEqual({ canDisable: false, canEnable: true, canDelete: true, deleteHint: null });
    expect(warehouseActions(b, { totalQuantity: 1, list }).canDelete).toBe(false);
    expect(warehouseActions(a, { totalQuantity: 0, list }).canDelete).toBe(false);
  });

  it('delete: never while the stock is unknown, and not when an order is known', () => {
    expect(warehouseActions(b, { totalQuantity: null, list }).canDelete).toBe(false);
    expect(warehouseActions(b, { totalQuantity: 0, hasOrders: true, list })).toMatchObject({ canDelete: false, deleteHint: DELETE_HINT });
    expect(warehouseActions(b, { totalQuantity: 0, hasOrders: false, list }).canDelete).toBe(true);
    // Unknown orders are not promised away: the button is offered and the server answers warehouse_in_use.
    expect(warehouseActions(b, { totalQuantity: 0, hasOrders: undefined, list }).canDelete).toBe(true);
  });

  it('the hint is the sentence of the design, word for word', () => {
    expect(DELETE_HINT).toBe('Склад с остатком или заказами удалить нельзя — отключите его.');
  });
});

describe('moveWarehouse', () => {
  const ids = ['a', 'b', 'c'];

  it('moves one step up and down', () => {
    expect(moveWarehouse(ids, 'b', 'up')).toEqual(['b', 'a', 'c']);
    expect(moveWarehouse(ids, 'b', 'down')).toEqual(['a', 'c', 'b']);
  });

  it('does not move the first up or the last down', () => {
    expect(moveWarehouse(ids, 'a', 'up')).toEqual(ids);
    expect(moveWarehouse(ids, 'c', 'down')).toEqual(ids);
  });

  it('ignores an unknown id and a single item', () => {
    expect(moveWarehouse(ids, 'zzz', 'up')).toEqual(ids);
    expect(moveWarehouse(['a'], 'a', 'down')).toEqual(['a']);
    expect(moveWarehouse([], 'a', 'down')).toEqual([]);
  });

  it('does not change the array it is given', () => {
    const input = ['a', 'b'];
    const out = moveWarehouse(input, 'a', 'down');
    expect(input).toEqual(['a', 'b']);
    expect(out).not.toBe(input);
  });
});

describe('dialog texts (design/03 §3, word for word)', () => {
  it('enable', () => {
    expect(ENABLE_WAREHOUSES_DIALOG).toEqual({
      title: 'Включить несколько складов?',
      description:
        'Сейчас весь остаток будет записан на склад «Основной склад». Потом его можно перенести на другие склады. Покупатель при входе выберет склад.',
      confirm: 'Включить',
      cancel: 'Отмена',
    });
  });

  it('enableWarehousesDialog names the first active warehouse; the constant is the answer for «Основной склад»', () => {
    expect(enableWarehousesDialog('Склад на Заводской')).toEqual({
      title: 'Включить несколько складов?',
      description:
        'Сейчас весь остаток будет записан на склад «Склад на Заводской». Потом его можно перенести на другие склады. Покупатель при входе выберет склад.',
      confirm: 'Включить',
      cancel: 'Отмена',
    });
    expect(enableWarehousesDialog('  Склад на Заводской  ').description).toContain('«Склад на Заводской»');
    expect(enableWarehousesDialog()).toEqual(ENABLE_WAREHOUSES_DIALOG);
    expect(enableWarehousesDialog('Основной склад')).toEqual(ENABLE_WAREHOUSES_DIALOG);
    // No warehouse yet (the server creates the first one) or a blank name: the default.
    for (const name of [undefined, null, '', '   ']) expect(enableWarehousesDialog(name)).toEqual(ENABLE_WAREHOUSES_DIALOG);
    expect(DEFAULT_WAREHOUSE_NAME).toBe('Основной склад');
  });

  it('disable', () => {
    expect(DISABLE_WAREHOUSES_DIALOG).toEqual({
      title: 'Выключить несколько складов?',
      description:
        'Остатки всех складов сложатся в одно число по каждому товару. Распределение по складам не сохранится. Покупатели перестанут выбирать склад.',
      confirm: 'Выключить',
      cancel: 'Отмена',
    });
  });
});

describe('warehouseTileStatus', () => {
  it('off: the old text of the tile', () => {
    expect(warehouseTileStatus({ multi: false, total: 0, active: 0 })).toEqual({ tone: 'neutral', text: 'Доставка и самовывоз' });
    expect(warehouseTileStatus({ multi: false, total: 3, active: 2 }).text).toBe('Доставка и самовывоз');
  });

  it('on: the number of ACTIVE warehouses with the right form', () => {
    expect(warehouseTileStatus({ multi: true, total: 1, active: 1 })).toEqual({ tone: 'neutral', text: '1 склад' });
    expect(warehouseTileStatus({ multi: true, total: 3, active: 2 }).text).toBe('2 склада');
    expect(warehouseTileStatus({ multi: true, total: 5, active: 5 }).text).toBe('5 складов');
    expect(warehouseTileStatus({ multi: true, total: 5, active: 0 }).text).toBe('0 складов');
  });

  it('disabled warehouses are not counted', () => {
    expect(warehouseTileStatus({ multi: true, total: 4, active: 1 }).text).toBe('1 склад');
  });

  it('no data or a failed request: «—»', () => {
    for (const input of [
      { multi: null, total: 0, active: 0 },
      { multi: undefined },
      { multi: true, active: null },
      { multi: true },
      { multi: true, active: Number.NaN },
    ]) {
      expect(warehouseTileStatus(input)).toEqual({ tone: 'neutral', text: '—' });
    }
  });
});
