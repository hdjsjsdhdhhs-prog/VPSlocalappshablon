import { describe, expect, it } from 'vitest';
import { ApiError } from './checkout-api';
import { describeCheckoutError } from './checkout-errors';

const err = (code: string, details: unknown = null) => describeCheckoutError(new ApiError(409, code, details));

describe('checkout errors of a warehouse', () => {
  it('warehouse_required: «Выберите склад.», reload the warehouses, new idempotency key', () => {
    expect(err('warehouse_required')).toEqual({ message: 'Выберите склад.', refreshWarehouses: true, resetIdempotencyKey: true });
  });

  it('warehouse_unavailable: «Склад больше недоступен. Выберите другой.», reload the warehouses, new idempotency key', () => {
    expect(err('warehouse_unavailable')).toEqual({ message: 'Склад больше недоступен. Выберите другой.', refreshWarehouses: true, resetIdempotencyKey: true });
  });

  it('the other codes do not ask for a reload of the warehouses and keep their texts', () => {
    for (const code of ['network_error', 'shop_demo', 'invalid_address', 'insufficient_stock', 'price_changed', 'item_unavailable', 'idempotency_conflict', 'something_new']) {
      expect(err(code).refreshWarehouses).toBeUndefined();
    }
    expect(err('invalid_address').message).toBe('Укажите адрес доставки.');
    expect(err('idempotency_conflict').message).toBe('Данные заказа изменились. Нажмите «Оформить» ещё раз.');
    expect(err('something_new').message).toBe('Не удалось оформить заказ. Попробуйте позже.');
  });

  it('insufficient_stock still reconciles by the statuses the server reports (those of the warehouse)', () => {
    const view = err('insufficient_stock', [
      { variant_id: 'a', stock_status: 'out_of_stock' },
      { variant_id: 'b', stock_status: 'low_stock' },
    ]);
    expect(view.reconcile).toEqual({ stock: { a: 'out_of_stock', b: 'low_stock' } });
    expect(view.message).toBe('Столько нет в наличии — количество в корзине уменьшено, закончившиеся товары убраны. Проверьте заказ.');
  });
});
