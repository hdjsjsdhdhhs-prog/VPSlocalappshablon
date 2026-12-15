import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShopMark } from './functions-api';

const session = vi.hoisted(() => ({ token: 'jwt-of-admin' as string | null }));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: session.token ? { access_token: session.token } : null } }) } },
  functionsUrl: (name: string) => `https://api.example.test/functions/v1/${name}`,
}));

const { AdminApiError, NO_MARK_LABEL, SHOP_MARKS, platformApi } = await import('./functions-api');
const { explainMarkError } = await import('./mark-messages');

const SHOP = '3f1c2b4a-5d6e-4f70-8a9b-0c1d2e3f4a5b';
const fetchMock = vi.fn();

function answer(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
}
const sentBody = () => JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body));

beforeEach(() => {
  session.token = 'jwt-of-admin';
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('platformApi.setMark', () => {
  it.each<ShopMark>(['interested', 'declined', 'ready_to_ship'])('sends { action: "set-mark", shopId, mark: "%s" } to platform-admin with the admin token', async (mark) => {
    answer(200, { shop_id: SHOP, mark });
    const result = await platformApi.setMark(SHOP, mark);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.example.test/functions/v1/platform-admin');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-of-admin');
    expect(sentBody()).toEqual({ action: 'set-mark', shopId: SHOP, mark });
    expect(result).toEqual({ shop_id: SHOP, mark });
  });

  it('clearing sends mark: null explicitly (the field is required on the server, a missing field would be refused)', async () => {
    answer(200, { shop_id: SHOP, mark: null });
    const result = await platformApi.setMark(SHOP, null);
    const body = sentBody();
    expect(body).toEqual({ action: 'set-mark', shopId: SHOP, mark: null });
    expect(Object.keys(body)).toContain('mark');
    expect(result.mark).toBeNull();
  });

  it.each([
    [400, 'invalid_mark'],
    [400, 'invalid_body'],
    [404, 'shop_not_found'],
    [403, 'forbidden'],
    [403, 'mfa_required'],
    [500, 'internal_error'],
  ])('a server answer %i %s becomes an AdminApiError with that status and code', async (status, code) => {
    answer(status, { error: { code } });
    const err = await platformApi.setMark(SHOP, 'declined').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AdminApiError);
    expect(err).toMatchObject({ status, code });
  });

  it('an error answer without a body is an unknown_error; a lost connection is network_error; no session never calls the server', async () => {
    fetchMock.mockResolvedValueOnce(new Response('not json', { status: 502 }));
    expect(await platformApi.setMark(SHOP, null).catch((e: unknown) => e)).toMatchObject({ status: 502, code: 'unknown_error' });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await platformApi.setMark(SHOP, null).catch((e: unknown) => e)).toMatchObject({ status: 0, code: 'network_error' });
    fetchMock.mockClear();
    session.token = null;
    expect(await platformApi.setMark(SHOP, 'interested').catch((e: unknown) => e)).toMatchObject({ status: 401, code: 'auth_required' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('the names of the marks', () => {
  it('are exactly the three names of the goal, in this order, plus «Без пометки»', () => {
    expect(SHOP_MARKS.map((m) => [m.value, m.label])).toEqual([
      ['interested', 'Заинтересовало'],
      ['declined', 'Отказ'],
      ['ready_to_ship', 'Готов к отправке'],
    ]);
    expect(NO_MARK_LABEL).toBe('Без пометки');
  });
  it('have distinct values and labels, and "no mark" is not one of the three', () => {
    expect(new Set(SHOP_MARKS.map((m) => m.value)).size).toBe(3);
    expect(new Set(SHOP_MARKS.map((m) => m.label)).size).toBe(3);
    expect(SHOP_MARKS.map((m) => m.label)).not.toContain(NO_MARK_LABEL);
  });
});

describe('explainMarkError', () => {
  const E = (status: number, code: string) => new AdminApiError(status, code, null);

  it.each([
    [E(400, 'invalid_mark'), /Такой пометки нет/],
    [E(400, 'invalid_body'), /данные не приняты/],
    [E(404, 'shop_not_found'), /уже удалён или недоступен/],
    [E(403, 'mfa_required'), /подтвердите вход кодом/],
    [E(403, 'forbidden'), /только администратору платформы/],
    [E(0, 'network_error'), /Нет связи с сервером/],
    [E(401, 'auth_required'), /Сессия истекла/],
  ])('has its own plain Russian text for %#', (error, pattern) => {
    expect(explainMarkError(error)).toMatch(pattern);
  });

  it('a 401 with an unknown code is a lost session; everything else gets the general text', () => {
    expect(explainMarkError(E(401, 'unauthorized'))).toMatch(/Сессия истекла/);
    for (const other of [E(500, 'internal_error'), E(409, 'something_new'), new Error('boom'), 'text', null, undefined]) {
      expect(explainMarkError(other)).toBe('Не удалось сохранить пометку. Повторите попытку позже.');
    }
  });

  it('never shows a code, a status number or English to the user', () => {
    const codes = ['invalid_mark', 'invalid_body', 'shop_not_found', 'mfa_required', 'forbidden', 'network_error', 'auth_required', 'internal_error'];
    for (const code of codes) {
      const text = explainMarkError(E(code === 'network_error' ? 0 : 400, code));
      expect(text, code).not.toContain(code);
      expect(text, code).not.toMatch(/\b\d{3}\b/);
      expect(text, code).toMatch(/[А-Яа-я]/);
    }
  });
});
