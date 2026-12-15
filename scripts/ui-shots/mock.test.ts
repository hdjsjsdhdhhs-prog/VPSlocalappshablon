import { describe, expect, it } from 'vitest';
import { shopInformationSchema, shopSettingsSchema } from '@/domain/tenant-config';
import { parseAppearance } from '@/domain/appearance';
import { contrastRatio, themeContrastIssues, themeSchema } from '@/domain/theme';
import { isCustomTheme, resolveBasePreset } from '@/domain/theme-presets';
import { BROADCAST_NOW, createFixtures, FAKE_SUPABASE_URL, FIXTURE_PRODUCT_ID, LAST_MANY_CATEGORY_SLUG, SHOP_ID, SHOP_SLUG } from './fixtures.ts';
import { classifyUrl, decide, handleFakeSupabase, withCors, type RequestLike } from './mock.ts';
import { makeTestSession } from './session.ts';
import { findScreens, SCREEN_NAMES, SCREENS } from './screens.ts';
import { CliError } from '../lib/cli.ts';
import { categoryImageName, entryKey, fontFileName, isOk, mergeEntries, summarize, woff2Problem, type SummaryEntry } from './summary.ts';
import { placeholderSvg } from './images.ts';

const VITE = 'http://127.0.0.1:5193';
const fx = createFixtures('dark');

const req = (method: string, path: string, headers: Record<string, string> = {}, postData: string | null = null): RequestLike => ({
  method,
  url: `${FAKE_SUPABASE_URL}${path}`,
  headers,
  postData,
});

function json(verdict: ReturnType<typeof handleFakeSupabase>): unknown {
  if (verdict.kind !== 'fulfill') throw new Error(`ожидался ответ, получено ${verdict.kind}`);
  return JSON.parse(verdict.response.body);
}

describe('classifyUrl / decide', () => {
  it('свой Vite и data: проходят, поддельный Supabase обслуживается, остальное — внешнее', () => {
    expect(classifyUrl(`${VITE}/src/main.tsx`, VITE)).toBe('vite');
    expect(classifyUrl('data:image/svg+xml;base64,AAA', VITE)).toBe('local');
    expect(classifyUrl(`${FAKE_SUPABASE_URL}/rest/v1/shops`, VITE)).toBe('fake');
    expect(classifyUrl('https://example.com/x.js', VITE)).toBe('external');
    expect(classifyUrl('http://127.0.0.1:5173/', VITE)).toBe('external');
    expect(classifyUrl('not a url', VITE)).toBe('external');
  });

  it('внешний адрес — блокировка с понятным текстом', () => {
    const v = decide({ method: 'GET', url: 'https://telegram.org/js/telegram-web-app.js', headers: {}, postData: null }, fx, VITE);
    expect(v).toEqual({ kind: 'external', message: 'Внешний адрес заблокирован: GET https://telegram.org/js/telegram-web-app.js' });
  });
});

describe('handleFakeSupabase: неизвестное → ошибка и 404, а не зависание', () => {
  it('таблица, RPC, функция, действие функции, адрес', () => {
    const cases: Array<[RequestLike, RegExp]> = [
      [req('GET', '/rest/v1/ghost_table?select=*'), /Не подменено: GET \/rest\/v1\/ghost_table\?select=\* — таблица «ghost_table» не описана/],
      [req('POST', '/rest/v1/rpc/ghost_fn', {}, '{}'), /RPC «ghost_fn» не описана/],
      [req('POST', '/functions/v1/ghost', {}, '{"action":"get"}'), /Edge-функция «ghost» не описана/],
      [req('POST', '/functions/v1/bot-connection', {}, '{"action":"sync"}'), /действие «sync» функции «bot-connection» не описано/],
      [req('GET', '/auth/v1/settings'), /Не подменено: GET \/auth\/v1\/settings/],
      [req('PATCH', '/rest/v1/categories?id=eq.x', {}, '{}'), /запись в «categories» не подменяется/],
      [req('POST', '/rest/v1/shops', {}, '{}'), /запись не подменяется/],
      [req('DELETE', '/rest/v1/shops?id=eq.x'), /запись не подменяется/],
    ];
    for (const [r, message] of cases) {
      const v = handleFakeSupabase(r, fx);
      expect(v.kind).toBe('unmocked');
      if (v.kind === 'unmocked') {
        expect(v.message).toMatch(message);
        expect(v.response.status).toBe(404);
        expect(JSON.parse(v.response.body)).toMatchObject({ code: 'UI_SHOTS_UNMOCKED' });
      }
    }
  });
});

describe('handleFakeSupabase: что подменено', () => {
  it('preflight отвечает 204, CORS добавляется с запрошенными заголовками', () => {
    const v = handleFakeSupabase(req('OPTIONS', '/rest/v1/shops'), fx);
    expect(v).toMatchObject({ kind: 'fulfill', response: { status: 204 } });
    if (v.kind === 'fulfill') {
      const cors = withCors(v.response, { 'access-control-request-headers': 'authorization,apikey' });
      expect(cors.headers['access-control-allow-origin']).toBe('*');
      expect(cors.headers['access-control-allow-headers']).toBe('authorization,apikey');
      expect(cors.headers['access-control-expose-headers']).toBe('content-range');
    }
  });

  it('Auth: пользователь и выход', () => {
    expect(json(handleFakeSupabase(req('GET', '/auth/v1/user'), fx))).toMatchObject({ role: 'authenticated', factors: [] });
    expect(handleFakeSupabase(req('POST', '/auth/v1/logout'), fx)).toMatchObject({ kind: 'fulfill', response: { status: 204 } });
  });

  it('Auth для входа и второго фактора (0056): без сценария вход и проверка не подменены; сценарии отвечают 400; фактор виден пользователю', () => {
    expect(handleFakeSupabase(req('POST', '/auth/v1/token?grant_type=password'), fx).kind).toBe('unmocked');
    expect(handleFakeSupabase(req('POST', '/auth/v1/factors/f1/verify'), fx).kind).toBe('unmocked');
    const fail = createFixtures('dark', { auth: { signIn: 'invalid', verify: 'fail', factors: 'verified' } });
    expect(handleFakeSupabase(req('POST', '/auth/v1/token?grant_type=password'), fail)).toMatchObject({ kind: 'fulfill', response: { status: 400 } });
    expect(handleFakeSupabase(req('POST', '/auth/v1/factors/f1/verify'), fail)).toMatchObject({ kind: 'fulfill', response: { status: 400 } });
    expect(json(handleFakeSupabase(req('POST', '/auth/v1/factors/f1/challenge'), fail))).toMatchObject({ type: 'totp' });
    expect(json(handleFakeSupabase(req('GET', '/auth/v1/user'), fail))).toMatchObject({ factors: [{ factor_type: 'totp', status: 'verified' }] });
    expect(makeTestSession(Date.now(), 'aal1', 'verified').user.factors).toHaveLength(1);
    expect(makeTestSession().user.factors).toHaveLength(0);
    // Настройка нового фактора отвечает всегда; ключ вымышленный, QR — svg без символа «#» (он оборвал бы data-адрес).
    const enroll = json(handleFakeSupabase(req('POST', '/auth/v1/factors'), fx)) as { totp: { qr_code: string; secret: string } };
    expect(enroll.totp.secret).toMatch(/^[A-Z2-7]{16}$/);
    expect(enroll.totp.qr_code.startsWith('<svg')).toBe(true);
    expect(enroll.totp.qr_code).not.toContain('#');
  });

  it('Storage: SVG, одинаковый для одного пути', () => {
    const a = handleFakeSupabase(req('GET', '/storage/v1/object/public/shop-media/demo/logo.png'), fx);
    const b = handleFakeSupabase(req('GET', '/storage/v1/object/public/shop-media/demo/logo.png'), fx);
    const c = handleFakeSupabase(req('GET', '/storage/v1/object/public/shop-media/demo/other.png'), fx);
    if (a.kind !== 'fulfill' || b.kind !== 'fulfill' || c.kind !== 'fulfill') throw new Error('Storage не подменён');
    expect(a.response.headers['content-type']).toBe('image/svg+xml');
    expect(a.response.body).toMatch(/^<svg /);
    expect(a.response.body).toBe(b.response.body);
    expect(a.response.body).not.toBe(c.response.body);
  });

  it('Edge-функции: уведомления и бот «не подключены», рассылка без бота', () => {
    const call = (name: string, action: string) => json(handleFakeSupabase(req('POST', `/functions/v1/${name}`, {}, JSON.stringify({ action, shopId: SHOP_ID })), fx));
    expect(call('notification-settings', 'get')).toMatchObject({ settings: { configured: false, status: 'unverified' } });
    expect(call('bot-connection', 'get')).toMatchObject({ settings: { connection: null } });
    expect(call('bot-connection', 'broadcast-get')).toMatchObject({ overview: { bot: null, history: [] } });
  });

  it('вход: не администратор платформы, членство владельца с магазином', () => {
    expect(json(handleFakeSupabase(req('GET', '/rest/v1/platform_admins?select=user_id&user_id=eq.x', { accept: 'application/vnd.pgrst.object+json' }), fx))).toMatchObject({ code: 'PGRST116' });
    const session = makeTestSession();
    const memberships = json(handleFakeSupabase(req('GET', `/rest/v1/shop_memberships?select=role%2Cshops(*)&user_id=eq.${session.user.id}`), fx)) as Array<{ role: string; shops: { slug: string } }>;
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({ role: 'owner', shops: { slug: SHOP_SLUG } });
    expect(json(handleFakeSupabase(req('POST', '/rest/v1/rpc/is_shop_member', {}, '{}'), fx))).toBe(true);
  });
});

