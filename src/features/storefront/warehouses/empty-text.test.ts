import { describe, expect, it } from 'vitest';
import { emptyAtWarehouseText, EMPTY_NAME_MAX } from './empty-text';

describe('emptyAtWarehouseText', () => {
  it('no category: «ничего нет»', () => {
    expect(emptyAtWarehouseText('Склад на Заводской', false)).toBe('На складе «Склад на Заводской» пока ничего нет. Выберите другой склад.');
  });

  it('a category: «нет таких товаров»', () => {
    expect(emptyAtWarehouseText('Склад на Заводской', true)).toBe('На складе «Склад на Заводской» пока нет таких товаров. Выберите другой склад.');
  });

  it('the name is taken as it is, edge spaces aside', () => {
    expect(emptyAtWarehouseText('  «Север» & Co  ', false)).toBe('На складе ««Север» & Co» пока ничего нет. Выберите другой склад.');
  });

  it('a name of exactly the limit stays whole; a longer one is cut to the limit with «…»', () => {
    const exact = 'я'.repeat(EMPTY_NAME_MAX);
    expect(emptyAtWarehouseText(exact, false)).toContain(`«${exact}»`);
    const long = 'ж'.repeat(200);
    const text = emptyAtWarehouseText(long, false);
    expect(text).toContain(`«${'ж'.repeat(EMPTY_NAME_MAX)}…»`);
    expect(text).not.toContain('ж'.repeat(EMPTY_NAME_MAX + 1));
  });

  it('a name with characters outside the base plane is cut by characters, not by halves of a pair', () => {
    const astral = '\u{1F3ED}';
    const text = emptyAtWarehouseText(astral.repeat(70), true);
    expect(text).toContain(`«${astral.repeat(EMPTY_NAME_MAX)}…»`);
    expect(text).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });
});
