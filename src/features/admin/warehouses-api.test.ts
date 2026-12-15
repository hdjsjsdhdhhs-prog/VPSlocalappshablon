import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WAREHOUSE_COLUMNS } from '@/domain/warehouses';

type Chain = Array<[string, unknown[]]>;
const state = vi.hoisted(() => ({
  from: [] as Array<{ table: string; chain: Array<[string, unknown[]]> }>,
  rpc: [] as Array<{ name: string; args: unknown }>,
  tableResult: { data: null, error: null } as { data: unknown; error: { message: string } | null },
  rpcResult: { data: null, error: null } as { data: unknown; error: { message: string; details?: string | null } | null },
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const entry = { table, chain: [] as Chain };
      state.from.push(entry);
      const proxy: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order']) {
        proxy[m] = (...args: unknown[]) => {
          entry.chain.push([m, args]);
          return proxy;
        };
      }
      proxy.then = (resolve: (v: unknown) => void) => resolve(state.tableResult);
      return proxy;
    },
    rpc: (name: string, args: unknown) => {
      state.rpc.push({ name, args });
      return Promise.resolve(state.rpcResult);
    },
  },
}));

const {
  addVariantWarehouseStock,
  deleteWarehouse,
  fetchWarehouses,
  fetchWarehouseStock,
  parseWarehouseErrorDetails,
  reorderWarehouses,
  setMultiWarehouse,
  setVariantWarehouseStock,
  setWarehouseActive,
  transferVariantStock,
  upsertWarehouse,
  WarehouseError,
} = await import('./warehouses-api');
const { describeWarehouseError } = await import('./warehouses-form');

const row = (over: Record<string, unknown> = {}) => ({
  id: 'w1',
  shop_id: 's1',
  name: 'Основной склад',
  address: null,
  description: null,
  sort_order: 0,
  is_active: true,
  ...over,
});

const refuse = (message: string, details: string | null = null) => {
  state.rpcResult = { data: null, error: { message, details } };
};

beforeEach(() => {
  state.from.length = 0;
  state.rpc.length = 0;
  state.tableResult = { data: [], error: null };
  state.rpcResult = { data: {}, error: null };
});

describe('fetchWarehouses', () => {
  it('reads the granted columns of the shop, in order, and never a star or a timestamp', async () => {
    state.tableResult = { data: [row()], error: null };
    await fetchWarehouses('s1');
    expect(state.from).toHaveLength(1);
    expect(state.from[0]!.table).toBe('shop_warehouses');
    expect(state.from[0]!.chain).toEqual([
      ['select', [WAREHOUSE_COLUMNS]],
      ['eq', ['shop_id', 's1']],
      ['order', ['sort_order', { ascending: true }]],
      ['order', ['id', { ascending: true }]],
    ]);
    const columns = String((state.from[0]!.chain[0]![1] as string[])[0]);
    expect(columns).not.toContain('*');
    expect(columns).not.toMatch(/created_at|updated_at/);
  });

  it('does not filter by is_active: the admin sees the disabled warehouses too', async () => {
    await fetchWarehouses('s1');
    expect(state.from[0]!.chain.some(([m, args]) => m === 'eq' && args[0] === 'is_active')).toBe(false);
  });

  it('returns parsed warehouses; a bad row does not fail the list', async () => {
    state.tableResult = { data: [row({ id: 'b', sort_order: 1 }), { nonsense: true }, row({ id: 'a', sort_order: 0, address: 'ул. 1' })], error: null };
    const list = await fetchWarehouses('s1');
    expect(list.map((w) => w.id)).toEqual(['a', 'b']);
    expect(list[0]).toMatchObject({ address: 'ул. 1', isActive: true, shopId: 's1' });
  });

  it('an empty answer is an empty list; a failed request throws', async () => {
    state.tableResult = { data: null, error: null };
    expect(await fetchWarehouses('s1')).toEqual([]);
    state.tableResult = { data: null, error: { message: 'permission denied' } };
    await expect(fetchWarehouses('s1')).rejects.toThrow('permission denied');
  });
});

describe('fetchWarehouseStock', () => {
  it('calls admin_variant_warehouse_stock for the shop and parses the rows', async () => {
    state.rpcResult = {
      data: [
        { variant_id: 'v1', warehouse_id: 'w1', quantity: 4 },
        { variant_id: 'v1', warehouse_id: 'w2', quantity: 'x' },
        null,
      ],
      error: null,
    };
    expect(await fetchWarehouseStock('s1')).toEqual([{ variant_id: 'v1', warehouse_id: 'w1', quantity: 4 }]);
    expect(state.rpc).toEqual([{ name: 'admin_variant_warehouse_stock', args: { p_shop_id: 's1' } }]);
  });

  it('a refusal becomes a WarehouseError with the code', async () => {
    refuse('shop_not_found');
    await expect(fetchWarehouseStock('s1')).rejects.toMatchObject({ name: 'WarehouseError', code: 'shop_not_found' });
  });
});

