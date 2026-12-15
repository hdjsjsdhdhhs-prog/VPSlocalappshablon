import { beforeEach, describe, expect, it, vi } from 'vitest';

// Records every call of the query builder so the test can assert exactly which conditions are sent to the server.
type Chain = Array<[string, unknown[]]>;
const state = vi.hoisted(() => ({
  from: [] as Array<{ table: string; chain: Array<[string, unknown[]]> }>,
  result: { data: [] as unknown, error: null as { message: string } | null },
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const entry = { table, chain: [] as Chain };
      state.from.push(entry);
      const proxy: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'in', 'is', 'order', 'limit']) {
        proxy[m] = (...args: unknown[]) => {
          entry.chain.push([m, args]);
          return proxy;
        };
      }
      proxy.then = (resolve: (v: unknown) => void) => resolve(state.result);
      return proxy;
    },
  },
}));

const { fetchAdminOrders } = await import('./api');

const only = () => {
  expect(state.from).toHaveLength(1);
  expect(state.from[0]!.table).toBe('orders');
  return state.from[0]!.chain;
};
const touchesWarehouse = (chain: Chain) => chain.some(([, args]) => args[0] === 'warehouse_id');

beforeEach(() => {
  state.from.length = 0;
  state.result = { data: [], error: null };
});

describe('fetchAdminOrders and the filter «Склад»', () => {
  it('without a warehouse the request is the one it always was: the shop, the newest first, 100 rows, no condition on the warehouse', async () => {
    await fetchAdminOrders('s1', 'all');
    const chain = only();
    expect(chain).toEqual([
      ['select', ['*, order_items(*)']],
      ['eq', ['shop_id', 's1']],
      ['order', ['created_at', { ascending: false }]],
      ['limit', [100]],
    ]);
    expect(touchesWarehouse(chain)).toBe(false);
  });

  it('an explicit undefined is the same as no argument', async () => {
    await fetchAdminOrders('s1', 'active', undefined);
    expect(touchesWarehouse(only())).toBe(false);
  });

  it('the status conditions are unchanged: «active» is three statuses, any other is one', async () => {
    await fetchAdminOrders('s1', 'active');
    expect(only()).toContainEqual(['in', ['status', ['new', 'confirmed', 'ready']]]);
    state.from.length = 0;
    await fetchAdminOrders('s1', 'cancelled');
    expect(only()).toContainEqual(['eq', ['status', 'cancelled']]);
  });

  it('a warehouse id keeps only the orders of that warehouse: eq on warehouse_id', async () => {
    await fetchAdminOrders('s1', 'all', 'w1');
    const chain = only();
    expect(chain).toContainEqual(['eq', ['warehouse_id', 'w1']]);
    expect(chain.filter(([, args]) => args[0] === 'warehouse_id')).toHaveLength(1);
    expect(chain).toContainEqual(['eq', ['shop_id', 's1']]);
  });

  it('«none» keeps only the orders placed without a warehouse: is(warehouse_id, null), never an equality with the text', async () => {
    await fetchAdminOrders('s1', 'all', 'none');
    const chain = only();
    expect(chain).toContainEqual(['is', ['warehouse_id', null]]);
    expect(chain).not.toContainEqual(['eq', ['warehouse_id', 'none']]);
  });

  it('the filter goes together with the status, and the list is still cut at 100 on the server', async () => {
    await fetchAdminOrders('s1', 'new', 'w2');
    const chain = only();
    expect(chain).toContainEqual(['eq', ['status', 'new']]);
    expect(chain).toContainEqual(['eq', ['warehouse_id', 'w2']]);
    expect(chain).toContainEqual(['limit', [100]]);
  });

  it('the rows come back as they are, and a server error is an error', async () => {
    state.result = { data: [{ id: 'o1', warehouse_id: 'w1', warehouse_snapshot: { name: 'Основной склад' }, order_items: [] }], error: null };
    await expect(fetchAdminOrders('s1', 'all', 'w1')).resolves.toEqual([{ id: 'o1', warehouse_id: 'w1', warehouse_snapshot: { name: 'Основной склад' }, order_items: [] }]);
    state.result = { data: null, error: { message: 'boom' } };
    await expect(fetchAdminOrders('s1', 'all', 'w1')).rejects.toThrow('boom');
  });
});
