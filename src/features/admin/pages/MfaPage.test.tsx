import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MfaPage } from './MfaPage';

const REQUIRED = 'Для администратора платформы обязательна двухфакторная аутентификация.';
const state = vi.hoisted(() => ({
  isAdmin: { isPending: false, data: true as boolean | undefined },
  assurance: { isPending: false, isError: false, data: { currentLevel: 'aal1' } as { currentLevel: string } | undefined },
}));
const mfa = vi.hoisted(() => ({ listTotpFactors: vi.fn(), enrollTotp: vi.fn(), verifyTotp: vi.fn() }));
const auth = vi.hoisted(() => ({ signOut: vi.fn() }));

vi.mock('../auth', () => ({
  useSession: () => ({ session: { user: { id: 'u-1', email: 'admin@example.test' } }, loading: false }),
  signOut: auth.signOut,
}));
vi.mock('../use-platform-admin', () => ({ useIsPlatformAdmin: () => state.isAdmin }));
vi.mock('../mfa', () => ({
  MFA_REQUIRED_TEXT: 'Для администратора платформы обязательна двухфакторная аутентификация.',
  useAssurance: () => state.assurance,
  listTotpFactors: mfa.listTotpFactors,
  enrollTotp: mfa.enrollTotp,
  verifyTotp: mfa.verifyTotp,
}));

function Where() {
  const { pathname } = useLocation();
  return (
    <span data-testid="where">
      {pathname} {useNavigationType()}
    </span>
  );
}

function renderPage(entry: string | { pathname: string; state: unknown } = '/admin/mfa') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/admin/mfa" element={<MfaPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const VERIFIED = { id: 'f-1', status: 'verified', created_at: '2026-01-01T00:00:00Z' };

beforeEach(() => {
  vi.clearAllMocks();
  state.isAdmin = { isPending: false, data: true };
  state.assurance = { isPending: false, isError: false, data: { currentLevel: 'aal1' } };
  mfa.listTotpFactors.mockResolvedValue([VERIFIED]);
  mfa.enrollTotp.mockResolvedValue({ factorId: 'f-2', qrCode: 'data:image/svg+xml;utf-8,<svg/>', secret: 'TESTSECRETTESTSEC', uri: 'otpauth://totp/x' });
  mfa.verifyTotp.mockResolvedValue(undefined);
  auth.signOut.mockResolvedValue(undefined);
});

