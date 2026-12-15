import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchShopBySlug } from './api';

const state = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, columns: [] as string[] }));

vi.mock('@/lib/supabase', () => {
  const chain = {
    select: (columns: string) => {
      state.columns.push(columns);
      return chain;
    },
    eq: () => chain,
    maybeSingle: () => Promise.resolve({ data: state.row, error: null }),
  };
  return { supabase: { from: () => chain } };
});

const row = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'shop-1',
  slug: 'demo',
  name: 'Demo',
  description: '',
  logo_path: null,
  cover_path: null,
  theme_config: {},
  currency: 'RUB',
  mode: 'live',
  status: 'active',
  is_demo: false,
  age_restriction: 0,
  delivery_enabled: true,
  pickup_enabled: false,
  pickup_instructions: '',
  info: {},
  settings: {},
  telegram: {},
  ...extra,
});

describe('fetchShopBySlug: the option «Несколько складов»', () => {
  beforeEach(() => {
    state.columns.length = 0;
  });

  it('asks for the column multi_warehouse together with the old ones', async () => {
    state.row = row({ multi_warehouse: false });
    await fetchShopBySlug('demo');
    expect(state.columns).toHaveLength(1);
    expect(state.columns[0]!.split(', ')).toEqual(
      expect.arrayContaining(['id', 'slug', 'theme_config', 'settings', 'telegram', 'multi_warehouse']),
    );
    expect(state.columns[0]!.endsWith('multi_warehouse')).toBe(true);
  });

  it('true is true', async () => {
    state.row = row({ multi_warehouse: true });
    expect((await fetchShopBySlug('demo')).multiWarehouse).toBe(true);
  });

  it('false is false', async () => {
    state.row = row({ multi_warehouse: false });
    expect((await fetchShopBySlug('demo')).multiWarehouse).toBe(false);
  });

  it.each([[undefined], [null], ['true'], [1], [{}]])('a missing or odd value (%s) is false: only a real true switches the option on', async (value) => {
    state.row = row(value === undefined ? {} : { multi_warehouse: value });
    expect((await fetchShopBySlug('demo')).multiWarehouse).toBe(false);
  });
});
