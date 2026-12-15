// The `set-mark` action of the platform-admin Edge Function (agent-bridge goal 3, after 20261202090000). LOCAL ONLY.
// Everything goes through the real Edge Function with real Supabase Auth sessions: set / change / clear, who is refused
// (shop owner, manager, a signed-in user without platform_admins, a request without a token or with the anonymous
// key, a platform admin without aal2), body validation (zod, before any SQL runs), an unknown shop, and that the
// answers never carry a mark to anybody but a platform admin.
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  admin,
  anon,
  callAdminFunction,
  createMember,
  createOwner,
  createPlatformAdmin,
  createTestShop,
  env,
  track,
  type Db,
  type PlatformAdmin,
  type TestShop,
} from '../helpers';
import { cleanupSecurity, psqlAsync } from './sec-helpers';

const MARKS = ['interested', 'declined', 'ready_to_ship'] as const;
const MARK_WORDS = /interested|declined|ready_to_ship/;
const run = randomBytes(3).toString('hex');

type Caller = Db | { bearer: string } | null;
const edge = (as: Caller, body: unknown) => callAdminFunction('platform-admin', as, body);
const setMark = (as: Caller, shopId: unknown, mark: unknown) => edge(as, { action: 'set-mark', shopId, mark });
const errCode = (r: { body: Record<string, unknown> | null }) => (r.body?.error as { code?: string } | undefined)?.code;

async function sql(q: string): Promise<string> {
  const r = await psqlAsync(q);
  if (r.code !== 0) throw new Error(`psql failed: ${r.err}`);
  return r.out;
}
const stored = (shopId: string) => sql(`select coalesce(max(mark), '') from private.platform_shop_marks where shop_id = '${shopId}';`);
const rows = async (shopId: string) => Number(await sql(`select count(*) from private.platform_shop_marks where shop_id = '${shopId}';`));

async function listed(pa: PlatformAdmin): Promise<Array<{ id: string; mark: string | null }>> {
  const res = await edge(pa.client, { action: 'list' });
  expect(res.status, res.text).toBe(200);
  return res.body!.shops as Array<{ id: string; mark: string | null }>;
}
const markInList = async (pa: PlatformAdmin, shopId: string) => (await listed(pa)).find((s) => s.id === shopId)?.mark;

async function plainUser(): Promise<{ client: Db; userId: string }> {
  const email = `plain-${run}-${randomBytes(2).toString('hex')}@it.local`;
  const password = randomBytes(12).toString('base64url');
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  track('user', data.user.id);
  const client = anon();
  const { error: se } = await client.auth.signInWithPassword({ email, password });
  if (se) throw se;
  return { client, userId: data.user.id };
}

let pa: PlatformAdmin;
let pa2: PlatformAdmin;
let paAal1: PlatformAdmin;
let S: TestShop;
let owner: Awaited<ReturnType<typeof createOwner>>;
let manager: Awaited<ReturnType<typeof createMember>>;
let plain: Awaited<ReturnType<typeof plainUser>>;

beforeAll(async () => {
  pa = await createPlatformAdmin();
  pa2 = await createPlatformAdmin();
  paAal1 = await createPlatformAdmin({ mfa: false });
  S = await createTestShop();
  owner = await createOwner(S.id);
  manager = await createMember(S.id, 'manager');
  plain = await plainUser();
});
afterAll(cleanupSecurity);

