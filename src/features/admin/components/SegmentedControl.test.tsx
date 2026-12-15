import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { SegmentedControl } from './SegmentedControl';

function Harness() {
  const [value, setValue] = useState<'a' | 'b'>('a');
  return (
    <>
      <button type="button">До</button>
      <SegmentedControl
        aria-label="Режим экрана"
        value={value}
        onValueChange={setValue}
        options={[
          { value: 'a', label: 'Настройки' },
          { value: 'b', label: 'Предпросмотр' },
        ]}
      />
      <button type="button">После</button>
    </>
  );
}

describe('SegmentedControl: Tab stops', () => {
  it('Tab goes from the button before the group straight to the chosen segment, and on to the button after it', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'До' }));
    await userEvent.tab();
    expect(screen.getByRole('radio', { name: 'Настройки' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'После' })).toHaveFocus();
  });

  it('after a click on the segment that is already chosen the focus still goes on from the group to a segment (no ringless stop on the group)', async () => {
    render(<Harness />);
    const group = screen.getByRole('radiogroup', { name: 'Режим экрана' });
    const chosen = screen.getByRole('radio', { name: 'Настройки' });
    await userEvent.click(chosen);
    await userEvent.click(chosen);
    await userEvent.click(screen.getByRole('button', { name: 'До' }));
    await userEvent.tab();
    await waitFor(() => expect(chosen).toHaveFocus());
    expect(group).not.toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'После' })).toHaveFocus();
    await userEvent.tab({ shift: true });
    await waitFor(() => expect(chosen).toHaveFocus());
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'До' })).toHaveFocus();
  });

  it('arrows still move between the segments and choose one', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('radio', { name: 'Настройки' }));
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Предпросмотр' })).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(screen.getByRole('radio', { name: 'Предпросмотр' })).toBeChecked();
  });
});
