// Грубый разбор запросов PostgREST (то, что шлёт supabase-js) и сборка ответов. Только чистые функции:
// сеть, браузер и Vite здесь не нужны. Поддерживается ровно то, что страницы реально используют:
// select с вложениями (в том числе `alias:связь!inner(...)`), eq/neq/in/is/ilike/gt/…, not., order, limit/offset,
// count=exact, head, Accept: application/vnd.pgrst.object+json (single/maybeSingle).

export type Row = Record<string, unknown>;

/** Запрос, которого нет в подмене. Харнесс пишет его в консоль и в _summary.json и отвечает 404, а не зависает. */
export class UnmockedRequestError extends Error {
  constructor(
    readonly method: string,
    readonly path: string,
    readonly reason: string,
  ) {
    super(`Не подменено: ${method} ${path} — ${reason}`);
    this.name = 'UnmockedRequestError';
  }
}

/**
 * RPC отказывает по правилам сервера (`raise exception 'код' using detail = '{"orders":2}'`): PostgREST отвечает 400, `message` — код
 * причины, `details` — JSON со счётчиками. Обработчик в `Dataset.rpc` возвращает это значение вместо результата.
 */
export class RpcRefusal {
  constructor(
    readonly code: string,
    readonly details: Record<string, number> = {},
  ) {}
}

export interface Filter {
  /** `column` или `alias.column` (фильтр по вложенной связи). */
  column: string;
  negate: boolean;
  op: string;
  value: string;
}

