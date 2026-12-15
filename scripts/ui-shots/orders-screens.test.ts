import { describe, expect, it } from 'vitest';
import { createFixtures, FAKE_SUPABASE_URL, LONG_WAREHOUSE_ADDRESS, LONG_WAREHOUSE_NAME, SHOP_ID, warehouseId } from './fixtures.ts';
import { handleFakeSupabase, type RequestLike } from './mock.ts';
import { SCREENS } from './screens.ts';

const req = (path: string): RequestLike => ({ method: 'GET', url: `${FAKE_SUPABASE_URL}${path}`, headers: {}, postData: null });

interface OrderRow {
  order_number: number;
  warehouse_id?: string | null;
  warehouse_snapshot?: { id: string; name: string; address: string | null } | null;
  order_items: unknown[];
}
function orders(fx: ReturnType<typeof createFixtures>, query = ''): OrderRow[] {
  const v = handleFakeSupabase(req(`/rest/v1/orders?select=*%2Corder_items(*)&shop_id=eq.${SHOP_ID}${query}&order=created_at.desc&limit=100`), fx);
  if (v.kind !== 'fulfill') throw new Error(`ожидался ответ, получено ${v.kind}`);
  return JSON.parse(v.response.body) as OrderRow[];
}
const numbers = (rows: OrderRow[]) => rows.map((r) => r.order_number);

describe('заказы со складами в подмене харнесса', () => {
  it('без сценария заказов склада у строк нет вовсе (экран admin-orders прежний), и таблицы складов тоже нет', () => {
    const fx = createFixtures('dark');
    for (const row of orders(fx)) {
      expect('warehouse_id' in row).toBe(false);
      expect('warehouse_snapshot' in row).toBe(false);
    }
    expect(fx.dataset.tables.shop_warehouses).toBeUndefined();
  });

  it('склады без `orders` тоже не трогают заказы', () => {
    const fx = createFixtures('dark', { warehouses: { set: 'three' } });
    for (const row of orders(fx)) expect('warehouse_id' in row).toBe(false);
  });

  it('by-warehouse: шесть заказов, снимок есть у пяти; №1041 — без склада; в снимке склада 2 старое имя, у живого склада — другое', () => {
    const fx = createFixtures('dark', { warehouses: { set: 'three', orders: 'by-warehouse' } });
    const rows = orders(fx);
    expect(numbers(rows)).toEqual([1042, 1041, 1040, 1039, 1038, 1037]);
    const by = Object.fromEntries(rows.map((r) => [r.order_number, r]));
    expect(by[1041]!.warehouse_id).toBeNull();
    expect(by[1041]!.warehouse_snapshot).toBeNull();
    expect(by[1042]!.warehouse_snapshot).toMatchObject({ id: warehouseId(1), name: 'Основной склад' });
    expect(by[1039]!.warehouse_id).toBe(warehouseId(3));
    expect(by[1040]!.warehouse_snapshot!.name).toBe('Склад на Северной');
    const live = fx.dataset.tables.shop_warehouses!.rows.find((w) => w.id === warehouseId(2))!;
    expect(live.name).toBe('Склад на Заводской');
    expect(rows.filter((r) => r.warehouse_id).every((r) => r.warehouse_snapshot!.id === r.warehouse_id)).toBe(true);
  });

  it('подмена учитывает warehouse_id=eq.<id> и warehouse_id=is.null (иначе фильтр на экране ничего не докажет)', () => {
    const fx = createFixtures('dark', { warehouses: { set: 'three', orders: 'by-warehouse' } });
    expect(numbers(orders(fx, `&warehouse_id=eq.${warehouseId(2)}`))).toEqual([1040, 1037]);
    expect(numbers(orders(fx, `&warehouse_id=eq.${warehouseId(1)}`))).toEqual([1042, 1038]);
    expect(numbers(orders(fx, '&warehouse_id=is.null'))).toEqual([1041]);
    expect(orders(fx, `&warehouse_id=eq.${warehouseId(5)}`)).toEqual([]);
    expect(numbers(orders(fx, `&warehouse_id=eq.${warehouseId(2)}&status=eq.cancelled`))).toEqual([1037]);
  });

  it('long: у №1042 в снимке название в 60 знаков без пробелов и адрес в 200', () => {
    const fx = createFixtures('dark', { warehouses: { set: 'five-active', orders: 'long' } });
    const first = orders(fx)[0]!;
    expect(first.warehouse_snapshot!.name).toBe(LONG_WAREHOUSE_NAME);
    expect(first.warehouse_snapshot!.name).toHaveLength(60);
    expect(first.warehouse_snapshot!.name).not.toContain(' ');
    expect(first.warehouse_snapshot!.address).toBe(LONG_WAREHOUSE_ADDRESS);
    expect(first.warehouse_snapshot!.address).toHaveLength(200);
  });
});

