import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { barSave, barStatus, renderAdminPage, replaceText, server, wireApi } from '@/test/admin-settings-kit';

const api = vi.hoisted(() => ({ fetchAdminShop: vi.fn(), updateShopSettings: vi.fn() }));
vi.mock('../api', () => api);
vi.mock('../components/ImagePicker', () => ({ ImagePicker: () => null }));
vi.mock('../media', () => ({ uploadShopImage: vi.fn(), removeImageIfUnused: vi.fn() }));

const nameInput = () => screen.findByTestId('settings-name');

beforeEach(() => {
  vi.clearAllMocks();
  wireApi(api);
});

describe('«Магазин и контакты»: блоки страницы', () => {
  it('здесь «Магазин» и «Информация и блоки»; палитры и способов получения нет', async () => {
    renderAdminPage('store');
    await nameInput();
    expect(screen.getByText('Магазин')).toBeInTheDocument();
    expect(screen.getByText('Информация и блоки')).toBeInTheDocument();
    expect(screen.getByTestId('settings-channel')).toBeInTheDocument();
    expect(screen.getByText('Показывать категории')).toBeInTheDocument();
    expect(screen.getByText('Показывать блок «О магазине»')).toBeInTheDocument();
    // The storefront has no featured block, so its toggle is gone from the admin too.
    expect(screen.queryByText('Показывать рекомендуемые')).not.toBeInTheDocument();
    expect(screen.queryByText('Палитра')).not.toBeInTheDocument();
    expect(screen.queryByTestId('settings-fulfillment')).not.toBeInTheDocument();
  });

  it('у логотипа и обложки подпись «Загружается сразу»', async () => {
    renderAdminPage('store');
    await nameInput();
    expect(screen.getAllByText('Загружается сразу')).toHaveLength(2);
  });
});

