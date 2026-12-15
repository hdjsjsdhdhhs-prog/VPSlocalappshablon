import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './dialog';

/** The way windows are opened across the admin: a state flag, no `DialogTrigger`. */
function Controlled({
  onCloseAutoFocus,
  page = 'main',
  openerDisablesWhileOpen = false,
}: {
  onCloseAutoFocus?: (event: Event) => void;
  page?: 'main' | 'marked' | 'none';
  openerDisablesWhileOpen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [openerGone, setOpenerGone] = useState(false);
  // Like the «Отправить» button of a broadcast: once it has opened the window it stays disabled (the work is going on).
  const [used, setUsed] = useState(false);
  const body: ReactNode = (
    <>
      {!openerGone && (
        <button
          type="button"
          disabled={openerDisablesWhileOpen && used}
          onClick={() => {
            setUsed(true);
            setOpen(true);
          }}
        >
          Открыть окно
        </button>
      )}
      <button type="button">Другая кнопка</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
          <DialogTitle>Окно</DialogTitle>
          <DialogDescription>Описание окна</DialogDescription>
          <button type="button" onClick={() => setOpen(false)}>
            Закрыть кнопкой
          </button>
          <button
            type="button"
            onClick={() => {
              setOpenerGone(true);
              setOpen(false);
            }}
          >
            Убрать кнопку и закрыть
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
  if (page === 'main')
    return (
      <main id="admin-main" tabIndex={-1} data-testid="page">
        {body}
      </main>
    );
  if (page === 'marked')
    return (
      <main data-dialog-return-fallback tabIndex={-1} data-testid="page">
        {body}
      </main>
    );
  return <div data-testid="page">{body}</div>;
}

const opener = () => screen.getByRole('button', { name: 'Открыть окно' });
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

describe('DialogContent: where the focus goes after the window closes', () => {
  it('a window opened by a state flag (no DialogTrigger): Esc returns the focus to the button that opened it', async () => {
    render(<Controlled />);
    await userEvent.click(opener());
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await closed();
    await waitFor(() => expect(opener()).toHaveFocus());
  });

  it('the same when the window is closed by its own button', async () => {
    render(<Controlled />);
    await userEvent.click(opener());
    await userEvent.click(await screen.findByRole('button', { name: 'Закрыть кнопкой' }));
    await closed();
    await waitFor(() => expect(opener()).toHaveFocus());
  });

  it('the opener left the page before the window closed: the focus goes to #admin-main, not to <body>', async () => {
    render(<Controlled />);
    await userEvent.click(opener());
    await userEvent.click(await screen.findByRole('button', { name: 'Убрать кнопку и закрыть' }));
    await closed();
    expect(screen.queryByRole('button', { name: 'Открыть окно' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('page')).toHaveFocus());
    expect(document.body).not.toHaveFocus();
  });

  it('the opener is disabled while the window is open (like «Отправляем…»): the focus goes to #admin-main', async () => {
    render(<Controlled openerDisablesWhileOpen />);
    await userEvent.click(opener());
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await closed();
    expect(opener()).toBeDisabled();
    await waitFor(() => expect(screen.getByTestId('page')).toHaveFocus());
  });

  it('a page without #admin-main may mark its container with data-dialog-return-fallback', async () => {
    render(<Controlled page="marked" />);
    await userEvent.click(opener());
    await userEvent.click(await screen.findByRole('button', { name: 'Убрать кнопку и закрыть' }));
    await closed();
    await waitFor(() => expect(screen.getByTestId('page')).toHaveFocus());
  });

  it('no fallback on the page and no opener: Radix behaviour is kept (nothing is forced)', async () => {
    render(<Controlled page="none" />);
    await userEvent.click(opener());
    await userEvent.click(await screen.findByRole('button', { name: 'Убрать кнопку и закрыть' }));
    await closed();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.getByTestId('page')).not.toHaveFocus();
  });

  it('the window own onCloseAutoFocus wins: the common code does not touch the focus', async () => {
    const other = () => screen.getByRole('button', { name: 'Другая кнопка' });
    const own = vi.fn((event: Event) => {
      event.preventDefault();
      other().focus();
    });
    render(<Controlled onCloseAutoFocus={own} />);
    await userEvent.click(opener());
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await closed();
    await waitFor(() => expect(own).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(other()).toHaveFocus());
    expect(opener()).not.toHaveFocus();
  });

  it('a window with a DialogTrigger: Radix returns the focus to the trigger as before', async () => {
    render(
      <main id="admin-main" tabIndex={-1}>
        <Dialog>
          <DialogTrigger asChild>
            <button type="button">Открыть через триггер</button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>Окно</DialogTitle>
            <DialogDescription>Описание окна</DialogDescription>
          </DialogContent>
        </Dialog>
      </main>,
    );
    const trigger = screen.getByRole('button', { name: 'Открыть через триггер' });
    await userEvent.click(trigger);
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await closed();
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