describe('экраны admin-orders-wh*', () => {
  const byName = (n: string) => SCREENS.find((s) => s.name === n)!;

  it('все десять есть, админские, с входом, без темы; окна и открытый список — только видимая область', () => {
    const names = [
      'admin-orders-wh', 'admin-orders-wh-pick', 'admin-orders-wh-none', 'admin-orders-wh-empty', 'admin-orders-wh-long',
      'admin-orders-wh-open', 'admin-orders-wh-loading', 'admin-orders-wh-error', 'admin-orders-wh-cancel', 'admin-orders-wh-cancel-plain',
    ];
    for (const name of names) {
      const s = byName(name);
      expect(s, name).toBeDefined();
      expect(s.area).toBe('admin');
      expect(s.auth).toBe(true);
      expect(s.themed).toBe(false);
      expect(s.prepare).toBeTypeOf('function');
      expect(s.mock?.warehouses?.orders, name).toBeDefined();
    }
    for (const name of ['admin-orders-wh-open', 'admin-orders-wh-cancel', 'admin-orders-wh-cancel-plain']) expect(byName(name).vpOnly, name).toBe(true);
    expect(byName('admin-orders-wh-error').expectedConsoleErrors).toBeInstanceOf(RegExp);
  });

  it('прежний admin-orders не менялся: путь, без сценария складов', () => {
    const s = byName('admin-orders');
    expect(s.path).toBe('/admin/shops/demo-shop/orders?status=all');
    expect(s.mock).toBeUndefined();
  });
});

describe('заказы на телефоне: сценарий ordersView (0050)', () => {
  const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
  const contactsOf = (fx: ReturnType<typeof createFixtures>) =>
    orders(fx).map((o) => {
      const row = o as OrderRow & { contact_phone: string | null; customer_snapshot: { username: string | null; first_name: string | null } };
      return { n: row.order_number, phone: row.contact_phone, username: row.customer_snapshot.username, name: row.customer_snapshot.first_name };
    });

  it('без сценария заказы прежние: ни телефона, ни длинных имён (admin-orders на ≥ 1024 не меняется)', () => {
    const rows = contactsOf(createFixtures('dark'));
    expect(rows.every((r) => r.phone === null)).toBe(true);
    expect(rows.map((r) => r.username)).toEqual(['anna_demo', null, 'igor_demo', null, 'oleg_demo', null]);
    expect(rows.every((r) => r.name !== null && r.name.length < 30)).toBe(true);
  });

  it('phone: телефон только у №1042, остальное как было', () => {
    const rows = contactsOf(createFixtures('dark', { ordersView: 'phone' }));
    expect(rows.filter((r) => r.phone).map((r) => r.n)).toEqual([1042]);
    expect(rows[0]!.username).toBe('anna_demo');
  });

  it('contacts: длинное имя 60 и @username 32 у №1042; только @username, только телефон, без имени и контактов', () => {
    const rows = contactsOf(createFixtures('dark', { ordersView: 'contacts' }));
    const by = Object.fromEntries(rows.map((r) => [r.n, r]));
    expect(by[1042]!.name).toHaveLength(60);
    expect(by[1042]!.username).toHaveLength(32);
    expect(by[1042]!.phone).not.toBeNull();
    expect(by[1041]).toMatchObject({ username: 'test_buyer', phone: null });
    expect(by[1040]).toMatchObject({ username: null });
    expect(by[1040]!.phone).not.toBeNull();
    expect(by[1039]).toEqual({ n: 1039, name: null, username: null, phone: null });
  });

  it('none — заказов нет; pending — чтение заказов держится без ответа', () => {
    expect(orders(createFixtures('dark', { ordersView: 'none' }))).toEqual([]);
    const pending = createFixtures('dark', { ordersView: 'pending' });
    expect(pending.dataset.tables.orders!.read).toBe('hold');
    expect(createFixtures('dark').dataset.tables.orders!.read).toBeUndefined();
  });

  it('пять новых экранов есть и сценарии у них нужные; admin-orders теперь проверяет раскладку, но без сценария', () => {
    expect(byName('admin-orders-new').mock).toEqual({ ordersView: 'phone' });
    expect(byName('admin-orders-contacts').mock).toEqual({ ordersView: 'contacts' });
    expect(byName('admin-orders-blank').mock).toEqual({ ordersView: 'none' });
    expect(byName('admin-orders-blank-done').mock).toEqual({ ordersView: 'none' });
    expect(byName('admin-orders-pending').mock).toEqual({ ordersView: 'pending' });
    expect(byName('admin-orders-blank').path).toContain('status=active');
    expect(byName('admin-orders-blank-done').path).toContain('status=completed');
    expect(byName('admin-orders-new').path).toContain('status=new');
    for (const name of ['admin-orders', 'admin-orders-new', 'admin-orders-contacts', 'admin-orders-blank', 'admin-orders-blank-done', 'admin-orders-pending']) {
      expect(byName(name).prepare, name).toBeTypeOf('function');
      expect(byName(name).area).toBe('admin');
    }
    expect(byName('admin-orders').mock).toBeUndefined();
  });
});
