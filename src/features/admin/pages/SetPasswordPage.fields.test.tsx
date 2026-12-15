import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SetPasswordPage } from './SetPasswordPage';

const auth = vi.hoisted(() => ({ session: null as null | { user: { id: string; email: string } } }));

vi.mock('../auth', () => ({ useSession: () => ({ session: auth.session, loading: false }) }));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { updateUser: vi.fn() } } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/set-password']}>
      <SetPasswordPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  auth.session = { user: { id: 'u-1', email: 'owner@example.test' } };
});

describe('SetPasswordPage: рамка и одна кнопка на два поля', () => {
  it('has the one h1 of the page, in both branches', () => {
    const first = renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Установите пароль' })).toBeInTheDocument();
    first.unmount();
    auth.session = null;
    renderPage();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Ссылка недействительна' })).toBeInTheDocument();
  });

  it('each field is found by its label as exactly one element (the e2e specs use these labels)', () => {
    renderPage();
    expect(screen.getAllByLabelText('Новый пароль')).toHaveLength(1);
    expect(screen.getAllByLabelText('Повторите пароль')).toHaveLength(1);
    expect(screen.getAllByLabelText(/парол/i)).toHaveLength(2);
  });

  it('exactly one «Показывать символы» button, and it shows and hides both fields', async () => {
    renderPage();
    const toggles = screen.getAllByRole('button', { name: 'Показывать символы' });
    expect(toggles).toHaveLength(1);
    await userEvent.type(screen.getByLabelText('Новый пароль'), 'long-enough-pass-1');
    await userEvent.type(screen.getByLabelText('Повторите пароль'), 'long-enough-pass-1');
    await userEvent.click(toggles[0]!);
    expect(screen.getByLabelText('Новый пароль')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('Повторите пароль')).toHaveAttribute('type', 'text');
    expect(toggles[0]).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(toggles[0]!);
    expect(screen.getByLabelText('Новый пароль')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Повторите пароль')).toHaveAttribute('type', 'password');
  });

  it('the button names both fields in aria-controls; the second field has none of its own', () => {
    renderPage();
    const toggle = screen.getByRole('button', { name: 'Показывать символы' });
    expect(toggle).toHaveAttribute('aria-controls', 'new-password repeat-password');
    expect(screen.getByLabelText('Новый пароль')).toHaveAttribute('id', 'new-password');
    expect(screen.getByLabelText('Повторите пароль')).toHaveAttribute('id', 'repeat-password');
    expect(screen.getByLabelText('Повторите пароль')).not.toHaveClass('pr-12');
  });

  it('Tab goes: new password → «Показывать символы» → repeat → «Сохранить и войти»', async () => {
    renderPage();
    const order: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      await userEvent.tab();
      const el = document.activeElement as HTMLElement;
      order.push(el.getAttribute('aria-label') ?? el.id ?? '');
    }
    expect(order).toEqual(['new-password', 'Показывать символы', 'repeat-password', '']);
    expect(document.activeElement).toBe(screen.getByTestId('set-password-submit'));
  });

  it('the fields, the submit button and the way back are 44 px; the key of the link-error card holds the explanation', () => {
    const first = renderPage();
    expect(screen.getByLabelText('Новый пароль')).toHaveClass('h-11', 'text-base');
    expect(screen.getByLabelText('Повторите пароль')).toHaveClass('h-11', 'text-base');
    expect(screen.getByTestId('set-password-submit')).toHaveClass('h-11', 'w-full');
    first.unmount();
    auth.session = null;
    renderPage();
    expect(screen.getByRole('link', { name: 'Войти по паролю' })).toHaveClass('h-11', 'w-full');
  });
});
