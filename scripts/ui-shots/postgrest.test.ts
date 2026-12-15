import { describe, expect, it } from 'vitest';
import {
  answerPostgrest,
  buildListResponse,
  parsePostgrestRequest,
  parseSelect,
  selectRows,
  UnmockedRequestError,
  type Dataset,
  type Row,
} from './postgrest.ts';

const BASE = 'http://127.0.0.1:54399/rest/v1';
const get = (path: string, headers: Record<string, string> = {}, method = 'GET') => parsePostgrestRequest(method, `${BASE}${path}`, headers, null);

const parents: Row[] = [
  { id: 'a', name: 'Чай зелёный', n: 3, active: true, archived: null, cat: 'c1' },
  { id: 'b', name: 'Кофе', n: 1, active: true, archived: '2026-01-01', cat: 'c2' },
  { id: 'c', name: 'Чай чёрный_100%', n: 2, active: false, archived: null, cat: 'c1' },
  { id: 'd', name: 'Посуда', n: 4, active: true, archived: null, cat: 'c3' },
];
const children: Row[] = [
  { id: 'v1', parent: 'a', status: 'in_stock', is_active: true, stock: 5 },
  { id: 'v2', parent: 'a', status: 'out_of_stock', is_active: true, stock: 0 },
  { id: 'v3', parent: 'b', status: 'out_of_stock', is_active: true, stock: 0 },
  { id: 'v4', parent: 'c', status: 'in_stock', is_active: false, stock: 7 },
];
const cats: Row[] = [
  { id: 'c1', title: 'Чай', visible: true },
  { id: 'c2', title: 'Кофе', visible: false },
  { id: 'c3', title: 'Посуда', visible: true },
];

const dataset: Dataset = {
  tables: {
    things: {
      rows: parents,
      relations: {
        kids: { many: true, resolve: (p) => children.filter((c) => c.parent === p.id) },
        cats: { many: false, resolve: (p) => cats.filter((c) => c.id === p.cat) },
      },
    },
    empty: { rows: [] },
    notes: { rows: [{ id: 'n1', text: 'a' }, { id: 'n2', text: 'b' }], write: 'apply' },
  },
  rpc: { how_many: () => 42, rows: () => [{ x: 1 }] },
};

const ids = (rows: Row[]) => rows.map((r) => r.id);

describe('parsePostgrestRequest', () => {
  it('таблица, select, фильтры, order, limit, count, Accept', () => {
    const r = get(
      '/products?select=id%2Cname%2Ccategories!inner(name)&shop_id=eq.s1&is_published=eq.true&archived_at=is.null&categories.is_active=eq.true&order=sort_order.asc%2Ccreated_at.desc&limit=20&offset=40',
      { prefer: 'count=exact', accept: 'application/vnd.pgrst.object+json' },
    );
    expect(r).toMatchObject({ kind: 'table', name: 'products', method: 'GET', select: 'id,name,categories!inner(name)', limit: 20, offset: 40, count: true, wantObject: true });
    expect(r.order).toEqual([{ column: 'sort_order', desc: false }, { column: 'created_at', desc: true }]);
    expect(r.filters).toEqual([
      { column: 'shop_id', negate: false, op: 'eq', value: 's1' },
      { column: 'is_published', negate: false, op: 'eq', value: 'true' },
      { column: 'archived_at', negate: false, op: 'is', value: 'null' },
      { column: 'categories.is_active', negate: false, op: 'eq', value: 'true' },
    ]);
  });

  it('not.is.null и in.(…) разбираются', () => {
    const r = get('/product_variants?price_override_minor=not.is.null&status=in.(new%2Cready)');
    expect(r.filters).toEqual([
      { column: 'price_override_minor', negate: true, op: 'is', value: 'null' },
      { column: 'status', negate: false, op: 'in', value: '(new,ready)' },
    ]);
  });

  it('rpc: имя функции и тело', () => {
    const r = parsePostgrestRequest('POST', `${BASE}/rpc/admin_variant_stock`, {}, '{"p_shop_id":"s1"}');
    expect(r).toMatchObject({ kind: 'rpc', name: 'admin_variant_stock', method: 'POST', body: { p_shop_id: 's1' } });
  });
});

