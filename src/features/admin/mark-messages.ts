import { AdminApiError } from './functions-api';

/**
 * What a platform admin sees when changing a shop mark fails (the `set-mark` action). Plain Russian, no codes or
 * status numbers; every code the server can answer for this action has its own text, anything else gets the general one.
 */
export function explainMarkError(e: unknown): string {
  const code = e instanceof AdminApiError ? e.code : '';
  const status = e instanceof AdminApiError ? e.status : 0;
  switch (code) {
    case 'invalid_mark':
      return 'Такой пометки нет. Выберите «Заинтересовало», «Отказ» или «Готов к отправке» либо снимите пометку.';
    case 'invalid_body':
      return 'Не удалось сохранить пометку: данные не приняты сервером. Обновите страницу и повторите попытку.';
    case 'shop_not_found':
      return 'Магазин уже удалён или недоступен. Обновите страницу.';
    case 'mfa_required':
      return 'Сначала подтвердите вход кодом из приложения-аутентификатора, затем повторите.';
    case 'forbidden':
      return 'Пометки доступны только администратору платформы.';
    case 'network_error':
      return 'Нет связи с сервером. Проверьте соединение и повторите попытку.';
    case 'auth_required':
      return 'Сессия истекла. Войдите снова и повторите.';
    default:
      return status === 401
        ? 'Сессия истекла. Войдите снова и повторите.'
        : 'Не удалось сохранить пометку. Повторите попытку позже.';
  }
}
