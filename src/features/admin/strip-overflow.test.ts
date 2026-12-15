import { describe, expect, it } from 'vitest';
import { hasMoreToTheRight } from './strip-overflow';

describe('hasMoreToTheRight', () => {
  it('a strip that fits its window has nothing to hint at', () => {
    expect(hasMoreToTheRight({ scrollWidth: 320, clientWidth: 320, scrollLeft: 0 })).toBe(false);
    expect(hasMoreToTheRight({ scrollWidth: 200, clientWidth: 320, scrollLeft: 0 })).toBe(false);
  });

  it('a longer strip, shown from its start, goes on to the right', () => {
    expect(hasMoreToTheRight({ scrollWidth: 520, clientWidth: 320, scrollLeft: 0 })).toBe(true);
  });

  it('halfway through it still goes on; at its end it does not', () => {
    expect(hasMoreToTheRight({ scrollWidth: 520, clientWidth: 320, scrollLeft: 100 })).toBe(true);
    expect(hasMoreToTheRight({ scrollWidth: 520, clientWidth: 320, scrollLeft: 200 })).toBe(false);
  });

  it('one pixel of rounding is not "more": the last button must not fade for it', () => {
    expect(hasMoreToTheRight({ scrollWidth: 321, clientWidth: 320, scrollLeft: 0 })).toBe(false);
    expect(hasMoreToTheRight({ scrollWidth: 522, clientWidth: 320, scrollLeft: 201.4 })).toBe(false);
    expect(hasMoreToTheRight({ scrollWidth: 323, clientWidth: 320, scrollLeft: 0 })).toBe(true);
  });
});