describe('фикстуры повторяют запросы приложения', () => {
  it('админка: заказы, счётчики, склад, «закончились»', () => {
    const orders = json(handleFakeSupabase(req('GET', `/rest/v1/orders?select=*%2Corder_items(*)&shop_id=eq.${SHOP_ID}&order=created_at.desc&limit=100`), fx)) as Array<{ order_number: number; status: string; is_test: boolean; order_items: unknown[] }>;
    expect(orders.length).toBeGreaterThanOrEqual(4);
    expect(orders[0]!.order_number).toBe(1042);
    expect(new Set(orders.map((o) => o.status)).size).toBeGreaterThanOrEqual(4);
    expect(orders.some((o) => o.is_test)).toBe(true);
    expect(orders.every((o) => o.order_items.length > 0)).toBe(true);

    const head = handleFakeSupabase(req('HEAD', `/rest/v1/orders?select=id&shop_id=eq.${SHOP_ID}&status=eq.new`, { prefer: 'count=exact' }), fx);
    expect(head).toMatchObject({ kind: 'fulfill', response: { headers: { 'content-range': '*/2' } } });

    const stock = json(handleFakeSupabase(req('POST', '/rest/v1/rpc/admin_variant_stock', {}, `{"p_shop_id":"${SHOP_ID}"}`), fx)) as Array<{ stock_quantity: number }>;
    expect(stock.some((s) => s.stock_quantity === 0)).toBe(true);

    const out = json(
      handleFakeSupabase(
        req('GET', `/rest/v1/product_variants?select=id%2Cflavor%2Ccolor%2Cproducts!inner(id%2Cname%2Carchived_at)&shop_id=eq.${SHOP_ID}&is_active=eq.true&stock_status=eq.out_of_stock&products.archived_at=is.null&limit=20`),
        fx,
      ),
    ) as unknown[];
    expect(out.length).toBeGreaterThan(0);
  });

  it('админка: в списке товаров есть скрытый, архивный, без остатка и с длинным названием; остаток не раскрывается в variants', () => {
    const rows = json(
      handleFakeSupabase(
        req('GET', `/rest/v1/products?select=*%2Cproduct_variants(id%2Cstock_status)%2Cproduct_images(*)&shop_id=eq.${SHOP_ID}&order=sort_order.asc%2Ccreated_at.asc`),
        fx,
      ),
    ) as Array<{ name: string; is_published: boolean; archived_at: string | null; product_variants: Array<Record<string, unknown>> }>;
    expect(rows.some((p) => !p.is_published)).toBe(true);
    expect(rows.some((p) => p.archived_at)).toBe(true);
    expect(rows.some((p) => p.product_variants.every((v) => v.stock_status === 'out_of_stock'))).toBe(true);
    expect(rows.some((p) => p.name.length >= 70)).toBe(true);
    expect(rows.length).toBeGreaterThanOrEqual(8);
    expect(rows[0]!.product_variants[0]).not.toHaveProperty('stock_quantity');
  });

  it('витрина: каталог только опубликованное, не архив, не скрытые категории, только в наличии', () => {
    const q = `/rest/v1/products?select=id%2Cname%2Cbase_price_minor%2Ccategories!inner(name%2Cslug)%2Cproduct_variants(id%2Cstock_status%2Cis_active)%2Cin_stock:product_variants!inner(id)&shop_id=eq.${SHOP_ID}&is_published=eq.true&archived_at=is.null&categories.is_active=eq.true&categories.archived_at=is.null&in_stock.stock_status=neq.out_of_stock&in_stock.is_active=eq.true&order=sort_order.asc&limit=20&offset=0`;
    const rows = json(handleFakeSupabase(req('GET', q), fx)) as Array<{ name: string; product_variants: Array<{ stock_status: string }> }>;
    expect(rows.length).toBeGreaterThanOrEqual(5);
    expect(rows.some((p) => p.name.includes('Заварочный'))).toBe(false); // скрыт
    expect(rows.some((p) => p.name.includes('Набор для чайной'))).toBe(false); // архив
    expect(rows.some((p) => p.name.includes('для турки'))).toBe(false); // нет в наличии
  });

  it('витрина: магазин по slug и товар по id отдаются и как массив, и как объект', () => {
    const shopQ = `/rest/v1/shops?select=id%2Cslug%2Cname%2Cstatus%2Ctheme_config&slug=eq.${SHOP_SLUG}`;
    expect(json(handleFakeSupabase(req('GET', shopQ), fx))).toHaveLength(1);
    expect(json(handleFakeSupabase(req('GET', shopQ, { accept: 'application/vnd.pgrst.object+json' }), fx))).toMatchObject({ slug: SHOP_SLUG, status: 'active' });
    const productQ = `/rest/v1/products?select=id%2Cname%2Ccategories!inner(name)%2Cproduct_variants(id)&shop_id=eq.${SHOP_ID}&id=eq.${FIXTURE_PRODUCT_ID}&categories.is_active=eq.true`;
    expect(json(handleFakeSupabase(req('GET', productQ, { accept: 'application/vnd.pgrst.object+json' }), fx))).toMatchObject({ id: FIXTURE_PRODUCT_ID });
  });

  it.each(['dark', 'light'] as const)('тема магазина «%s» проходит схему приложения и контраст', (mode) => {
    const theme = createFixtures(mode).shop.theme_config;
    const parsed = themeSchema.parse(theme);
    expect(parsed.mode).toBe(mode);
    expect(themeContrastIssues(parsed)).toEqual([]);
    expect(contrastRatio(parsed.foreground, parsed.background)).toBeGreaterThan(7);
  });

  it('info и settings магазина проходят строгие схемы приложения', () => {
    expect(() => shopInformationSchema.parse(fx.shop.info)).not.toThrow();
    expect(() => shopSettingsSchema.parse(fx.shop.settings)).not.toThrow();
  });

  it('корзина: строки в формате хранилища корзины', () => {
    expect(fx.cartLines.length).toBeGreaterThanOrEqual(2);
    for (const l of fx.cartLines) {
      expect(l).toMatchObject({ quantity: expect.any(Number), unitPriceMinor: expect.any(Number), variantId: expect.any(String), productId: expect.any(String) });
    }
  });
});

