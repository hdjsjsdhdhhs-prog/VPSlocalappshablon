import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { barSave, barStatus, renderAdminPage, replaceText, server, wireApi } from '@/test/admin-settings-kit';

// 0064, characterization: what the owner sees and does in the rows whose touch targets grow on a phone (switch rows,
// fields, «Заменить» / «Удалить» of the logo). Written on the markup BEFORE the change and run again after it: unchanged.
const api = vi.hoisted(() => ({ fetchAdminShop: vi.fn(), updateShopSettings: vi.fn() }));
vi.mock('../api', () => api);
vi.mock('../media', () => ({
  ImageValidationError: class extends Error {},
  prepareImage: vi.fn(),
  uploadShopImage: vi.fn(),
  removeImageIfUnused: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
  wireApi(api, { logo_path: 'shop/logo/1.webp' });
});

describe('«Склады и получение»: строки с переключателями', () => {
  it('нажатие по тексту подписи переключает «Доставку» и «Самовывоз»; подпись и имя переключателя прежние', async () => {
    renderAdminPage('fulfillment');
    const delivery = await screen.findByTestId('settings-delivery');
    const pickup = screen.getByTestId('settings-pickup');
    expect(delivery).toHaveAttribute('role', 'switch');
    expect(delivery).toHaveAccessibleName('Доставка (покупатель указывает адрес)');
    expect(pickup).toHaveAccessibleName('Самовывоз');
    expect(delivery).toBeChecked();
    expect(pickup).toBeChecked();

    await userEvent.click(screen.getByText('Доставка (покупатель указывает адрес)'));
    expect(delivery).not.toBeChecked();
    expect(pickup).toBeChecked();
    await userEvent.click(screen.getByText('Самовывоз', { selector: 'label' }));
    expect(pickup).not.toBeChecked();
    expect(barSave()).toBeEnabled();
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.updateShopSettings).toHaveBeenCalledWith('shop-id', expect.objectContaining({ delivery_enabled: false, pickup_enabled: false }));
  });

  it('порядок Tab: доставка, самовывоз, инструкция', async () => {
    renderAdminPage('fulfillment');
    const delivery = await screen.findByTestId('settings-delivery');
    delivery.focus();
    await userEvent.tab();
    expect(screen.getByTestId('settings-pickup')).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByTestId('settings-pickup-instructions')).toHaveFocus();
  });
});

describe('«Магазин и контакты»: поля, переключатели блоков, логотип', () => {
  it('поле «Название» и поля информации принимают ввод', async () => {
    renderAdminPage('store');
    const name = await screen.findByTestId('settings-name');
    await replaceText(name, 'Новое имя');
    expect(name).toHaveValue('Новое имя');
    const address = screen.getByLabelText('Адрес');
    await replaceText(address, 'Тверская, 1');
    expect(address).toHaveValue('Тверская, 1');
    expect(barSave()).toBeEnabled();
  });

  it('нажатие по тексту подписи переключает «Показывать категории» и «Показывать блок «О магазине»»', async () => {
    renderAdminPage('store');
    await screen.findByTestId('settings-name');
    const categories = screen.getByRole('switch', { name: 'Показывать категории' });
    const info = screen.getByRole('switch', { name: 'Показывать блок «О магазине»' });
    expect(categories).toBeChecked();
    expect(info).toBeChecked();
    await userEvent.click(screen.getByText('Показывать категории'));
    expect(categories).not.toBeChecked();
    await userEvent.click(screen.getByText('Показывать блок «О магазине»'));
    expect(info).not.toBeChecked();
    expect(barSave()).toBeEnabled();
  });

  it('у логотипа есть «Заменить» (открывает выбор файла) и «Удалить» (сразу убирает логотип)', async () => {
    const open = vi.spyOn(HTMLInputElement.prototype, 'click');
    renderAdminPage('store');
    await screen.findByTestId('settings-name');
    await userEvent.click(screen.getByRole('button', { name: 'Заменить' }));
    expect(open).toHaveBeenCalled();
    open.mockRestore();

    await userEvent.click(screen.getByRole('button', { name: 'Удалить' }));
    await waitFor(() => expect(api.updateShopSettings).toHaveBeenCalledWith('shop-id', { logo_path: null }));
    expect(server.stored.logo_path).toBeNull();
  });
});
