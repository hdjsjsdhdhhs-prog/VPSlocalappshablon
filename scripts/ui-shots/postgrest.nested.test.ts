// Вложение во вложение и фильтры по пути `псевдоним.связь.столбец` (0052): так витрина спрашивает каталог по складу. Правила — настоящего PostgREST:
// фильтр сужает строки СВОЕГО вложения; при `!inner` вложение без подходящих строк убирает строку выше, на любой глубине; фильтры одного
// вложения действуют на одну и ту же строку. Запрос витрины сверен с настоящим PostgREST на CI-стеке (tests/integration/storefront-warehouse-catalog.test.ts).
import { describe, expect, it } from 'vitest';
import { parsePostgrestRequest, parseSelect, selectRows, UnmockedRequestError, type Row, type TableDef } from './postgrest.ts';

const BASE = 'http://127.0.0.1:54399/rest/v1';
const get = (path: string) => parsePostgrestRequest('GET', `${BASE}${path}`, {}, null);

const products: Row[] = [
  { id: 'a', name: 'A', sort: 1 },
  { id: 'b', name: 'B', sort: 2 },
  { id: 'c', name: 'C', sort: 3 },
  { id: 'd', name: 'D', sort: 4 },
];
const variants: Row[] = [
  { id: 'a1', product: 'a', is_active: true, status: 'in_stock' },
  { id: 'a2', product: 'a', is_active: true, status: 'in_stock' },
  { id: 'b1', product: 'b', is_active: true, status: 'in_stock' },
  { id: 'c1', product: 'c', is_active: true, status: 'in_stock' },
  { id: 'd1', product: 'd', is_active: false, status: 'in_stock' },
];
const stock: Row[] = [
  { variant: 'a1', wh: 'w1', st: 'in_stock' },
  { variant: 'a1', wh: 'w2', st: 'out_of_stock' },
  { variant: 'a2', wh: 'w2', st: 'low_stock' },
  { variant: 'b1', wh: 'w1', st: 'in_stock' },
  { variant: 'd1', wh: 'w1', st: 'in_stock' },
];

const table: TableDef = {
  rows: products,
  relations: {
    product_variants: {
      many: true,
      resolve: (p) => variants.filter((v) => v.product === p.id),
      relations: { variant_stock: { many: true, resolve: (v) => stock.filter((s) => s.variant === v.id) } },
    },
  },
};

// Тот же вид запроса, что шлёт витрина при выбранном складе (имена столбцов упрощены).
const LIST =
  '/products?select=id%2Cproduct_variants(id%2Cstatus%2Cwstock:variant_stock(wh%2Cst))%2Cin_stock:product_variants!inner(id%2Cvariant_stock!inner(st))';
const listAt = (wh: string) =>
  `${LIST}&in_stock.is_active=eq.true&in_stock.variant_stock.wh=eq.${wh}&in_stock.variant_stock.st=neq.out_of_stock&product_variants.wstock.wh=eq.${wh}&order=sort.asc`;

const ids = (rows: Row[]) => rows.map((r) => r.id);

describe('parseSelect: вложение во вложение остаётся одной строкой столбцов вложения', () => {
  it('столбцы и вложения вложенного уровня разбираются тем же разбором', () => {
    const spec = parseSelect('id,in_stock:product_variants!inner(id,variant_stock!inner(st))');
    const embed = spec.embeds[0]!;
    expect(embed).toMatchObject({ alias: 'in_stock', rel: 'product_variants', inner: true });
    const nested = parseSelect(embed.columns.join(','));
    expect(nested.columns).toEqual(['id']);
    expect(nested.embeds).toEqual([{ alias: 'variant_stock', rel: 'variant_stock', inner: true, columns: ['st'] }]);
  });
});