describe('хаб: запросы и сценарии', () => {
  const head = (fixtures: ReturnType<typeof createFixtures>, path: string) => handleFakeSupabase(req('HEAD', path, { prefer: 'count=exact' }), fixtures);
  const call = (fixtures: ReturnType<typeof createFixtures>, name: string, action: string) =>
    handleFakeSupabase(req('POST', `/functions/v1/${name}`, {}, JSON.stringify({ action, shopId: SHOP_ID })), fixtures);

  it('счётчики хаба: «в работе», товары не в архиве, категории, варианты «нет в наличии» — головными запросами', () => {
    expect(head(fx, `/rest/v1/orders?select=id&shop_id=eq.${SHOP_ID}&status=in.(new%2Cconfirmed%2Cready)`)).toMatchObject({ kind: 'fulfill', response: { status: 200 } });
    for (const path of [
      `/rest/v1/products?select=id&shop_id=eq.${SHOP_ID}&archived_at=is.null`,
      `/rest/v1/categories?select=id&shop_id=eq.${SHOP_ID}`,
      `/rest/v1/product_variants?select=id%2Cproducts!inner(archived_at)&shop_id=eq.${SHOP_ID}&is_active=eq.true&stock_status=eq.out_of_stock&products.archived_at=is.null`,
    ]) {
      const v = head(fx, path);
      expect(v.kind).toBe('fulfill');
      expect((v as { response: { headers: Record<string, string> } }).response.headers['content-range']).toMatch(/^\*\/\d+$/);
    }
  });

  it('последние заказы: пять строк, самый свежий первым, только нужные столбцы', () => {
    const rows = json(
      handleFakeSupabase(
        req('GET', `/rest/v1/orders?select=id%2Corder_number%2Ccontact_name%2Ccustomer_snapshot%2Cfulfillment_method%2Cis_test%2Ctotal_minor%2Ccurrency%2Cstatus%2Ccreated_at&shop_id=eq.${SHOP_ID}&order=created_at.desc&limit=5`),
        fx,
      ),
    ) as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(5);
    expect(rows[0]!.order_number).toBe(1042);
    expect(Object.keys(rows[0]!).sort()).toEqual(['contact_name', 'created_at', 'currency', 'customer_snapshot', 'fulfillment_method', 'id', 'is_test', 'order_number', 'status', 'total_minor']);
  });

  it('connected: бот и уведомления подключены, рассылка уже была', () => {
    const f = createFixtures('dark', { hub: 'connected' });
    expect(json(call(f, 'bot-connection', 'get'))).toMatchObject({ settings: { connection: { status: 'connected', bot_username: 'demo_shop_bot' } } });
    expect(json(call(f, 'notification-settings', 'get'))).toMatchObject({ settings: { configured: true, enabled: true, status: 'ok' } });
    expect((json(call(f, 'bot-connection', 'broadcast-get')) as { overview: { history: unknown[] } }).overview.history).toHaveLength(1);
  });

  it('new-shop: ни товаров, ни категорий, ни заказов; контакты пусты; способы получения выключены', () => {
    const f = createFixtures('dark', { hub: 'new-shop' });
    expect(f.shop).toMatchObject({ logo_path: null, cover_path: null, description: '', info: {}, delivery_enabled: false, pickup_enabled: false });
    const count = (path: string) => (head(f, path) as { response: { headers: Record<string, string> } }).response.headers['content-range'];
    expect(count(`/rest/v1/orders?select=id&shop_id=eq.${SHOP_ID}&status=eq.new`)).toBe('*/0');
    expect(count(`/rest/v1/products?select=id&shop_id=eq.${SHOP_ID}&archived_at=is.null`)).toBe('*/0');
    expect(count(`/rest/v1/categories?select=id&shop_id=eq.${SHOP_ID}`)).toBe('*/0');
    // Бот и уведомления — как в обычном виде: не подключены.
    expect(json(call(f, 'bot-connection', 'get'))).toMatchObject({ settings: { connection: null } });
  });

  it('manager: роль «менеджер», а бот, уведомления и рассылка отвечают 403 forbidden', () => {
    const f = createFixtures('dark', { hub: 'manager' });
    const session = makeTestSession();
    const memberships = json(handleFakeSupabase(req('GET', `/rest/v1/shop_memberships?select=role%2Cshops(*)&user_id=eq.${session.user.id}`), f)) as Array<{ role: string }>;
    expect(memberships[0]!.role).toBe('manager');
    // Контакты не заполнены, чтобы на снимке была карточка «Начало работы» (с двумя шагами).
    expect(f.shop).toMatchObject({ logo_path: null, cover_path: null, info: {} });
    for (const [name, action] of [['bot-connection', 'get'], ['bot-connection', 'broadcast-get'], ['notification-settings', 'get']] as const) {
      const v = call(f, name, action);
      expect(v).toMatchObject({ kind: 'fulfill', response: { status: 403 } });
      expect(JSON.parse((v as { response: { body: string } }).response.body)).toEqual({ error: { code: 'forbidden' } });
    }
  });

  it('уведомления: connected — подключены с неотправленными и успешное сохранение; save-refused — отказ 400 bot_cannot_post', () => {
    const connected = createFixtures('dark', { notifications: 'connected' });
    expect(json(call(connected, 'notification-settings', 'get'))).toMatchObject({
      settings: { configured: true, status: 'ok', token_hint: '000000000:••••TEST', queue: { pending: 2 } },
    });
    expect(json(call(connected, 'notification-settings', 'save'))).toMatchObject({ settings: { configured: true } });
    const refused = createFixtures('dark', { notifications: 'save-refused' });
    expect(json(call(refused, 'notification-settings', 'get'))).toMatchObject({ settings: { configured: true } });
    const v = call(refused, 'notification-settings', 'save');
    expect(v).toMatchObject({ kind: 'fulfill', response: { status: 400 } });
    expect(JSON.parse((v as { response: { body: string } }).response.body)).toEqual({ error: { code: 'bot_cannot_post' } });
    // Без сценария сохранение не подменено, как и раньше.
    expect(call(fx, 'notification-settings', 'save')).toMatchObject({ kind: 'unmocked' });
    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    expect(byName('admin-notifications-error').mock).toEqual({ notifications: 'save-refused' });
    expect(byName('admin-notifications-error').expectedConsoleErrors?.test('Failed to load resource: the server responded with a status of 400 (Bad Request)')).toBe(true);
    expect(byName('admin-notifications-error-tab').mock).toEqual({ notifications: 'save-refused' });
    expect(byName('admin-notifications-error-tab').keepScroll).toBe(true);
    expect(byName('admin-notifications-error-tab').expectedConsoleErrors?.test('Failed to load resource: the server responded with a status of 400 (Bad Request)')).toBe(true);
    for (const n of ['admin-notifications-connected', 'admin-notifications-dirty', 'admin-notifications-tab']) {
      expect(byName(n).path).toBe(byName('admin-notifications').path);
      expect(byName(n).mock).toEqual({ notifications: 'connected' });
    }
  });

  it('бот: connected — подключён и «Сохранить» отвечает сохранённым; save-refused — отказ 400; conflict — не подключён и 409 с хостом', () => {
    const post = (f: ReturnType<typeof createFixtures>, action: string, extra: Record<string, unknown> = {}) =>
      handleFakeSupabase(req('POST', '/functions/v1/bot-connection', {}, JSON.stringify({ action, shopId: SHOP_ID, ...extra })), f);
    const welcome = { welcomeText: 'Привет', openButtonText: ' Каталог ', managerButtonText: 'Написать', managerUrl: '@shop_manager', openButtonEmojiId: '', managerButtonEmojiId: '' };

    const connected = createFixtures('dark', { bot: 'connected' });
    expect(json(post(connected, 'get'))).toMatchObject({
      settings: { connection: { status: 'connected', bot_username: 'demo_shop_bot', token_hint: '000000000:••••TEST' } },
      storefront_url: `https://shop.example.test/s/${SHOP_SLUG}/`,
    });
    // The server stores what it is sent: trimmed button texts, the link in its canonical form.
    expect(json(post(connected, 'save-welcome', { welcome }))).toMatchObject({
      settings: { welcome: { welcome_text: 'Привет', open_button_text: 'Каталог', manager_url: 'https://t.me/shop_manager', customized: true } },
    });
    // The other functions of the page keep their answers.
    expect(json(post(connected, 'broadcast-get'))).toMatchObject({ overview: { history: [] } });

    const refused = createFixtures('dark', { bot: 'save-refused' });
    expect(json(post(refused, 'get'))).toMatchObject({ settings: { connection: { status: 'connected' } } });
    const v = post(refused, 'save-welcome', { welcome });
    expect(v).toMatchObject({ kind: 'fulfill', response: { status: 400 } });
    expect(JSON.parse((v as { response: { body: string } }).response.body)).toEqual({ error: { code: 'too_many_custom_emoji' } });

    const conflict = createFixtures('dark', { bot: 'conflict' });
    expect(json(post(conflict, 'get'))).toMatchObject({ settings: { connection: null } });
    const c = post(conflict, 'connect', { botToken: '000000000:TEST', confirmReplaceWebhook: false });
    expect(c).toMatchObject({ kind: 'fulfill', response: { status: 409 } });
    expect(JSON.parse((c as { response: { body: string } }).response.body)).toEqual({ error: { code: 'webhook_conflict', details: { host: 'crm.example.test' } } });
    // Без сценария сохранение приветствия не подменено.
    expect(post(fx, 'save-welcome', { welcome })).toMatchObject({ kind: 'unmocked' });

    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    expect(byName('admin-bot').prepare).toBeUndefined();
    expect(byName('admin-bot').mock).toBeUndefined();
    for (const n of ['admin-bot-connected', 'admin-bot-dirty', 'admin-bot-invalid', 'admin-bot-tab']) {
      expect(byName(n).path).toBe(byName('admin-bot').path);
      expect(byName(n).mock).toEqual({ bot: 'connected' });
    }
    expect(byName('admin-bot-error').mock).toEqual({ bot: 'save-refused' });
    expect(byName('admin-bot-error').expectedConsoleErrors?.test('Failed to load resource: the server responded with a status of 400 (Bad Request)')).toBe(true);
    expect(byName('admin-bot-conflict').mock).toEqual({ bot: 'conflict' });
    expect(byName('admin-bot-conflict').expectedConsoleErrors?.test('Failed to load resource: the server responded with a status of 409 (Conflict)')).toBe(true);
    expect(byName('admin-bot-tab').keepScroll).toBe(true);
  });

  it('рассылка: ready — бот, 128 получателей и история из двух; sending — идёт рассылка; start-refused — запуск отвечает 502', () => {
    const post = (f: ReturnType<typeof createFixtures>, action: string) =>
      handleFakeSupabase(req('POST', '/functions/v1/bot-connection', {}, JSON.stringify({ action, shopId: SHOP_ID })), f);
    type Overview = { overview: { bot: { bot_username: string } | null; audience: { active: number; unsubscribed: number; blocked: number }; active: { counts: { sent: number } } | null; history: Array<{ status: string }> }; limits: unknown; storefront_url: string | null };

    const ready = json(post(createFixtures('dark', { broadcast: 'ready' }), 'broadcast-get')) as Overview;
    expect(ready.overview.bot).toMatchObject({ bot_username: 'demo_shop_bot' });
    expect(ready.overview.audience).toEqual({ active: 128, unsubscribed: 4, blocked: 3 });
    expect(ready.overview.active).toBeNull();
    expect(ready.overview.history.map((b) => b.status)).toEqual(['completed', 'cancelled']);
    expect(ready.limits).toEqual({ text: 4096, caption: 1024, button: 64 });
    expect(ready.storefront_url).toBe(`https://shop.example.test/s/${SHOP_SLUG}/`);
    // «Отправить» starts a broadcast that is then running.
    expect(json(post(createFixtures('dark', { broadcast: 'ready' }), 'broadcast-start'))).toMatchObject({ replayed: false, overview: { active: { status: 'sending' } } });

    const sending = json(post(createFixtures('dark', { broadcast: 'sending' }), 'broadcast-get')) as Overview;
    expect(sending.overview.active).toMatchObject({ counts: { sent: 57, pending: 68 } });
    expect(sending.overview.history.map((b) => b.status)).toEqual(['sending', 'completed', 'cancelled']);
    expect(json(post(createFixtures('dark', { broadcast: 'sending' }), 'broadcast-run'))).toMatchObject({ worker: { state: 'busy' } });

    const refused = createFixtures('dark', { broadcast: 'start-refused' });
    expect(json(post(refused, 'broadcast-get'))).toMatchObject({ overview: { bot: { bot_username: 'demo_shop_bot' } } });
    const v = post(refused, 'broadcast-start');
    expect(v).toMatchObject({ kind: 'fulfill', response: { status: 502 } });
    expect(JSON.parse((v as { response: { body: string } }).response.body)).toEqual({ error: { code: 'telegram_unavailable' } });
    // Without a scenario the page has no bot, as before; the bot page is not touched by the scenario.
    expect(json(post(fx, 'broadcast-get'))).toMatchObject({ overview: { bot: null, history: [] } });
    expect(json(post(createFixtures('dark', { broadcast: 'ready' }), 'get'))).toMatchObject({ settings: { connection: null } });

    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    expect(byName('admin-broadcast').mock).toBeUndefined();
    expect(byName('admin-broadcast').fixedTime).toBeUndefined();
    for (const n of ['admin-broadcast-ready', 'admin-broadcast-dirty', 'admin-broadcast-confirm', 'admin-broadcast-invalid', 'admin-broadcast-leave', 'admin-broadcast-tab']) {
      expect(byName(n).path).toBe(byName('admin-broadcast').path);
      expect(byName(n).mock).toEqual({ broadcast: 'ready' });
      expect(byName(n).fixedTime).toBe(BROADCAST_NOW);
    }
    expect(byName('admin-broadcast-error').mock).toEqual({ broadcast: 'start-refused' });
    expect(byName('admin-broadcast-error').expectedConsoleErrors?.test('Failed to load resource: the server responded with a status of 502 (Bad Gateway)')).toBe(true);
    expect(byName('admin-broadcast-sending').mock).toEqual({ broadcast: 'sending' });
    expect(byName('admin-broadcast-tab').keepScroll).toBe(true);
    expect(byName('admin-broadcast-invalid').keepScroll).toBe(true);
  });

  it('без сценария всё как раньше: владелец, бот не подключён', () => {
    expect(json(call(fx, 'bot-connection', 'get'))).toMatchObject({ settings: { connection: null } });
  });

  it('сценарии хаба: экраны, лист «Ещё» и их данные', () => {
    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    expect(byName('admin-dashboard').mock).toEqual({ hub: 'connected' });
    expect(byName('admin-hub-new-shop').mock).toEqual({ hub: 'new-shop' });
    expect(byName('admin-hub-manager').mock).toEqual({ hub: 'manager' });
    expect(byName('admin-hub-manager').expectedConsoleErrors?.test('Failed to load resource: the server responded with a status of 403 (Forbidden)')).toBe(true);
    expect(byName('admin-more-sheet').mock).toEqual({ hub: 'connected' });
    for (const n of ['admin-dashboard', 'admin-hub-new-shop', 'admin-hub-manager']) {
      expect(byName(n).path).toBe(`/admin/shops/${SHOP_SLUG}`);
      expect(byName(n).alsoViewport).toBe(true);
      expect(byName(n).prepare).toBeTypeOf('function');
    }
  });
});