describe('«Магазин и контакты»: панель сохранения вместо нижней кнопки', () => {
  it('нижней кнопки нет, панель вверху, слов «опубликовать изменения» нет', async () => {
    renderAdminPage('store');
    await nameInput();
    expect(screen.queryByTestId('settings-save')).not.toBeInTheDocument();
    expect(screen.queryByText(/опубликовать изменения/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Сохранить/ })).toHaveLength(1);
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(barSave()).toBeDisabled();
    // Between the page header (the sections navigation is now a sidebar / bottom bar) and the form.
    const header = screen.getByTestId('admin-header');
    const bar = screen.getByTestId('save-bar');
    expect(header.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar.compareDocumentPosition(screen.getByTestId('settings-name')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('подсказка для опубликованного магазина', async () => {
    renderAdminPage('store');
    await nameInput();
    expect(screen.getByText('Изменения сразу видны покупателям')).toBeInTheDocument();
  });

  it('подсказка для предпросмотра', async () => {
    wireApi(api, { mode: 'preview' });
    renderAdminPage('store');
    await nameInput();
    expect(screen.getByText('Витрина в режиме предпросмотра: покупатели изменений не видят')).toBeInTheDocument();
  });

  it('правка делает «Сохранить» доступной, сохранение снова делает страницу чистой', async () => {
    renderAdminPage('store');
    await replaceText(await nameInput(), 'Новое название');
    expect(barStatus()).toHaveTextContent('Есть несохранённые изменения');
    expect(barSave()).toBeEnabled();

    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.updateShopSettings).toHaveBeenCalledTimes(1);
    expect(api.updateShopSettings).toHaveBeenCalledWith('shop-id', expect.objectContaining({ name: 'Новое название', description: 'Описание магазина' }));
    expect(barSave()).toBeDisabled();
    expect(screen.getByTestId('settings-name')).toHaveValue('Новое название');
  });

  it('пробелы вокруг названия обрезаются при сохранении, и страница остаётся чистой', async () => {
    renderAdminPage('store');
    await replaceText(await nameInput(), '  Чай и кофе  ');
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.updateShopSettings).toHaveBeenCalledWith('shop-id', expect.objectContaining({ name: 'Чай и кофе' }));
    expect(screen.getByTestId('settings-name')).toHaveValue('Чай и кофе');
    expect(barSave()).toBeDisabled();
  });

  it('ссылка «@канал» сохраняется как https://t.me/канал, поле показывает сохранённое значение', async () => {
    renderAdminPage('store');
    await nameInput();
    const url = screen.getByLabelText('Ссылка на канал');
    await replaceText(url, '@new_channel');
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(url).toHaveValue('https://t.me/new_channel');
    expect(barSave()).toBeDisabled();
  });

  it('«Отменить» возвращает поля к сохранённому', async () => {
    renderAdminPage('store');
    await replaceText(await nameInput(), 'Другое');
    await userEvent.click(screen.getByRole('button', { name: 'Отменить изменения' }));
    expect(screen.getByTestId('settings-name')).toHaveValue('Демо-магазин');
    expect(barStatus()).toHaveTextContent('Все изменения сохранены');
    expect(api.updateShopSettings).not.toHaveBeenCalled();
  });

  it('возврат правки руками тоже делает страницу чистой', async () => {
    renderAdminPage('store');
    const input = await nameInput();
    await replaceText(input, 'Демо-магазин!');
    expect(barSave()).toBeEnabled();
    await replaceText(input, 'Демо-магазин');
    expect(barSave()).toBeDisabled();
  });

  it('Ctrl+S сохраняет', async () => {
    renderAdminPage('store');
    await replaceText(await nameInput(), 'По горячей клавише');
    fireEvent.keyDown(document, { code: 'KeyS', key: 's', ctrlKey: true });
    await waitFor(() => expect(api.updateShopSettings).toHaveBeenCalledTimes(1));
  });
});

describe('«Магазин и контакты»: целостность данных — только свои поля, jsonb сливается', () => {
  const futureStore = {
    info: { address: 'Москва', phone: '+7 900 000-00-00', futureInfoKey: 'остаётся', telegramChannelUrl: 'https://t.me/demo_channel', telegramChannelLabel: '' },
    settings: { showFeatured: false, showCategories: true, showInfo: true, appearance: { catalog: 'list' } },
  };

  it('в запросе только name, description, info и settings; theme_config и способы получения не отправляются', async () => {
    const before = structuredClone(server.stored);
    renderAdminPage('store');
    await replaceText(await nameInput(), 'Только своё');
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    const patch = api.updateShopSettings.mock.calls[0]![1] as Record<string, unknown>;
    expect(Object.keys(patch).sort()).toEqual(['description', 'info', 'name', 'settings']);
    // The other pages' columns stay exactly as they were.
    expect(server.stored.theme_config).toEqual(before.theme_config);
    expect(server.stored).toMatchObject({
      delivery_enabled: before.delivery_enabled,
      pickup_enabled: before.pickup_enabled,
      pickup_instructions: before.pickup_instructions,
    });
  });

  it('showFeatured и неизвестные ключи settings/info не теряются при сохранении', async () => {
    wireApi(api, futureStore);
    renderAdminPage('store');
    // The form reads the known keys even though the row has extra ones, and the page starts clean.
    expect(await screen.findByLabelText('Адрес')).toHaveValue('Москва');
    expect(screen.getByLabelText('Телефон')).toHaveValue('+7 900 000-00-00');
    expect(barSave()).toBeDisabled();

    await replaceText(screen.getByTestId('settings-name'), 'Новое имя');
    await userEvent.click(screen.getByLabelText('Показывать блок «О магазине»'));
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));

    const patch = api.updateShopSettings.mock.calls[0]![1] as { settings: Record<string, unknown>; info: Record<string, unknown> };
    expect(patch.settings).toEqual({ showFeatured: false, showCategories: true, showInfo: false, appearance: { catalog: 'list' } });
    expect(patch.info).toMatchObject({ address: 'Москва', futureInfoKey: 'остаётся' });
    // What the "server" holds afterwards.
    expect(server.stored.settings).toEqual({ showFeatured: false, showCategories: true, showInfo: false, appearance: { catalog: 'list' } });
    expect(server.stored.info).toMatchObject({ futureInfoKey: 'остаётся', phone: '+7 900 000-00-00' });
    expect(barSave()).toBeDisabled();
  });

  it('сохранение не теряет ключ, которого нет в форме, и на этой же странице (повторное сохранение)', async () => {
    wireApi(api, futureStore);
    renderAdminPage('store');
    await replaceText(await nameInput(), 'Первый раз');
    await userEvent.click(barSave());
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    await replaceText(screen.getByTestId('settings-name'), 'Второй раз');
    await userEvent.click(barSave());
    await waitFor(() => expect(api.updateShopSettings).toHaveBeenCalledTimes(2));
    expect(server.stored.settings).toMatchObject({ showFeatured: false, appearance: { catalog: 'list' } });
  });
});

