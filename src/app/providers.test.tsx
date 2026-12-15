import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppProviders } from './providers';

describe('AppProviders: the notification area', () => {
  it('is labelled «Уведомления», not the library default «Notifications alt+T»', () => {
    const { container } = render(
      <AppProviders>
        <p>content</p>
      </AppProviders>,
    );
    const area = container.ownerDocument.querySelector('section[aria-label]');
    expect(area).not.toBeNull();
    expect(area).toHaveAttribute('aria-label', 'Уведомления');
    expect(container.ownerDocument.body.textContent).not.toMatch(/Notifications/);
    expect(container.ownerDocument.querySelector('[aria-label*="Notifications"]')).toBeNull();
  });
});