describe('«Сохранить» на «Оформлении»: PATCH магазина', () => {
  const PATCH_PATH = `/rest/v1/shops?id=eq.${SHOP_ID}&select=*`;
  const patch = (fixtures: ReturnType<typeof createFixtures>, body: object) =>
    handleFakeSupabase(
      req('PATCH', PATCH_PATH, { prefer: 'return=representation', accept: 'application/vnd.pgrst.object+json' }, JSON.stringify(body)),
      fixtures,
    );

  it('apply (по умолчанию): строка меняется в памяти, ответ — строка с применённым патчем, чтение видит правку', () => {
    const f = createFixtures('dark');
    const answer = json(patch(f, { name: 'Новое имя', description: 'Новое описание' })) as { name: string; description: string; slug: string };
    expect(answer).toMatchObject({ name: 'Новое имя', description: 'Новое описание', slug: SHOP_SLUG });
    const read = json(handleFakeSupabase(req('GET', `/rest/v1/shops?select=*&slug=eq.${SHOP_SLUG}`, { accept: 'application/vnd.pgrst.object+json' }), f));
    expect(read).toMatchObject({ name: 'Новое имя' });
    // Запись только в памяти: новые фикстуры снова «чистые».
    expect(createFixtures('dark').shop.name).toBe('Демо-магазин');
  });

  it('без Prefer: return=representation — 204 без тела', () => {
    const v = handleFakeSupabase(req('PATCH', `/rest/v1/shops?id=eq.${SHOP_ID}`, {}, '{"name":"X"}'), createFixtures('dark'));
    expect(v).toMatchObject({ kind: 'fulfill', response: { status: 204, body: '' } });
  });

  it('другой магазин (фильтр не подходит) — 406, как у PostgREST', () => {
    const v = handleFakeSupabase(
      req('PATCH', '/rest/v1/shops?id=eq.no-such&select=*', { prefer: 'return=representation', accept: 'application/vnd.pgrst.object+json' }, '{"name":"X"}'),
      createFixtures('dark'),
    );
    expect(v).toMatchObject({ kind: 'fulfill', response: { status: 406 } });
  });

  it('fail: 500 с понятным сообщением, строка не меняется', () => {
    const f = createFixtures('dark', { shopPatch: 'fail' });
    const v = patch(f, { name: 'Не сохранится' });
    expect(v).toMatchObject({ kind: 'fulfill', response: { status: 500 } });
    if (v.kind === 'fulfill') expect(JSON.parse(v.response.body)).toMatchObject({ message: 'Сервер не отвечает', code: 'UI_SHOTS_FORCED_ERROR' });
    expect(f.shop.name).toBe('Демо-магазин');
  });

  it('hold: ответ помечен как задерживаемый', () => {
    const v = patch(createFixtures('dark', { shopPatch: 'hold' }), { name: 'Ждёт' });
    expect(v).toMatchObject({ kind: 'fulfill', response: { status: 200, hold: true } });
  });

  it('чтение никогда не задерживается и не ломается режимом записи', () => {
    for (const mode of ['fail', 'hold'] as const) {
      const v = handleFakeSupabase(req('GET', `/rest/v1/shops?select=*&slug=eq.${SHOP_SLUG}`), createFixtures('dark', { shopPatch: mode }));
      expect(v).toMatchObject({ kind: 'fulfill', response: { status: 200 } });
      if (v.kind === 'fulfill') expect(v.response.hold).toBeUndefined();
    }
  });
});

