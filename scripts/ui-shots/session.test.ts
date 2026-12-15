import { describe, expect, it } from 'vitest';
import { makeTestJwt, makeTestSession, STORAGE_KEY, TEST_USER_ID } from './session.ts';

const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;

describe('поддельная сессия', () => {
  it('JWT: три части base64url, полезная нагрузка authenticated/aal1, срок далеко в будущем', () => {
    const now = 1_800_000_000;
    const parts = makeTestJwt({ now }).split('.');
    expect(parts).toHaveLength(3);
    parts.forEach((p) => expect(p).toMatch(/^[A-Za-z0-9_-]+$/));
    expect(decode(parts[0]!)).toMatchObject({ alg: 'HS256', typ: 'JWT' });
    const payload = decode(parts[1]!);
    expect(payload).toMatchObject({ role: 'authenticated', aud: 'authenticated', aal: 'aal1', sub: TEST_USER_ID, iat: now });
    expect(payload.exp as number).toBeGreaterThan(now + 5 * 365 * 24 * 3600);
  });

  it('сессия согласована с токеном: expires_at = exp, пользователь с тем же id', () => {
    const now = 1_800_000_000_000;
    const s = makeTestSession(now);
    const payload = decode(s.access_token.split('.')[1]!);
    expect(s.expires_at).toBe(payload.exp);
    expect(s.user.id).toBe(payload.sub);
    expect(s.token_type).toBe('bearer');
    expect(s.refresh_token).not.toBe('');
    // supabase-js не должен считать сессию просроченной и ходить за новым токеном по сети.
    expect(s.expires_at * 1000).toBeGreaterThan(now + 24 * 3600 * 1000);
    // Не администратор платформы: фактов MFA у пользователя нет.
    expect(s.user.factors).toEqual([]);
  });

  it('ключ localStorage совпадает с клиентом приложения', () => {
    expect(STORAGE_KEY).toBe('tma-shop-auth');
  });
});