describe('parseSelect', () => {
  it('столбцы, вложения, алиас и !inner', () => {
    const s = parseSelect('id, name, categories!inner(name, slug), in_stock:product_variants!inner(id), product_images(*)');
    expect(s.columns).toEqual(['id', 'name']);
    expect(s.embeds).toEqual([
      { alias: 'categories', rel: 'categories', inner: true, columns: ['name', 'slug'] },
      { alias: 'in_stock', rel: 'product_variants', inner: true, columns: ['id'] },
      { alias: 'product_images', rel: 'product_images', inner: false, columns: ['*'] },
    ]);
  });
});

describe('selectRows', () => {
  it('eq / neq / in / is / not.is', () => {
    const sel = (q: string) => ids(selectRows(dataset.tables.things!, get(`/things?select=*&${q}`)).rows);
    expect(sel('cat=eq.c1')).toEqual(['a', 'c']);
    expect(sel('cat=neq.c1')).toEqual(['b', 'd']);
    expect(sel('id=in.(a%2Cd)')).toEqual(['a', 'd']);
    expect(sel('archived=is.null')).toEqual(['a', 'c', 'd']);
    expect(sel('archived=not.is.null')).toEqual(['b']);
    expect(sel('active=eq.false')).toEqual(['c']);
  });

  it('ilike: подстрока без учёта регистра и экранированные % и _', () => {
    const sel = (q: string) => ids(selectRows(dataset.tables.things!, get(`/things?select=*&name=ilike.${encodeURIComponent(q)}`)).rows);
    expect(sel('%ЧАЙ%')).toEqual(['a', 'c']);
    expect(sel('%\\_100\\%%')).toEqual(['c']);
    expect(sel('%нет такого%')).toEqual([]);
  });

  it('order, offset, limit и общее число для count', () => {
    const sel = selectRows(dataset.tables.things!, get('/things?select=id&order=n.desc&limit=2&offset=1'));
    expect(ids(sel.rows)).toEqual(['a', 'c']);
    expect(sel.total).toBe(4);
  });

  it('select без * отдаёт только запрошенные столбцы', () => {
    expect(selectRows(dataset.tables.things!, get('/things?select=id%2Cname&limit=1')).rows[0]).toEqual({ id: 'a', name: 'Чай зелёный' });
  });

  it('вложения: массив для «многие», объект для «один», алиас', () => {
    const [first] = selectRows(dataset.tables.things!, get('/things?select=id%2Ckids(id)%2Ccats(title)%2Cstock:kids(stock)&limit=1')).rows;
    expect(first).toEqual({ id: 'a', kids: [{ id: 'v1' }, { id: 'v2' }], cats: { title: 'Чай' }, stock: [{ stock: 5 }, { stock: 0 }] });
  });

  it('!inner с фильтром по вложению отбрасывает родителей без подходящих строк', () => {
    const q = '/things?select=id%2Cin_stock:kids!inner(id)&in_stock.status=neq.out_of_stock&in_stock.is_active=eq.true';
    const sel = selectRows(dataset.tables.things!, get(q));
    expect(ids(sel.rows)).toEqual(['a']);
    expect(sel.rows[0]).toEqual({ id: 'a', in_stock: [{ id: 'v1' }] });
    expect(sel.total).toBe(1);
  });

  it('inner к одному: фильтр по связи убирает строки; без inner связь становится null', () => {
    const inner = selectRows(dataset.tables.things!, get('/things?select=id%2Ccats!inner(title)&cats.visible=eq.true'));
    expect(ids(inner.rows)).toEqual(['a', 'c', 'd']);
    const loose = selectRows(dataset.tables.things!, get('/things?select=id%2Ccats(title)&cats.visible=eq.true&id=eq.b'));
    expect(loose.rows).toEqual([{ id: 'b', cats: null }]);
  });

  it('неописанная связь — понятная ошибка', () => {
    expect(() => selectRows(dataset.tables.things!, get('/things?select=id%2Cghosts(id)'))).toThrowError(/связь «ghosts» не описана/);
  });
});