describe('реестр экранов', () => {
  it('сценарии «Сохранить»: состояния панели, подмена записи и ожидаемые ошибки', () => {
    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    for (const name of ['admin-settings-dirty', 'admin-settings-saving', 'admin-settings-saved', 'admin-settings-error', 'admin-settings-tab']) {
      expect(byName(name).path).toBe(byName('admin-settings').path);
      expect(byName(name).alsoViewport).toBe(true);
      expect(byName(name).prepare).toBeTypeOf('function');
    }
    expect(byName('admin-settings-saving').mock).toEqual({ shopPatch: 'hold' });
    expect(byName('admin-settings-error').mock).toEqual({ shopPatch: 'fail' });
    expect(byName('admin-settings-error').expectedConsoleErrors?.test('Failed to load resource: the server responded with a status of 500 ()')).toBe(true);
    expect(byName('admin-settings-saved').stretchTimeoutsMs).toEqual([3000]);
    expect(byName('admin-settings-tab').keepScroll).toBe(true);
    expect(byName('admin-settings').prepare).toBeUndefined();
  });

  it('«Оформление»: экраны тем (светлая, «Своя», прямой, точная настройка, низкий контраст) на пути страницы', () => {
    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    const base = byName('admin-settings');
    const scenarios = { 'admin-settings-light': 'light', 'admin-settings-custom': 'custom', 'admin-settings-sharp': 'sharp', 'admin-settings-lowcontrast': 'lowcontrast' } as const;
    for (const [name, design] of Object.entries(scenarios)) {
      expect(byName(name).path).toBe(base.path);
      expect(byName(name).mock).toEqual({ design });
      expect(byName(name).alsoViewport).toBe(true);
      expect(byName(name).prepare).toBeTypeOf('function');
    }
    expect(byName('admin-settings-fine').path).toBe(base.path);
    expect(byName('admin-settings-fine').mock).toBeUndefined();
    expect(byName('admin-settings-fine').prepare).toBeTypeOf('function');
    expect(base.mock).toBeUndefined();
  });

  it('«Оформление»: темы магазина под сценарии верны по схеме и дают то, что обещает экран', () => {
    const gold = createFixtures('dark').shop;
    // Без сценария — старое золото: готовая «Тёмное золото», скругление 14, настроек оформления нет.
    const goldTheme = themeSchema.parse(gold.theme_config);
    expect(resolveBasePreset(goldTheme).label).toBe('Тёмное золото');
    expect(isCustomTheme(goldTheme, resolveBasePreset(goldTheme))).toBe(false);
    expect(goldTheme.radius).toBe(14);
    expect(parseAppearance(gold.settings).themeBase).toBeNull();

    const light = themeSchema.parse(createFixtures('dark', { design: 'light' }).shop.theme_config);
    expect(light.mode).toBe('light');
    expect(resolveBasePreset(light).label).toBe('Белый графит');
    expect(isCustomTheme(light, resolveBasePreset(light))).toBe(false);

    const customShop = createFixtures('dark', { design: 'custom' }).shop;
    const custom = themeSchema.parse(customShop.theme_config);
    const customBase = resolveBasePreset(custom, parseAppearance(customShop.settings).themeBase);
    expect(customBase.label).toBe('Лёд');
    expect(isCustomTheme(custom, customBase)).toBe(true);
    // Остальные ключи settings остались.
    expect(customShop.settings).toMatchObject({ showFeatured: true, showInfo: true, showCategories: true });

    const sharp = themeSchema.parse(createFixtures('dark', { design: 'sharp' }).shop.theme_config);
    expect(sharp.radius).toBe(0);
    expect(resolveBasePreset(sharp).label).toBe('Тёмное золото');

    const low = themeSchema.parse(createFixtures('dark', { design: 'lowcontrast' }).shop.theme_config);
    expect(themeContrastIssues(low)).toHaveLength(1);
  });

  it('витрина при радиусе 0 и 28: экраны на путях обычных, радиус задан сценарием, цвета — выбранной темы снимка', () => {
    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    for (const page of ['home', 'product', 'cart']) {
      const base = byName(`storefront-${page}`);
      const sharp = byName(`storefront-${page}-sharp`);
      expect(sharp.path).toBe(base.path);
      expect(sharp.mock).toEqual({ design: 'sharp' });
      expect(sharp.themed).toBe(true);
      expect(sharp.alsoViewport).toBe(true);
      expect(sharp.cart).toBe(base.cart);
      expect(sharp.prepare).toBeTypeOf('function');
    }
    const wide = byName('storefront-home-wide');
    expect(wide.path).toBe(byName('storefront-home').path);
    expect(wide.mock).toEqual({ design: 'wide' });
    expect(wide.prepare).toBeTypeOf('function');
    // Обычные экраны витрины темы не меняют; на главной только проверка радиусов по умолчанию (на снимок она не влияет).
    expect(byName('storefront-home').mock).toBeUndefined();
    expect(byName('storefront-product').mock).toBeUndefined();

    for (const mode of ['dark', 'light'] as const) {
      const base = themeSchema.parse(createFixtures(mode).shop.theme_config);
      for (const [design, radius] of [['sharp', 0], ['wide', 28]] as const) {
        const theme = themeSchema.parse(createFixtures(mode, { design }).shop.theme_config);
        expect(theme.radius).toBe(radius);
        expect({ ...theme, radius: base.radius }).toEqual(base);
      }
    }
  });

  it('шапка и шрифт названия (0034): экраны, сценарий данных `storefront`, обложки-заглушки, проверка woff2', () => {
    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    const home = byName('storefront-home');
    const headerNames = [
      'storefront-home-header-centered', 'storefront-home-header-centered-nocover', 'storefront-home-header-banner', 'storefront-home-header-banner-nocover',
      'storefront-home-header-banner-lightcover', 'storefront-home-header-banner-darkcover', 'storefront-home-font-manrope', 'storefront-home-font-playfair',
      'storefront-home-font-unbounded', 'storefront-home-font-oswald', 'storefront-home-header-banner-long', 'storefront-home-header-centered-sharp',
      'storefront-home-header-banner-sharp',
    ];
    for (const name of headerNames) {
      const s = byName(name);
      expect(s.path, name).toBe(home.path);
      expect(s.vpOnly, name).toBe(true);
      expect(s.themed, name).toBe(true);
      expect(s.prepare, name).toBeTypeOf('function');
      expect(s.mock?.storefront, name).toBeDefined();
    }
    // Шрифт по умолчанию — ни одного woff2; у экранов со шрифтом — только свои файлы.
    expect(home.expectWoff2).toEqual([]);
    expect(byName('storefront-home-font-manrope').expectWoff2).toEqual(['manrope-']);
    expect(byName('storefront-home-font-playfair').expectWoff2).toEqual(['playfair-display-']);
    expect(byName('storefront-home-header-banner-long').expectWoff2).toEqual(['unbounded-']);
    expect(byName('storefront-home-header-centered-sharp').mock).toEqual({ design: 'sharp', storefront: { header: 'centered' } });

    // Сценарий данных: шапка и шрифт — в settings.appearance, остальные ключи на месте, тема не тронута.
    const plain = createFixtures('dark').shop;
    const shop = createFixtures('dark', { storefront: { header: 'banner', titleFont: 'oswald' } }).shop;
    expect(parseAppearance(shop.settings)).toMatchObject({ header: 'banner', titleFont: 'oswald', categories: 'tiles', catalog: 'grid' });
    expect(shop.settings).toMatchObject({ showFeatured: true, showInfo: true, showCategories: true });
    expect(shop.theme_config).toEqual(plain.theme_config);
    expect(shop.cover_path).toBe(plain.cover_path);
    expect(parseAppearance(plain.settings).header).toBe('classic');
    // Вместе с `design: 'custom'` основа «Своей» не теряется.
    const both = createFixtures('dark', { design: 'custom', storefront: { header: 'centered' } }).shop;
    expect(parseAppearance(both.settings)).toMatchObject({ header: 'centered', themeBase: 'dark-ice' });
    // Обложка и длинное название.
    expect(createFixtures('dark', { storefront: { cover: 'none' } }).shop.cover_path).toBeNull();
    expect(createFixtures('dark', { storefront: { cover: 'light' } }).shop.cover_path).toBe('demo/cover-light.jpg');
    expect(createFixtures('dark', { storefront: { cover: 'dark' } }).shop.cover_path).toBe('demo/cover-dark.jpg');
    const long = createFixtures('dark', { storefront: { longName: true } }).shop;
    expect(String(long.name)).toMatch(/Электроэнцефалографистка/);
    expect(String(long.name).length).toBeGreaterThanOrEqual(50);
    expect(String(long.description).length).toBeGreaterThan(150);
    expect(plain.name).toBe('Демо-магазин');

    // Заглушки обложек — почти белая и почти чёрная, остальные пути — как раньше.
    expect(placeholderSvg('demo/cover-light.jpg')).toContain('#ffffff');
    expect(placeholderSvg('demo/cover-dark.jpg')).toContain('#050506');
    expect(placeholderSvg('demo/cover.jpg')).toBe(placeholderSvg('demo/cover.jpg'));
    expect(placeholderSvg('demo/cover.jpg')).not.toContain('#ffffff');
  });

  it('fontFileName / woff2Problem: какие файлы шрифтов запросила страница', () => {
    expect(fontFileName('http://127.0.0.1:5193/src/assets/fonts/manrope-cyrillic-600-normal.woff2?import')).toBe('manrope-cyrillic-600-normal.woff2');
    expect(fontFileName('http://127.0.0.1:5193/src/assets/fonts/Benzin-Semibold.otf')).toBe('Benzin-Semibold.otf');
    expect(fontFileName('http://127.0.0.1:5193/src/main.tsx')).toBeNull();
    expect(fontFileName('data:font/woff2;base64,AAAA')).toBeNull();
    expect(fontFileName('not a url')).toBeNull();
    // Шрифт по умолчанию: ни одного woff2 (Benzin — otf, не считается).
    expect(woff2Problem([], [])).toBeNull();
    expect(woff2Problem(['Benzin-Semibold.otf'], [])).toBeNull();
    expect(woff2Problem(['oswald-latin-600-normal.woff2'], [])).toMatch(/быть не должно: oswald-latin/);
    // Выбранный шрифт: только свои и хотя бы один.
    expect(woff2Problem(['manrope-cyrillic-600-normal.woff2'], ['manrope-'])).toBeNull();
    expect(woff2Problem(['manrope-cyrillic-600-normal.woff2', 'manrope-latin-600-normal.woff2'], ['manrope-'])).toBeNull();
    expect(woff2Problem(['manrope-cyrillic-600-normal.woff2', 'oswald-cyrillic-600-normal.woff2'], ['manrope-'])).toMatch(/чужих шрифтов: oswald-cyrillic/);
    expect(woff2Problem([], ['manrope-'])).toMatch(/не запрошен ни один woff2/);
  });

  it('виды категорий (0035): экраны, сценарий данных `categories`/`manyCategories`, фото категорий в запросах', () => {
    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    const home = byName('storefront-home');
    const names = [
      'storefront-home-categories-chips', 'storefront-home-categories-chips-selected', 'storefront-home-categories-chips-many',
      'storefront-home-categories-chips-sharp', 'storefront-home-categories-chips-focus', 'storefront-home-categories-icons',
      'storefront-home-categories-icons-selected', 'storefront-home-categories-icons-many', 'storefront-home-categories-icons-sharp',
      'storefront-home-categories-icons-focus',
    ];
    for (const name of names) {
      const s = byName(name);
      expect(s.path.split('?')[0], name).toBe(home.path);
      expect(s.vpOnly, name).toBe(true);
      expect(s.themed, name).toBe(true);
      expect(s.prepare, name).toBeTypeOf('function');
      expect(s.expectWoff2, name).toEqual([]);
      expect(s.mock?.storefront?.categories, name).toBe(name.includes('-chips') ? 'chips' : 'icons');
      // Только у чипов страница не должна запрашивать фото категорий.
      expect(Boolean(s.expectNoCategoryImages), name).toBe(name.includes('-chips'));
    }
    expect(byName('storefront-home-categories-chips-selected').path).toBe(`${home.path}?category=tea`);
    expect(byName('storefront-home-categories-icons-selected').path).toBe(`${home.path}?category=coffee`);
    expect(byName('storefront-home-categories-chips-many').path).toBe(`${home.path}?category=${LAST_MANY_CATEGORY_SLUG}`);
    expect(byName('storefront-home-categories-icons-sharp').mock?.design).toBe('sharp');
    for (const name of ['admin-categories-chips', 'admin-categories-icons']) {
      expect(byName(name).path).toBe(byName('admin-categories').path);
      expect(byName(name).prepare).toBeTypeOf('function');
    }
    expect(byName('admin-categories').mock).toBeUndefined();
    expect(byName('admin-categories').prepare).toBeTypeOf('function');

    // Данные: вид пишется в settings.appearance, остальное не тронуто; без сценария — прежние 4 категории и вид по умолчанию.
    const plain = createFixtures('dark');
    const rowsOf = (f: ReturnType<typeof createFixtures>) => f.dataset.tables.categories!.rows;
    expect(rowsOf(plain)).toHaveLength(4);
    expect(parseAppearance(plain.shop.settings).categories).toBe('tiles');
    const chips = createFixtures('dark', { storefront: { categories: 'chips' } });
    expect(parseAppearance(chips.shop.settings)).toMatchObject({ categories: 'chips', header: 'classic', catalog: 'grid' });
    expect(chips.shop.settings).toMatchObject({ showFeatured: true, showInfo: true, showCategories: true });
    expect(rowsOf(chips)).toHaveLength(4);
    expect(chips.shop.theme_config).toEqual(plain.shop.theme_config);
    // Вместе со сценарием шапки вид категорий не теряется.
    expect(parseAppearance(createFixtures('dark', { storefront: { header: 'banner', categories: 'icons' } }).shop.settings)).toMatchObject({ header: 'banner', categories: 'icons' });

    // «Много категорий»: 14 видимых, штатные первые, одна без фото, одно слово ≥ 20 букв, длинные названия, последняя — по LAST_MANY.
    const many = rowsOf(createFixtures('dark', { storefront: { categories: 'icons', manyCategories: true } }));
    const visible = many.filter((c) => c.is_active && !c.archived_at);
    expect(many).toHaveLength(15);
    expect(visible).toHaveLength(14);
    expect(visible.slice(0, 3).map((c) => c.slug)).toEqual(['tea', 'coffee', 'tableware']);
    expect(visible.at(-1)?.slug).toBe(LAST_MANY_CATEGORY_SLUG);
    expect(visible.filter((c) => !c.image_path)).toHaveLength(1);
    expect(visible.some((c) => String(c.name).split(/\s+/).some((w) => w.length >= 20))).toBe(true);
    expect(visible.some((c) => String(c.name).length >= 30)).toBe(true);
    expect(new Set(visible.map((c) => c.slug)).size).toBe(14);
    expect(new Set(visible.map((c) => c.id)).size).toBe(14);
    // У всех фото имя файла начинается с `category-`: по нему харнесс отличает запросы фото категорий.
    for (const c of visible.filter((x) => x.image_path)) expect(String(c.image_path)).toMatch(/\/category-[^/]+$/);

    expect(categoryImageName(`${FAKE_SUPABASE_URL}/storage/v1/object/public/shop-media/demo/category-tea.jpg`)).toBe('category-tea.jpg');
    expect(categoryImageName(`${FAKE_SUPABASE_URL}/storage/v1/object/public/shop-media/demo/category-extra-7.jpg?x=1`)).toBe('category-extra-7.jpg');
    expect(categoryImageName(`${FAKE_SUPABASE_URL}/storage/v1/object/public/shop-media/demo/product-1-1.jpg`)).toBeNull();
    expect(categoryImageName(`${VITE}/src/assets/category-tiles.png`)).toBeNull();
    expect(categoryImageName('not a url')).toBeNull();
  });

  it('виды каталога (0036): экраны, сценарий `catalog`/`products`, устаревший список для «Нет в наличии»', () => {
    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    const home = byName('storefront-home');
    const names = [
      'storefront-home-catalog-list', 'storefront-home-catalog-large', 'storefront-home-catalog-list-many', 'storefront-home-catalog-large-many',
      'storefront-home-catalog-list-sharp', 'storefront-home-catalog-large-sharp', 'storefront-home-catalog-list-focus', 'storefront-home-catalog-large-focus',
    ];
    for (const name of names) {
      const s = byName(name);
      expect(s.path, name).toBe(home.path);
      expect(s.vpOnly, name).toBe(true);
      expect(s.themed, name).toBe(true);
      expect(s.keepScroll, name).toBe(true);
      expect(s.prepare, name).toBeTypeOf('function');
      expect(s.expectWoff2, name).toEqual([]);
      expect(s.mock?.storefront?.catalog, name).toBe(name.includes('-list') ? 'list' : 'large');
      expect(s.mock?.storefront?.products, name).toBe(name.includes('-many') ? 'many' : 'varied');
    }
    expect(byName('storefront-home-catalog-list-sharp').mock?.design).toBe('sharp');
    expect(byName('storefront-home-catalog-large-sharp').mock?.design).toBe('sharp');
    // Экраны категорий-иконок остаются на местах (0036 только перегенерирует их снимки).
    for (const name of ['storefront-home-categories-icons', 'storefront-home-categories-icons-selected', 'storefront-home-categories-icons-many']) expect(byName(name)).toBeDefined();

    // Данные: вид пишется в settings.appearance, остальное не тронуто; без `products` список прежний (11 товаров).
    const productsOf = (f: ReturnType<typeof createFixtures>) => f.dataset.tables.products!.rows;
    const plain = createFixtures('dark');
    expect(productsOf(plain)).toHaveLength(11);
    expect(parseAppearance(plain.shop.settings).catalog).toBe('grid');
    const list = createFixtures('dark', { storefront: { catalog: 'list' } });
    expect(parseAppearance(list.shop.settings)).toMatchObject({ catalog: 'list', header: 'classic', categories: 'tiles' });
    expect(productsOf(list)).toHaveLength(11);
    expect(parseAppearance(createFixtures('dark', { storefront: { header: 'banner', categories: 'chips', catalog: 'large' } }).shop.settings)).toMatchObject({ header: 'banner', categories: 'chips', catalog: 'large' });

    // Список витрины: запрос тот же, что у приложения (в наличии, опубликовано, не архив).
    const listing = (f: ReturnType<typeof createFixtures>, offset: number) => {
      const q = `/rest/v1/products?select=id%2Cname%2Cbase_price_minor%2Cdiscount_price_minor%2Ccategories!inner(name%2Cslug)%2Cproduct_variants(id%2Cstock_status%2Cis_active)%2Cproduct_images(id)%2Cin_stock:product_variants!inner(id)&shop_id=eq.${SHOP_ID}&is_published=eq.true&archived_at=is.null&categories.is_active=eq.true&categories.archived_at=is.null&in_stock.stock_status=neq.out_of_stock&in_stock.is_active=eq.true&order=sort_order.asc&order=created_at.asc&order=id.asc&limit=20&offset=${offset}`;
      return json(handleFakeSupabase(req('GET', q), f)) as Array<{ id: string; name: string; discount_price_minor: number | null; product_variants: Array<{ stock_status: string }>; product_images: unknown[] }>;
    };
    const basePage = listing(plain, 0);
    const varied = createFixtures('dark', { storefront: { catalog: 'list', products: 'varied' } });
    const variedPage = listing(varied, 0);
    expect(variedPage).toHaveLength(basePage.length + 4);
    // Четыре новых — впереди; прежние на своих местах и в прежнем порядке.
    expect(variedPage.slice(4).map((p) => p.id)).toEqual(basePage.map((p) => p.id));
    const [long, noPhoto, soldOut, bigPrices] = variedPage;
    expect(long!.name.length).toBeGreaterThanOrEqual(80);
    expect(long!.name.split(/\s+/).some((w) => w.length >= 24)).toBe(true);
    expect(long!.discount_price_minor).not.toBeNull();
    expect(noPhoto!.product_images).toHaveLength(0);
    // «Нет в наличии»: фильтр витрины пропускает товар, а все его варианты в ответе закончились (устаревший список).
    expect(soldOut!.product_variants.length).toBeGreaterThan(0);
    expect(soldOut!.product_variants.every((v) => v.stock_status === 'out_of_stock')).toBe(true);
    expect(bigPrices!.discount_price_minor).toBeGreaterThan(0);
    // У остальных (и у прежних) есть вариант в наличии.
    expect(variedPage.filter((p) => p.product_variants.every((v) => v.stock_status === 'out_of_stock'))).toHaveLength(1);
    // Без сценария ни один товар списка не «устарел».
    expect(basePage.every((p) => p.product_variants.some((v) => v.stock_status !== 'out_of_stock'))).toBe(true);

    const many = createFixtures('dark', { storefront: { catalog: 'large', products: 'many' } });
    expect(listing(many, 0)).toHaveLength(20);
    expect(listing(many, 20)).toHaveLength(basePage.length + 4 + 16 - 20);
    expect(new Set([...listing(many, 0), ...listing(many, 20)].map((p) => p.id)).size).toBe(basePage.length + 4 + 16);
  });
  it('три страницы настроек: свои пути, чистые экраны без правки и сценарии с правкой и Tab', () => {
    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    for (const [name, page] of [['admin-store', 'store'], ['admin-fulfillment', 'fulfillment']] as const) {
      expect(byName(name).path.endsWith(`/${page}`)).toBe(true);
      expect(byName(name).prepare).toBeUndefined();
      expect(byName(name).ready).toBe('[data-testid="save-bar"]');
      expect(byName(`${name}-dirty`).path).toBe(byName(name).path);
      expect(byName(`${name}-dirty`).alsoViewport).toBe(true);
      expect(byName(`${name}-dirty`).prepare).toBeTypeOf('function');
    }
    expect(byName('admin-store-tab').path).toBe(byName('admin-store').path);
    expect(byName('admin-store-tab').keepScroll).toBe(true);
    expect(byName('admin-store-tab').alsoViewport).toBe(true);
    expect(byName('admin-store-tab').prepare).toBeTypeOf('function');
  });

  it('оболочка: лист «Ещё» — только телефон и планшет, свёрнутая боковая панель — только компьютер', () => {
    const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
    expect(byName('admin-more-sheet').maxWidth).toBe(768);
    expect(byName('admin-more-sheet').minWidth).toBeUndefined();
    expect(byName('admin-more-sheet').alsoViewport).toBe(true);
    expect(byName('admin-more-sheet').prepare).toBeTypeOf('function');
    expect(byName('admin-sidebar-collapsed').minWidth).toBe(1024);
    expect(byName('admin-sidebar-collapsed').maxWidth).toBeUndefined();
    expect(byName('admin-sidebar-collapsed').prepare).toBeTypeOf('function');
    // Остальные экраны снимаются на всех ширинах.
    // Исключение — «короткие» окна входа и установки пароля (0056): окно 360×480 с клавиатурой имеет смысл только на ширине 360.
    const short = ['admin-login-short', 'admin-set-password-short'];
    for (const name of short) {
      expect(byName(name).minWidth).toBe(360);
      expect(byName(name).maxWidth).toBe(360);
      expect(byName(name).vpOnly).toBe(true);
    }
    for (const s of SCREENS.filter((x) => !['admin-more-sheet', 'admin-sidebar-collapsed', ...short].includes(x.name))) {
      expect(s.minWidth).toBeUndefined();
      expect(s.maxWidth).toBeUndefined();
    }
  });

  it('содержит минимальный набор из задачи, без повторов', () => {
    const required = [
      'admin-login', 'admin-shops', 'admin-dashboard', 'admin-products', 'admin-product-edit', 'admin-product-new', 'admin-categories',
      'admin-orders', 'admin-settings', 'admin-notifications', 'admin-bot', 'admin-broadcast', 'storefront-home', 'storefront-product', 'storefront-cart',
    ];
    for (const name of required) expect(SCREEN_NAMES).toContain(name);
    expect(new Set(SCREEN_NAMES).size).toBe(SCREEN_NAMES.length);
  });

  it('тема — только у витрины; вход снимается без сессии, остальная админка — с ней', () => {
    // Без сессии: вход и его состояния, а у установки пароля — ссылка с ошибкой (0056).
    const signedOut = ['admin-login', 'admin-login-invalid', 'admin-login-error', 'admin-login-shown', 'admin-login-short', 'admin-set-password-invalid'];
    for (const s of SCREENS) {
      expect(s.themed).toBe(s.area === 'storefront');
      expect(s.path.startsWith('/')).toBe(true);
      expect(s.auth).toBe(s.area === 'admin' && !signedOut.includes(s.name));
    }
  });

  it('findScreens: неизвестное имя — ошибка со списком допустимых', () => {
    expect(findScreens(['admin-dashboard']).map((s) => s.name)).toEqual(['admin-dashboard']);
    expect(() => findScreens(['admin-dashbord'])).toThrowError(CliError);
    expect(() => findScreens(['admin-dashbord'])).toThrowError(/Неизвестные экраны: admin-dashbord\. Доступно: admin-login/);
  });
});

