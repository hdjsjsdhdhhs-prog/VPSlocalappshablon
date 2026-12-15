import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';

const auth = vi.hoisted(() => ({ session: null as null | { user: { id: string; email: string } }, loading: false, signIn: vi.fn() }));

vi.mock('../auth', () => ({
  useSession: () => ({ session: auth.session, loading: auth.loading }),
  signIn: auth.signIn,
}));

function Where() {
  const { pathname } = useLocation();
  return (
    <span data-testid="where">
      {pathname} {useNavigationType()}
    </span>
  );
}

function renderLogin(entry: string | { pathname: string; state: unknown } = '/admin') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/admin" element={<LoginPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.session = null;
  auth.loading = false;
  auth.signIn.mockResolvedValue(undefined);
});

describe('LoginPage: поведение этапа 1 (характеризующие тесты)', () => {
  it('while the session is read: only the spinner', () => {
    auth.loading = true;
    renderLogin();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('a signed-in user is sent to /admin/shops (replace)', () => {
    auth.session = { user: { id: 'u-1', email: 'owner@example.test' } };
    renderLogin();
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/shops REPLACE');
  });

  it('a signed-in user who was sent here from a page goes back to that page', () => {
    auth.session = { user: { id: 'u-1', email: 'owner@example.test' } };
    renderLogin({ pathname: '/admin', state: { from: '/admin/platform' } });
    expect(screen.getByTestId('where')).toHaveTextContent('/admin/platform REPLACE');
  });

  it('shows the title, the description and the two fields with their autocomplete', () => {
    renderLogin();
    expect(screen.getByText('Вход для владельцев')).toBeInTheDocument();
    expect(screen.getByText('Учётные записи выдаёт администратор платформы. Регистрации нет.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled();
  });

  it('an empty submit shows both field errors and does not sign in', async () => {
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Войти' }));
    expect(await screen.findByText('Введите email')).toBeInTheDocument();
    expect(screen.getByText('Введите пароль')).toBeInTheDocument();
    expect(auth.signIn).not.toHaveBeenCalled();
  });

  it('a malformed e-mail is refused with the e-mail message', async () => {
    renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'not-an-address');
    await userEvent.type(screen.getByLabelText('Пароль'), 'secret-pass-1');
    await userEvent.click(screen.getByRole('button', { name: 'Войти' }));
    expect(await screen.findByText('Введите email')).toBeInTheDocument();
    expect(screen.queryByText('Введите пароль')).not.toBeInTheDocument();
    expect(auth.signIn).not.toHaveBeenCalled();
  });

  it('wrong credentials: «Неверный email или пароль.» and the form stays', async () => {
    auth.signIn.mockRejectedValue(new Error('invalid_credentials'));
    renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'owner@example.test');
    await userEvent.type(screen.getByLabelText('Пароль'), 'wrong-pass-1');
    await userEvent.click(screen.getByRole('button', { name: 'Войти' }));
    expect(await screen.findByText('Неверный email или пароль.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled();
    expect(screen.queryByTestId('where')).not.toBeInTheDocument();
  });

  it('success: signIn gets exactly what was typed, then /admin/shops (replace)', async () => {
    renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'owner@example.test');
    await userEvent.type(screen.getByLabelText('Пароль'), 'secret-pass-1');
    await userEvent.click(screen.getByRole('button', { name: 'Войти' }));
    expect(auth.signIn).toHaveBeenCalledWith('owner@example.test', 'secret-pass-1');
    expect(await screen.findByTestId('where')).toHaveTextContent('/admin/shops REPLACE');
  });

  it('while signing in the button is disabled and says «Входим…»', async () => {
    auth.signIn.mockReturnValue(new Promise(() => {}));
    renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'owner@example.test');
    await userEvent.type(screen.getByLabelText('Пароль'), 'secret-pass-1');
    await userEvent.click(screen.getByRole('button', { name: 'Войти' }));
    const button = await screen.findByRole('button', { name: 'Входим…' });
    expect(button).toBeDisabled();
  });
});