describe('ответы', () => {
  it('массив по умолчанию, пустой — тоже массив', () => {
    const r = buildListResponse(get('/things'), { rows: [{ id: 1 }], total: 1 });
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('application/json');
    expect(JSON.parse(r.body)).toEqual([{ id: 1 }]);
    expect(JSON.parse(buildListResponse(get('/things'), { rows: [], total: 0 }).body)).toEqual([]);
  });

  it('count=exact: Content-Range с общим числом, при пустом — */N', () => {
    const req = get('/things?limit=2&offset=2', { prefer: 'count=exact' });
    expect(buildListResponse(req, { rows: [{ id: 1 }, { id: 2 }], total: 9 }).headers['content-range']).toBe('2-3/9');
    expect(buildListResponse(req, { rows: [], total: 0 }).headers['content-range']).toBe('*/0');
  });

  it('HEAD + count: без тела, Content-Range */N', () => {
    const r = buildListResponse(get('/orders?select=id', { prefer: 'count=exact' }, 'HEAD'), { rows: [{ id: 1 }], total: 3 });
    expect(r).toMatchObject({ status: 200, body: '', headers: { 'content-range': '*/3' } });
  });

  it('pgrst.object+json: одна строка — объект, иначе 406 PGRST116', () => {
    const headers = { accept: 'application/vnd.pgrst.object+json' };
    expect(JSON.parse(buildListResponse(get('/things', headers), { rows: [{ id: 'a' }], total: 1 }).body)).toEqual({ id: 'a' });
    const none = buildListResponse(get('/things', headers), { rows: [], total: 0 });
    expect(none.status).toBe(406);
    expect(JSON.parse(none.body)).toMatchObject({ code: 'PGRST116' });
  });
});

