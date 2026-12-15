import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { barSave, barStatus, renderAdminPage, wireApi } from '@/test/admin-settings-kit';
import type * as WarehousesApi from '../warehouses-api';

const api = vi.hoisted(() => ({ fetchAdminShop: vi.fn(), updateShopSettings: vi.fn() }));
const warehousesApi = vi.hoisted(() => ({
  fetchWarehouses: vi.fn(),
  fetchWarehouseStock: vi.fn(),
  setMultiWarehouse: vi.fn(),
  setWarehouseActive: vi.fn(),
  reorderWarehouses: vi.fn(),
}));
vi.mock('../api', () => api);
vi.mock('../components/ImagePicker', () => ({ ImagePicker: () => null }));
vi.mock('../media', () => ({ uploadShopImage: vi.fn(), removeImageIfUnused: vi.fn() }));
vi.mock('../warehouses-api', async (importOriginal) => ({ ...(await importOriginal<typeof WarehousesApi>()), ...warehousesApi }));

const w = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  shopId: 'shop-id',
  name,
  address: null,
  description: null,
  sortOrder: 0,
  isActive: true,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  wireApi(api);
  warehousesApi.fetchWarehouses.mockReset().mockResolvedValue([w('a', 'Основной склад'), w('b', 'Склад на Заводской', { sortOrder: 1 })]);
  warehousesApi.fetchWarehouseStock.mockReset().mockResolvedValue([]);
  warehousesApi.setMultiWarehouse.mockReset().mockResolvedValue({ shopId: 'shop-id', multiWarehouse: true, changed: true });
  warehousesApi.setWarehouseActive.mockReset().mockResolvedValue(undefined);
  warehousesApi.reorderWarehouses.mockReset().mockResolvedValue(undefined);
});

describe('«Склады и получение»: карточка «Несколько складов» под способами получения', () => {
  it('опция выключена: новая карточка стоит ПОД прежней, склады и остатки не запрашиваются', async () => {
    renderAdminPage('fulfillment');
    const methods = await screen.findByTestId('settings-fulfillment');
    const card = screen.getByTestId('warehouses-card');
    expect(methods.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(card).getByRole('switch', { name: 'Несколько складов' })).not.toBeChecked();
    await new Promise((r) => setTimeout(r, 30));
    expect(warehousesApi.fetchWarehouses).not.toHaveBeenCalled();
    expect(warehousesApi.fetchWarehouseStock).not.toHaveBeenCalled();
  });

  it('панель сохранения только у «Способов получения»: действия склада её не трогают', async () => {
    renderAdminPage('fulfillment');
    await screen.findByTestId('warehouses-card');
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    await userEvent.click(screen.getByRole('switch', { name: 'Несколько складов' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Отмена' }));
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(barSave()).toBeDisabled();
    expect(screen.getAllByRole('button', { name: /Сохранить/ })).toHaveLength(1);
    expect(api.updateShopSettings).not.toHaveBeenCalled();
  });

  it('опция включена: список складов на странице, панель по-прежнему чистая после действий со складом', async () => {
    wireApi(api, { multi_warehouse: true });
    renderAdminPage('fulfillment');
    const rows = await screen.findAllByTestId('warehouse-row');
    expect(rows).toHaveLength(2);
    expect(screen.getByRole('switch', { name: 'Несколько складов' })).toBeChecked();
    await userEvent.click(within(rows[0]!).getByRole('button', { name: 'Отключить «Основной склад»' }));
    expect(warehousesApi.setWarehouseActive).toHaveBeenCalledWith('a', false);
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(api.updateShopSettings).not.toHaveBeenCalled();
  });

  it('правка способа получения не мешает складам и наоборот: «Доставка» делает страницу грязной, склады — нет', async () => {
    wireApi(api, { multi_warehouse: true });
    renderAdminPage('fulfillment');
    await screen.findAllByTestId('warehouse-row');
    await userEvent.click(screen.getByTestId('settings-delivery'));
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
    expect(screen.getAllByTestId('warehouse-row')).toHaveLength(2);
  });
});
