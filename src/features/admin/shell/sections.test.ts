import { describe, expect, it } from 'vitest';
import {
  activeSection,
  ADMIN_SECTIONS,
  formatNewOrders,
  ordersLabel,
  pageKind,
  pageTitle,
  PRIMARY_SECTIONS,
  SECONDARY_SECTIONS,
  sectionHref,
} from './sections';

const BASE = '/admin/shops/demo';

describe('ADMIN_SECTIONS', () => {
  it('is the table of the design spec §3.1: order, routes and names', () => {
    expect(ADMIN_SECTIONS.map((s) => [s.key, s.to, s.label])).toEqual([
      ['home', '', 'Главная'],
      ['orders', 'orders', 'Заказы'],
      ['products', 'products', 'Товары'],
      ['categories', 'categories', 'Категории'],
      ['design', 'settings', 'Оформление'],
      ['fulfillment', 'fulfillment', 'Склады и получение'],
      ['store', 'store', 'Магазин и контакты'],
      ['bot', 'bot', 'Подключение бота'],
      ['notifications', 'notifications', 'Уведомления'],
      ['broadcast', 'broadcast', 'Рассылка'],
    ]);
  });

  it('four sections have a slot in the bottom bar, the other six live under «Ещё»', () => {
    expect(PRIMARY_SECTIONS.map((s) => s.label)).toEqual(['Главная', 'Заказы', 'Товары', 'Оформление']);
    expect(SECONDARY_SECTIONS.map((s) => s.label)).toEqual([
      'Категории',
      'Склады и получение',
      'Магазин и контакты',
      'Подключение бота',
      'Уведомления',
      'Рассылка',
    ]);
  });

  it('every section has an icon component and a one-line description; the tile texts of §4.2 are used verbatim', () => {
    for (const s of ADMIN_SECTIONS) {
      expect(typeof s.icon).not.toBe('string');
      expect(s.description.length).toBeGreaterThan(5);
    }
    const byKey = Object.fromEntries(ADMIN_SECTIONS.map((s) => [s.key, s.description]));
    expect(byKey.orders).toBe('Новые заказы, статусы и контакты покупателей');
    expect(byKey.fulfillment).toBe('Доставка, самовывоз и точки выдачи');
    expect(byKey.broadcast).toBe('Сообщения покупателям');
  });

  it('keys and routes are unique', () => {
    expect(new Set(ADMIN_SECTIONS.map((s) => s.key)).size).toBe(ADMIN_SECTIONS.length);
    expect(new Set(ADMIN_SECTIONS.map((s) => s.to)).size).toBe(ADMIN_SECTIONS.length);
  });
});

describe('paths', () => {
  it('sectionHref: the hub has no trailing slash', () => {
    expect(sectionHref('demo', ADMIN_SECTIONS[0]!)).toBe(BASE);
    expect(sectionHref('demo', ADMIN_SECTIONS[4]!)).toBe(`${BASE}/settings`);
  });

  it('activeSection: a product card belongs to «Товары»; an unknown path to nothing', () => {
    expect(activeSection(BASE, 'demo')?.key).toBe('home');
    expect(activeSection(`${BASE}/`, 'demo')?.key).toBe('home');
    expect(activeSection(`${BASE}/orders`, 'demo')?.key).toBe('orders');
    expect(activeSection(`${BASE}/products/42`, 'demo')?.key).toBe('products');
    expect(activeSection(`${BASE}/settings`, 'demo')?.key).toBe('design');
    expect(activeSection(`${BASE}/nowhere`, 'demo')).toBeNull();
    expect(activeSection('/elsewhere', 'demo')?.key).toBe('home');
  });

  it('pageKind: only products/:id is a card', () => {
    expect(pageKind(`${BASE}/products`, 'demo')).toBe('section');
    expect(pageKind(`${BASE}/products/42`, 'demo')).toBe('product');
    expect(pageKind(`${BASE}/products/new`, 'demo')).toBe('product');
    expect(pageKind(BASE, 'demo')).toBe('section');
  });

  it('pageTitle: shop name on the hub, section name elsewhere, «Товар»/«Новый товар» on a card', () => {
    expect(pageTitle(BASE, 'demo', 'Демо')).toBe('Демо');
    expect(pageTitle(`${BASE}/orders`, 'demo', 'Демо')).toBe('Заказы');
    expect(pageTitle(`${BASE}/settings`, 'demo', 'Демо')).toBe('Оформление');
    expect(pageTitle(`${BASE}/products`, 'demo', 'Демо')).toBe('Товары');
    expect(pageTitle(`${BASE}/products/42`, 'demo', 'Демо')).toBe('Товар');
    expect(pageTitle(`${BASE}/products/new`, 'demo', 'Демо')).toBe('Новый товар');
  });
});

describe('counter', () => {
  it('formatNewOrders: more than 99 is «99+»', () => {
    expect(formatNewOrders(3)).toBe('3');
    expect(formatNewOrders(99)).toBe('99');
    expect(formatNewOrders(100)).toBe('99+');
  });

  it('ordersLabel: «Заказы N новых» (no comma: it starts with the visible words) only for a positive count', () => {
    expect(ordersLabel('Заказы', 3)).toBe('Заказы 3 новых');
    expect(ordersLabel('Заказы', 120)).toBe('Заказы 120 новых');
    expect(ordersLabel('Заказы', 0)).toBe('Заказы');
    expect(ordersLabel('Заказы', undefined)).toBe('Заказы');
  });
});