describe('answerPostgrest', () => {
  it('таблица и RPC', () => {
    expect(JSON.parse(answerPostgrest(dataset, get('/things?select=id&id=eq.d')).body)).toEqual([{ id: 'd' }]);
    expect(JSON.parse(answerPostgrest(dataset, parsePostgrestRequest('POST', `${BASE}/rpc/how_many`, {}, '{}')).body)).toBe(42);
  });

  it('неизвестная таблица — ошибка с методом, путём и причиной', () => {
    expect(() => answerPostgrest(dataset, get('/nope?select=*'))).toThrowError(UnmockedRequestError);
    expect(() => answerPostgrest(dataset, get('/nope?select=*'))).toThrowError('Не подменено: GET /rest/v1/nope?select=* — таблица «nope» не описана в fixtures.ts');
  });

  it('неизвестная RPC и любая запись — ошибки', () => {
    expect(() => answerPostgrest(dataset, parsePostgrestRequest('POST', `${BASE}/rpc/ghost`, {}, '{}'))).toThrowError(/RPC «ghost» не описана/);
    expect(() => answerPostgrest(dataset, get('/things?id=eq.a', {}, 'PATCH'))).toThrowError(/запись в «things» не подменяется/);
    expect(() => answerPostgrest(dataset, get('/things', {}, 'DELETE'))).toThrowError(/Не подменено: DELETE .*запись не подменяется/);
    expect(() => answerPostgrest(dataset, get('/things', {}, 'POST'))).toThrowError(/запись не подменяется/);
    expect(() => answerPostgrest(dataset, get('/nope?id=eq.a', {}, 'PATCH'))).toThrowError(/таблица «nope» не описана/);
  });

  it('PATCH таблицы с write: меняются только подходящие строки, ответ по Prefer и Accept', () => {
    const local: Dataset = { tables: { notes: { rows: [{ id: 'n1', text: 'a' }, { id: 'n2', text: 'b' }], write: 'apply' } }, rpc: {} };
    const patch = (path: string, headers: Record<string, string>) =>
      answerPostgrest(local, parsePostgrestRequest('PATCH', `${BASE}${path}`, headers, '{"text":"новый"}'));

    const none = patch('/notes?id=eq.n1', {});
    expect(none).toMatchObject({ status: 204, body: '' });
    expect(local.tables.notes!.rows).toEqual([{ id: 'n1', text: 'новый' }, { id: 'n2', text: 'b' }]);

    const one = patch('/notes?id=eq.n2&select=*', { prefer: 'return=representation', accept: 'application/vnd.pgrst.object+json' });
    expect(JSON.parse(one.body)).toEqual({ id: 'n2', text: 'новый' });

    // Фильтр по изменяемому столбцу не должен «терять» строку после правки.
    const many = patch('/notes?text=eq.новый&select=id', { prefer: 'return=representation' });
    expect(JSON.parse(many.body)).toEqual([{ id: 'n1' }, { id: 'n2' }]);

    const missing = patch('/notes?id=eq.zzz&select=*', { prefer: 'return=representation', accept: 'application/vnd.pgrst.object+json' });
    expect(missing.status).toBe(406);
  });

  it('write: fail → 500, hold → ответ с hold, строки при fail не меняются', () => {
    const rows = [{ id: 'n1', text: 'a' }];
    const send = (write: 'fail' | 'hold') =>
      answerPostgrest({ tables: { notes: { rows, write } }, rpc: {} }, parsePostgrestRequest('PATCH', `${BASE}/notes?id=eq.n1`, { prefer: 'return=representation' }, '{"text":"x"}'));
    expect(send('fail')).toMatchObject({ status: 500 });
    expect(rows).toEqual([{ id: 'n1', text: 'a' }]);
    expect(send('hold')).toMatchObject({ status: 200, hold: true });
  });

  it('read: fail → 500, hold → ответ с hold (чтение), без read — строки как обычно', () => {
    const rows = [{ id: 'n1', text: 'a' }];
    const read = (mode: 'fail' | 'hold' | undefined) =>
      answerPostgrest({ tables: { notes: { rows, ...(mode ? { read: mode } : {}) } }, rpc: {} }, parsePostgrestRequest('GET', `${BASE}/notes?select=*`, {}, null));
    expect(read('fail')).toMatchObject({ status: 500 });
    expect(read('hold')).toMatchObject({ status: 200, hold: true, body: JSON.stringify(rows) });
    const plain = read(undefined);
    expect(plain.status).toBe(200);
    expect(plain.hold).toBeUndefined();
    expect(JSON.parse(plain.body)).toEqual(rows);
  });

  it('POST таблицы с insert: одна строка или пакет добавляются в память с id, ответ 201 по Prefer и Accept', () => {
    const local: Dataset = { tables: { notes: { rows: [{ id: 'n1', text: 'a' }], insert: 'apply' } }, rpc: {} };
    const post = (headers: Record<string, string>, body: unknown, path = '/notes') =>
      answerPostgrest(local, parsePostgrestRequest('POST', `${BASE}${path}`, headers, JSON.stringify(body)));

    const one = post({ prefer: 'return=representation', accept: 'application/vnd.pgrst.object+json' }, { text: 'новая' }, '/notes?select=id');
    expect(one.status).toBe(201);
    const created = JSON.parse(one.body) as { id: string };
    expect(created.id).toMatch(/^a0000000-0000-4000-8000-\d{12}$/);
    expect(local.tables.notes!.rows).toHaveLength(2);
    expect(local.tables.notes!.rows[1]).toMatchObject({ id: created.id, text: 'новая' });

    // Пакет одним запросом: ответ — массив в порядке строк, у каждой свой id; своё поле не затирается.
    const batch = post({ prefer: 'return=representation' }, [{ text: 'б1' }, { id: 'свой', text: 'б2' }], '/notes?select=id%2Ctext');
    const rows = JSON.parse(batch.body) as Array<{ id: string; text: string }>;
    expect(rows.map((r) => r.text)).toEqual(['б1', 'б2']);
    expect(rows[1]!.id).toBe('свой');
    expect(new Set(rows.map((r) => r.id)).size).toBe(2);
    expect(local.tables.notes!.rows).toHaveLength(4);

    // Без Prefer: return=representation — пустое тело.
    expect(post({}, { text: 'тихо' })).toMatchObject({ status: 201, body: '' });
  });

  it('insert: fail → 500 и строки не добавляются; без insert — «запись не подменяется»', () => {
    const rows: Row[] = [];
    const send = (insert: 'fail' | undefined) =>
      answerPostgrest({ tables: { notes: { rows, ...(insert ? { insert } : {}) } }, rpc: {} }, parsePostgrestRequest('POST', `${BASE}/notes`, {}, '{"text":"x"}'));
    expect(send('fail')).toMatchObject({ status: 500 });
    expect(rows).toEqual([]);
    expect(() => send(undefined)).toThrowError(/запись не подменяется: вставка в «notes»/);
  });
});
