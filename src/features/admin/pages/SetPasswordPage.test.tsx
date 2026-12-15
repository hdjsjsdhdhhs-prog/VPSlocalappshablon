import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MIN_PASSWORD_LENGTH, SetPasswordPage } from './SetPasswordPage';

const auth = vi.hoisted(() => ({ session: null as null | { user: { id: string; email: string } }, loading: false }));
const updateUser = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('../auth', () => ({ useSession: () => ({ session: auth.session, loading: auth.loading }) }));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { updateUser } } }));
vi.mock('sonner', () => ({ toast }));

function Where() {
  const { pathname } = useLocation();
  return (
    <span data-testid="where">
      {pathname} {useNavigationType()}
    </span>
  );
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/set-password']}>
      <Routes>
        <Route path="/admin/set-password" element={<SetPasswordPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const SIGNED_IN = { user: { id: 'u-1', email: 'owner@example.test' } };

beforeEach(() => {
  vi.clearAllMocks();
  auth.session = SIGNED_IN;
  auth.loading = false;
  updateUser.mockResolvedValue({ error: null });
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

async function fill(password: string, repeat: string) {
  await userEvent.type(screen.getByLabelText('Новый пароль'), password);
  await userEvent.type(screen.getByLabelText('Повторите пароль'), repeat);
}

describe('SetPasswordPage: поведение этапа 1 (характеризующие тесты)', () => {
  it('while the session is read: only the spinner', () => {
    auth.loading = true;
    renderPage();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByTestId('set-password')).not.toBeInTheDocument();
    expect(screen.queryByTestId('set-password-invalid')).not.toBeInTheDocument();
  });

  it('no session and no error in the link: «Ссылка недействительна», the used-or-broken text, the way to the password sign-in', () => {
    auth.session = null;
    renderPage();
    const card = screen.getByTestId('set-password-invalid');
    expect(card).toHaveTextContent('Ссылка недействительна');
    expect(card).toHaveTextContent('Приглашение уже использовано или ссылка повреждена.');
    expect(card).toHaveTextContent('Попросите администратора платформы отправить новое приглашение.');
    expect(screen.getByRole('link', { name: 'Войти по паролю' })).toHaveAttribute('href', '/admin');
  });

  it('no session and otp_expired in the link: «Срок действия приглашения истёк.»', () => {
    auth.session = null;
    window.history.replaceState(null, '', '/admin/set-password#error=access_denied&error_code=otp_expired');
    renderPage();
    expect(screen.getByTestId('set-password-invalid')).toHaveTextContent('Срок действия приглашения истёк.');
    expect(screen.getByTestId('set-password-invalid')).not.toHaveTextContent('Приглашение уже использовано');
  });

  it('a session: the form with the e-mail of the account and the new-password fields', () => {
    renderPage();
    const card = screen.getByTestId('set-password');
    expect(card).toHaveTextContent('Установите пароль');
    expect(card).toHaveTextContent('Учётная запись owner@example.test. Пароль понадобится для входа в админку магазина.');
    expect(screen.getByLabelText('Новый пароль')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText('Повторите пароль')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText('Новый пароль')).toHaveAttribute('type', 'password');
    expect(screen.getByTestId('set-password-submit')).toHaveTextContent('Сохранить и войти');
  });

  it('a password shorter than the minimum is refused, updateUser is not called', async () => {
    renderPage();
    const short = 'a'.repeat(MIN_PASSWORD_LENGTH - 1);
    await fill(short, short);
    await userEvent.click(screen.getByTestId('set-password-submit'));
    expect(await screen.findByText(`Пароль — не короче ${MIN_PASSWORD_LENGTH} символов.`)).toBeInTheDocument();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('two different passwords: «Пароли не совпадают.», updateUser is not called', async () => {
    renderPage();
    await fill('long-enough-pass-1', 'long-enough-pass-2');
    await userEvent.click(screen.getByTestId('set-password-submit'));
    expect(await screen.findByText('Пароли не совпадают.')).toBeInTheDocument();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('a weak-password refusal of the server: «Пароль слишком простой. Выберите другой.»', async () => {
    updateUser.mockResolvedValue({ error: { message: 'Password is too weak' } });
    renderPage();
    await fill('long-enough-pass-1', 'long-enough-pass-1');
    await userEvent.click(screen.getByTestId('set-password-submit'));
    expect(await screen.findByText('Пароль слишком простой. Выберите другой.')).toBeInTheDocument();
    expect(screen.queryByTestId('where')).not.toBeInTheDocument();
  });

  it('any other server error: «Не удалось сохранить пароль. Повторите попытку.»', async () => {
    updateUser.mockResolvedValue({ error: { message: 'network down' } });
    renderPage();
    await fill('long-enough-pass-1', 'long-enough-pass-1');
    await userEvent.click(screen.getByTestId('set-password-submit'));
    expect(await screen.findByText('Не удалось сохранить пароль. Повторите попытку.')).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('success: updateUser({ password }), the tokens leave the address bar, the toast, /admin/shops (replace)', async () => {
    window.history.replaceState(null, '', '/admin/set-password#access_token=fake-token-for-test');
    const replaceState = vi.spyOn(window.history, 'replaceState');
    renderPage();
    await fill('long-enough-pass-1', 'long-enough-pass-1');
    await userEvent.click(screen.getByTestId('set-password-submit'));
    expect(updateUser).toHaveBeenCalledWith({ password: 'long-enough-pass-1' });
    expect(await screen.findByTestId('where')).toHaveTextContent('/admin/shops REPLACE');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/admin/set-password');
    expect(toast.success).toHaveBeenCalledWith('Пароль сохранён');
    replaceState.mockRestore();
  });

  it('while saving the button is disabled and says «Сохраняем…»', async () => {
    updateUser.mockReturnValue(new Promise(() => {}));
    renderPage();
    await fill('long-enough-pass-1', 'long-enough-pass-1');
    await userEvent.click(screen.getByTestId('set-password-submit'));
    const button = await screen.findByRole('button', { name: 'Сохраняем…' });
    expect(button).toBeDisabled();
  });
});
