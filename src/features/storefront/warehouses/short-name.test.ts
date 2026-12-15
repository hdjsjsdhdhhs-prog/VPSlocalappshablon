import { describe, expect, it } from 'vitest';
import { shortWarehouseName, WAREHOUSE_NAME_SHORT_MAX } from './short-name';

describe('shortWarehouseName', () => {
  it('takes the name as it is, edge spaces aside', () => {
    expect(shortWarehouseName('  Склад на Заводской ')).toBe('Склад на Заводской');
  });

  it('a name of exactly the limit stays whole; a longer one is cut to the limit with «…»', () => {
    expect(WAREHOUSE_NAME_SHORT_MAX).toBe(60);
    expect(shortWarehouseName('я'.repeat(60))).toBe('я'.repeat(60));
    expect(shortWarehouseName('я'.repeat(61))).toBe(`${'я'.repeat(60)}…`);
  });

  it('cuts by characters, not by halves of a surrogate pair', () => {
    const astral = '\u{1F3ED}';
    const text = shortWarehouseName(astral.repeat(70));
    expect(text).toBe(`${astral.repeat(60)}…`);
    expect(text).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });
});
