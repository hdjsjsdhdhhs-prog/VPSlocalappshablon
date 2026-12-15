import { isEmojiIdInput } from '@/domain/bot-welcome';
import { welcomeSentLength } from './bot-welcome-form';
import { botErrorText, type BroadcastView } from './functions-api';

/** What the owner has composed so far: a typed text (spaces alone are nothing) or an attached photo. */
export function isBroadcastDirty({ text, photoPath }: { text: string; photoPath: string | null }): boolean {
  return text.trim() !== '' || photoPath !== null;
}

/** Why the text is too long: Telegram allows 4096 characters of a message and 1024 of a photo's caption. */
export const broadcastTooLongText = (withPhoto: boolean): string =>
  withPhoto ? 'С фотографией Telegram принимает подпись до 1024 символов. Сократите текст или уберите фото.' : 'Telegram принимает сообщения до 4096 символов.';

export interface BroadcastFormState {
  text: string;
  photoPath: string | null;
  withButton: boolean;
  buttonText: string;
  buttonEmoji: string;
  /** Users who will get it (`overview.audience.active`). */
  audienceActive: number;
  /** Public address of the shop; the Mini App button needs it. */
  storefront: string | null;
  shopName: string;
  limits: BroadcastView['limits'];
}

/**
 * The first thing that stops the broadcast, as a short text for the save bar, or null when it can be sent. The order is the order
 * of the page: recipients, text, its length, the button, the button icon, the address the button opens.
 */
export function validateBroadcast(s: BroadcastFormState): string | null {
  if (s.audienceActive <= 0) return 'Пока некому отправлять: вашего бота ещё никто не запустил';
  if (!s.text.trim()) return 'Введите текст сообщения';
  if (welcomeSentLength(s.text, s.shopName) > (s.photoPath ? s.limits.caption : s.limits.text)) return broadcastTooLongText(s.photoPath !== null);
  if (s.withButton) {
    const button = s.buttonText.trim();
    if (!button) return 'Введите текст кнопки';
    if (button.length > s.limits.button) return `Текст кнопки — не больше ${s.limits.button} символов`;
    if (!isEmojiIdInput(s.buttonEmoji)) return 'ID эмодзи — только цифры';
    if (!s.storefront) return botErrorText('public_url_not_configured');
  }
  return null;
}
