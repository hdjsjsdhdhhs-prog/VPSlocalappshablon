// Экраны входа, установки пароля и второго фактора (0056). ScreenDef — только типом (как в my-shops-screens.ts).
import type { Page } from '@playwright/test';
import type { AuthScenario } from './fixtures.ts';
import type { ScreenDef } from './screens.ts';

/** Окно с поднятой клавиатурой: телефон 360 в высоту 480. */
const SHORT = { width: 360, height: 480 } as const;

/** Тестовые значения: вымышленные адрес и пароль (никаких настоящих учётных данных). */
const EMAIL = 'owner@example.invalid';
const PASSWORD = 'test-password';

/**
 * Число, не взгляд (0056): ровно один h1; каждое поле ввода не ниже 44 px и с шрифтом не меньше 16 px; кнопка «Показывать символы» не меньше
 * 44×44 и целиком внутри своего поля (а поле пароля без неё — нарушение); кнопки и ссылки карточки не ниже 44 px; карточка не шире 24 rem и на
 * ширине меньше 416 px отступает от краёв не меньше чем на 16; страница не шире окна. `short` (окно 360×480 с клавиатурой): карточка прижата
 * к верху, её верх не отрезан, кнопка отправки целиком в окне. Падает с перечнем нарушений.
 */
export async function checkAuthFrame(page: Page, { short = false }: { short?: boolean } = {}): Promise<void> {
  const bad = await page.evaluate((isShort: boolean) => {
    const out: string[] = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Без именованных вспомогательных функций: esbuild добавляет к ним `__name`, которого нет в странице.
    const h1s = document.querySelectorAll('h1').length;
    if (h1s !== 1) out.push(`h1: ${h1s}, ожидался один`);
    if (document.documentElement.scrollWidth > vw) out.push(`страница шире окна: ${document.documentElement.scrollWidth} > ${vw}`);
    const inputs = [...document.querySelectorAll<HTMLInputElement>('main input')].filter((el) => el.getBoundingClientRect().height > 0);
    for (const input of inputs) {
      const r = input.getBoundingClientRect();
      const size = parseFloat(getComputedStyle(input).fontSize);
      if (r.height < 43.5) out.push(`поле #${input.id}: высота ${Math.round(r.height)} < 44`);
      if (size < 16) out.push(`поле #${input.id}: шрифт ${size} < 16`);
    }
    const toggles = [...document.querySelectorAll<HTMLElement>('button[aria-label="Показывать символы"]')];
    const passwordInputs = inputs.filter((i) => i.id === 'password' || i.id === 'new-password');
    if (passwordInputs.length > 0 && toggles.length !== 1) out.push(`кнопок «Показывать символы»: ${toggles.length}, ожидалась одна`);
    for (const toggle of toggles) {
      const r = toggle.getBoundingClientRect();
      const field = document.getElementById((toggle.getAttribute('aria-controls') ?? '').split(' ')[0] ?? '');
      if (r.width < 43.5 || r.height < 43.5) out.push(`«Показывать символы» меньше 44×44 (${Math.round(r.width)}×${Math.round(r.height)})`);
      if (!field) out.push('у «Показывать символы» нет поля из aria-controls');
      else {
        const f = field.getBoundingClientRect();
        if (r.left < f.left - 0.5 || r.right > f.right + 0.5 || r.top < f.top - 0.5 || r.bottom > f.bottom + 0.5) out.push('«Показывать символы» выходит за поле');
      }
    }
    const card = document.querySelector<HTMLElement>('main .rounded-xl');
    if (!card) return [...out, 'нет карточки'];
    const c = card.getBoundingClientRect();
    if (c.width > 384.5) out.push(`карточка шире 24 rem: ${Math.round(c.width)}`);
    if (vw < 416 && (c.left < 15.5 || vw - c.right < 15.5)) out.push(`отступы карточки меньше 16: слева ${Math.round(c.left)}, справа ${Math.round(vw - c.right)}`);
    for (const el of card.querySelectorAll<HTMLElement>('button, a')) {
      if (el.getBoundingClientRect().height === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.height < 43.5) out.push(`«${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim()}» ниже 44 px (${Math.round(r.height)})`);
    }
    if (isShort) {
      if (c.top < 0) out.push('верх карточки отрезан');
      const heading = document.querySelector('main h1')?.getBoundingClientRect();
      if (heading && heading.top < 0) out.push('заголовок отрезан сверху');
      const submit = [...card.querySelectorAll<HTMLElement>('button[type="submit"]')].find((el) => el.getBoundingClientRect().height > 0);
      if (!submit) out.push('нет кнопки отправки');
      else if (submit.getBoundingClientRect().bottom > vh) out.push(`кнопка отправки ниже окна: ${Math.round(submit.getBoundingClientRect().bottom)} > ${vh}`);
    }
    return out;
  }, short);
  if (bad.length > 0) throw new Error(`AuthFrame: ${bad.slice(0, 8).join('; ')}`);
}

async function nudgeShort(page: Page): Promise<void> {
  await page.setViewportSize(SHORT);
  await page.evaluate(() => window.scrollTo(0, 0));
  await checkAuthFrame(page, { short: true });
}

/** Подготовка экрана, после которой всегда идёт `checkAuthFrame`. */
const thenCheck =
  (prepare?: (page: Page) => Promise<void>) =>
  async (page: Page): Promise<void> => {
    await prepare?.(page);
    await checkAuthFrame(page);
  };