describe('сводка', () => {
  const entry = (patch: Partial<SummaryEntry> = {}): SummaryEntry => {
    const base: Omit<SummaryEntry, 'ok'> = {
      file: 'a-360.png', screen: 'a', width: 360, height: 740, theme: null, viewportOnly: false, url: 'http://x/', format: 'png', bytes: 1000,
      scrollWidth: 360, innerWidth: 360, horizontalScroll: false, consoleErrors: 0, consoleErrorSamples: [], pageErrors: 0, pageErrorSamples: [],
      unmockedRequests: 0, unmockedSamples: [], externalRequests: 0, externalSamples: [], smallTargets: 3, smallTargetSamples: [], notes: [], ...patch,
    };
    return { ...base, ok: isOk(base) };
  };

  it('замечания: прокрутка, console.error, неподменённые и внешние запросы, заметки; мелкие цели — не замечание', () => {
    expect(entry().ok).toBe(true);
    expect(entry({ smallTargets: 50 }).ok).toBe(true);
    expect(entry({ horizontalScroll: true, scrollWidth: 400 }).ok).toBe(false);
    expect(entry({ consoleErrors: 1 }).ok).toBe(false);
    expect(entry({ unmockedRequests: 1 }).ok).toBe(false);
    expect(entry({ externalRequests: 1 }).ok).toBe(false);
    expect(entry({ notes: ['не появился элемент'] }).ok).toBe(false);
  });

  it('слияние заменяет запись с тем же ключом и сохраняет остальные', () => {
    const old = [entry({ screen: 'a', width: 360 }), entry({ screen: 'a', width: 390, file: 'a-390.png' })];
    const fresh = [entry({ screen: 'a', width: 360, bytes: 5 }), entry({ screen: 'a', width: 360, viewportOnly: true, file: 'a-360-vp.png' })];
    const merged = mergeEntries(old, fresh);
    expect(merged).toHaveLength(3);
    expect(merged.find((e) => entryKey(e) === entryKey(fresh[0]!))!.bytes).toBe(5);
    const totals = summarize([...merged, entry({ consoleErrors: 2, screen: 'b' })]);
    expect(totals).toMatchObject({ snapshots: 4, withFindings: 1, consoleErrors: 2, unmockedRequests: 0 });
  });
});

