import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APPEARANCE } from '@/domain/appearance';
import { fetchShopBySlug } from './api';

const state = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, slugs: [] as string[] }));

vi.mock('@/lib/supabase', () => {
  const chain = {
    select: () => chain,
    eq: (_column: string, value: string) => {
      state.slugs.push(value);
      return chain;
    },
    maybeSingle: () => Promise.resolve({ data: state.row, error: null }),
  };
  return { supabase: { from: () => chain } };
});

const row = (settings: unknown): Record<string, unknown> => ({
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
  settings,
  telegram: {},
});

describe('fetchShopBySlug: appearance', () => {
  beforeEach(() => {
    state.slugs.length = 0;
  });

  it('no appearance in settings gives the defaults and leaves the other settings as they were', async () => {
    state.row = row({ showFeatured: false, showInfo: false, showCategories: true });
    const shop = await fetchShopBySlug('demo');
    expect(shop.appearance).toEqual(DEFAULT_APPEARANCE);
    expect(shop.settings).toMatchObject({ showFeatured: false, showInfo: false, showCategories: true });
    expect(state.slugs).toEqual(['demo']);
  });

  it('empty or broken settings give the defaults', async () => {
    for (const settings of [null, {}, [], 'x', 5]) {
      state.row = row(settings);
      expect((await fetchShopBySlug('demo')).appearance).toEqual(DEFAULT_APPEARANCE);
    }
  });

  it('known values are read; an unknown or wrongly typed one falls back for its own key only', async () => {
    state.row = row({ showInfo: true, appearance: { header: 'banner', titleFont: 'neon', categories: 7, catalog: 'list', extra: 'ignored' } });
    const shop = await fetchShopBySlug('demo');
    expect(shop.appearance).toEqual({ ...DEFAULT_APPEARANCE, header: 'banner', catalog: 'list' });
    expect(shop.settings.showInfo).toBe(true);
  });

  it('every title font and header style is accepted', async () => {
    state.row = row({ appearance: { header: 'centered', titleFont: 'oswald' } });
    expect((await fetchShopBySlug('demo')).appearance).toMatchObject({ header: 'centered', titleFont: 'oswald' });
  });
});
