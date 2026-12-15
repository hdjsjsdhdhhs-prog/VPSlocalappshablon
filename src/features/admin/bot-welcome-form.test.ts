import { describe, expect, it } from 'vitest';
import { WELCOME_TEXT_MAX } from '@/domain/bot-welcome';
import { isWelcomeDraftDirty, validateWelcomeDraft, welcomeSentLength, welcomeToDraft, type WelcomeDraft } from './bot-welcome-form';
import type { BotWelcome } from './functions-api';

const stored: BotWelcome = {
  welcome_text: 'Здравствуйте!\n\nОткройте каталог.',
  open_button_text: 'Открыть магазин',
  manager_button_text: 'Связаться с менеджером',
  manager_url: 'https://t.me/shop_manager',
  open_button_emoji_id: null,
  manager_button_emoji_id: '5368324170671202286',
  customized: true,
  updated_at: '2026-12-01T10:00:00Z',
};
const SHOP = 'Noir Vapor';
const draftOf = (patch: Partial<WelcomeDraft> = {}): WelcomeDraft => ({ ...welcomeToDraft(stored), ...patch });

describe('welcomeToDraft', () => {
  it('an absent link or icon is an empty field', () => {
    expect(welcomeToDraft({ ...stored, manager_url: null, manager_button_emoji_id: undefined })).toMatchObject({
      manager_url: '',
      open_button_emoji_id: '',
      manager_button_emoji_id: '',
    });
  });
});

describe('isWelcomeDraftDirty', () => {
  it('the draft made from the stored welcome is clean', () => {
    expect(isWelcomeDraftDirty(draftOf(), stored)).toBe(false);
  });

  it('every field counts', () => {
    expect(isWelcomeDraftDirty(draftOf({ welcome_text: 'Другой текст' }), stored)).toBe(true);
    expect(isWelcomeDraftDirty(draftOf({ open_button_text: 'Каталог' }), stored)).toBe(true);
    expect(isWelcomeDraftDirty(draftOf({ manager_button_text: 'Написать' }), stored)).toBe(true);
    expect(isWelcomeDraftDirty(draftOf({ manager_url: 'https://t.me/other_manager' }), stored)).toBe(true);
    expect(isWelcomeDraftDirty(draftOf({ open_button_emoji_id: '5368324170671202287' }), stored)).toBe(true);
    expect(isWelcomeDraftDirty(draftOf({ manager_button_emoji_id: '' }), stored)).toBe(true);
    expect(isWelcomeDraftDirty(draftOf({ manager_url: '' }), stored)).toBe(true);
  });

  it('spaces at the edges of button texts, the link and the icon IDs are not a change', () => {
    expect(
      isWelcomeDraftDirty(
        draftOf({
          open_button_text: '  Открыть магазин ',
          manager_button_text: 'Связаться с менеджером  ',
          manager_url: ' https://t.me/shop_manager ',
          manager_button_emoji_id: ' 5368324170671202286 ',
          open_button_emoji_id: '  ',
        }),
        stored,
      ),
    ).toBe(false);
  });

  it('the text of the message is compared as it is: spaces and line breaks are part of it', () => {
    expect(isWelcomeDraftDirty(draftOf({ welcome_text: `${stored.welcome_text} ` }), stored)).toBe(true);
    expect(isWelcomeDraftDirty(draftOf({ welcome_text: `\n${stored.welcome_text}` }), stored)).toBe(true);
    expect(isWelcomeDraftDirty(draftOf({ welcome_text: stored.welcome_text.replace('\n\n', '\n') }), stored)).toBe(true);
  });

  it('is judged against the stored welcome it is given (the one stored now), not against the first one', () => {
    const draft = draftOf({ open_button_text: 'Каталог' });
    expect(isWelcomeDraftDirty(draft, stored)).toBe(true);
    expect(isWelcomeDraftDirty(draft, { ...stored, open_button_text: 'Каталог' })).toBe(false);
  });
});

describe('validateWelcomeDraft', () => {
  it('a good form has no error', () => {
    expect(validateWelcomeDraft(draftOf(), SHOP)).toBeNull();
    // The link and the icons are optional.
    expect(validateWelcomeDraft(draftOf({ manager_url: '', open_button_emoji_id: '', manager_button_emoji_id: '' }), SHOP)).toBeNull();
    expect(validateWelcomeDraft(draftOf({ manager_url: '@shop_manager' }), SHOP)).toBeNull();
  });

  it('returns the first problem, in the order of the form', () => {
    expect(validateWelcomeDraft(draftOf({ welcome_text: '   ' }), SHOP)).toBe('Введите текст приветствия');
    expect(validateWelcomeDraft(draftOf({ open_button_text: ' ' }), SHOP)).toBe('Введите текст кнопки открытия');
    expect(validateWelcomeDraft(draftOf({ manager_button_text: '' }), SHOP)).toBe('Введите текст кнопки менеджера');
    expect(validateWelcomeDraft(draftOf({ manager_url: 'javascript:alert(1)' }), SHOP)).toBe('Укажите Telegram менеджера в виде https://t.me/username или @username.');
    expect(validateWelcomeDraft(draftOf({ open_button_emoji_id: 'abc' }), SHOP)).toBe('ID эмодзи — только цифры');
    expect(validateWelcomeDraft(draftOf({ manager_button_emoji_id: '12' }), SHOP)).toBe('ID эмодзи — только цифры');
    // Several problems: the text of the message goes first.
    expect(validateWelcomeDraft(draftOf({ welcome_text: '', open_button_text: '', manager_url: 'x' }), SHOP)).toBe('Введите текст приветствия');
  });

  it('the length is what Telegram counts after the shop name is put in', () => {
    const placeholder = '{название_магазина}';
    // The placeholder is longer than the name: the sent text is shorter than the typed one.
    const atLimit = 'я'.repeat(WELCOME_TEXT_MAX - SHOP.length) + placeholder;
    expect(atLimit.length).toBeGreaterThan(WELCOME_TEXT_MAX);
    expect(welcomeSentLength(atLimit, SHOP)).toBe(WELCOME_TEXT_MAX);
    expect(validateWelcomeDraft(draftOf({ welcome_text: atLimit }), SHOP)).toBeNull();
    expect(validateWelcomeDraft(draftOf({ welcome_text: `${atLimit}я` }), SHOP)).toBe('Приветствие длиннее 4096 символов — так много Telegram не отправит. Сократите текст.');
  });

  it('a Premium emoji tag counts as the one emoji inside it', () => {
    const tag = '<tg-emoji emoji-id="5368324170671202286">🔥</tg-emoji>';
    expect(welcomeSentLength(`Привет ${tag}`, SHOP)).toBe('Привет 🔥'.length);
  });
});