describe('экран «Оформление» с вариантами витрины (0037)', () => {
  const byName = (n: string) => SCREENS.find((s) => s.name === n)!;

  it('settingsAppearance пишет четыре ключа в settings.appearance; остальные ключи, тема и основа на месте', () => {
    const plain = createFixtures('dark').shop;
    const shop = createFixtures('dark', { settingsAppearance: { header: 'banner', categories: 'icons', catalog: 'list', titleFont: 'oswald' } }).shop;
    expect(parseAppearance(shop.settings)).toMatchObject({ header: 'banner', categories: 'icons', catalog: 'list', titleFont: 'oswald', themeBase: null });
    expect(shop.settings).toMatchObject({ showFeatured: true, showInfo: true, showCategories: true });
    expect(shop.theme_config).toEqual(plain.theme_config);
    expect(parseAppearance(plain.settings)).toMatchObject({ header: 'classic', categories: 'tiles', catalog: 'grid', titleFont: 'benzin' });
    // Вместе с `design: custom` основа «Своей» не теряется.
    const both = createFixtures('dark', { design: 'custom', settingsAppearance: { catalog: 'large' } }).shop;
    expect(parseAppearance(both.settings)).toMatchObject({ catalog: 'large', themeBase: 'dark-ice' });
  });

  it('экран admin-settings-variants: тот же путь и тема, что у admin-settings, обычные и -vp снимки, проверки в prepare', () => {
    const s = byName('admin-settings-variants');
    const base = byName('admin-settings');
    expect(s.path).toBe(base.path);
    expect(s.area).toBe('admin');
    expect(s.themed).toBe(false);
    expect(s.alsoViewport).toBe(true);
    expect(s.prepare).toBeTypeOf('function');
    expect(s.mock).toEqual({ settingsAppearance: { header: 'banner', categories: 'icons', catalog: 'list', titleFont: 'oswald' } });
    expect(s.mock?.design).toBeUndefined();
    expect(s.expectWoff2).toEqual(['manrope-', 'playfair-display-', 'unbounded-', 'oswald-']);
  });

  it('прежние экраны «Оформления» не получили сценария вариантов (он — только у трёх экранов вариантов)', () => {
    const own = ['admin-settings-variants', 'admin-settings-variants-preview', 'admin-settings-variants-preview-nocat'];
    for (const s of SCREENS.filter((x) => x.name.startsWith('admin-settings') && !own.includes(x.name))) {
      expect(s.mock?.settingsAppearance, s.name).toBeUndefined();
    }
  });

  it('экраны живого предпросмотра (0038): путь, тема и снимки как у admin-settings, проверки в prepare, сохранённые варианты — у «variants-preview»', () => {
    const base = byName('admin-settings');
    for (const name of ['admin-settings-preview', 'admin-settings-preview-light', 'admin-settings-variants-preview']) {
      const s = byName(name);
      expect(s.path, name).toBe(base.path);
      expect(s.area, name).toBe('admin');
      expect(s.auth, name).toBe(true);
      expect(s.themed, name).toBe(false);
      expect(s.alsoViewport, name).toBe(true);
      expect(s.prepare, name).toBeTypeOf('function');
    }
    expect(byName('admin-settings-preview').mock).toBeUndefined();
    expect(byName('admin-settings-preview-light').mock).toEqual({ design: 'light' });
    expect(byName('admin-settings-variants-preview').mock).toEqual({ settingsAppearance: { header: 'banner', categories: 'icons', catalog: 'list', titleFont: 'oswald' } });
    expect(byName('admin-settings-variants-preview').expectWoff2).toEqual(['manrope-', 'playfair-display-', 'unbounded-', 'oswald-']);
  });
});

