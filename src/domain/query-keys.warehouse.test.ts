import { describe, expect, it } from 'vitest';
import { queryKeys } from './query-keys';

const params = { categoryId: 'c-1', search: 'чай' };

describe('storefront keys and the warehouse of the buyer', () => {
  it('without a warehouse the keys are the old ones: undefined, null and an empty id add nothing', () => {
    for (const w of [undefined, null, ''] as const) {
      expect(queryKeys.products('shop-1', params, w)).toEqual(['shop', 'shop-1', 'products', params]);
      expect(queryKeys.product('shop-1', 'p-1', w)).toEqual(['shop', 'shop-1', 'product', 'p-1']);
    }
    expect(queryKeys.products('shop-1', params)).toEqual(['shop', 'shop-1', 'products', params]);
    expect(queryKeys.product('shop-1', 'p-1')).toEqual(['shop', 'shop-1', 'product', 'p-1']);
  });

  it('with a warehouse it is the last element, so another warehouse is another cache entry', () => {
    expect(queryKeys.products('shop-1', params, 'w1')).toEqual(['shop', 'shop-1', 'products', params, 'w1']);
    expect(queryKeys.product('shop-1', 'p-1', 'w1')).toEqual(['shop', 'shop-1', 'product', 'p-1', 'w1']);
    expect(queryKeys.products('shop-1', params, 'w1')).not.toEqual(queryKeys.products('shop-1', params, 'w2'));
    expect(queryKeys.product('shop-1', 'p-1', 'w1')).not.toEqual(queryKeys.product('shop-1', 'p-1', 'w2'));
    expect(queryKeys.products('shop-1', params, 'w1')).not.toEqual(queryKeys.products('shop-1', params));
  });

  it('the shop prefix is kept: an invalidation of the shop reaches the keys of every warehouse', () => {
    expect(queryKeys.products('shop-1', params, 'w1').slice(0, 3)).toEqual(['shop', 'shop-1', 'products']);
    expect(queryKeys.product('shop-1', 'p-1', 'w1').slice(0, 3)).toEqual(['shop', 'shop-1', 'product']);
  });
});
