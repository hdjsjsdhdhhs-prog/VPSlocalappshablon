// Единый перехватчик сети харнесса: что делать с каждым запросом страницы. Чистая логика без Playwright —
// `run.ts` лишь подключает её через `context.route`.
import { FAKE_SUPABASE_URL, FunctionFailure, FunctionHold, TEST_TOTP_SECRET, type Fixtures } from './fixtures.ts';
import { placeholderSvg } from './images.ts';
import { answerPostgrest, errorResponse, parsePostgrestRequest, UnmockedRequestError, type MockResponse } from './postgrest.ts';
import { makeTestUser } from './session.ts';

export interface RequestLike {
  method: string;
  url: string;
  /** Имена заголовков в нижнем регистре. */
  headers: Record<string, string>;
  postData: string | null;
}

export type Verdict =
  /** Ответ подменён. */
  | { kind: 'fulfill'; response: MockResponse }
  /** К поддельному адресу пришёл запрос, которого нет в подмене: ответ 404/пустой, сообщение — в консоль и в сводку. */
  | { kind: 'unmocked'; response: MockResponse; message: string }
  /** Запрос на чужой адрес (не Vite и не поддельный Supabase): блокируется и записывается. */
  | { kind: 'external'; message: string }
  /** Свой Vite, data:, blob:, about:. */
  | { kind: 'passthrough' };

const LOCAL_SCHEMES = ['data:', 'blob:', 'about:'];

