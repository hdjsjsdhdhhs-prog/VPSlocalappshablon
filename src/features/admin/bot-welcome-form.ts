import { isEmojiIdInput, normalizeManagerUrl, renderWelcome, richPlainText, WELCOME_TEXT_MAX } from '@/domain/bot-welcome';
import { botErrorText, type BotWelcome } from './functions-api';

/** What the owner edits on «Подключение бота»: the welcome message and its two buttons. Every field is a string (empty = not set). */
export interface WelcomeDraft {
  welcome_text: string;
  open_button_text: string;
  manager_button_text: string;
  manager_url: string;
  open_button_emoji_id: string;
  manager_button_emoji_id: string;
}

/** The stored welcome as form fields (an absent link or icon is an empty field). */
export const welcomeToDraft = (w: BotWelcome): WelcomeDraft => ({
  welcome_text: w.welcome_text,
  open_button_text: w.open_button_text,
  manager_button_text: w.manager_button_text,
  manager_url: w.manager_url ?? '',
  open_button_emoji_id: w.open_button_emoji_id ?? '',
  manager_button_emoji_id: w.manager_button_emoji_id ?? '',
});

/**
 * Length Telegram counts for the message as it is sent: the shop name is put in, and a Premium emoji tag counts as the
 * one emoji inside it.
 */
export const welcomeSentLength = (welcomeText: string, shopName: string): number => richPlainText(renderWelcome(welcomeText, shopName)).length;

/**
 * Does the form differ from the welcome that is stored NOW? The text of the message is compared as typed (line breaks and
 * spaces are part of it); button texts, the manager link and the icon IDs ignore spaces at the edges, because the server
 * trims them and would store the same thing.
 */
export function isWelcomeDraftDirty(draft: WelcomeDraft, stored: BotWelcome): boolean {
  const saved = welcomeToDraft(stored);
  return (
    draft.welcome_text !== saved.welcome_text ||
    draft.open_button_text.trim() !== saved.open_button_text.trim() ||
    draft.manager_button_text.trim() !== saved.manager_button_text.trim() ||
    draft.manager_url.trim() !== saved.manager_url.trim() ||
    draft.open_button_emoji_id.trim() !== saved.open_button_emoji_id.trim() ||
    draft.manager_button_emoji_id.trim() !== saved.manager_button_emoji_id.trim()
  );
}

/** The first thing wrong with the form, as a short text for the save bar, or null when it can be sent. Same conditions the fields mark. */
export function validateWelcomeDraft(draft: WelcomeDraft, shopName: string): string | null {
  if (!draft.welcome_text.trim()) return 'Введите текст приветствия';
  if (welcomeSentLength(draft.welcome_text, shopName) > WELCOME_TEXT_MAX) return botErrorText('welcome_too_long');
  if (!draft.open_button_text.trim()) return 'Введите текст кнопки открытия';
  if (!draft.manager_button_text.trim()) return 'Введите текст кнопки менеджера';
  if (draft.manager_url.trim() !== '' && !normalizeManagerUrl(draft.manager_url)) return botErrorText('invalid_manager_url');
  if (!isEmojiIdInput(draft.open_button_emoji_id) || !isEmojiIdInput(draft.manager_button_emoji_id)) return 'ID эмодзи — только цифры';
  return null;
}
