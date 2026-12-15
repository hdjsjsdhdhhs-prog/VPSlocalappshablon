import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { _resetCartNotices, dismissCartNotice, setCartFitting, setCartNotice, useCartFitting, useCartNotice } from './cart-notice';

afterEach(_resetCartNotices);

describe('cart notice', () => {
  it('starts empty, shows the text that was set, is replaced by the next one and goes away when dismissed', () => {
    const { result } = renderHook(() => useCartNotice('s1'));
    expect(result.current).toBeNull();
    act(() => setCartNotice('s1', 'первое'));
    expect(result.current).toBe('первое');
    act(() => setCartNotice('s1', 'второе'));
    expect(result.current).toBe('второе');
    act(() => dismissCartNotice('s1'));
    expect(result.current).toBeNull();
  });

  it('is per shop', () => {
    const a = renderHook(() => useCartNotice('s1'));
    const b = renderHook(() => useCartNotice('s2'));
    act(() => setCartNotice('s1', 'только первому'));
    expect(a.result.current).toBe('только первому');
    expect(b.result.current).toBeNull();
  });
});

describe('cart fitting flag', () => {
  it('false by default, true while a fitting runs, per shop', () => {
    const a = renderHook(() => useCartFitting('s1'));
    const b = renderHook(() => useCartFitting('s2'));
    expect(a.result.current).toBe(false);
    act(() => setCartFitting('s1', true));
    expect(a.result.current).toBe(true);
    expect(b.result.current).toBe(false);
    act(() => setCartFitting('s1', false));
    expect(a.result.current).toBe(false);
  });
});