describe('setMultiWarehouse', () => {
  it('calls admin_set_multi_warehouse with the shop and the flag', async () => {
    state.rpcResult = { data: { shop_id: 's1', multi_warehouse: true, changed: true }, error: null };
    expect(await setMultiWarehouse('s1', true)).toEqual({ shopId: 's1', multiWarehouse: true, changed: true });
    expect(state.rpc).toEqual([{ name: 'admin_set_multi_warehouse', args: { p_shop_id: 's1', p_enabled: true } }]);
  });

  it('reports a repeat of the current state as unchanged', async () => {
    state.rpcResult = { data: { shop_id: 's1', multi_warehouse: false, changed: false }, error: null };
    expect(await setMultiWarehouse('s1', false)).toEqual({ shopId: 's1', multiWarehouse: false, changed: false });
  });

  it('falls back to the requested flag when the answer does not say', async () => {
    state.rpcResult = { data: null, error: null };
    expect(await setMultiWarehouse('s1', true)).toEqual({ shopId: 's1', multiWarehouse: true, changed: true });
  });

  it('open_warehouse_orders carries the number of open orders', async () => {
    refuse('open_warehouse_orders', '{"count": 3}');
    const error = await setMultiWarehouse('s1', false).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WarehouseError);
    expect(error).toMatchObject({ code: 'open_warehouse_orders', details: { count: 3 } });
    const { code, details } = error as InstanceType<typeof WarehouseError>;
    expect(describeWarehouseError(code, details)).toBe('Есть 3 открытых заказа со склада. Завершите или отмените их.');
  });
});

describe('upsertWarehouse', () => {
  const saved = { id: 'w9', shop_id: 's1', name: 'Склад на Ленина', address: 'Ленина, 5', description: 'Пн–Пт', sort_order: 2, is_active: true };

  it('creates with a null id and sends the trimmed draft; empty address and hours go as empty text', async () => {
    state.rpcResult = { data: saved, error: null };
    await upsertWarehouse('s1', null, { name: '  Склад на Ленина ', address: '   ', description: '' });
    expect(state.rpc).toEqual([
      {
        name: 'admin_upsert_warehouse',
        args: { p_shop_id: 's1', p_warehouse_id: null, p_name: 'Склад на Ленина', p_address: '', p_description: '' },
      },
    ]);
  });

  it('changes an existing warehouse by its id and returns the saved one', async () => {
    state.rpcResult = { data: saved, error: null };
    const result = await upsertWarehouse('s1', 'w9', { name: 'Склад на Ленина', address: ' Ленина, 5 ', description: 'Пн–Пт' });
    expect(state.rpc[0]!.args).toEqual({
      p_shop_id: 's1',
      p_warehouse_id: 'w9',
      p_name: 'Склад на Ленина',
      p_address: 'Ленина, 5',
      p_description: 'Пн–Пт',
    });
    expect(result).toEqual({ id: 'w9', shopId: 's1', name: 'Склад на Ленина', address: 'Ленина, 5', description: 'Пн–Пт', sortOrder: 2, isActive: true });
  });

  it('an unusable answer is an error, not a made-up warehouse', async () => {
    state.rpcResult = { data: { ok: true }, error: null };
    await expect(upsertWarehouse('s1', null, { name: 'А', address: '', description: '' })).rejects.toThrow('Пустой ответ сервера');
  });

  it.each([
    ['warehouse_name_taken', 'Склад с таким названием уже есть.'],
    ['warehouse_limit', 'Больше пяти складов нельзя.'],
  ])('%s keeps its code, so the window can show the text', async (code, text) => {
    refuse(code, code === 'warehouse_limit' ? '{"max": 5}' : null);
    const error = (await upsertWarehouse('s1', null, { name: 'А', address: '', description: '' }).catch((e: unknown) => e)) as InstanceType<typeof WarehouseError>;
    expect(error.code).toBe(code);
    expect(describeWarehouseError(error.code, error.details)).toBe(text);
  });
});