export interface PostgrestRequest {
  kind: 'table' | 'rpc';
  name: string;
  method: string;
  /** Путь с query-строкой — для сообщений об ошибках. */
  path: string;
  select: string | null;
  filters: Filter[];
  order: Array<{ column: string; desc: boolean }>;
  limit: number | null;
  offset: number;
  /** Accept: application/vnd.pgrst.object+json (.single()). */
  wantObject: boolean;
  /** Prefer: count=… */
  count: boolean;
  /** Prefer: return=representation (`.select()` after an update). */
  returnRepresentation: boolean;
  body: unknown;
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or', 'and']);

function parseBody(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function parseFilter(column: string, raw: string): Filter {
  let value = raw;
  let negate = false;
  if (value.startsWith('not.')) {
    negate = true;
    value = value.slice(4);
  }
  const dot = value.indexOf('.');
  return dot === -1 ? { column, negate, op: value, value: '' } : { column, negate, op: value.slice(0, dot), value: value.slice(dot + 1) };
}

/** `url` — полный адрес запроса к поддельному Supabase; `headers` — в нижнем регистре. */
export function parsePostgrestRequest(method: string, url: string, headers: Record<string, string>, postData: string | null): PostgrestRequest {
  const u = new URL(url);
  const parts = u.pathname.replace(/^\/rest\/v1\/?/, '').split('/').filter(Boolean);
  const isRpc = parts[0] === 'rpc';
  const name = decodeURIComponent((isRpc ? parts[1] : parts[0]) ?? '');
  const filters: Filter[] = [];
  const order: PostgrestRequest['order'] = [];
  for (const [key, value] of u.searchParams) {
    if (key === 'order') {
      for (const item of value.split(',')) {
        const [column, dir] = item.split('.');
        if (column) order.push({ column, desc: dir === 'desc' });
      }
    } else if (!RESERVED.has(key)) {
      filters.push(parseFilter(key, value));
    }
  }
  const limit = u.searchParams.get('limit');
  return {
    kind: isRpc ? 'rpc' : 'table',
    name,
    method: method.toUpperCase(),
    path: `${u.pathname}${u.search}`,
    select: u.searchParams.get('select'),
    filters,
    order,
    limit: limit === null ? null : Number(limit),
    offset: Number(u.searchParams.get('offset') ?? 0),
    wantObject: (headers.accept ?? '').includes('application/vnd.pgrst.object+json'),
    count: /count=(exact|planned|estimated)/.test(headers.prefer ?? ''),
    returnRepresentation: /return=representation/.test(headers.prefer ?? ''),
    body: parseBody(postData),
  };
}

// ---- select ---------------------------------------------------------------------------------

export interface EmbedSpec {
  /** Имя в ответе (`in_stock` для `in_stock:product_variants!inner(id)`). */
  alias: string;
  /** Имя связи (таблицы). */
  rel: string;
  inner: boolean;
  columns: string[];
}

export interface SelectSpec {
  columns: string[];
  embeds: EmbedSpec[];
}

function splitTopLevel(text: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      items.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) items.push(current.trim());
  return items;
}

export function parseSelect(select: string | null): SelectSpec {
  const columns: string[] = [];
  const embeds: EmbedSpec[] = [];
  for (const item of splitTopLevel(select ?? '*')) {
    const open = item.indexOf('(');
    if (open === -1) {
      columns.push(item);
      continue;
    }
    const head = item.slice(0, open);
    const inner = /!inner$/.test(head);
    const cleaned = head.replace(/!inner$/, '').replace(/![A-Za-z0-9_]+$/, '');
    const [alias, rel] = cleaned.includes(':') ? (cleaned.split(':') as [string, string]) : [cleaned, cleaned];
    embeds.push({ alias, rel, inner, columns: splitTopLevel(item.slice(open + 1, item.lastIndexOf(')'))) });
  }
  return { columns, embeds };
}

// ---- данные и отбор -------------------------------------------------------------------------

export interface RelationDef {
  /** true — массив вложенных строк; false — объект или null (связь «многие к одному»). */
  many: boolean;
  /** `alias` — имя вложения в запросе (`in_stock` для `in_stock:product_variants!inner(id)`): так сценарий может ответить на фильтр и на выборку по-разному. */
  resolve: (row: Row, alias?: string) => Row[];
  /**
   * Связи строк, которые отдаёт `resolve` (вложение во вложение: `in_stock:product_variants!inner(id, variant_warehouse_stock!inner(stock_status))`).
   * Без них вложенное вложение в запросе — «не подменено».
   */
  relations?: Record<string, RelationDef>;
}

/**
 * Что делать с PATCH по таблице; без `write` любая запись — «не подменено».
 * apply — изменить строки в памяти харнесса и ответить как PostgREST; fail — ответ 500; hold — как apply, но ответ
 * задерживается, пока `run.ts` не отпустит его (снимок состояния «Сохраняем…»).
 */
export type WriteMode = 'apply' | 'fail' | 'hold';

export interface TableDef {
  rows: Row[];
  relations?: Record<string, RelationDef>;
  write?: WriteMode;
  /**
   * Что делать с POST (вставкой) в таблицу; без `insert` любая вставка — «не подменено».
   * apply — добавить строки в память харнесса (id и created_at, если их нет, проставляются) и ответить 201 как PostgREST;
   * fail — ответ 500 (сценарий «сервер не записал»).
   */
  insert?: 'apply' | 'fail';
  /**
   * Что делать с чтением (GET) таблицы: без `read` — отвечать строками; fail — ответ 500 (экран «Не удалось загрузить»);
   * hold — не отвечать, пока харнесс не закроет страницу (экран с загрузкой остаётся скелетоном до снимка).
   */
  read?: 'fail' | 'hold';
}

export interface Dataset {
  tables: Record<string, TableDef>;
  rpc: Record<string, (args: Record<string, unknown>) => unknown>;
}

function parseList(value: string): string[] {
  const inner = value.replace(/^\(/, '').replace(/\)$/, '');
  return splitTopLevel(inner).map((s) => s.replace(/^"(.*)"$/, '$1'));
}

const escapeRegExp = (ch: string) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** LIKE/ILIKE: % — любая подстрока, _ — один символ, `\%` и `\_` — сами символы (так экранирует escapeLike витрины). */
function likeToRegExp(pattern: string): RegExp {
  let source = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i]!;
    if (ch === '\\' && i + 1 < pattern.length) source += escapeRegExp(pattern[(i += 1)]!);
    else if (ch === '%') source += '.*';
    else if (ch === '_') source += '.';
    else source += escapeRegExp(ch);
  }
  return new RegExp(`^${source}$`, 'is');
}

function compare(a: unknown, b: string): number {
  if (typeof a === 'number') return a - Number(b);
  return String(a).localeCompare(b);
}

function matchOne(value: unknown, op: string, expected: string): boolean {
  switch (op) {
    case 'eq':
      return String(value) === expected;
    case 'neq':
      return String(value) !== expected;
    case 'in':
      return parseList(expected).includes(String(value));
    case 'is':
      if (expected === 'null') return value === null || value === undefined;
      return value === (expected === 'true');
    case 'like':
    case 'ilike':
      return typeof value === 'string' && likeToRegExp(expected).test(value);
    case 'gt':
      return value != null && compare(value, expected) > 0;
    case 'gte':
      return value != null && compare(value, expected) >= 0;
    case 'lt':
      return value != null && compare(value, expected) < 0;
    case 'lte':
      return value != null && compare(value, expected) <= 0;
    default:
      throw new Error(`оператор «${op}» не поддержан разбором PostgREST в харнессе`);
  }
}