describe('«Магазин и контакты»: ошибки в панели и подсветка полей', () => {
  it('пустое название: aria-invalid и подпись, сохранение с ошибкой «Название обязательно», запрос не уходит, фокус на поле', async () => {
    renderAdminPage('store');
    await replaceText(await nameInput(), '');
    expect(screen.getByTestId('settings-name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Название обязательно')).toBeInTheDocument();

    await userEvent.click(barSave());
    expect(await screen.findByRole('alert')).toHaveTextContent('Не сохранилось: Название обязательно');
    expect(api.updateShopSettings).not.toHaveBeenCalled();
    expect(screen.getByTestId('settings-name')).toHaveFocus();
    expect(screen.queryByText('Сохранено')).not.toBeInTheDocument();
  });

  it('неверная ссылка на канал: поле помечено, текст ошибки сохранения прежний', async () => {
    renderAdminPage('store');
    await nameInput();
    const url = screen.getByLabelText('Ссылка на канал');
    await replaceText(url, 'https://example.com/x');
    expect(url).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/Нужна ссылка Telegram/)).toBeInTheDocument();
    await userEvent.click(barSave());
    expect(await screen.findByRole('alert')).toHaveTextContent('Ссылка на канал: укажите https://t.me/<канал> или https://t.me/+<приглашение>');
    expect(api.updateShopSettings).not.toHaveBeenCalled();
  });

  it('ошибка сервера показывается в панели, «Повторить» отправляет ту же правку ещё раз', async () => {
    api.updateShopSettings.mockRejectedValueOnce(new Error('Сервер недоступен'));
    renderAdminPage('store');
    await replaceText(await nameInput(), 'Правка');
    await userEvent.click(barSave());
    expect(await screen.findByRole('alert')).toHaveTextContent('Не сохранилось: Сервер недоступен');
    expect(screen.getByTestId('settings-name')).toHaveValue('Правка');

    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(barStatus()).toHaveTextContent('Сохранено'));
    expect(api.updateShopSettings).toHaveBeenCalledTimes(2);
  });
});

describe('«Магазин и контакты»: уход со страницы с несохранёнными изменениями', () => {
  it('переход на другую вкладку открывает диалог; «Остаться» остаётся с правкой', async () => {
    const router = renderAdminPage('store');
    await replaceText(await nameInput(), 'Незаконченная правка');
    await userEvent.click(screen.getByRole('link', { name: 'Заказы' }));
    expect(await screen.findByText('Сохранить изменения?')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('unsaved-stay'));
    await waitFor(() => expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/admin/shops/demo/store');
    expect(screen.getByTestId('settings-name')).toHaveValue('Незаконченная правка');
  });

  it('«Не сохранять» уходит без запроса, на странице без формы панели нет', async () => {
    const router = renderAdminPage('store');
    await replaceText(await nameInput(), 'Выбросить');
    await userEvent.click(screen.getByRole('link', { name: 'Заказы' }));
    await userEvent.click(await screen.findByTestId('unsaved-discard'));
    expect(await screen.findByText('Страница заказов')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/shops/demo/orders');
    expect(api.updateShopSettings).not.toHaveBeenCalled();
    expect(screen.queryByTestId('save-bar')).not.toBeInTheDocument();
  });

  it('«Сохранить» в диалоге сохраняет и уходит', async () => {
    const router = renderAdminPage('store');
    await replaceText(await nameInput(), 'Сохранить и уйти');
    await userEvent.click(screen.getByRole('link', { name: 'Заказы' }));
    await userEvent.click(await screen.findByTestId('unsaved-save'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/shops/demo/orders'));
    expect(api.updateShopSettings).toHaveBeenCalledWith('shop-id', expect.objectContaining({ name: 'Сохранить и уйти' }));
  });

  it('без правок вкладки переключаются без диалога', async () => {
    const router = renderAdminPage('store');
    await nameInput();
    await act(async () => {
      await userEvent.click(screen.getByRole('link', { name: 'Заказы' }));
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/shops/demo/orders'));
    expect(screen.queryByText('Сохранить изменения?')).not.toBeInTheDocument();
  });
});
