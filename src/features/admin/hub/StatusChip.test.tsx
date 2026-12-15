import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusChip, StatusText } from './StatusChip';

describe('StatusChip — the name of a bot', () => {
  it('«@имя» is one unbreakable piece with the whole name in `title`; the rest of the text stays plain', () => {
    render(<StatusChip status={{ tone: 'ok', text: 'Подключён @demo_shop_bot' }} />);
    const chip = screen.getByTestId('status-chip');
    const handle = within(chip).getByTestId('status-handle');
    expect(handle).toHaveTextContent('@demo_shop_bot');
    expect(handle).toHaveAttribute('title', '@demo_shop_bot');
    // Not broken inside and cut with an ellipsis when it does not fit (the classes do it; the browser shows it on the snapshot).
    expect(handle).toHaveClass('inline-block', 'max-w-full', 'truncate');
    expect(chip).toHaveTextContent('Подключён @demo_shop_bot');
  });

  it('a text without «@» has no such piece and is the same text as before', () => {
    render(<StatusChip status={{ tone: 'warn', text: '3 новых' }} />);
    expect(screen.queryByTestId('status-handle')).not.toBeInTheDocument();
    expect(screen.getByTestId('status-chip')).toHaveTextContent('3 новых');
  });

  it('every word that starts with «@» is guarded, not only the first', () => {
    render(<StatusChip status={{ tone: 'neutral', text: '@one и @two' }} />);
    expect(screen.getAllByTestId('status-handle').map((h) => h.getAttribute('title'))).toEqual(['@one', '@two']);
  });
});

describe('StatusText — the quieter form in the «Ещё» sheet', () => {
  it('guards the name of a bot the same way', () => {
    render(<StatusText state={{ kind: 'ready', status: { tone: 'ok', text: 'Подключён @demo_shop_bot' } }} />);
    expect(within(screen.getByTestId('status-text')).getByTestId('status-handle')).toHaveAttribute('title', '@demo_shop_bot');
  });
});