export function authScreens(): ScreenDef[] {
  const login = (name: string, title: string, rest: Partial<ScreenDef> = {}): ScreenDef => ({
    name,
    area: 'admin',
    title,
    path: '/admin',
    auth: false,
    themed: false,
    ready: 'form',
    ...rest,
  });
  const setPassword = (name: string, title: string, rest: Partial<ScreenDef> = {}): ScreenDef => ({
    name,
    area: 'admin',
    title,
    path: '/admin/set-password',
    auth: true,
    themed: false,
    ready: '[data-testid="set-password"]',
    ...rest,
  });
  /** Администратор платформы: нужна строка `platform_admins` (её даёт сценарий `myShops: 'admin'`). */
  const mfa = (name: string, title: string, auth: AuthScenario, ready: string, rest: Partial<ScreenDef> = {}): ScreenDef => ({
    name,
    area: 'admin',
    title,
    path: '/admin/mfa',
    auth: true,
    themed: false,
    ready,
    mock: { myShops: 'admin', auth },
    ...rest,
  });
  const only360Short: Partial<ScreenDef> = { minWidth: 360, maxWidth: 360, vpOnly: true, prepare: nudgeShort };

  const screens: ScreenDef[] = [
    login('admin-login-invalid', 'Вход: пустая отправка — «Введите email» и «Введите пароль» под полями', {
      prepare: async (page) => {
        await page.getByRole('button', { name: 'Войти' }).click();
        await page.getByText('Введите пароль').waitFor({ timeout: 10_000 });
      },
    }),
    login('admin-login-error', 'Вход: неверные данные — Alert «Неверный email или пароль.»', {
      mock: { auth: { signIn: 'invalid' } },
      expectedConsoleErrors: /400/,
      prepare: async (page) => {
        await page.getByLabel('Email').fill(EMAIL);
        await page.getByLabel('Пароль').fill(PASSWORD);
        await page.getByRole('button', { name: 'Войти' }).click();
        await page.getByText('Неверный email или пароль.').waitFor({ timeout: 10_000 });
      },
    }),
    login('admin-login-shown', 'Вход: пароль набран и показан кнопкой «Показывать символы»', {
      prepare: async (page) => {
        await page.getByLabel('Email').fill(EMAIL);
        await page.getByLabel('Пароль').fill(PASSWORD);
        // Старая разметка (снимки «до», 9956) кнопки не имеет: пароль остаётся скрытым.
        const toggle = page.getByRole('button', { name: 'Показывать символы' });
        if ((await toggle.count()) > 0) await toggle.click();
      },
    }),
    login('admin-login-short', 'Вход в окне 360×480 (с клавиатурой): карточка прижата к верху, «Войти» в окне', only360Short),
    setPassword('admin-set-password', 'Установка пароля: форма, e-mail учётной записи'),
    setPassword('admin-set-password-error', 'Установка пароля: разные пароли — «Пароли не совпадают.»', {
      prepare: async (page) => {
        await page.getByLabel('Новый пароль').fill('long-enough-pass-1');
        await page.getByLabel('Повторите пароль').fill('long-enough-pass-2');
        await page.getByRole('button', { name: 'Сохранить и войти' }).click();
        await page.getByText('Пароли не совпадают.').waitFor({ timeout: 10_000 });
      },
    }),
    setPassword('admin-set-password-invalid', 'Установка пароля: сессии нет, ссылка просрочена — «Ссылка недействительна»', {
      path: '/admin/set-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
      auth: false,
      ready: '[data-testid="set-password-invalid"]',
    }),
    setPassword('admin-set-password-short', 'Установка пароля в окне 360×480: «Сохранить и войти» в окне', only360Short),
    mfa('admin-mfa-enroll', 'Второй фактор: аутентификатор не настроен — «Настроить аутентификатор»', {}, '[data-testid="mfa-enroll"]'),
    mfa('admin-mfa-enroll-qr', 'Второй фактор: QR-код, ключ и поле кода после «Настроить аутентификатор»', {}, '[data-testid="mfa-enroll"]', {
      prepare: async (page) => {
        await page.getByTestId('mfa-enroll').click();
        await page.getByTestId('mfa-secret').waitFor({ timeout: 10_000 });
      },
    }),
    mfa('admin-mfa-code', 'Второй фактор: фактор подтверждён, aal1 — поле кода и «Войти»', { factors: 'verified' }, '[data-testid="mfa-code"]'),
    mfa('admin-mfa-code-error', 'Второй фактор: код не подошёл — «Код не подошёл или устарел…»', { factors: 'verified', verify: 'fail' }, '[data-testid="mfa-code"]', {
      expectedConsoleErrors: /400/,
      prepare: async (page) => {
        await page.getByTestId('mfa-code').fill('123456');
        await page.getByTestId('mfa-submit').click();
        await page.getByTestId('mfa-error').waitFor({ timeout: 10_000 });
      },
    }),
    mfa('admin-mfa-aal2', 'Второй фактор: aal2 — «Включена. Подключено аутентификаторов: 1.», резервный и «Перейти…»', { factors: 'verified' }, '[data-testid="mfa-status"]', {
      aal: 'aal2',
    }),
  ];
  // Короткие экраны проверяет сам `nudgeShort` (после смены окна); остальные — после своей подготовки, чтобы проверка видела итоговое состояние.
  return screens.map((s) => ({ ...s, prepare: s.prepare === nudgeShort ? nudgeShort : thenCheck(s.prepare) }));
}