/** Сортировка адреса: свой Vite / поддельный Supabase / чужой. */
export function classifyUrl(url: string, viteOrigin: string, fakeOrigin: string = FAKE_SUPABASE_URL): 'vite' | 'fake' | 'local' | 'external' {
  if (LOCAL_SCHEMES.some((s) => url.startsWith(s))) return 'local';
  let origin: string;
  try {
    origin = new URL(url).origin;
  } catch {
    return 'external';
  }
  if (origin === viteOrigin) return 'vite';
  if (origin === fakeOrigin) return 'fake';
  return 'external';
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

function unmocked(req: RequestLike, reason: string): Verdict {
  const path = new URL(req.url).pathname + new URL(req.url).search;
  const error = new UnmockedRequestError(req.method, path, reason);
  return { kind: 'unmocked', message: error.message, response: errorResponse(404, error.message, 'UI_SHOTS_UNMOCKED') };
}

/** CORS: страница на 127.0.0.1:5193 ходит на 127.0.0.1:54399 — другой origin. */
export function withCors(response: MockResponse, requestHeaders: Record<string, string>): MockResponse {
  return {
    ...response,
    headers: {
      ...response.headers,
      'access-control-allow-origin': '*',
      'access-control-allow-headers': requestHeaders['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS',
      'access-control-expose-headers': 'content-range',
    },
  };
}

/** Маленький QR-подобный svg для настройки аутентификатора (supabase-js сам оборачивает его в `data:image/svg+xml;utf-8,`). */
const TEST_QR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21" width="168" height="168"><rect width="21" height="21" fill="white"/>' +
  '<path d="M1 1h7v7H1zM13 1h7v7h-7zM1 13h7v7H1zM3 3h3v3H3zM15 3h3v3h-3zM3 15h3v3H3zM10 1h2v2h-2zM10 5h2v4h-2zM13 10h2v2h-2zM17 10h3v3h-3zM10 13h3v2h-3zM15 15h2v5h-2zM18 17h2v3h-2z"/></svg>';

const authError = (status: number, code: string, message: string): Verdict => ({
  kind: 'fulfill',
  response: { status, headers: { ...JSON_HEADERS }, body: JSON.stringify({ code: status, error_code: code, msg: message, message }) },
});

/**
 * Supabase Auth для экранов входа и второго фактора (0056): вход по паролю, настройка и проверка TOTP-фактора.
 * Остальные адреса Auth (`/user`, `/logout`) разобраны в `handleFakeSupabase`; чего здесь нет — не подменено.
 */
function handleFakeAuth(req: RequestLike, pathname: string, fx: Fixtures): Verdict | null {
  if (req.method !== 'POST') return null;
  if (pathname === '/auth/v1/token') {
    return fx.auth.signIn === 'invalid' ? authError(400, 'invalid_credentials', 'Invalid login credentials') : null;
  }
  if (pathname === '/auth/v1/factors') {
    const body = {
      id: '00000000-0000-4000-8000-0000000000f2',
      type: 'totp',
      friendly_name: 'Аутентификатор',
      totp: { qr_code: TEST_QR_SVG, secret: TEST_TOTP_SECRET, uri: `otpauth://totp/ui-shots?secret=${TEST_TOTP_SECRET}&issuer=ui-shots` },
    };
    return { kind: 'fulfill', response: { status: 200, headers: { ...JSON_HEADERS }, body: JSON.stringify(body) } };
  }
  if (/^\/auth\/v1\/factors\/[^/]+\/challenge$/.test(pathname)) {
    const body = { id: '00000000-0000-4000-8000-0000000000c1', type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 };
    return { kind: 'fulfill', response: { status: 200, headers: { ...JSON_HEADERS }, body: JSON.stringify(body) } };
  }
  if (/^\/auth\/v1\/factors\/[^/]+\/verify$/.test(pathname)) {
    return fx.auth.verify === 'fail' ? authError(400, 'mfa_verification_failed', 'Invalid TOTP code entered') : null;
  }
  return null;
}

/** Запрос к поддельному Supabase: REST, Auth, Edge-функции, публичный Storage. */
export function handleFakeSupabase(req: RequestLike, fx: Fixtures): Verdict {
  const { pathname } = new URL(req.url);
  if (req.method === 'OPTIONS') return { kind: 'fulfill', response: { status: 204, headers: {}, body: '' } };

  try {
    if (pathname.startsWith('/rest/v1/')) {
      const parsed = parsePostgrestRequest(req.method, req.url, req.headers, req.postData);
      return { kind: 'fulfill', response: answerPostgrest(fx.dataset, parsed) };
    }
    if (pathname === '/auth/v1/user' && req.method === 'GET') {
      return { kind: 'fulfill', response: { status: 200, headers: { ...JSON_HEADERS }, body: JSON.stringify(makeTestUser(new Date(), fx.auth.factors)) } };
    }
    const auth = handleFakeAuth(req, pathname, fx);
    if (auth) return auth;
    if (pathname === '/auth/v1/logout') return { kind: 'fulfill', response: { status: 204, headers: {}, body: '' } };
    if (pathname.startsWith('/functions/v1/')) {
      const name = decodeURIComponent(pathname.slice('/functions/v1/'.length));
      const handler = fx.functions[name];
      if (!handler) return unmocked(req, `Edge-функция «${name}» не описана в fixtures.ts`);
      let body: Record<string, unknown> = {};
      try {
        body = req.postData ? (JSON.parse(req.postData) as Record<string, unknown>) : {};
      } catch {
        /* пустое или не JSON — обработчик увидит {} */
      }
      const result = handler(body);
      if (result === null || result === undefined) {
        return unmocked(req, `действие «${String(body.action ?? '?')}» функции «${name}» не описано в fixtures.ts`);
      }
      // Сценарий «сервер не отвечает» (0057: список платформы грузится): ответ держится до конца снимка.
      if (result instanceof FunctionHold) return { kind: 'fulfill', response: { status: 200, headers: { ...JSON_HEADERS }, body: '{}', hold: true } };
      // Сценарий «сервер отказал» (например, менеджеру закрыты бот, уведомления и рассылка): { error: { code } } со своим статусом.
      if (result instanceof FunctionFailure) {
        return { kind: 'fulfill', response: { status: result.status, headers: { ...JSON_HEADERS }, body: JSON.stringify({ error: { code: result.code, ...(result.details === undefined ? {} : { details: result.details }) } }) } };
      }
      return { kind: 'fulfill', response: { status: 200, headers: { ...JSON_HEADERS }, body: JSON.stringify(result) } };
    }
    if (pathname.startsWith('/storage/v1/object/public/') && req.method === 'GET') {
      const path = decodeURIComponent(pathname.slice('/storage/v1/object/public/'.length));
      return { kind: 'fulfill', response: { status: 200, headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' }, body: placeholderSvg(path) } };
    }
  } catch (err) {
    if (err instanceof UnmockedRequestError) {
      return { kind: 'unmocked', message: err.message, response: errorResponse(404, err.message, 'UI_SHOTS_UNMOCKED') };
    }
    return unmocked(req, err instanceof Error ? err.message : String(err));
  }
  return unmocked(req, 'адрес не описан в mock.ts');
}

/** Полное решение по запросу: свой Vite пропускаем, поддельный Supabase обслуживаем, всё остальное блокируем. */
export function decide(req: RequestLike, fx: Fixtures, viteOrigin: string): Verdict {
  const kind = classifyUrl(req.url, viteOrigin);
  if (kind === 'vite' || kind === 'local') return { kind: 'passthrough' };
  if (kind === 'fake') return handleFakeSupabase(req, fx);
  return { kind: 'external', message: `Внешний адрес заблокирован: ${req.method} ${req.url}` };
}