export function matchesFilter(row: Row, f: Filter): boolean {
  const hit = matchOne(row[f.column.includes('.') ? f.column.slice(f.column.indexOf('.') + 1) : f.column], f.op, f.value);
  return f.negate ? !hit : hit;
}

function pick(row: Row, columns: string[]): Row {
  if (columns.length === 0 || columns.includes('*')) return { ...row };
  return Object.fromEntries(columns.filter((c) => c in row).map((c) => [c, row[c]]));
}

function compareRows(a: Row, b: Row, order: PostgrestRequest['order']): number {
  for (const { column, desc } of order) {
    const x = a[column];
    const y = b[column];
    if (x === y) continue;
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    const diff = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    if (diff !== 0) return desc ? -diff : diff;
  }
  return 0;
}

export interface Selection {
  rows: Row[];
  /** Сколько строк подошло до limit/offset (для Content-Range и count). */
  total: number;
}

/**
 * Вложения строки на одном уровне и, рекурсивно, ниже. Фильтры приходят с путём ОТНОСИТЕЛЬНО этого уровня (`alias.столбец` или
 * `alias.вложение.столбец`), как у PostgREST: фильтр сужает строки своего вложения, а при `!inner` вложение без подходящих строк убирает
 * строку выше (на любой глубине). Все фильтры одного вложения применяются к одной и той же строке (И), как условия одного соединения.
 * Возвращает false, если строка выпала из-за `!inner`.
 */
function embedInto(row: Row, result: Row, embeds: EmbedSpec[], relations: Record<string, RelationDef> | undefined, filters: Filter[], req: PostgrestRequest): boolean {
  for (const embed of embeds) {
    const relation = relations?.[embed.rel];
    if (!relation) throw new UnmockedRequestError(req.method, req.path, `связь «${embed.rel}» не описана в fixtures.ts`);
    const prefix = `${embed.alias}.`;
    const own = filters.filter((f) => f.column.startsWith(prefix)).map((f) => ({ ...f, column: f.column.slice(prefix.length) }));
    const direct = own.filter((f) => !f.column.includes('.'));
    const deeper = own.filter((f) => f.column.includes('.'));
    const nested = parseSelect(embed.columns.join(','));
    const related: Row[] = [];
    for (const r of relation.resolve(row, embed.alias)) {
      if (!direct.every((f) => matchesFilter(r, f))) continue;
      const shaped = pick(r, nested.columns);
      if (!embedInto(r, shaped, nested.embeds, relation.relations, deeper, req)) continue;
      related.push(shaped);
    }
    if (embed.inner && related.length === 0) return false;
    result[embed.alias] = relation.many ? related : (related[0] ?? null);
  }
  return true;
}

/** Применяет фильтры, вложения, сортировку и постраничность к таблице набора данных. */
export function selectRows(def: TableDef, req: PostgrestRequest): Selection {
  const topFilters = req.filters.filter((f) => !f.column.includes('.'));
  const spec = parseSelect(req.select);
  const sorted = def.rows.filter((r) => topFilters.every((f) => matchesFilter(r, f))).sort((a, b) => compareRows(a, b, req.order));
  const out: Row[] = [];
  for (const row of sorted) {
    const result = pick(row, spec.columns);
    if (embedInto(row, result, spec.embeds, def.relations, req.filters, req)) out.push(result);
  }
  const start = req.offset;
  return { rows: req.limit === null ? out.slice(start) : out.slice(start, start + req.limit), total: out.length };
}

// ---- ответы ---------------------------------------------------------------------------------

export interface MockResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
  /** Не отвечать, пока `run.ts` не отпустит запрос (состояние «идёт сохранение» на снимке). */
  hold?: boolean;
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

export function errorResponse(status: number, message: string, code = 'MOCK_ERROR', details: string | null = null): MockResponse {
  return { status, headers: { ...JSON_HEADERS }, body: JSON.stringify({ code, message, details, hint: null }) };
}

export function buildListResponse(req: PostgrestRequest, selection: Selection): MockResponse {
  const { rows, total } = selection;
  const headers: Record<string, string> = { ...JSON_HEADERS };
  if (req.count || req.method === 'HEAD') {
    headers['content-range'] = rows.length > 0 && req.method !== 'HEAD' ? `${req.offset}-${req.offset + rows.length - 1}/${total}` : `*/${total}`;
  }
  if (req.method === 'HEAD') return { status: 200, headers, body: '' };
  if (req.wantObject) {
    if (rows.length !== 1) {
      return errorResponse(406, 'Cannot coerce the result to a single JSON object', 'PGRST116', `The result contains ${rows.length} rows`);
    }
    return { status: 200, headers, body: JSON.stringify(rows[0]) };
  }
  return { status: 200, headers, body: JSON.stringify(rows) };
}

