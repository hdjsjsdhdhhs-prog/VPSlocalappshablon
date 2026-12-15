import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { barSave, barStatus, renderAdminPage, replaceText, server, wireApi } from '@/test/admin-settings-kit';

const api = vi.hoisted(() => ({ fetchAdminShop: vi.fn(), updateShopSettings: vi.fn() }));
vi.mock('../api', () => api);
vi.mock('../components/ImagePicker', () => ({ ImagePicker: () => null }));
vi.mock('../media', () => ({ uploadShopImage: vi.fn(), removeImageIfUnused: vi.fn() }));

const instructions = () => screen.findByTestId('settings-pickup-instructions');

beforeEach(() => {
  vi.clearAllMocks();
  wireApi(api);
});

describe('«Склады и получение»: блоки страницы', () => {
  it('здесь «Способы получения» с прежними идентификаторами; палитры, названия и информации нет', async () => {
    renderAdminPage('fulfillment');
    await instructions();
    expect(screen.getByText('Способы получения')).toBeInTheDocument();
    expect(screen.getByTestId('settings-fulfillment')).toBeInTheDocument();
    expect(screen.getByTestId('settings-delivery')).toBeInTheDocument();
    expect(screen.getByTestId('settings-pickup')).toBeInTheDocument();
    expect(screen.getByText('Доставка (покупатель указывает адрес)')).toBeInTheDocument();
    expect(screen.queryByText('Палитра')).not.toBeInTheDocument();
    expect(screen.queryByTestId('settings-name')).not.toBeInTheDocument();
    expect(screen.queryByTestId('settings-channel')).not.toBeInTheDocument();
  });
});

describe('«Склады и получение»: панель сохранения вместо нижней кнопки', () => {
  it('нижней кнопки нет, панель вверху, слов «опубликовать изменения» нет', async () => {
    renderAdminPage('fulfillment');
    await instructions();
    expect(screen.queryByTestId('settings-save')).not.toBeInTheDocument();
    expect(screen.queryByText(/опубликовать изменения/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Сохранить/ })).toHaveLength(1);
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(barSave()).toBeDisabled();
    // Under the page header (the sections navigation is now a sidebar / bottom bar, not a strip above the bar) and above the form.
    const header = screen.getByTestId('admin-header');
    const bar = screen.getByTestId('save-bar');
    expect(header.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar.compareDocumentPosition(screen.getByTestId('settings-fulfillment')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('подсказка для опубликованного магазина и для предпросмотра', async () => {
    renderAdminPage('fulfillment');
    await instructions();
    expect(screen.getByText('Изменения сразу видны покупателям')).toBeInTheDocument();
  });

  it('подсказка для предпросмотра', async () => {
    wireApi(api, { mode: 'preview' });
    renderAdminPage('fulfillment');
    await instructions();
    expect(screen.getByText('Витрина в режиме предпросмотра: покупатели изменений не видят')).toBeInTheDocument();
  });

  it('правка инструкции делает «Сохранить» доступной; в запросе только три столбца; потом страница чистая', async () => {
    renderAdminPage('fulfillment');
    await replaceText(await instructions(), '  Самовывоз: ул. Мира, 1  ');
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
    expect(barSave()).toBeEnabled();

    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.updateShopSettings).toHaveBeenCalledTimes(1);
    expect(api.updateShopSettings).toHaveBeenCalledWith('shop-id', {
      delivery_enabled: true,
      pickup_enabled: true,
      pickup_instructions: 'Самовывоз: ул. Мира, 1',
    });
    // The trimmed text is shown, and the page is clean again.
    expect(screen.getByTestId('settings-pickup-instructions')).toHaveValue('Самовывоз: ул. Мира, 1');
    expect(barSave()).toBeDisabled();
  });

  it('«Склады и получение» не трогает название, тему, info и settings', async () => {
    const before = structuredClone(server.stored);
    renderAdminPage('fulfillment');
    await userEvent.click(await screen.findByTestId('settings-pickup'));
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(server.stored).toMatchObject({
      name: before.name,
      description: before.description,
      theme_config: before.theme_config,
      info: before.info,
      settings: before.settings,
      pickup_enabled: false,
    });
  });

  it('«Отменить» возвращает переключатели и инструкцию к сохранённому', async () => {
    renderAdminPage('fulfillment');
    await userEvent.click(await screen.findByTestId('settings-delivery'));
    await replaceText(screen.getByTestId('settings-pickup-instructions'), 'Другое');
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(screen.getByTestId('settings-delivery')).toBeChecked();
    expect(screen.getByTestId('settings-pickup-instructions')).toHaveValue('');
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(api.updateShopSettings).not.toHaveBeenCalled();
  });

  it('возврат правки руками тоже делает страницу чистой', async () => {
    renderAdminPage('fulfillment');
    const delivery = await screen.findByTestId('settings-delivery');
    await userEvent.click(delivery);
    expect(barSave()).toBeEnabled();
    await userEvent.click(delivery);
    expect(barSave()).toBeDisabled();
  });

  it('Ctrl+S сохраняет', async () => {
    renderAdminPage('fulfillment');
    await replaceText(await instructions(), 'По горячей клавише');
    fireEvent.keyDown(document, { code: 'KeyS', key: 's', ctrlKey: true });
    await waitFor(() => expect(api.updateShopSettings).toHaveBeenCalledTimes(1));
  });
});

describe('«Склады и получение»: предупреждение «оба способа выключены»', () => {
  it('появляется при двух выключенных способах и исчезает, когда один включён; сохранение не блокируется', async () => {
    renderAdminPage('fulfillment');
    await userEvent.click(await screen.findByTestId('settings-delivery'));
    expect(screen.queryByTestId('settings-fulfillment-warning')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('settings-pickup'));
    expect(screen.getByTestId('settings-fulfillment-warning')).toHaveTextContent(
      'Оба способа выключены — покупатели не смогут оформить заказ. Включите доставку или самовывоз.',
    );

    // As before: the warning does not block saving.
    expect(barSave()).toBeEnabled();
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.updateShopSettings).toHaveBeenCalledWith('shop-id', expect.objectContaining({ delivery_enabled: false, pickup_enabled: false }));

    await userEvent.click(screen.getByTestId('settings-pickup'));
    expect(screen.queryByTestId('settings-fulfillment-warning')).not.toBeInTheDocument();
  });
});

describe('«Склады и получение»: ошибки и уход со страницы', () => {
  it('ошибка сервера показывается в панели, «Повторить» отправляет ту же правку ещё раз', async () => {
    api.updateShopSettings.mockRejectedValueOnce(new Error('Сервер недоступен'));
    renderAdminPage('fulfillment');
    await replaceText(await instructions(), 'Правка');
    await userEvent.click(barSave());
    expect(await screen.findByRole('alert')).toHaveTextContent('Не сохранилось: Сервер недоступен');
    expect(screen.getByTestId('settings-pickup-instructions')).toHaveValue('Правка');

    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.updateShopSettings).toHaveBeenCalledTimes(2);
  });

  it('переход на другую вкладку с правкой открывает диалог; «Остаться» остаётся с правкой', async () => {
    const router = renderAdminPage('fulfillment');
    await replaceText(await instructions(), 'Незаконченная правка');
    await userEvent.click(screen.getByRole('link', { name: 'Заказы' }));
    expect(await screen.findByText('Сохранить изменения?')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('unsaved-stay'));
    await waitFor(() => expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/admin/shops/demo/fulfillment');
    expect(screen.getByTestId('settings-pickup-instructions')).toHaveValue('Незаконченная правка');
  });
});
