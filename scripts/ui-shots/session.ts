// Поддельная сессия Supabase Auth для харнесса. JWT структурно корректен (3 части base64url), но НЕ подписан:
// настоящий сервер его не принял бы, а поддельный адрес 127.0.0.1:54399 никто не слушает.

export const STORAGE_KEY = 'tma-shop-auth';
export const TEST_USER_ID = '00000000-0000-4000-8000-0000000000a1';
export const TEST_USER_EMAIL = 'owner@example.invalid';
/** Срок жизни — 10 лет: библиотека не должна пытаться обновить токен по сети. */
const TTL_SECONDS = 10 * 365 * 24 * 3600;

function base64url(value: unknown): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return Buffer.from(text, 'utf8').toString('base64url');
}

export interface TestJwtOptions {
  sub?: string;
  email?: string;
  /** Unix-секунды «сейчас». */
  now?: number;
  ttlSeconds?: number;
  aal?: 'aal1' | 'aal2';
}

export function makeTestJwt({ sub = TEST_USER_ID, email = TEST_USER_EMAIL, now = Math.floor(Date.now() / 1000), ttlSeconds = TTL_SECONDS, aal = 'aal1' }: TestJwtOptions = {}): string {
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    aud: 'authenticated',
    role: 'authenticated',
    sub,
    email,
    aal,
    amr: [{ method: 'password', timestamp: now }],
    session_id: '00000000-0000-4000-8000-0000000000b1',
    is_anonymous: false,
    iat: now,
    exp: now + ttlSeconds,
  };
  return `${base64url(header)}.${base64url(payload)}.${base64url('ui-shots-unsigned')}`;
}

export interface TestUser {
  id: string;
  aud: 'authenticated';
  role: 'authenticated';
  email: string;
  email_confirmed_at: string;
  phone: string;
  app_metadata: { provider: 'email'; providers: string[] };
  user_metadata: Record<string, never>;
  identities: never[];
  factors: TestFactor[];
  created_at: string;
  updated_at: string;
}

/** Фактор пользователя в том виде, как его отдаёт Supabase Auth (читают `mfa.listFactors` и уровень `aal` сессии). */
export interface TestFactor {
  id: string;
  friendly_name: string;
  factor_type: 'totp';
  status: 'verified';
  created_at: string;
  updated_at: string;
}

export const TEST_FACTOR_ID = '00000000-0000-4000-8000-0000000000f1';

export function makeTestUser(now = new Date(), factors?: 'verified'): TestUser {
  const iso = now.toISOString();
  return {
    id: TEST_USER_ID,
    aud: 'authenticated',
    role: 'authenticated',
    email: TEST_USER_EMAIL,
    email_confirmed_at: iso,
    phone: '',
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
    identities: [],
    factors: factors === 'verified' ? [{ id: TEST_FACTOR_ID, friendly_name: 'Аутентификатор', factor_type: 'totp', status: 'verified', created_at: iso, updated_at: iso }] : [],
    created_at: iso,
    updated_at: iso,
  };
}

export interface TestSession {
  access_token: string;
  refresh_token: string;
  token_type: 'bearer';
  expires_in: number;
  expires_at: number;
  user: TestUser;
}

/** Содержимое localStorage['tma-shop-auth']: тестовый владелец магазина (не администратор платформы), aal1. */
export function makeTestSession(nowMs = Date.now(), aal: 'aal1' | 'aal2' = 'aal1', factors?: 'verified'): TestSession {
  const now = Math.floor(nowMs / 1000);
  return {
    access_token: makeTestJwt({ now, aal }),
    refresh_token: 'ui-shots-refresh-token',
    token_type: 'bearer',
    expires_in: TTL_SECONDS,
    expires_at: now + TTL_SECONDS,
    user: makeTestUser(new Date(nowMs), factors),
  };
}
