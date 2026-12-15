import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WAREHOUSE_COLUMNS } from '@/domain/warehouses';

const state = vi.hoisted(() => ({
  calls: [] as Array<{ table: string; chain: Array<[string, unknown[]]> }>,
  result: { data: [], error: null } as { data: unknown; error: { message: string } | null },
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const entry = { table, chain: [] as Array<[string, unknown[]]> };
      state.calls.push(entry);
      const proxy: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order']) {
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

const { fetchPublicWarehouses } = await import('./api');

const row = (over: Record<string, unknown> = {}) => ({
  id: 'w1',
  shop_id: 's1',
  name: 'Основной склад',
  address: 'ул. Тестовая, 1',
  description: null,
  sort_order: 0,
  is_active: true,
  ...over,
});

beforeEach(() => {
  state.calls.length = 0;
  state.result = { data: [], error: null };
});

describe('fetchPublicWarehouses', () => {
  it('asks for the active warehouses of the shop, public columns only, in order', async () => {
    await fetchPublicWarehouses('s1');
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]!.table).toBe('shop_warehouses');
    expect(state.calls[0]!.chain).toEqual([
      ['select', [WAREHOUSE_COLUMNS]],
      ['eq', ['shop_id', 's1']],
      ['eq', ['is_active', true]],
      ['order', ['sort_order', { ascending: true }]],
      ['order', ['id', { ascending: true }]],
    ]);
    const columns = String((state.calls[0]!.chain[0]![1] as string[])[0]);
    expect(columns).not.toContain('*');
    expect(columns).not.toMatch(/created_at|updated_at/);
  });

  it('parses the rows and drops a malformed one instead of failing', async () => {
    state.result = { data: [row({ id: 'b', sort_order: 1 }), { junk: 1 }, row({ id: 'a' })], error: null };
    const list = await fetchPublicWarehouses('s1');
    expect(list.map((w) => w.id)).toEqual(['a', 'b']);
    expect(list[0]).toMatchObject({ name: 'Основной склад', address: 'ул. Тестовая, 1', description: null, isActive: true });
  });

  it('an empty answer is an empty list (the option is off or the shop is not public)', async () => {
    state.result = { data: [], error: null };
    expect(await fetchPublicWarehouses('s1')).toEqual([]);
    state.result = { data: null, error: null };
    expect(await fetchPublicWarehouses('s1')).toEqual([]);
  });

  it('a failed request throws, so the screen can show its error state', async () => {
    state.result = { data: null, error: { message: 'boom' } };
    await expect(fetchPublicWarehouses('s1')).rejects.toThrow('boom');
  });
});
