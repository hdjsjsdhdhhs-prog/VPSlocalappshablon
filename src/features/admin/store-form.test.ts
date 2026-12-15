import { describe, expect, it } from 'vitest';
import type { AdminShop } from './api';
import { buildStorePatch, isStoreFormDirty, storeFormFromShop } from './store-form';

const row = (patch: Partial<AdminShop> = {}): AdminShop =>
  ({
    name: 'Демо',
    description: 'Описание',
    info: { address: 'Адрес', telegramChannelUrl: 'https://t.me/demo_channel', telegramChannelLabel: '' },
    settings: { showCategories: false },
    ...patch,
  }) as AdminShop;

describe('storeFormFromShop', () => {
  it('собирает форму из строки магазина и подставляет значения по умолчанию', () => {
    const f = storeFormFromShop(row());
    expect(f.name).toBe('Демо');
    expect(f.description).toBe('Описание');
    expect(f.info).toMatchObject({ address: 'Адрес', phone: '', telegramChannelUrl: 'https://t.me/demo_channel' });
    expect(f.settings).toEqual({ showFeatured: true, showInfo: true, showCategories: false });
    // An empty stored label shows as the default text, which the owner can edit.
    expect(f.channelLabel).not.toBe('');
  });

  it('битый JSON в info/settings не ломает форму (как на витрине)', () => {
    const f = storeFormFromShop(row({ info: { unknown: 1 }, settings: 'oops' as never }));
    expect(f.info.address).toBe('');
    expect(f.settings.showInfo).toBe(true);
  });

  it('лишний ключ в info/settings не «обнуляет» форму: известные поля читаются как есть', () => {
    const f = storeFormFromShop(
      row({
        info: { address: 'Москва', phone: '+7 900', futureKey: 'x' },
        settings: { showInfo: false, appearance: { catalog: 'list' } },
      }),
    );
    expect(f.info).toMatchObject({ address: 'Москва', phone: '+7 900' });
    expect(f.settings).toMatchObject({ showInfo: false, showCategories: true });
  });
});

describe('isStoreFormDirty', () => {
  const saved = storeFormFromShop(row());

  it('та же форма — не изменена', () => {
    expect(isStoreFormDirty(storeFormFromShop(row()), saved)).toBe(false);
  });

  it('неизвестные ключи в сохранённой строке не делают форму «изменённой»', () => {
    const withExtras = row({ info: { address: 'Адрес', telegramChannelUrl: 'https://t.me/demo_channel', futureKey: 1 }, settings: { showCategories: false, appearance: {} } });
    expect(isStoreFormDirty(storeFormFromShop(withExtras), saved)).toBe(false);
  });

  it.each([
    ['название', { ...saved, name: 'Другое' }],
    ['описание', { ...saved, description: '' }],
    ['адрес', { ...saved, info: { ...saved.info, address: 'Новый адрес' } }],
    ['ссылка на канал', { ...saved, info: { ...saved.info, telegramChannelUrl: '' } }],
    ['название кнопки канала', { ...saved, channelLabel: 'Канал магазина' }],
    ['блок «О магазине»', { ...saved, settings: { ...saved.settings, showInfo: false } }],
    ['показ категорий', { ...saved, settings: { ...saved.settings, showCategories: true } }],
  ])('изменено: %s', (_name, form) => {
    expect(isStoreFormDirty(form, saved)).toBe(true);
  });

  it('сравнивается с ТЕКУЩЕЙ строкой: после сохранения новая строка делает ту же форму чистой', () => {
    const edited = { ...saved, name: 'Новое название' };
    expect(isStoreFormDirty(edited, saved)).toBe(true);
    expect(isStoreFormDirty(edited, storeFormFromShop(row({ name: 'Новое название' })))).toBe(false);
  });
});

describe('buildStorePatch', () => {
  it('в патче только поля этой страницы: имя, описание, info и флаги settings', () => {
    const shop = row();
    const patch = buildStorePatch(storeFormFromShop(shop), shop);
    expect(Object.keys(patch).sort()).toEqual(['description', 'info', 'name', 'settings']);
  });

  it('jsonb сливается с ПОСЛЕДНИМ известным значением: showFeatured и неизвестные ключи не теряются', () => {
    const shop = row({
      info: { address: 'Адрес', futureInfoKey: 'остаётся', telegramChannelUrl: '', telegramChannelLabel: '' },
      settings: { showFeatured: false, showCategories: true, showInfo: true, appearance: { catalog: 'list' } },
    });
    const form = storeFormFromShop(shop);
    form.settings = { ...form.settings, showInfo: false };
    form.info = { ...form.info, address: 'Новый адрес' };
    const patch = buildStorePatch(form, shop);
    expect(patch.settings).toEqual({ showFeatured: false, showCategories: true, showInfo: false, appearance: { catalog: 'list' } });
    expect(patch.info).toMatchObject({ address: 'Новый адрес', futureInfoKey: 'остаётся' });
  });

  it('showFeatured не появляется в settings, если его там не было', () => {
    const shop = row({ settings: { showInfo: true } });
    const patch = buildStorePatch(storeFormFromShop(shop), shop);
    expect(patch.settings).not.toHaveProperty('showFeatured');
  });

  it('канонизация ссылки и названия кнопки: «@канал» → https://t.me/…, текст по умолчанию хранится пустым', () => {
    const shop = row();
    const form = storeFormFromShop(shop);
    form.info = { ...form.info, telegramChannelUrl: '@new_channel' };
    expect(buildStorePatch(form, shop).info).toMatchObject({ telegramChannelUrl: 'https://t.me/new_channel', telegramChannelLabel: '' });
    form.channelLabel = '  Новости  ';
    expect(buildStorePatch(form, shop).info.telegramChannelLabel).toBe('Новости');
  });

  it('прежние тексты ошибок: название и ссылка на канал', () => {
    const shop = row();
    const noName = { ...storeFormFromShop(shop), name: '   ' };
    expect(() => buildStorePatch(noName, shop)).toThrowError('Название обязательно');
    const form = storeFormFromShop(shop);
    form.info = { ...form.info, telegramChannelUrl: 'https://example.com/x' };
    expect(() => buildStorePatch(form, shop)).toThrowError('Ссылка на канал: укажите https://t.me/<канал> или https://t.me/+<приглашение>');
  });

  it('название обрезается по краям, описание как есть', () => {
    const shop = row();
    const form = { ...storeFormFromShop(shop), name: '  Чай и кофе  ', description: ' текст ' };
    expect(buildStorePatch(form, shop)).toMatchObject({ name: 'Чай и кофе', description: ' текст ' });
  });
});
