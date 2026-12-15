// Экраны «Заказы» на телефоне (0050): действия, контакты, пустое и загрузка. Проверки раскладки — `checkOrdersLayout` из orders-screens.ts.
import type { Page } from '@playwright/test';
import { checkOrdersLayout } from './orders-screens.ts';
import type { ScreenDef } from './screens.ts';

export interface OrdersMobileDeps {
  /** Путь списка (`/admin/shops/<slug>/orders`). */
  path: string;
}

export function ordersMobileScreens(deps: OrdersMobileDeps): ScreenDef[] {
  const screen = (name: string, title: string, query: string, rest: Partial<ScreenDef> = {}): ScreenDef => ({
    name,
    area: 'admin',
    title,
    path: `${deps.path}${query}`,
    auth: true,
    themed: false,
    ready: '[data-testid="admin-order"]',
    ...rest,
  });
  /** Сколько элементов с этим `data-testid` лежит в каждой карточке заказа. */
  const countPerCard = (page: Page, testId: string) =>
    page.getByTestId('admin-order').evaluateAll((cards, id) => cards.map((c) => c.querySelectorAll(`[data-testid="${id}"]`).length), testId);

  return [
    screen('admin-orders-new', 'Заказы «Новые»: у заказов два действия («Подтвердить» + «Отменить», на телефоне поровну на всю ширину); у №1042 телефон и @username кнопками под именем', '?status=new', {
      mock: { ordersView: 'phone' },
      prepare: async (page) => {
        await checkOrdersLayout(page, 2);
        const links = await countPerCard(page, 'admin-order-contact-link');
        if (links.join() !== '2,0') throw new Error(`ссылок контактов по карточкам: ${links.join(',')}`);
        const buttons = await page.getByTestId('admin-order').evaluateAll((cards) => cards.map((c) => c.querySelectorAll('[data-testid="admin-order-actions"] button').length));
        if (buttons.join() !== '2,2') throw new Error(`кнопок действий по карточкам: ${buttons.join(',')}`);
      },
    }),
    screen('admin-orders-contacts', 'Заказы: контакты — длинное имя (60) с @username (32) и телефоном; только @username; только телефон; «Покупатель» без контактов', '?status=all', {
      mock: { ordersView: 'contacts' },
      prepare: async (page) => {
        await checkOrdersLayout(page, 6);
        const links = await countPerCard(page, 'admin-order-contact-link');
        if (links.join() !== '2,1,1,0,1,0') throw new Error(`ссылок контактов по карточкам: ${links.join(',')}`);
        const names = await page.getByTestId('admin-order-contact').evaluateAll((ps) => ps.map((p) => p.firstElementChild?.textContent ?? ''));
        if (names[3] !== 'Покупатель') throw new Error(`имя без данных: ${names[3]}`);
        if ((names[0] ?? '').length !== 60) throw new Error(`длинное имя не в 60 знаков: ${names[0]}`);
        // Без телефона и без @username в строке контактов нет ничего, кроме имени (никаких пустых кнопок и лишних « · »).
        const bare = await page.getByTestId('admin-order-contact').nth(3).evaluate((p) => p.children.length);
        if (bare !== 1) throw new Error(`у заказа без контактов в строке ${bare} элементов`);
      },
    }),
    screen('admin-orders-blank', 'Заказы «В работе», заказов нет: «Заказов нет» и подсказка «Новые заказы появятся здесь.»', '?status=active', {
      mock: { ordersView: 'none' },
      ready: 'p:has-text("Заказов нет")',
      prepare: async (page) => {
        await checkOrdersLayout(page, 0);
        if ((await page.getByText('Новые заказы появятся здесь.').count()) !== 1) throw new Error('нет подсказки пустого списка');
      },
    }),
    screen('admin-orders-blank-done', 'Заказы «Завершённые», заказов нет: «Заказов нет» без подсказки', '?status=completed', {
      mock: { ordersView: 'none' },
      ready: 'p:has-text("Заказов нет")',
      prepare: async (page) => {
        await checkOrdersLayout(page, 0);
        if ((await page.getByText('Новые заказы появятся здесь.').count()) !== 0) throw new Error('подсказка у статуса, для которого она не нужна');
      },
    }),
    screen('admin-orders-pending', 'Заказы загружаются: три скелета карточек вместо спиннера (плашки статусов уже на месте)', '?status=all', {
      mock: { ordersView: 'pending' },
      ready: '[data-testid="orders-loading"]',
      prepare: async (page) => {
        await checkOrdersLayout(page, 0);
        const status = page.getByRole('status', { name: 'Загрузка заказов' });
        if ((await status.count()) !== 1) throw new Error('нет области «Загрузка заказов»');
        const heights = await status.locator('> div').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
        console.log(`[заказы: скелеты ${page.viewportSize()?.width ?? 0}] высота карточек-скелетов ${heights.join('/')}`);
        if (heights.length !== 3) throw new Error(`скелетов ${heights.length}, ожидалось 3`);
      },
    }),
  ];
}
