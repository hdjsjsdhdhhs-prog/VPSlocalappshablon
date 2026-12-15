import { describe, expect, it } from 'vitest';
import { broadcastTooLongText, isBroadcastDirty, validateBroadcast, type BroadcastFormState } from './broadcast-form';

const FIRE = '5368324170671202286';
const ok: BroadcastFormState = {
  text: 'Скидки сегодня',
  photoPath: null,
  withButton: true,
  buttonText: 'Открыть магазин',
  buttonEmoji: '',
  audienceActive: 12,
  storefront: 'https://shop.example.com/s/noir-vapor/',
  shopName: 'Noir Vapor',
  limits: { text: 4096, caption: 1024, button: 64 },
};
const state = (patch: Partial<BroadcastFormState> = {}): BroadcastFormState => ({ ...ok, ...patch });

describe('isBroadcastDirty', () => {
  it('a text or a photo is a composed message; nothing, or only spaces, is not', () => {
    expect(isBroadcastDirty({ text: '', photoPath: null })).toBe(false);
    expect(isBroadcastDirty({ text: '  \n ', photoPath: null })).toBe(false);
    expect(isBroadcastDirty({ text: 'Привет', photoPath: null })).toBe(true);
    expect(isBroadcastDirty({ text: '', photoPath: 'shop-a/broadcast/1.jpg' })).toBe(true);
    expect(isBroadcastDirty({ text: ' ', photoPath: 'shop-a/broadcast/1.jpg' })).toBe(true);
  });
});

describe('validateBroadcast', () => {
  it('a good message has no problem', () => {
    expect(validateBroadcast(state())).toBeNull();
    expect(validateBroadcast(state({ withButton: false, buttonText: '', storefront: null }))).toBeNull();
    expect(validateBroadcast(state({ buttonEmoji: FIRE }))).toBeNull();
    expect(validateBroadcast(state({ photoPath: 'shop-a/broadcast/1.jpg', text: 'x'.repeat(1024) }))).toBeNull();
  });

  it('1) nobody to send to comes first, even for an empty text', () => {
    expect(validateBroadcast(state({ audienceActive: 0, text: '' }))).toBe('Пока некому отправлять: вашего бота ещё никто не запустил');
    expect(validateBroadcast(state({ audienceActive: 0 }))).toBe('Пока некому отправлять: вашего бота ещё никто не запустил');
  });

  it('2) an empty text', () => {
    expect(validateBroadcast(state({ text: '' }))).toBe('Введите текст сообщения');
    expect(validateBroadcast(state({ text: '  \n  ' }))).toBe('Введите текст сообщения');
  });

  it('3) the length is what Telegram counts: the shop name put in, a Premium emoji tag as its emoji; 1024 with a photo, 4096 without', () => {
    expect(validateBroadcast(state({ text: 'x'.repeat(4096), withButton: false }))).toBeNull();
    expect(validateBroadcast(state({ text: 'x'.repeat(4097) }))).toBe('Telegram принимает сообщения до 4096 символов.');
    const tagged = `${'x'.repeat(4094)}<tg-emoji emoji-id="${FIRE}">🔥</tg-emoji>`;
    expect(validateBroadcast(state({ text: tagged }))).toBeNull();
    expect(validateBroadcast(state({ text: `${tagged}x` }))).toBe(broadcastTooLongText(false));
    const withPhoto = state({ photoPath: 'shop-a/broadcast/1.jpg' });
    expect(validateBroadcast({ ...withPhoto, text: 'x'.repeat(1025) })).toBe('С фотографией Telegram принимает подпись до 1024 символов. Сократите текст или уберите фото.');
    // The placeholder is longer than the name: the sent text is shorter than the typed one.
    const placeholder = '{название_магазина}';
    expect(validateBroadcast(state({ text: `${'я'.repeat(4096 - 'Noir Vapor'.length)}${placeholder}` }))).toBeNull();
  });

  it('the limits come from the server, not from constants', () => {
    expect(validateBroadcast(state({ text: 'x'.repeat(11), limits: { text: 10, caption: 5, button: 3 } }))).toBe('Telegram принимает сообщения до 4096 символов.');
    expect(validateBroadcast(state({ text: 'xxxxxx', photoPath: 'p', limits: { text: 10, caption: 5, button: 3 } }))).toContain('1024');
  });

  it('4) the button needs a text that fits; switched off, the button is not checked at all', () => {
    expect(validateBroadcast(state({ buttonText: '  ' }))).toBe('Введите текст кнопки');
    expect(validateBroadcast(state({ buttonText: 'x'.repeat(65) }))).toBe('Текст кнопки — не больше 64 символов');
    expect(validateBroadcast(state({ buttonText: 'x'.repeat(64) }))).toBeNull();
    expect(validateBroadcast(state({ buttonText: '', buttonEmoji: 'abc', storefront: null, withButton: false }))).toBeNull();
  });

  it('5) the icon of the button is a number', () => {
    expect(validateBroadcast(state({ buttonEmoji: 'abc' }))).toBe('ID эмодзи — только цифры');
    expect(validateBroadcast(state({ buttonEmoji: '12' }))).toBe('ID эмодзи — только цифры');
    expect(validateBroadcast(state({ buttonEmoji: ` ${FIRE} ` }))).toBeNull();
  });

  it('6) the button opens the shop, so the shop needs a public address', () => {
    expect(validateBroadcast(state({ storefront: null }))).toBe('Публичный адрес витрины ещё не настроен на платформе. Обратитесь к администратору платформы.');
  });

  it('the first problem wins, in the order of the page', () => {
    expect(validateBroadcast(state({ text: '', buttonText: '', buttonEmoji: 'x', storefront: null }))).toBe('Введите текст сообщения');
    expect(validateBroadcast(state({ buttonText: '', buttonEmoji: 'x', storefront: null }))).toBe('Введите текст кнопки');
    expect(validateBroadcast(state({ buttonEmoji: 'x', storefront: null }))).toBe('ID эмодзи — только цифры');
  });
});