describe('MfaPage: поведение этапа 1 (характеризующие тесты)', () => {
  it('not a platform admin: sent to /admin/shops (replace)', async () => {
    state.isAdmin = { isPending: false, data: false };
    renderPage();
    expect(await screen.findByTestId('where')).toHaveTextContent('/admin/shops REPLACE');
  });

  it('while anything loads: only the spinner', () => {
    state.assurance = { isPending: true, isError: false, data: undefined };
    renderPage();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByTestId('mfa-page')).not.toBeInTheDocument();
  });

  it('a failed read of the factors: the error state with a retry that asks again', async () => {
    mfa.listTotpFactors.mockRejectedValueOnce(new Error('boom')).mockResolvedValue([VERIFIED]);
    renderPage();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Не удалось загрузить данные');
    await userEvent.click(screen.getByRole('button', { name: /Повторить/ }));
    expect(await screen.findByTestId('mfa-code')).toBeInTheDocument();
    expect(mfa.listTotpFactors).toHaveBeenCalledTimes(2);
  });

  it('shows the title, the required text and the recovery note; the recovery note is always there', async () => {
    renderPage();
    const page = await screen.findByTestId('mfa-page');
    expect(page).toHaveTextContent('Двухфакторная защита');
    expect(page).toHaveTextContent(REQUIRED);
    expect(screen.getByTestId('mfa-recovery')).toHaveTextContent('Нет доступа к приложению-аутентификатору?');
    expect(screen.getByTestId('mfa-recovery')).toHaveTextContent('Обходного входа без кода нет.');
  });

  it('aal1 with a verified factor: the code form; «Войти» waits for six digits, non-digits are dropped', async () => {
    renderPage();
    const code = await screen.findByTestId('mfa-code');
    const submit = screen.getByTestId('mfa-submit');
    expect(submit).toHaveTextContent('Войти');
    expect(submit).toBeDisabled();
    expect(code).toHaveAttribute('inputmode', 'numeric');
    expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    expect(code).toHaveAttribute('maxlength', '6');
    await userEvent.type(code, 'a1b2c3d4');
    expect(code).toHaveValue('1234');
    expect(submit).toBeDisabled();
    await userEvent.type(code, '56');
    expect(code).toHaveValue('123456');
    expect(submit).toBeEnabled();
  });

  it('a right code: verifyTotp(factorId, code), then /admin/platform (replace)', async () => {
    renderPage();
    await userEvent.type(await screen.findByTestId('mfa-code'), '123456');
    await userEvent.click(screen.getByTestId('mfa-submit'));
    await waitFor(() => expect(mfa.verifyTotp.mock.calls[0]).toEqual(['f-1', '123456']));
    expect(await screen.findByTestId('where')).toHaveTextContent('/admin/platform REPLACE');
  });

  it('a right code after being sent here from a page: back to that page', async () => {
    renderPage({ pathname: '/admin/mfa', state: { from: '/admin/shops/mint-lab' } });
    await userEvent.type(await screen.findByTestId('mfa-code'), '123456');
    await userEvent.click(screen.getByTestId('mfa-submit'));
    expect(await screen.findByTestId('where')).toHaveTextContent('/admin/shops/mint-lab REPLACE');
  });

  it('a wrong code: «Код не подошёл или устарел. Введите текущий код из приложения.», the form stays', async () => {
    mfa.verifyTotp.mockRejectedValue(new Error('invalid'));
    renderPage();
    await userEvent.type(await screen.findByTestId('mfa-code'), '654321');
    await userEvent.click(screen.getByTestId('mfa-submit'));
    expect(await screen.findByTestId('mfa-error')).toHaveTextContent('Код не подошёл или устарел. Введите текущий код из приложения.');
    expect(screen.queryByTestId('where')).not.toBeInTheDocument();
  });

  it('aal1 without factors: «Настроить аутентификатор» → QR (with its alt), the key and the first-code form', async () => {
    mfa.listTotpFactors.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/Подключите приложение-аутентификатор/)).toBeInTheDocument();
    expect(screen.queryByTestId('mfa-enrollment')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('mfa-enroll'));
    const enrollment = await screen.findByTestId('mfa-enrollment');
    expect(enrollment.querySelector('img')).toHaveAttribute('alt', 'QR-код для приложения-аутентификатора');
    expect(screen.getByTestId('mfa-secret')).toHaveTextContent('TESTSECRETTESTSEC');
    expect(screen.getByTestId('mfa-submit')).toHaveTextContent('Подтвердить и включить');
    expect(screen.getByTestId('mfa-code')).toBeInTheDocument();
  });

  it('while the enrollment is prepared the button says «Готовим…»', async () => {
    mfa.listTotpFactors.mockResolvedValue([]);
    mfa.enrollTotp.mockReturnValue(new Promise(() => {}));
    renderPage();
    await userEvent.click(await screen.findByTestId('mfa-enroll'));
    expect(await screen.findByRole('button', { name: 'Готовим…' })).toBeDisabled();
  });

  it('a failed enrollment: «Не удалось начать настройку. Повторите попытку.»', async () => {
    mfa.listTotpFactors.mockResolvedValue([]);
    mfa.enrollTotp.mockRejectedValue(new Error('nope'));
    renderPage();
    await userEvent.click(await screen.findByTestId('mfa-enroll'));
    expect(await screen.findByText('Не удалось начать настройку. Повторите попытку.')).toBeInTheDocument();
  });

  it('aal2: the status with the number of authenticators, a backup one, and the way on', async () => {
    state.assurance = { isPending: false, isError: false, data: { currentLevel: 'aal2' } };
    renderPage();
    expect(await screen.findByTestId('mfa-status')).toHaveTextContent('Включена. Подключено аутентификаторов: 1.');
    expect(screen.getByTestId('mfa-add-backup')).toHaveTextContent('Добавить резервный аутентификатор');
    expect(screen.getByTestId('mfa-continue')).toHaveTextContent('Перейти к магазинам платформы');
    await userEvent.click(screen.getByTestId('mfa-continue'));
    expect(await screen.findByTestId('where')).toHaveTextContent('/admin/platform REPLACE');
  });

  it('aal2: «Добавить резервный аутентификатор» opens the enrollment', async () => {
    state.assurance = { isPending: false, isError: false, data: { currentLevel: 'aal2' } };
    renderPage();
    await userEvent.click(await screen.findByTestId('mfa-add-backup'));
    await userEvent.click(await screen.findByTestId('mfa-enroll'));
    expect(await screen.findByTestId('mfa-secret')).toBeInTheDocument();
  });

  it('«Выйти» signs out and goes to /admin (replace)', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Выйти' }));
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('where')).toHaveTextContent('/admin REPLACE');
  });
});
