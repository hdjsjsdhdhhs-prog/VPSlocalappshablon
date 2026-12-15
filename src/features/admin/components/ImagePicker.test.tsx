import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ImagePicker } from './ImagePicker';
import { PEER_FOCUS_RING } from './focus-ring';

vi.mock('../media', () => ({ ImageValidationError: class extends Error {}, prepareImage: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const renderPicker = (path: string | null = null) =>
  render(
    <>
      <button type="button">Перед полем</button>
      <ImagePicker path={path} kind="logo" label="Логотип" onUpload={vi.fn().mockResolvedValue(undefined)} onRemove={vi.fn().mockResolvedValue(undefined)} />
    </>,
  );

describe('ImagePicker: the hidden file input and the focus ring of its button', () => {
  it('the input stays a Tab stop with a name, and the button next to it wears the ring of a focused button while it has the focus', async () => {
    renderPicker();
    const input = screen.getByLabelText('Логотип: выбрать файл');
    // `peer` + `peer-focus-visible:…` on the button after it: the ring appears when the 1×1 input is focused with the keyboard.
    expect(input).toHaveClass('peer', 'sr-only');
    expect(input).not.toHaveAttribute('tabindex');
    const button = screen.getByRole('button', { name: 'Загрузить' });
    for (const cls of PEER_FOCUS_RING.split(' ')) expect(button).toHaveClass(cls);
    expect(input.nextElementSibling).toBe(button);

    await userEvent.click(screen.getByRole('button', { name: 'Перед полем' }));
    await userEvent.tab();
    expect(input).toHaveFocus();
    await userEvent.tab();
    expect(button).toHaveFocus();
  });

  it('the ring is the one of Button itself (same three classes), so the look is the same as on any other button', () => {
    expect(PEER_FOCUS_RING).toBe('peer-focus-visible:border-ring peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50');
  });

  it('with a picture there are still «Заменить» and «Удалить»; only the first one follows the input', () => {
    renderPicker('shop/logo/1.webp');
    const input = screen.getByLabelText('Логотип: выбрать файл');
    expect(input.nextElementSibling).toBe(screen.getByRole('button', { name: 'Заменить' }));
    expect(screen.getByRole('button', { name: 'Удалить' })).not.toHaveClass('peer-focus-visible:ring-[3px]');
  });
});