describe('set-mark by a platform admin in an aal2 session', () => {
  let A: TestShop;
  beforeAll(async () => {
    A = await createTestShop();
  });

  it('sets, changes and clears: every mark and null; the answer repeats what is stored; `list` shows it', async () => {
    expect(await markInList(pa, A.id)).toBeNull();
    for (const mark of [...MARKS, null, 'declined'] as const) {
      const res = await setMark(pa.client, A.id, mark);
      expect(res.status, res.text).toBe(200);
      expect(res.body).toEqual({ shop_id: A.id, mark });
      expect(await stored(A.id)).toBe(mark ?? '');
      expect(await markInList(pa, A.id)).toBe(mark);
    }
    expect(await rows(A.id)).toBe(1);
    expect((await setMark(pa.client, A.id, null)).status).toBe(200);
    expect(await rows(A.id)).toBe(0);
  });

  it('the same value twice is a success each time (idempotent), and a clear of an unmarked shop too', async () => {
    for (let i = 0; i < 3; i++) expect((await setMark(pa.client, A.id, 'interested')).status).toBe(200);
    expect(await rows(A.id)).toBe(1);
    for (let i = 0; i < 2; i++) expect((await setMark(pa.client, A.id, null)).status).toBe(200);
    expect(await rows(A.id)).toBe(0);
  });

  it('the mark is shared: the second platform admin sees and changes it', async () => {
    expect((await setMark(pa.client, A.id, 'ready_to_ship')).status).toBe(200);
    expect(await markInList(pa2, A.id)).toBe('ready_to_ship');
    expect((await setMark(pa2.client, A.id, 'declined')).status).toBe(200);
    expect(await markInList(pa, A.id)).toBe('declined');
    expect(await rows(A.id)).toBe(1);
    await setMark(pa.client, A.id, null);
  });

  it('a mark on one shop does not touch the mark or the data of another shop', async () => {
    const B = await createTestShop();
    expect((await setMark(pa.client, A.id, 'interested')).status).toBe(200);
    expect((await setMark(pa.client, B.id, 'declined')).status).toBe(200);
    expect(await markInList(pa, A.id)).toBe('interested');
    expect(await markInList(pa, B.id)).toBe('declined');
    await setMark(pa.client, B.id, null);
    expect(await markInList(pa, A.id)).toBe('interested');
    const { data: shop } = await admin.from('shops').select('status, mode, is_demo').eq('id', B.id).single();
    expect(shop).toEqual({ status: 'active', mode: 'live', is_demo: false });
    await setMark(pa.client, A.id, null);
  });

  it('parallel changes from two admins all succeed and leave exactly one valid mark', async () => {
    const calls = [pa, pa2, pa, pa2, pa, pa2].map((who, i) => setMark(who.client, A.id, MARKS[i % 3]));
    for (const res of await Promise.all(calls)) expect(res.status, res.text).toBe(200);
    expect(await rows(A.id)).toBe(1);
    expect(MARKS).toContain(await stored(A.id));
    await setMark(pa.client, A.id, null);
  });
});

describe('who is refused (and the mark stays what it was)', () => {
  const SECRET = 'declined';
  beforeAll(async () => {
    expect((await setMark(pa.client, S.id, SECRET)).status).toBe(200);
  });
  afterAll(async () => {
    await setMark(pa.client, S.id, null);
  });
  const untouched = async () => {
    expect(await stored(S.id)).toBe(SECRET);
    expect(await rows(S.id)).toBe(1);
  };

  it.each([
    ['shop owner', () => owner.client],
    ['shop manager', () => manager.client],
    ['signed-in user without platform_admins', () => plain.client],
  ] as const)('%s → 403 forbidden for set, clear and a changed value', async (who, client) => {
    for (const mark of ['interested', null, SECRET]) {
      const res = await setMark(client(), S.id, mark);
      expect([res.status, errCode(res)], `${who} ${String(mark)}`).toEqual([403, 'forbidden']);
      expect(res.text).not.toMatch(MARK_WORDS);
    }
    await untouched();
  });

  it('no token and the anonymous key are refused with 401; nothing changes', async () => {
    for (const as of [null, { bearer: env.anonKey }] as const) {
      for (const mark of ['interested', null]) {
        const res = await setMark(as, S.id, mark);
        expect(res.status, JSON.stringify(as)).toBe(401);
        expect(res.text).not.toMatch(MARK_WORDS);
      }
    }
    await untouched();
  });

  it('a platform admin whose session is password-only (aal1) → 403 mfa_required, before anything else', async () => {
    for (const mark of ['interested', null]) {
      const res = await setMark(paAal1.client, S.id, mark);
      expect([res.status, errCode(res)]).toEqual([403, 'mfa_required']);
    }
    // Not even the body is looked at: an invalid body gets the same answer.
    expect(errCode(await setMark(paAal1.client, 'not-a-uuid', 'foo'))).toBe('mfa_required');
    await untouched();
  });

  it('refused callers cannot read the mark either: their answers (`list`) never carry it', async () => {
    for (const client of [owner.client, manager.client, plain.client, paAal1.client]) {
      const res = await edge(client, { action: 'list' });
      expect(res.status).toBeGreaterThanOrEqual(401);
      expect(res.text).not.toMatch(MARK_WORDS);
    }
  });
});

