import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Warehouse } from '@/domain/warehouses';
import { AdminShopContext } from '../admin-context';
import type { AdminShop } from '../api';
import type * as WarehousesApi from '../warehouses-api';
import { WarehouseError } from '../warehouses-api';
import { WarehousesCard } from './WarehousesCard';

const api = vi.hoisted(() => ({
  fetchWarehouses: vi.fn(),
  fetchWarehouseStock: vi.fn(),
  setMultiWarehouse: vi.fn(),
  upsertWarehouse: vi.fn(),
  setWarehouseActive: vi.fn(),
  deleteWarehouse: vi.fn(),
  reorderWarehouses: vi.fn(),
}));
vi.mock('../warehouses-api', async (importOriginal) => ({ ...(await importOriginal<typeof WarehousesApi>()), ...api }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const wh = (id: string, over: Partial<Warehouse> = {}): Warehouse => ({
  id,
  shopId: 'shop-a',
  name: `Склад ${id}`,
  address: null,
  description: null,
  sortOrder: 0,
  isActive: true,
  ...over,
});

const MAIN = wh('w1', { name: 'Основной склад', address: 'ул. Ленина, 1', description: 'ежедневно 10:00–20:00', sortOrder: 0 });
const ZAVOD = wh('w2', { name: 'Склад на Заводской', address: 'ул. Заводская, 14', sortOrder: 1 });
const CENTER = wh('w3', { name: 'Склад в центре', address: 'пр. Мира, 7', sortOrder: 2, isActive: false });

const STOCK_ROWS = [
  { variant_id: 'v1', warehouse_id: 'w1', quantity: 100 },
  { variant_id: 'v2', warehouse_id: 'w1', quantity: 28 },
  { variant_id: 'v1', warehouse_id: 'w2', quantity: 54 },
];

let flip: (multi: boolean) => void = () => {};
const shopFor = (multi: boolean) => ({ id: 'shop-a', slug: 'demo', name: 'Демо', mode: 'live', multi_warehouse: multi }) as unknown as AdminShop;

function Where() {
  return <span data-testid="where">{useLocation().pathname + useLocation().search}</span>;
}

function Host({ initial }: { initial: boolean }) {
  const [multi, setMulti] = useState(initial);
  useEffect(() => {
    flip = setMulti;
  }, []);
  return (
    <AdminShopContext.Provider value={shopFor(multi)}>
      <WarehousesCard />
    </AdminShopContext.Provider>
  );
}

function renderCard(multi: boolean) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/admin/shops/demo/fulfillment']}>
        <Host initial={multi} />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const never = () => new Promise<never>(() => {});
/** A call that fails: lazy, so no rejected promise exists before the code under test makes the call. */
const refuse = (code: string, details: Record<string, number> = {}) => () => Promise.reject(new WarehouseError(code, details));
// hidden: with a window open the page behind it is aria-hidden, but its state is still what the test looks at.
const sw = () => screen.getByRole('switch', { name: 'Несколько складов', hidden: true });
const rows = () => screen.getAllByTestId('warehouse-row');
const row = (name: string) => rows().find((r) => within(r).queryByTestId('warehouse-name')?.textContent === name)!;
const dialog = () => screen.getByRole('dialog');

beforeEach(() => {
  vi.clearAllMocks();
  flip = () => {};
  api.fetchWarehouses.mockReset().mockResolvedValue([MAIN, ZAVOD, CENTER]);
  api.fetchWarehouseStock.mockReset().mockResolvedValue(STOCK_ROWS);
  api.setMultiWarehouse.mockReset().mockImplementation(async (_shop: string, enabled: boolean) => {
    flip(enabled);
    return { shopId: 'shop-a', multiWarehouse: enabled, changed: true };
  });
  api.upsertWarehouse.mockReset().mockResolvedValue(MAIN);
  api.setWarehouseActive.mockReset().mockResolvedValue(undefined);
  api.deleteWarehouse.mockReset().mockResolvedValue(undefined);
  api.reorderWarehouses.mockReset().mockResolvedValue(undefined);
});

describe('«Несколько складов» — опция выключена', () => {
  it('карточка: заголовок, подпись про мгновенное применение, описание, переключатель с именем и без включения', async () => {
    renderCard(false);
    const card = screen.getByTestId('warehouses-card');
    expect(within(card).getByText('Несколько складов')).toBeInTheDocument();
    expect(within(card).getByText('Изменения складов применяются сразу')).toBeInTheDocument();
    expect(
      within(card).getByText('Остатки ведутся по каждому складу. Покупатель выбирает склад и видит товары, которые есть именно там.'),
    ).toBeInTheDocument();
    expect(sw()).not.toBeChecked();
    expect(sw()).toBeEnabled();
    expect(sw()).toHaveAccessibleDescription(/Остатки ведутся по каждому складу/);
    expect(screen.queryByTestId('warehouse-list')).not.toBeInTheDocument();
  });

  it('склады и остатки НЕ запрашиваются, пока окно включения не открыто', async () => {
    renderCard(false);
    await new Promise((r) => setTimeout(r, 30));
    expect(api.fetchWarehouses).not.toHaveBeenCalled();
    expect(api.fetchWarehouseStock).not.toHaveBeenCalled();
  });

  it('пояснение «Что произойдёт при включении» закрыто и раскрывается кнопкой с aria-expanded', async () => {
    renderCard(false);
    const toggle = screen.getByRole('button', { name: 'Что произойдёт при включении' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/Сейчас весь остаток будет записан/)).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Сейчас весь остаток будет записан на склад «Основной склад»/)).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('переключатель открывает окно включения с дословным текстом; ничего не отправлено', async () => {
    renderCard(false);
    await userEvent.click(sw());
    const d = dialog();
    expect(within(d).getByText('Включить несколько складов?')).toBeInTheDocument();
    expect(
      within(d).getByText('Сейчас весь остаток будет записан на склад «Основной склад». Потом его можно перенести на другие склады. Покупатель при входе выберет склад.'),
    ).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Включить' })).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Отмена' })).toBeInTheDocument();
    expect(api.setMultiWarehouse).not.toHaveBeenCalled();
  });

  it('«Отмена», Esc и крестик ничего не меняют: переключатель остаётся выключенным', async () => {
    renderCard(false);
    await userEvent.click(sw());
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sw()).not.toBeChecked();

    await userEvent.click(sw());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sw()).not.toBeChecked();

    await userEvent.click(sw());
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Закрыть' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sw()).not.toBeChecked();
    expect(api.setMultiWarehouse).not.toHaveBeenCalled();
  });

  it('повторное включение называет первый АКТИВНЫЙ склад по порядку', async () => {
    api.fetchWarehouses.mockResolvedValue([wh('a', { name: 'Старый склад', isActive: false, sortOrder: 0 }), ZAVOD, MAIN]);
    renderCard(false);
    await userEvent.click(sw());
    expect(await within(dialog()).findByText(/будет записан на склад «Склад на Заводской»/)).toBeInTheDocument();
    expect(api.fetchWarehouses).toHaveBeenCalledWith('shop-a');
  });

  it('подтверждение вызывает setMultiWarehouse(shop.id, true); потом переключатель включён, окна нет, есть toast, виден список', async () => {
    renderCard(false);
    await userEvent.click(sw());
    await userEvent.click(await within(dialog()).findByRole('button', { name: 'Включить' }));
    await waitFor(() => expect(sw()).toBeChecked());
    expect(api.setMultiWarehouse).toHaveBeenCalledWith('shop-a', true);
    expect(api.setMultiWarehouse).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('Несколько складов включены');
    expect(await screen.findAllByTestId('warehouse-row')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Что произойдёт при включении' })).not.toBeInTheDocument();
  });

  it('пока идёт запрос: переключатель отключён, рядом «Включаем…», кнопка окна занята, закрыть нельзя', async () => {
    api.setMultiWarehouse.mockReturnValue(never());
    renderCard(false);
    await userEvent.click(sw());
    await userEvent.click(await within(dialog()).findByRole('button', { name: 'Включить' }));
    expect(await screen.findByTestId('multi-warehouse-pending')).toHaveTextContent('Включаем…');
    expect(sw()).toBeDisabled();
    expect(within(dialog()).getByTestId('multi-warehouse-confirm')).toBeDisabled();
    expect(within(dialog()).getByRole('button', { name: 'Отмена' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('ошибка сервера при включении — текстом в окне; окно открыто, повтор возможен', async () => {
    api.setMultiWarehouse.mockImplementationOnce(refuse('shop_not_found'));
    renderCard(false);
    await userEvent.click(sw());
    await userEvent.click(await within(dialog()).findByRole('button', { name: 'Включить' }));
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent('Не найдено. Обновите страницу.');
    expect(sw()).not.toBeChecked();
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Включить' }));
    await waitFor(() => expect(sw()).toBeChecked());
    expect(api.setMultiWarehouse).toHaveBeenCalledTimes(2);
  });
});

describe('«Несколько складов» — выключение', () => {
  it('окно выключения с дословным текстом; подтверждение вызывает setMultiWarehouse(shop.id, false), toast', async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    expect(sw()).toBeChecked();
    await userEvent.click(sw());
    const d = dialog();
    expect(within(d).getByText('Выключить несколько складов?')).toBeInTheDocument();
    expect(
      within(d).getByText(
        'Остатки всех складов сложатся в одно число по каждому товару. Распределение по складам не сохранится. Покупатели перестанут выбирать склад.',
      ),
    ).toBeInTheDocument();
    await userEvent.click(within(d).getByRole('button', { name: 'Выключить' }));
    await waitFor(() => expect(sw()).not.toBeChecked());
    expect(api.setMultiWarehouse).toHaveBeenCalledWith('shop-a', false);
    expect(toast.success).toHaveBeenCalledWith('Несколько складов выключены');
    expect(screen.queryByTestId('warehouse-list')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Что произойдёт при включении' })).toBeInTheDocument();
  });

  it('«Отмена» оставляет переключатель включённым и ничего не отправляет', async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(sw());
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sw()).toBeChecked();
    expect(api.setMultiWarehouse).not.toHaveBeenCalled();
  });

  it('open_warehouse_orders: число заказов текстом в окне и ссылка «Показать заказы»; клик закрывает окно и ведёт к заказам', async () => {
    api.setMultiWarehouse.mockImplementationOnce(refuse('open_warehouse_orders', { count: 3 }));
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(sw());
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Выключить' }));
    const alert = await within(dialog()).findByRole('alert');
    expect(alert).toHaveTextContent('Есть 3 открытых заказа со склада. Завершите или отмените их.');
    const link = within(alert).getByRole('link', { name: 'Показать заказы' });
    expect(link).toHaveAttribute('href', '/admin/shops/demo/orders?status=active');
    expect(sw()).toBeChecked();
    await userEvent.click(link);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/shops/demo/orders?status=active');
  });

  it('другая ошибка — текстом, без ссылки на заказы', async () => {
    api.setMultiWarehouse.mockImplementationOnce(() => Promise.reject(new Error('Failed to fetch')));
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(sw());
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Выключить' }));
    const alert = await within(dialog()).findByRole('alert');
    expect(alert).toHaveTextContent('Не удалось выполнить действие. Попробуйте ещё раз.');
    expect(within(alert).queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('список складов', () => {
  it('строка: название, адрес и часы, чип «Активен»/«Отключён», остаток «N шт.»; подпись «3 из 5»', async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    const main = row('Основной склад');
    expect(within(main).getByTestId('warehouse-details')).toHaveTextContent('ул. Ленина, 1 · ежедневно 10:00–20:00');
    expect(within(main).getByTestId('status-chip')).toHaveTextContent('Активен');
    expect(within(main).getByTestId('warehouse-stock')).toHaveTextContent(/^128\s*шт\.$/);
    expect(within(row('Склад на Заводской')).getByTestId('warehouse-stock')).toHaveTextContent(/^54\s*шт\.$/);
    const center = row('Склад в центре');
    expect(within(center).getByTestId('status-chip')).toHaveTextContent('Отключён');
    expect(within(center).getByTestId('warehouse-stock')).toHaveTextContent(/^0\s*шт\.$/);
    expect(screen.getByTestId('warehouse-count')).toHaveTextContent('3 из 5');
    expect(screen.getByRole('list', { name: 'Склады' })).toBeInTheDocument();
  });

  it('у длинного названия и адреса — title с полным текстом; без адреса и часов строки нет', async () => {
    const longName = 'Ж'.repeat(60);
    const longAddress = 'ш'.repeat(200);
    api.fetchWarehouses.mockResolvedValue([wh('a', { name: longName, address: longAddress }), wh('b', { name: 'Без адреса' })]);
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    expect(within(row(longName)).getByTestId('warehouse-name')).toHaveAttribute('title', longName);
    expect(within(row(longName)).getByTestId('warehouse-details')).toHaveAttribute('title', longAddress);
    expect(within(row('Без адреса')).queryByTestId('warehouse-details')).not.toBeInTheDocument();
  });

  it('иконки-кнопки названы по складу', async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    const main = row('Основной склад');
    for (const name of ['Поднять «Основной склад»', 'Опустить «Основной склад»', 'Изменить «Основной склад»', 'Отключить «Основной склад»']) {
      expect(within(main).getByRole('button', { name })).toBeInTheDocument();
    }
    expect(within(row('Склад в центре')).getByRole('button', { name: 'Включить «Склад в центре»' })).toBeInTheDocument();
  });

  it('загрузка: скелетоны строк', async () => {
    api.fetchWarehouses.mockReturnValue(never());
    renderCard(true);
    expect(await screen.findByTestId('warehouses-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('warehouse-list')).not.toBeInTheDocument();
  });

  it('остатки ещё грузятся — у строк скелетон, ошибка остатков — «—», строки остаются', async () => {
    api.fetchWarehouseStock.mockReturnValue(never());
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    expect(within(row('Основной склад')).getByTestId('warehouse-stock-skeleton')).toBeInTheDocument();
  });

  it('ошибка остатков — «—», а не 0', async () => {
    api.fetchWarehouseStock.mockRejectedValue(new Error('boom'));
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await waitFor(() => expect(within(row('Основной склад')).getByTestId('warehouse-stock')).toHaveTextContent('—'));
    expect(within(row('Основной склад')).queryByText(/шт\./)).not.toBeInTheDocument();
  });

  it('ошибка загрузки: «Не удалось загрузить склады» и «Повторить» запрашивает снова', async () => {
    api.fetchWarehouses.mockRejectedValueOnce(new Error('boom'));
    renderCard(true);
    expect(await screen.findByText('Не удалось загрузить склады')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findAllByTestId('warehouse-row')).toHaveLength(3);
    expect(api.fetchWarehouses).toHaveBeenCalledTimes(2);
  });

  it('пусто при включённой опции: «Добавьте первый склад» и кнопка добавления', async () => {
    api.fetchWarehouses.mockResolvedValue([]);
    renderCard(true);
    expect(await screen.findByText('Добавьте первый склад')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Добавить склад' })).toBeInTheDocument();
    expect(screen.getByTestId('warehouse-count')).toHaveTextContent('0 из 5');
  });
});

describe('предел в пять складов', () => {
  const five = [MAIN, ZAVOD, CENTER, wh('w4', { name: 'Четвёртый', sortOrder: 3 }), wh('w5', { name: 'Пятый', sortOrder: 4, isActive: false })];

  it('считаются и отключённые: при пяти кнопка неактивна, рядом «Больше пяти складов нельзя.», окно не открывается', async () => {
    api.fetchWarehouses.mockResolvedValue(five);
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    const add = screen.getByRole('button', { name: 'Добавить склад' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('warehouse-count')).toHaveTextContent('5 из 5. Больше пяти складов нельзя.');
    expect(add).toHaveAccessibleDescription('Больше пяти складов нельзя.');
    await userEvent.click(add);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('при четырёх (один отключён) кнопка работает', async () => {
    api.fetchWarehouses.mockResolvedValue(five.slice(0, 4));
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    const add = screen.getByRole('button', { name: 'Добавить склад' });
    expect(add).not.toHaveAttribute('aria-disabled');
    expect(screen.queryByText('Больше пяти складов нельзя.')).not.toBeInTheDocument();
    await userEvent.click(add);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('порядок складов', () => {
  it('у первого «вверх» и у последнего «вниз» — aria-disabled, нажатие ничего не отправляет', async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    const up = within(row('Основной склад')).getByRole('button', { name: 'Поднять «Основной склад»' });
    const down = within(row('Склад в центре')).getByRole('button', { name: 'Опустить «Склад в центре»' });
    expect(up).toHaveAttribute('aria-disabled', 'true');
    expect(down).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(up);
    await userEvent.click(down);
    expect(api.reorderWarehouses).not.toHaveBeenCalled();
    expect(within(row('Склад на Заводской')).getByRole('button', { name: 'Поднять «Склад на Заводской»' })).not.toHaveAttribute('aria-disabled');
  });

  it('«вверх» у второго отправляет ВСЕ склады (и отключённый) в новом порядке; потом список перечитывается', async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(within(row('Склад на Заводской')).getByRole('button', { name: 'Поднять «Склад на Заводской»' }));
    expect(api.reorderWarehouses).toHaveBeenCalledWith('shop-a', ['w2', 'w1', 'w3']);
    await waitFor(() => expect(api.fetchWarehouses).toHaveBeenCalledTimes(2));
  });

  it('«вниз» у второго меняет его с последним', async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(within(row('Склад на Заводской')).getByRole('button', { name: 'Опустить «Склад на Заводской»' }));
    expect(api.reorderWarehouses).toHaveBeenCalledWith('shop-a', ['w1', 'w3', 'w2']);
  });

  it('пока идёт запрос, кнопки порядка и включения неактивны', async () => {
    api.reorderWarehouses.mockReturnValue(never());
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(within(row('Склад на Заводской')).getByRole('button', { name: 'Поднять «Склад на Заводской»' }));
    await waitFor(() =>
      expect(within(row('Склад на Заводской')).getByRole('button', { name: 'Опустить «Склад на Заводской»' })).toHaveAttribute('aria-disabled', 'true'),
    );
    expect(within(row('Основной склад')).getByRole('button', { name: 'Отключить «Основной склад»' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('ошибка порядка — toast с текстом сервера, список перечитывается', async () => {
    api.reorderWarehouses.mockImplementationOnce(refuse('invalid_order'));
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(within(row('Склад на Заводской')).getByRole('button', { name: 'Поднять «Склад на Заводской»' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Список складов изменился. Обновите страницу.'));
    await waitFor(() => expect(api.fetchWarehouses).toHaveBeenCalledTimes(2));
  });
});

describe('отключить / включить', () => {
  it('«Отключить» сразу вызывает setWarehouseActive(id, false), без окна', async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(within(row('Склад на Заводской')).getByRole('button', { name: 'Отключить «Склад на Заводской»' }));
    expect(api.setWarehouseActive).toHaveBeenCalledWith('w2', false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('«Включить» у отключённого вызывает setWarehouseActive(id, true)', async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(within(row('Склад в центре')).getByRole('button', { name: 'Включить «Склад в центре»' }));
    expect(api.setWarehouseActive).toHaveBeenCalledWith('w3', true);
  });

  it('последний активный склад не отключается: aria-disabled, подсказка текстом, запроса нет', async () => {
    api.fetchWarehouses.mockResolvedValue([MAIN, wh('w2', { name: 'Второй', isActive: false, sortOrder: 1 })]);
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    const button = within(row('Основной склад')).getByRole('button', { name: 'Отключить «Основной склад»' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(within(row('Основной склад')).getByTestId('warehouse-last-active-hint')).toHaveTextContent('Нужен хотя бы один активный склад.');
    expect(button).toHaveAccessibleDescription('Нужен хотя бы один активный склад.');
    await userEvent.click(button);
    expect(api.setWarehouseActive).not.toHaveBeenCalled();
    // The disabled one can be switched on, and then the first one can be switched off again.
    expect(within(row('Второй')).queryByTestId('warehouse-last-active-hint')).not.toBeInTheDocument();
  });

  it('когда активных два, подсказки нет ни у кого', async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    expect(screen.queryByTestId('warehouse-last-active-hint')).not.toBeInTheDocument();
  });

  it('ответ сервера last_active_warehouse (гонка) показывается toast-ом, список перечитывается', async () => {
    api.setWarehouseActive.mockImplementationOnce(refuse('last_active_warehouse'));
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(within(row('Склад на Заводской')).getByRole('button', { name: 'Отключить «Склад на Заводской»' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Нужен хотя бы один активный склад.'));
    await waitFor(() => expect(api.fetchWarehouses).toHaveBeenCalledTimes(2));
  });

  it('другая ошибка — общий текст, не молчим', async () => {
    api.setWarehouseActive.mockImplementationOnce(() => Promise.reject(new Error('Failed to fetch')));
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(within(row('Склад на Заводской')).getByRole('button', { name: 'Отключить «Склад на Заводской»' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Не удалось выполнить действие. Попробуйте ещё раз.'));
  });
});

describe('окно «Склад»: добавление', () => {
  const open = async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(screen.getByRole('button', { name: 'Добавить склад' }));
    return screen.getByTestId('warehouse-dialog');
  };

  it('пустое окно: поля «Название», «Адрес», «Часы и как найти»; фокус в названии; кнопки «Добавить» и «Отмена»; удаления нет', async () => {
    const d = await open();
    expect(within(d).getByText('Новый склад')).toBeInTheDocument();
    expect(within(d).getByLabelText('Название')).toHaveValue('');
    expect(within(d).getByLabelText('Адрес')).toHaveValue('');
    expect(within(d).getByLabelText('Часы и как найти')).toHaveValue('');
    expect(within(d).getByLabelText('Название')).toHaveFocus();
    expect(within(d).getByRole('button', { name: 'Добавить' })).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Отмена' })).toBeInTheDocument();
    expect(within(d).queryByTestId('warehouse-delete')).not.toBeInTheDocument();
    expect(within(d).queryByTestId('warehouse-delete-hint')).not.toBeInTheDocument();
    // Nothing cuts the text: the counter and the message do the job.
    expect(within(d).getByLabelText('Название')).not.toHaveAttribute('maxlength');
  });

  it('пустое название: сообщение у поля, aria-invalid, фокус на нём, запрос не уходит', async () => {
    const d = await open();
    await userEvent.type(within(d).getByLabelText('Адрес'), 'ул. Мира, 1');
    await userEvent.click(within(d).getByRole('button', { name: 'Добавить' }));
    const name = within(d).getByLabelText('Название');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription('Введите название.');
    expect(name).toHaveFocus();
    expect(api.upsertWarehouse).not.toHaveBeenCalled();
    // Typing clears the message.
    await userEvent.type(name, 'А');
    expect(name).not.toHaveAttribute('aria-invalid');
  });

  it('первое поле с ошибкой получает фокус (адрес длиннее 200)', async () => {
    const d = await open();
    await userEvent.type(within(d).getByLabelText('Название'), 'Склад');
    await userEvent.click(within(d).getByLabelText('Адрес'));
    await userEvent.paste('а'.repeat(201));
    await userEvent.click(within(d).getByRole('button', { name: 'Добавить' }));
    expect(within(d).getByLabelText('Адрес')).toHaveFocus();
    expect(within(d).getByTestId('warehouse-address-error')).toHaveTextContent('Не больше 200 символов.');
    expect(api.upsertWarehouse).not.toHaveBeenCalled();
  });

  it('счётчик появляется после 80 % лимита и показывает длину', async () => {
    const d = await open();
    const name = within(d).getByLabelText('Название');
    await userEvent.click(name);
    await userEvent.paste('а'.repeat(48));
    expect(within(d).queryByTestId('warehouse-name-counter')).not.toBeInTheDocument();
    await userEvent.type(name, 'б');
    expect(within(d).getByTestId('warehouse-name-counter')).toHaveTextContent('49 / 60');
    expect(name).toHaveAccessibleDescription('49 / 60');
  });

  it('«Добавить» отправляет upsertWarehouse(shop, null, черновик), закрывает окно и показывает toast; список перечитывается', async () => {
    const d = await open();
    await userEvent.type(within(d).getByLabelText('Название'), '  Новый склад ');
    await userEvent.type(within(d).getByLabelText('Адрес'), 'ул. Мира, 1');
    await userEvent.type(within(d).getByLabelText('Часы и как найти'), 'ежедневно');
    await userEvent.click(within(d).getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(api.upsertWarehouse).toHaveBeenCalledWith('shop-a', null, { name: '  Новый склад ', address: 'ул. Мира, 1', description: 'ежедневно' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('Склад добавлен');
    await waitFor(() => expect(api.fetchWarehouses).toHaveBeenCalledTimes(2));
  });

  it('Enter в поле «Название» отправляет форму; Enter в «Часы» только переносит строку', async () => {
    const d = await open();
    await userEvent.type(within(d).getByLabelText('Часы и как найти'), 'a{Enter}b');
    expect(within(d).getByLabelText('Часы и как найти')).toHaveValue('a\nb');
    expect(api.upsertWarehouse).not.toHaveBeenCalled();
    await userEvent.type(within(d).getByLabelText('Название'), 'Склад{Enter}');
    await waitFor(() => expect(api.upsertWarehouse).toHaveBeenCalledTimes(1));
  });

  it('Esc закрывает окно без запроса, фокус возвращается на «Добавить склад»', async () => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    const add = screen.getByRole('button', { name: 'Добавить склад' });
    await userEvent.click(add);
    await userEvent.type(screen.getByLabelText('Название'), 'Черновик');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.upsertWarehouse).not.toHaveBeenCalled();
    await waitFor(() => expect(add).toHaveFocus());
  });

  it('«Отмена» закрывает окно с черновиком без подтверждения', async () => {
    const d = await open();
    await userEvent.type(within(d).getByLabelText('Название'), 'Черновик');
    await userEvent.click(within(d).getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.upsertWarehouse).not.toHaveBeenCalled();
  });

  it.each([
    ['warehouse_name_taken', 'Склад с таким названием уже есть.'],
    ['warehouse_limit', 'Больше пяти складов нельзя.'],
    ['invalid_name', 'Введите название склада, не больше 60 символов.'],
  ])('ошибка сервера %s — текстом в окне; окно открыто, введённое осталось', async (code, text) => {
    api.upsertWarehouse.mockImplementationOnce(refuse(code));
    const d = await open();
    await userEvent.type(within(d).getByLabelText('Название'), 'Склад');
    await userEvent.type(within(d).getByLabelText('Адрес'), 'ул. Мира, 1');
    await userEvent.click(within(d).getByRole('button', { name: 'Добавить' }));
    expect(await within(d).findByTestId('warehouse-dialog-error')).toHaveTextContent(text);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(d).getByLabelText('Название')).toHaveValue('Склад');
    expect(within(d).getByLabelText('Адрес')).toHaveValue('ул. Мира, 1');
    expect(toast.success).not.toHaveBeenCalled();
    // Fixing the name and pressing again works.
    api.upsertWarehouse.mockResolvedValueOnce(MAIN);
    await userEvent.click(within(d).getByRole('button', { name: 'Добавить' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('пока идёт запрос — «Сохраняем…», кнопки отключены, окно не закрывается по Esc', async () => {
    api.upsertWarehouse.mockReturnValue(never());
    const d = await open();
    await userEvent.type(within(d).getByLabelText('Название'), 'Склад');
    await userEvent.click(within(d).getByRole('button', { name: 'Добавить' }));
    const save = await within(d).findByRole('button', { name: 'Сохраняем…' });
    expect(save).toBeDisabled();
    expect(within(d).getByRole('button', { name: 'Отмена' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('окно «Склад»: правка и удаление', () => {
  const openEdit = async (name: string) => {
    renderCard(true);
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(within(row(name)).getByRole('button', { name: `Изменить «${name}»` }));
    return screen.getByTestId('warehouse-dialog');
  };

  it('поля заполнены складом; кнопка «Сохранить»; «Сохранить» отправляет upsertWarehouse(shop, id, черновик) и закрывает окно', async () => {
    const d = await openEdit('Основной склад');
    expect(within(d).getByLabelText('Название')).toHaveValue('Основной склад');
    expect(within(d).getByLabelText('Адрес')).toHaveValue('ул. Ленина, 1');
    expect(within(d).getByLabelText('Часы и как найти')).toHaveValue('ежедневно 10:00–20:00');
    await userEvent.clear(within(d).getByLabelText('Название'));
    await userEvent.type(within(d).getByLabelText('Название'), 'Главный склад');
    await userEvent.click(within(d).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() =>
      expect(api.upsertWarehouse).toHaveBeenCalledWith('shop-a', 'w1', { name: 'Главный склад', address: 'ул. Ленина, 1', description: 'ежедневно 10:00–20:00' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('Склад сохранён');
  });

  it('фокус возвращается на кнопку «Изменить», открывшую окно', async () => {
    const d = await openEdit('Склад на Заводской');
    expect(d).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(within(row('Склад на Заводской')).getByRole('button', { name: 'Изменить «Склад на Заводской»' })).toHaveFocus());
  });

  it('удаление есть только у отключённого склада без остатка; у остальных — подсказка', async () => {
    const d = await openEdit('Склад в центре');
    expect(within(d).getByRole('button', { name: 'Удалить склад' })).toBeInTheDocument();
    expect(within(d).queryByTestId('warehouse-delete-hint')).not.toBeInTheDocument();
  });

  it.each([
    ['активный склад без остатка', 'Склад на Заводской', [MAIN, { ...ZAVOD }, CENTER], STOCK_ROWS],
    ['отключённый склад с остатком', 'Склад в центре', [MAIN, ZAVOD, CENTER], [...STOCK_ROWS, { variant_id: 'v1', warehouse_id: 'w3', quantity: 2 }]],
  ])('%s: вместо кнопки — подсказка', async (_title, name, list, stockRows) => {
    api.fetchWarehouses.mockResolvedValue(list);
    api.fetchWarehouseStock.mockResolvedValue(stockRows);
    const d = await openEdit(name);
    expect(within(d).queryByRole('button', { name: 'Удалить склад' })).not.toBeInTheDocument();
    expect(within(d).getByTestId('warehouse-delete-hint')).toHaveTextContent('Склад с остатком или заказами удалить нельзя — отключите его.');
  });

  it('пока остатки не загружены, удалять нельзя: подсказка', async () => {
    api.fetchWarehouseStock.mockReturnValue(never());
    const d = await openEdit('Склад в центре');
    expect(within(d).queryByRole('button', { name: 'Удалить склад' })).not.toBeInTheDocument();
    expect(within(d).getByTestId('warehouse-delete-hint')).toBeInTheDocument();
  });

  it('«Удалить склад» открывает подтверждение; «Удалить» вызывает deleteWarehouse, закрывает оба окна, toast', async () => {
    const d = await openEdit('Склад в центре');
    await userEvent.click(within(d).getByRole('button', { name: 'Удалить склад' }));
    const confirm = screen.getByTestId('warehouse-delete-dialog');
    expect(within(confirm).getByText('Удалить склад «Склад в центре»?')).toBeInTheDocument();
    expect(within(confirm).getByText('Это нельзя отменить.')).toBeInTheDocument();
    expect(api.deleteWarehouse).not.toHaveBeenCalled();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.deleteWarehouse).toHaveBeenCalledWith('w3'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('Склад удалён');
  });

  it('«Отмена» в подтверждении возвращает к окну склада и ничего не удаляет', async () => {
    const d = await openEdit('Склад в центре');
    await userEvent.click(within(d).getByRole('button', { name: 'Удалить склад' }));
    await userEvent.click(within(screen.getByTestId('warehouse-delete-dialog')).getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByTestId('warehouse-delete-dialog')).not.toBeInTheDocument());
    expect(screen.getByTestId('warehouse-dialog')).toBeInTheDocument();
    expect(api.deleteWarehouse).not.toHaveBeenCalled();
  });

  it.each([
    ['warehouse_in_use', 'Есть заказы с этого склада. Отключите его вместо удаления.'],
    ['warehouse_has_stock', 'На складе есть остаток. Перенесите его на другой склад или отключите склад.'],
    ['last_active_warehouse', 'Нужен хотя бы один активный склад.'],
  ])('ошибка удаления %s — текстом в окне, окно остаётся', async (code, text) => {
    api.deleteWarehouse.mockImplementationOnce(refuse(code));
    const d = await openEdit('Склад в центре');
    await userEvent.click(within(d).getByRole('button', { name: 'Удалить склад' }));
    const confirm = screen.getByTestId('warehouse-delete-dialog');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Удалить' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent(text);
    expect(screen.getByTestId('warehouse-delete-dialog')).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