/** RPC: значение как есть (скаляр, объект или массив). */
export function buildRpcResponse(value: unknown): MockResponse {
  return { status: 200, headers: { ...JSON_HEADERS }, body: JSON.stringify(value) };
}

/** Единая точка: запрос → ответ по набору данных, либо UnmockedRequestError. */
export function answerPostgrest(dataset: Dataset, req: PostgrestRequest): MockResponse {
  if (req.kind === 'rpc') {
    const fn = dataset.rpc[req.name];
    if (!fn) throw new UnmockedRequestError(req.method, req.path, `RPC «${req.name}» не описана в fixtures.ts`);
    const args = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const result = fn(args);
    if (result instanceof RpcRefusal) return errorResponse(400, result.code, 'P0001', JSON.stringify(result.details));
    return buildRpcResponse(result);
  }
  const def = dataset.tables[req.name];
  if (req.method === 'PATCH') return answerPatch(def, req);
  if (req.method === 'POST') return answerPost(def, req);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    throw new UnmockedRequestError(req.method, req.path, 'запись не подменяется: харнесс подменяет только чтение, PATCH (write) и POST (insert) таблиц, описанных в fixtures.ts');
  }
  if (!def) throw new UnmockedRequestError(req.method, req.path, `таблица «${req.name}» не описана в fixtures.ts`);
  if (def.read === 'fail') return errorResponse(500, 'Сервер не отвечает', 'UI_SHOTS_FORCED_ERROR');
  const listed = buildListResponse(req, selectRows(def, req));
  return def.read === 'hold' ? { ...listed, hold: true } : listed;
}

/** PATCH: строки меняются только в памяти харнесса; ответ — как у PostgREST (представление или 204). */
function answerPatch(def: TableDef | undefined, req: PostgrestRequest): MockResponse {
  if (!def) throw new UnmockedRequestError(req.method, req.path, `таблица «${req.name}» не описана в fixtures.ts`);
  if (!def.write) {
    throw new UnmockedRequestError(req.method, req.path, `запись в «${req.name}» не подменяется: добавьте write в fixtures.ts, если экран должен её делать`);
  }
  if (def.write === 'fail') return errorResponse(500, 'Сервер не отвечает', 'UI_SHOTS_FORCED_ERROR');
  const patch = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? (req.body as Row) : {};
  const topFilters = req.filters.filter((f) => !f.column.includes('.'));
  const matched = def.rows.filter((r) => topFilters.every((f) => matchesFilter(r, f)));
  for (const row of matched) Object.assign(row, patch);
  const response = req.returnRepresentation
    ? buildListResponse(req, selectRows({ ...def, rows: matched }, { ...req, filters: [], order: [], limit: null, offset: 0 }))
    : { status: 204, headers: {}, body: '' };
  return def.write === 'hold' ? { ...response, hold: true } : response;
}

let insertSeq = 0;

/** POST: строки добавляются только в память харнесса; ответ — как у PostgREST (201 с представлением или пустой). */
function answerPost(def: TableDef | undefined, req: PostgrestRequest): MockResponse {
  if (!def) throw new UnmockedRequestError(req.method, req.path, `таблица «${req.name}» не описана в fixtures.ts`);
  if (!def.insert) {
    throw new UnmockedRequestError(req.method, req.path, `запись не подменяется: вставка в «${req.name}» не описана, добавьте insert в fixtures.ts, если экран должен её делать`);
  }
  if (def.insert === 'fail') return errorResponse(500, 'Сервер не отвечает', 'UI_SHOTS_FORCED_ERROR');
  const list = Array.isArray(req.body) ? req.body : req.body && typeof req.body === 'object' ? [req.body] : [];
  const created: Row[] = list.map((raw) => {
    insertSeq += 1;
    return {
      id: `a0000000-0000-4000-8000-${String(insertSeq).padStart(12, '0')}`,
      created_at: '2026-12-03T09:00:00.000Z',
      updated_at: '2026-12-03T09:00:00.000Z',
      ...(raw as Row),
    };
  });
  def.rows.push(...created);
  if (!req.returnRepresentation) return { status: 201, headers: {}, body: '' };
  const shown = buildListResponse(req, selectRows({ ...def, rows: created }, { ...req, filters: [], order: [], limit: null, offset: 0 }));
  return { ...shown, status: shown.status === 200 ? 201 : shown.status };
}