describe('сочетания вариантов витрины и переключатели (0039)', () => {
  const byName = (n: string) => SCREENS.find((s) => s.name === n)!;
  const shopOf = (f: ReturnType<typeof createFixtures>) => f.shop;

  it('фикстуры: переключатели settings и DEMO берутся из сценария, без него — прежние значения', () => {
    const plain = shopOf(createFixtures('dark'));
    expect(plain.settings).toEqual({ showFeatured: true, showInfo: true, showCategories: true });
    expect(plain.is_demo).toBe(false);

    const off = shopOf(createFixtures('dark', { storefront: { showCategories: false, showInfo: false } }));
    expect(off.settings).toEqual({ showFeatured: true, showInfo: false, showCategories: false });
    expect(shopOf(createFixtures('dark', { storefront: { showInfo: false } })).settings).toEqual({ showFeatured: true, showInfo: false, showCategories: true });
    // The flags do not disturb the variants of the same scenario.
    const both = shopOf(createFixtures('dark', { storefront: { catalog: 'list', showCategories: false } })).settings as Record<string, unknown>;
    expect(both).toMatchObject({ showCategories: false, appearance: { catalog: 'list' } });

    expect(shopOf(createFixtures('dark', { storefront: { demo: true } })).is_demo).toBe(true);
    expect(shopOf(createFixtures('dark', { storefront: { header: 'banner' } })).is_demo).toBe(false);
  });

  it('экраны combo-*: витрина, обе темы, только видимая область; названия и сочетания как в задаче', () => {
    const names = [
      'storefront-home-combo-a',
      'storefront-home-combo-b',
      'storefront-home-combo-c',
      'storefront-home-combo-a-sharp',
      'storefront-home-combo-a-wide',
      'storefront-product-combo-a',
      'storefront-profile-combo-a',
      'storefront-cart-combo-a',
      'storefront-quickadd-combo-a',
      'storefront-quickadd-combo-a-sharp',
      'storefront-demo-combo-a',
      'storefront-demo-combo-a-sharp',
    ];
    for (const name of names) {
      const s = SCREENS.find((x) => x.name === name);
      expect(s, name).toBeDefined();
      expect(s!.area, name).toBe('storefront');
      expect(s!.themed, name).toBe(true);
      expect(s!.vpOnly, name).toBe(true);
      expect(s!.prepare, name).toBeTypeOf('function');
      expect(s!.expectWoff2, name).toBeDefined();
    }
    const a = { header: 'banner', titleFont: 'oswald', categories: 'icons', catalog: 'list', products: 'varied' };
    expect(byName('storefront-home-combo-a').mock).toEqual({ storefront: a });
    expect(byName('storefront-home-combo-b').mock).toEqual({ storefront: { header: 'centered', titleFont: 'playfair', categories: 'chips', catalog: 'large', products: 'varied' } });
    expect(byName('storefront-home-combo-c').mock).toEqual({ storefront: { header: 'banner', cover: 'none', titleFont: 'unbounded' } });
    expect(byName('storefront-home-combo-a-sharp').mock).toEqual({ design: 'sharp', storefront: a });
    expect(byName('storefront-home-combo-a-wide').mock).toEqual({ design: 'wide', storefront: a });
    expect(byName('storefront-profile-combo-a').mock).toEqual({ storefront: { ...a, demo: true } });
    expect(byName('storefront-demo-combo-a').mock).toEqual({ storefront: { ...a, demo: true } });
    // The pages that variants do not touch ask for no woff2 file of a title font.
    for (const name of ['storefront-product-combo-a', 'storefront-profile-combo-a', 'storefront-cart-combo-a']) expect(byName(name).expectWoff2, name).toEqual([]);
    expect(byName('storefront-cart-combo-a').cart).toBe(true);
  });

  it('экран admin-settings-variants-preview-nocat: те же варианты, что у variants-preview, и оба переключателя выключены', () => {
    const base = byName('admin-settings-variants-preview');
    const s = byName('admin-settings-variants-preview-nocat');
    expect(s.path).toBe(base.path);
    expect(s.area).toBe('admin');
    expect(s.alsoViewport).toBe(true);
    expect(s.mock).toEqual({ settingsAppearance: base.mock?.settingsAppearance, storefront: { showCategories: false, showInfo: false } });
    expect(s.prepare).toBeTypeOf('function');
  });
});
