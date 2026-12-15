import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchWarehouseStatuses } from './api';

const calls = vi.hoisted(() => ({ from: vi.fn(), select: vi.fn(), eq: vi.fn(), in: vi.fn(), result: { data: [] as unknown, error: null as { message: string } | null } }));
vi.mock('@/lib/supabase', () => {
  const chain = {
    select: (...a: unknown[]) => (calls.select(...a), chain),
    eq: (...a: unknown[]) => (calls.eq(...a), chain),
    in: (...a: unknown[]) => (calls.in(...a), Promise.resolve(calls.result)),
  };
  return { supabase: { from: (...a: unknown[]) => (calls.from(...a), chain) } };
});

beforeEach(() => {
  for (const f of [calls.from, calls.select, calls.eq, calls.in]) f.mockReset();
  calls.result = { data: [], error: null };
});

describe('fetchWarehouseStatuses', () => {
  it('asks the stock table for the two granted columns only, of one warehouse, for the given variants', async () => {
    calls.result = { data: [{ variant_id: 'a', stock_status: 'in_stock' }], error: null };
    await fetchWarehouseStatuses('w1', ['a', 'b']);
    expect(calls.from).toHaveBeenCalledWith('variant_warehouse_stock');
    expect(calls.select).toHaveBeenCalledExactlyOnceWith('variant_id, stock_status');
    expect(calls.eq).toHaveBeenCalledExactlyOnceWith('warehouse_id', 'w1');
    expect(calls.in).toHaveBeenCalledExactlyOnceWith('variant_id', ['a', 'b']);
  });

  it('answers a record by variant id; a variant with no row is NOT in it', async () => {
    calls.result = { data: [{ variant_id: 'a', stock_status: 'in_stock' }, { variant_id: 'b', stock_status: 'low_stock' }], error: null };
    expect(await fetchWarehouseStatuses('w1', ['a', 'b', 'c'])).toEqual({ a: 'in_stock', b: 'low_stock' });
  });

  it('a value that is not one of the three statuses (or a row without an id) is dropped', async () => {
    calls.result = {
      data: [
        { variant_id: 'a', stock_status: 'plenty' },
        { variant_id: 'b', stock_status: null },
        { variant_id: 7, stock_status: 'in_stock' },
        { variant_id: 'c', stock_status: 'out_of_stock' },
      ],
      error: null,
    };
    expect(await fetchWarehouseStatuses('w1', ['a', 'b', 'c'])).toEqual({ c: 'out_of_stock' });
  });

  it('no variants: no request at all', async () => {
    expect(await fetchWarehouseStatuses('w1', [])).toEqual({});
    expect(calls.from).not.toHaveBeenCalled();
  });

  it('an error of the server is thrown (the caller keeps the cart and says the check failed)', async () => {
    calls.result = { data: null, error: { message: 'boom' } };
    await expect(fetchWarehouseStatuses('w1', ['a'])).rejects.toThrow('boom');
  });
});
