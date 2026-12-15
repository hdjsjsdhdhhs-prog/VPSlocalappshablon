import { ShieldCheckIcon } from '@phosphor-icons/react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AuthFrame } from './AuthFrame';

describe('AuthFrame', () => {
  it('one h1 with the title; the page is a main landmark', () => {
    render(
      <AuthFrame title="Вход для владельцев">
        <p>содержимое</p>
      </AuthFrame>,
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Вход для владельцев' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
  });

  it('the description (a node) and the children are on the page; the card holds the children', () => {
    render(
      <AuthFrame title="Заголовок" description={<>Учётная запись <b>a@example.test</b>.</>}>
        <button type="button">Действие</button>
      </AuthFrame>,
    );
    expect(screen.getByText('a@example.test')).toBeInTheDocument();
    const card = screen.getByRole('button', { name: 'Действие' }).parentElement!;
    expect(card).toHaveClass('rounded-xl', 'border', 'bg-card');
    expect(within(card).queryByRole('heading')).not.toBeInTheDocument();
  });

  it('without a description there is no empty block', () => {
    const { container } = render(<AuthFrame title="Заголовок">x</AuthFrame>);
    expect(container.querySelector('header')?.children).toHaveLength(1);
  });

  it('testId is on the column that holds the title, the description and the card', () => {
    render(
      <AuthFrame title="Заголовок" description="Описание" testId="the-frame">
        <span>тело</span>
      </AuthFrame>,
    );
    const column = screen.getByTestId('the-frame');
    expect(column).toHaveTextContent('Заголовок');
    expect(column).toHaveTextContent('Описание');
    expect(column).toHaveTextContent('тело');
    expect(screen.getAllByTestId('the-frame')).toHaveLength(1);
  });

  it('the icon plate is decorative (hidden from assistive tech) and the icon can be replaced', () => {
    const { container } = render(
      <AuthFrame title="Заголовок" icon={ShieldCheckIcon}>
        x
      </AuthFrame>,
    );
    const plate = container.querySelector('header span[aria-hidden="true"]');
    expect(plate).toHaveClass('size-11', 'rounded-lg', 'border', 'bg-muted');
    expect(plate?.querySelector('svg')).toBeInTheDocument();
  });

  it('the window rules: pinned to the top by default, centred only in a window at least 640 wide and 640 high; safe areas; dvh', () => {
    render(<AuthFrame title="Заголовок">x</AuthFrame>);
    const main = screen.getByRole('main');
    expect(main.className).toContain('min-h-dvh');
    expect(main.className).toContain('[@media(min-width:640px)_and_(min-height:640px)]:justify-center');
    expect(main.className).toContain('env(safe-area-inset-top)');
    expect(main.className).toContain('env(safe-area-inset-bottom)');
    expect(main.className).not.toMatch(/(^|\s)justify-center(\s|$)/);
    expect(main.className).not.toMatch(/(^|\s)items-center justify-center/);
  });
});
