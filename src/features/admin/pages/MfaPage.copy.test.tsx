import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MfaPage } from './MfaPage';

const SECRET = 'JBSWY3DPEHPK3PXP';
const mfa = vi.hoisted(() => ({ listTotpFactors: vi.fn(), enrollTotp: vi.fn(), verifyTotp: vi.fn() }));
const copy = vi.hoisted(() => ({ copyText: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('../auth', () => ({
  useSession: () => ({ session: { user: { id: 'u-1', email: 'admin@example.test' } }, loading: false }),
  signOut: vi.fn(),
}));
vi.mock('../use-platform-admin', () => ({ useIsPlatformAdmin: () => ({ isPending: false, data: true }) }));
vi.mock('../mfa', () => ({
  MFA_REQUIRED_TEXT: 'Для администратора платформы обязательна двухфакторная аутентификация.',
  useAssurance: () => ({ isPending: false, isError: false, data: { currentLevel: 'aal1' } }),
  listTotpFactors: mfa.listTotpFactors,
  enrollTotp: mfa.enrollTotp,
  verifyTotp: mfa.verifyTotp,
}));
vi.mock('../copy-text', () => ({ copyText: copy.copyText }));
vi.mock('sonner', () => ({ toast }));

async function openEnrollment() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/admin/mfa']}>
        <MfaPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByTestId('mfa-enroll'));
  await screen.findByTestId('mfa-secret');
}

beforeEach(() => {
  vi.clearAllMocks();
  mfa.listTotpFactors.mockResolvedValue([]);
  mfa.enrollTotp.mockResolvedValue({ factorId: 'f-2', qrCode: 'data:image/svg+xml;utf-8,<svg/>', secret: SECRET, uri: 'otpauth://totp/x' });
  copy.copyText.mockResolvedValue(true);
});

describe('MfaPage: рамка и «Скопировать ключ»', () => {
  it('has the one h1 «Двухфакторная защита»', async () => {
    await openEnrollment();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Двухфакторная защита' })).toBeInTheDocument();
  });

  it('«Скопировать ключ» copies the key and says «Ключ скопирован»', async () => {
    await openEnrollment();
    await userEvent.click(screen.getByRole('button', { name: 'Скопировать ключ' }));
    expect(copy.copyText).toHaveBeenCalledTimes(1);
    expect(copy.copyText).toHaveBeenCalledWith(SECRET);
    expect(toast.success).toHaveBeenCalledWith('Ключ скопирован');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('when copying fails: «Не удалось скопировать. Выделите ключ вручную.»', async () => {
    copy.copyText.mockResolvedValue(false);
    await openEnrollment();
    await userEvent.click(screen.getByRole('button', { name: 'Скопировать ключ' }));
    expect(toast.error).toHaveBeenCalledWith('Не удалось скопировать. Выделите ключ вручную.');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('the value of the key is in no label of the page and in no toast; the key itself is one selectable block', async () => {
    await openEnrollment();
    // A regular expression: whatever the button is called, it is found, and then its labels are checked below.
    await userEvent.click(screen.getByRole('button', { name: /^Скопировать ключ/ }));
    const labelled = document.querySelectorAll('[aria-label], [aria-labelledby], [title], [alt]');
    for (const el of labelled) {
      for (const name of ['aria-label', 'title', 'alt']) expect(el.getAttribute(name) ?? '').not.toContain(SECRET);
    }
    expect(JSON.stringify([toast.success.mock.calls, toast.error.mock.calls])).not.toContain(SECRET);
    const key = screen.getByTestId('mfa-secret');
    expect(key).toHaveTextContent(SECRET);
    expect(key).toHaveClass('select-all', 'font-mono', 'break-all');
  });

  it('the code field is numeric (a number pad), 48 px high with a 24 px font; the buttons are 44 px', async () => {
    await openEnrollment();
    const code = screen.getByTestId('mfa-code');
    expect(code).toHaveAttribute('inputmode', 'numeric');
    expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    expect(code).toHaveClass('h-12', 'text-2xl', 'text-center', 'tabular-nums', 'md:text-2xl');
    for (const name of ['Скопировать ключ', 'Подтвердить и включить', 'Выйти']) {
      expect(screen.getByRole('button', { name })).toHaveClass('h-11', 'w-full');
    }
  });
});
