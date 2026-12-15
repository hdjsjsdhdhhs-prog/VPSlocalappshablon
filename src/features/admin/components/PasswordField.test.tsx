import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PasswordField } from './PasswordField';

describe('PasswordField', () => {
  it('hides the characters by default; the button is a switch that shows and hides them', async () => {
    render(<PasswordField id="password" label="Пароль" />);
    const field = screen.getByLabelText('Пароль');
    const toggle = screen.getByRole('button', { name: 'Показывать символы' });
    expect(field).toHaveAttribute('type', 'password');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(toggle);
    expect(field).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(toggle);
    expect(field).toHaveAttribute('type', 'password');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
  });

  it('the name of the button never changes with the state', async () => {
    render(<PasswordField id="password" label="Пароль" />);
    await userEvent.click(screen.getByRole('button', { name: 'Показывать символы' }));
    expect(screen.getByRole('button', { name: 'Показывать символы' })).toBeInTheDocument();
  });

  it('nothing but the field has «парол» in its label: a lookup by label finds one element, like Playwright getByLabel', () => {
    render(<PasswordField id="password" label="Пароль" />);
    expect(screen.queryAllByLabelText(/парол/i)).toHaveLength(1);
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('id', 'password');
    expect(screen.getByRole('button', { name: 'Показывать символы' }).getAttribute('aria-label')).not.toMatch(/парол/i);
  });

  it('the button is type=button: pressing it does not submit the form', async () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <PasswordField id="password" label="Пароль" />
      </form>,
    );
    const toggle = screen.getByRole('button', { name: 'Показывать символы' });
    expect(toggle).toHaveAttribute('type', 'button');
    await userEvent.click(toggle);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('the toggle controls the field, is 44 px and sits inside the field; the field is 44 px with a 16 px font on every width', () => {
    render(<PasswordField id="password" label="Пароль" />);
    const toggle = screen.getByRole('button', { name: 'Показывать символы' });
    expect(toggle).toHaveAttribute('aria-controls', 'password');
    expect(toggle).toHaveClass('size-11', 'absolute', 'right-0');
    const field = screen.getByLabelText('Пароль');
    expect(field).toHaveClass('h-11', 'pr-12', 'text-base', 'md:text-base');
    expect(field).not.toHaveClass('md:text-sm');
  });

  it('an error is tied to the field: aria-invalid and aria-describedby', () => {
    render(<PasswordField id="password" label="Пароль" error="Введите пароль" />);
    const field = screen.getByLabelText('Пароль');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    const message = screen.getByText('Введите пароль');
    expect(message).toHaveAttribute('id', 'password-error');
    expect(field).toHaveAttribute('aria-describedby', 'password-error');
    expect(message).toHaveClass('text-destructive-text');
  });

  it('without an error the field is valid and has nothing to describe it', () => {
    render(<PasswordField id="password" label="Пароль" />);
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('aria-invalid', 'false');
    expect(screen.getByLabelText('Пароль')).not.toHaveAttribute('aria-describedby');
  });

  it('passes the input props through: autocomplete, value, change', async () => {
    function Host() {
      const [value, setValue] = useState('');
      return <PasswordField id="password" label="Пароль" input={{ autoComplete: 'current-password', value, onChange: (e) => setValue(e.target.value) }} />;
    }
    render(<Host />);
    const field = screen.getByLabelText('Пароль');
    expect(field).toHaveAttribute('autocomplete', 'current-password');
    await userEvent.type(field, 'abc');
    expect(field).toHaveValue('abc');
  });

  it('showToggle={false}: no button, the field keeps its normal padding', () => {
    render(<PasswordField id="repeat" label="Повторите пароль" showToggle={false} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Повторите пароль')).not.toHaveClass('pr-12');
  });

  it('a pair of fields shares one button: the first reports, the second follows; aria-controls names both', async () => {
    function Pair() {
      const [shown, setShown] = useState(false);
      return (
        <>
          <PasswordField id="one" label="Новый пароль" visible={shown} onVisibleChange={setShown} controls={['one', 'two']} />
          <PasswordField id="two" label="Повторите пароль" showToggle={false} visible={shown} />
        </>
      );
    }
    render(<Pair />);
    const buttons = screen.getAllByRole('button', { name: 'Показывать символы' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAttribute('aria-controls', 'one two');
    expect(screen.getByLabelText('Новый пароль')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Повторите пароль')).toHaveAttribute('type', 'password');
    await userEvent.click(buttons[0]!);
    expect(screen.getByLabelText('Новый пароль')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('Повторите пароль')).toHaveAttribute('type', 'text');
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
  });

  it('the controlled mode reports every change', async () => {
    const onVisibleChange = vi.fn();
    render(<PasswordField id="password" label="Пароль" visible={false} onVisibleChange={onVisibleChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Показывать символы' }));
    expect(onVisibleChange).toHaveBeenCalledWith(true);
    // The state belongs to the parent: it did not change, so the field is still hidden.
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('type', 'password');
  });
});
