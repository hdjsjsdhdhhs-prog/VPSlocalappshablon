// Экраны, добавленные для аудита `pnpm ui:audit` (0058): окна подтверждения на странице бота, которых раньше не было в реестре.
// ScreenDef — только типом (как в my-shops-screens.ts): общие части приходят из screens.ts, обратного импорта значений нет.
import type { Page } from '@playwright/test';
import type { ScreenDef } from './screens.ts';

/** Токен-пустышка: до сервера дело не доходит — окно подтверждения открывается раньше запроса. */
const PLACEHOLDER_TOKEN = '000000000:ui-shots-not-a-token';

export function auditScreens({ shop }: { shop: string }): ScreenDef[] {
  const base = {
    area: 'admin' as const,
    path: `${shop}/bot`,
    auth: true,
    themed: false,
    alsoViewport: true,
    ready: '[data-testid="save-bar"]',
    mock: { bot: 'connected' as const },
  };
  const confirmOpen = (page: Page) => page.getByTestId('bot-confirm').waitFor({ timeout: 10_000 });
  return [
    {
      ...base,
      name: 'admin-bot-confirm-disconnect',
      title: 'Подключение бота: окно «Отключить бота?» (смотреть -vp)',
      prepare: async (page) => {
        await page.getByTestId('bot-disconnect').click();
        await confirmOpen(page);
      },
    },
    {
      ...base,
      name: 'admin-bot-confirm-replace',
      title: 'Подключение бота: «Переподключить бота» → токен → окно «Заменить бота?» (смотреть -vp)',
      prepare: async (page) => {
        await page.getByTestId('bot-replace').click();
        await page.getByTestId('bot-replace-form').waitFor({ timeout: 10_000 });
        await page.getByTestId('bot-token').fill(PLACEHOLDER_TOKEN);
        await page.getByTestId('bot-connect').click();
        await confirmOpen(page);
      },
    },
  ];
}