describe('body validation (zod, before any SQL)', () => {
  let V: TestShop;
  beforeAll(async () => {
    V = await createTestShop();
    expect((await setMark(pa.client, V.id, 'interested')).status).toBe(200);
  });
  afterAll(async () => {
    await setMark(pa.client, V.id, null);
  });

  it.each([
    ['unknown value', { mark: 'foo' }],
    ['empty string', { mark: '' }],
    ['wrong case', { mark: 'INTERESTED' }],
    ['with spaces', { mark: ' interested ' }],
    ['the word null', { mark: 'null' }],
    ['a number', { mark: 1 }],
    ['a boolean', { mark: false }],
    ['an object', { mark: { value: 'interested' } }],
    ['an array', { mark: ['interested'] }],
    ['the field mark missing (never a silent clear)', {}],
    ['mark undefined', { mark: undefined }],
  ])('%s → 400 invalid_body (zod answers, so the SQL never ran), the stored mark is untouched', async (_name, extra) => {
    const res = await edge(pa.client, { action: 'set-mark', shopId: V.id, ...extra });
    expect([res.status, errCode(res)]).toEqual([400, 'invalid_body']);
    expect(await stored(V.id)).toBe('interested');
    expect(await rows(V.id)).toBe(1);
  });

  it.each([
    ['shopId missing', {}],
    ['not a uuid', { shopId: 'not-a-uuid' }],
    ['a number', { shopId: 123 }],
    ['an empty string', { shopId: '' }],
    ['null', { shopId: null }],
    ['a uuid-shaped string with non-hex characters', { shopId: 'ZZZZZZZZ-ZZZZ-4ZZZ-8ZZZ-ZZZZZZZZZZZZ' }],
    ['a list of uuids', { shopId: [randomUUID()] }],
  ])('shopId: %s → 400 invalid_body, nothing changes', async (_name, extra) => {
    const res = await edge(pa.client, { action: 'set-mark', mark: 'declined', ...extra });
    expect([res.status, errCode(res)]).toEqual([400, 'invalid_body']);
    expect(await stored(V.id)).toBe('interested');
  });

  it('a body that is not an object, or names another action, is refused as well', async () => {
    for (const body of [null, 'set-mark', 42, [], { action: 'set-mark-all', shopId: V.id, mark: 'declined' }, { shopId: V.id, mark: 'declined' }]) {
      const res = await edge(pa.client, body);
      expect([res.status, errCode(res)], JSON.stringify(body)).toEqual([400, 'invalid_body']);
    }
    expect(await stored(V.id)).toBe('interested');
  });

  it('a shop that does not exist → 404 shop_not_found (set and clear); no row is created', async () => {
    const ghost = randomUUID();
    for (const mark of [...MARKS, null]) {
      const res = await setMark(pa.client, ghost, mark);
      expect([res.status, errCode(res)], String(mark)).toEqual([404, 'shop_not_found']);
    }
    expect(await rows(ghost)).toBe(0);
  });

  it('the shop id of a deleted shop is "not found" too (no mark outlives a shop)', async () => {
    const gone = await createTestShop({ isDemo: true });
    expect((await setMark(pa.client, gone.id, 'ready_to_ship')).status).toBe(200);
    const del = await edge(pa.client, { action: 'demo-delete', shopId: gone.id, confirmSlug: gone.slug });
    expect(del.status, del.text).toBe(200);
    expect(await rows(gone.id)).toBe(0);
    expect(errCode(await setMark(pa.client, gone.id, 'interested'))).toBe('shop_not_found');
    expect(await rows(gone.id)).toBe(0);
  });
});

describe('the Edge Function source (what the integration run cannot reach)', () => {
  const read = (file: string) => readFileSync(new URL(`../../../supabase/functions/${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

  it('the SQL error invalid_mark is mapped to 400 (zod normally answers first, so only the source shows it)', () => {
    expect(read('_shared/admin-auth.ts')).toMatch(/invalid_mark:\s*400,/);
  });

  it('the zod schema requires `mark` (enum of the three values, nullable — not optional) and a uuid shopId', () => {
    const source = read('platform-admin/index.ts');
    const line = source.split('\n').find((l) => l.includes("z.literal('set-mark')"));
    expect(line).toBeDefined();
    expect(line).toContain('shopId: z.uuid()');
    expect(line).toContain("mark: z.enum(['interested', 'declined', 'ready_to_ship']).nullable()");
    expect(line).not.toContain('optional');
  });

  it('the action calls platform_set_shop_mark with the verified caller as the actor (never a value from the body)', () => {
    const source = read('platform-admin/index.ts');
    expect(source).toContain("db.rpc('platform_set_shop_mark', { p_actor: auth.userId, p_shop_id: body.shopId, p_mark: body.mark })");
    expect(source.match(/platform_set_shop_mark/g)).toHaveLength(1);
  });
});