describe('one-argument and list functions', () => {
  it('setWarehouseActive', async () => {
    await setWarehouseActive('w1', false);
    expect(state.rpc).toEqual([{ name: 'admin_set_warehouse_active', args: { p_warehouse_id: 'w1', p_active: false } }]);
  });

  it('setWarehouseActive: last_active_warehouse', async () => {
    refuse('last_active_warehouse');
    await expect(setWarehouseActive('w1', false)).rejects.toMatchObject({ code: 'last_active_warehouse', details: {} });
  });

  it('deleteWarehouse (the function returns nothing)', async () => {
    state.rpcResult = { data: null, error: null };
    await expect(deleteWarehouse('w1')).resolves.toBeUndefined();
    expect(state.rpc).toEqual([{ name: 'admin_delete_warehouse', args: { p_warehouse_id: 'w1' } }]);
  });

  it.each(['warehouse_in_use', 'warehouse_has_stock'])('deleteWarehouse: %s', async (code) => {
    refuse(code);
    await expect(deleteWarehouse('w1')).rejects.toMatchObject({ code });
  });

  it('reorderWarehouses sends a copy of the ids in the given order', async () => {
    const ids = ['b', 'a', 'c'];
    state.rpcResult = { data: null, error: null };
    await reorderWarehouses('s1', ids);
    expect(state.rpc).toEqual([{ name: 'admin_reorder_warehouses', args: { p_shop_id: 's1', p_warehouse_ids: ['b', 'a', 'c'] } }]);
    expect((state.rpc[0]!.args as { p_warehouse_ids: string[] }).p_warehouse_ids).not.toBe(ids);
  });
});

describe('stock functions', () => {
  it('setVariantWarehouseStock sends the batch and returns the new total', async () => {
    state.rpcResult = { data: { id: 'v1', stock_quantity: 54, quantities: { w1: 40, w2: 14 } }, error: null };
    expect(await setVariantWarehouseStock('v1', { w1: 40, w2: 14 })).toEqual({ variantId: 'v1', stockQuantity: 54 });
    expect(state.rpc).toEqual([{ name: 'admin_set_variant_warehouse_stock', args: { p_variant_id: 'v1', p_quantities: { w1: 40, w2: 14 } } }]);
  });

  it('addVariantWarehouseStock', async () => {
    state.rpcResult = { data: { id: 'v1', warehouse_id: 'w1', quantity: 15, stock_quantity: 15 }, error: null };
    expect(await addVariantWarehouseStock('v1', 'w1', 5)).toEqual({ variantId: 'v1', stockQuantity: 15 });
    expect(state.rpc).toEqual([{ name: 'admin_add_variant_warehouse_stock', args: { p_variant_id: 'v1', p_warehouse_id: 'w1', p_delta: 5 } }]);
  });

  it('transferVariantStock', async () => {
    state.rpcResult = { data: { id: 'v1', stock_quantity: 20 }, error: null };
    expect(await transferVariantStock('v1', 'w1', 'w2', 4)).toEqual({ variantId: 'v1', stockQuantity: 20 });
    expect(state.rpc).toEqual([{ name: 'admin_transfer_variant_stock', args: { p_variant_id: 'v1', p_from: 'w1', p_to: 'w2', p_quantity: 4 } }]);
  });

  it('a missing total in the answer is 0, not a crash', async () => {
    state.rpcResult = { data: null, error: null };
    expect(await transferVariantStock('v1', 'w1', 'w2', 1)).toEqual({ variantId: 'v1', stockQuantity: 0 });
  });

  it('insufficient_stock carries how many are available', async () => {
    refuse('insufficient_stock', '{"available": 7}');
    const error = (await transferVariantStock('v1', 'w1', 'w2', 9).catch((e: unknown) => e)) as InstanceType<typeof WarehouseError>;
    expect(error).toMatchObject({ code: 'insufficient_stock', details: { available: 7 } });
    expect(describeWarehouseError(error.code, error.details)).toBe('На складе только 7 шт.');
  });

  it('use_warehouses etc. keep their code', async () => {
    refuse('multi_warehouse_disabled');
    await expect(addVariantWarehouseStock('v1', 'w1', 1)).rejects.toMatchObject({ code: 'multi_warehouse_disabled' });
  });
});

describe('WarehouseError and its details', () => {
  it('parses the detail of the server error: numbers only, anything else is dropped', () => {
    expect(parseWarehouseErrorDetails('{"count": 2}')).toEqual({ count: 2 });
    expect(parseWarehouseErrorDetails('{"available": 0, "max": 5}')).toEqual({ available: 0, max: 5 });
    expect(parseWarehouseErrorDetails('{"count": "2", "x": null, "ok": 1}')).toEqual({ ok: 1 });
    for (const raw of [null, undefined, '', 'not json', '[1,2]', '"text"', '7', 'null']) {
      expect(parseWarehouseErrorDetails(raw)).toEqual({});
    }
  });

  it('a network failure becomes a WarehouseError whose text is the generic one', async () => {
    refuse('Failed to fetch');
    const error = (await deleteWarehouse('w1').catch((e: unknown) => e)) as InstanceType<typeof WarehouseError>;
    expect(error).toBeInstanceOf(WarehouseError);
    expect(error).toBeInstanceOf(Error);
    expect(describeWarehouseError(error.code, error.details)).toBe('Не удалось выполнить действие. Попробуйте ещё раз.');
  });

  it('defaults to no details', () => {
    expect(new WarehouseError('x').details).toEqual({});
  });
});
