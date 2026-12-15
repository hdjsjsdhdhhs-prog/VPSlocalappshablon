import { describe, expect, it } from 'vitest';
import { plural } from './plural';

const word = (n: number) => plural(n, 'товар', 'товара', 'товаров');

describe('plural', () => {
  it.each([
    [0, 'товаров'],
    [1, 'товар'],
    [2, 'товара'],
    [4, 'товара'],
    [5, 'товаров'],
    [11, 'товаров'],
    [12, 'товаров'],
    [14, 'товаров'],
    [21, 'товар'],
    [22, 'товара'],
    [25, 'товаров'],
    [101, 'товар'],
    [111, 'товаров'],
  ])('%i → %s', (n, expected) => {
    expect(word(n)).toBe(expected);
  });
});
