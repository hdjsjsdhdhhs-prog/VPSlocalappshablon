/**
 * «Уведомления»: has the owner typed something that is not saved yet? A typed token always counts (the field is empty
 * when nothing is typed); the channel counts only when it differs from the stored one (`chat` is null until it is edited).
 */
export function isNotificationsFormDirty(token: string, chat: string | null, storedChatId: string | null): boolean {
  return token.trim() !== '' || (chat !== null && chat.trim() !== (storedChatId ?? ''));
}
