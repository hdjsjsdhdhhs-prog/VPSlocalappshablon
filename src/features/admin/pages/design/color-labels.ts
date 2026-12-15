import type { ThemeColorKey } from '@/domain/theme';

/** The names of the 11 colours, as the owner reads them. They are also the `aria-label`s of the fields (the e2e test and unit tests rely on them). */
export const COLOR_LABELS: Record<ThemeColorKey, string> = {
  background: 'Фон',
  foreground: 'Текст',
  card: 'Карточки',
  cardForeground: 'Текст карточек',
  primary: 'Основной (кнопки)',
  primaryForeground: 'Текст на основном',
  accent: 'Акцент',
  accentForeground: 'Текст на акценте',
  muted: 'Приглушённый фон',
  mutedForeground: 'Второстепенный текст',
  border: 'Границы',
};

/** What each colour changes on the storefront, in a few words. */
export const COLOR_HINTS: Record<ThemeColorKey, string> = {
  background: 'Фон всей витрины',
  foreground: 'Основной текст на фоне',
  card: 'Фон карточек товаров и панелей',
  cardForeground: 'Текст внутри карточек',
  primary: 'Кнопки, ссылки, выбранные элементы',
  primaryForeground: 'Подписи на кнопках',
  accent: 'Фон выделенных и нажатых элементов',
  accentForeground: 'Текст на выделенном фоне',
  muted: 'Плашки, поля, подложки',
  mutedForeground: 'Описания, подсказки, подписи',
  border: 'Линии и рамки',
};