describe('selectRows: каталог по складу (вложенные вложения и фильтры по пути)', () => {
  it('склад 1: товары с вариантом, у которого есть НЕнулевая строка на этом складе', () => {
    const { rows } = selectRows(table, get(listAt('w1')));
    // A (a1 на w1), B (b1 на w1); C — нигде; D — единственный вариант неактивен.
    expect(ids(rows)).toEqual(['a', 'b']);
  });

  it('склад 2: только A — у a1 там нулевая строка (отсеивается), у a2 — «мало»', () => {
    const { rows } = selectRows(table, get(listAt('w2')));
    expect(ids(rows)).toEqual(['a']);
  });

  it('склад, где ничего нет, даёт пустой список', () => {
    expect(selectRows(table, get(listAt('w9'))).rows).toEqual([]);
  });

  it('фильтр по складу во вложении БЕЗ !inner сужает только строки склада: варианты остаются все', () => {
    const { rows } = selectRows(table, get(listAt('w2')));
    const a = rows[0]!;
    expect((a.product_variants as Row[]).map((v) => v.id)).toEqual(['a1', 'a2']);
    expect((a.product_variants as Row[]).map((v) => v.wstock)).toEqual([[{ wh: 'w2', st: 'out_of_stock' }], [{ wh: 'w2', st: 'low_stock' }]]);
    const b = selectRows(table, get(listAt('w1'))).rows.find((r) => r.id === 'b')!;
    expect((b.product_variants as Row[]).map((v) => v.wstock)).toEqual([[{ wh: 'w1', st: 'in_stock' }]]);
  });

  it('вариант без строки на складе остаётся с пустым списком строк (разрежённая таблица)', () => {
    const { rows } = selectRows(table, get(listAt('w1')));
    const a = rows.find((r) => r.id === 'a')!;
    expect((a.product_variants as Row[]).map((v) => [v.id, v.wstock])).toEqual([
      ['a1', [{ wh: 'w1', st: 'in_stock' }]],
      ['a2', []],
    ]);
  });

  it('вложенное вложение алиаса фильтра в ответ попадает в том виде, как выбрано (только запрошенные столбцы)', () => {
    const { rows } = selectRows(table, get(listAt('w1')));
    expect(rows[0]!.in_stock).toEqual([{ id: 'a1', variant_stock: [{ st: 'in_stock' }] }]);
  });

  it('два фильтра одного вложения действуют на ОДНУ строку: «склад 2 И не нулевой» — это не «где-то склад 2, где-то не нулевой»', () => {
    // a1: на w1 строка in_stock, на w2 — out_of_stock. Условия «wh = w2» и «st ≠ out_of_stock» одной строке не удовлетворяет ни одна у a1.
    const { rows } = selectRows(table, get(listAt('w2')));
    expect((rows[0]!.in_stock as Row[]).map((v) => v.id)).toEqual(['a2']);
  });

  it('постраничность и сортировка работают после отбора: страница не «пустеет» от вложенного фильтра', () => {
    const page = selectRows(table, get(`${listAt('w1')}&limit=1&offset=1`));
    expect(ids(page.rows)).toEqual(['b']);
    expect(page.total).toBe(2);
  });
});

describe('selectRows: без вложения во вложение всё как раньше', () => {
  it('прежний вид запроса витрины: фильтр по столбцу вложения', () => {
    const { rows } = selectRows(table, get('/products?select=id%2Cin_stock:product_variants!inner(id)&in_stock.status=neq.out_of_stock&in_stock.is_active=eq.true&order=sort.asc'));
    expect(ids(rows)).toEqual(['a', 'b', 'c']);
  });

  it('вложенное вложение, которого нет у связи, — «не подменено», а не тихий пропуск', () => {
    const bare: TableDef = { rows: products, relations: { product_variants: { many: true, resolve: (p) => variants.filter((v) => v.product === p.id) } } };
    expect(() => selectRows(bare, get('/products?select=id%2Cin_stock:product_variants!inner(id%2Cvariant_stock!inner(st))'))).toThrow(UnmockedRequestError);
    expect(() => selectRows(bare, get('/products?select=id%2Cin_stock:product_variants!inner(id%2Cvariant_stock!inner(st))'))).toThrow(/variant_stock/);
  });
});
