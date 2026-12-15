import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';

vi.mock('../auth', () => ({ useSession: () => ({ session: null, loading: false }), signIn: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  render(
    <MemoryRouter initialEntries={['/admin']}>
      <LoginPage />
    </MemoryRouter>,
  );
});

describe('LoginPage: рамка, поля и переключатель символов', () => {
  it('has the one h1 of the page', () => {
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Вход для владельцев' })).toBeInTheDocument();
  });

  it('a lookup of the password field by label finds one element, the toggle does not answer to «парол» (11 e2e specs rely on it)', () => {
    expect(screen.queryAllByLabelText(/парол/i)).toHaveLength(1);
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('type', 'password');
  });

  it('the e-mail field does not let iOS capitalise or correct the address', () => {
    const email = screen.getByLabelText('Email');
    expect(email).toHaveAttribute('inputmode', 'email');
    expect(email).toHaveAttribute('autocapitalize', 'none');
    expect(email).toHaveAttribute('autocorrect', 'off');
    expect(email).toHaveAttribute('spellcheck', 'false');
    expect(email).toHaveAttribute('autocomplete', 'username');
  });

  it('both fields are 44 px high with a 16 px font; no autofocus (a phone would open the keyboard at once)', () => {
    for (const name of ['Email', 'Пароль']) {
      const field = screen.getByLabelText(name);
      expect(field).toHaveClass('h-11', 'text-base', 'md:text-base');
      expect(field).not.toHaveFocus();
    }
  });

  it('«Показывать символы» shows and hides the password', async () => {
    const toggle = screen.getByRole('button', { name: 'Показывать символы' });
    await userEvent.type(screen.getByLabelText('Пароль'), 'secret-pass-1');
    await userEvent.click(toggle);
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('Пароль')).toHaveValue('secret-pass-1');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  it('Tab goes: Email → password → «Показывать символы» → «Войти»', async () => {
    const order: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      await userEvent.tab();
      const el = document.activeElement as HTMLElement;
      order.push(el.getAttribute('aria-label') ?? (el.id || el.textContent || ''));
    }
    expect(order).toEqual(['email', 'password', 'Показывать символы', 'Войти']);
  });

  it('the field errors are tied to their fields', async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Войти' }));
    const email = screen.getByLabelText('Email');
    const password = screen.getByLabelText('Пароль');
    expect(await screen.findByText('Введите email')).toHaveAttribute('id', 'email-error');
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAttribute('aria-describedby', 'email-error');
    expect(screen.getByText('Введите пароль')).toHaveAttribute('id', 'password-error');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAttribute('aria-describedby', 'password-error');
  });

  it('«Войти» is 44 px high and the full width of the card', () => {
    expect(screen.getByRole('button', { name: 'Войти' })).toHaveClass('h-11', 'w-full');
  });
});
