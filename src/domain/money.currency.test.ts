import { describe, expect, it } from 'vitest';
import { SUPPORTED_CURRENCIES, currencySymbol } from './money';

describe('currencySymbol', () => {
  it('writes the ruble as «₽» (not the code «RUB») and the other signs the way the Russian locale does', () => {
    expect(currencySymbol('RUB')).toBe('₽');
    expect(currencySymbol('USD')).toBe('$');
    expect(currencySymbol('EUR')).toBe('€');
  });

  it('gives a non-empty string without «RUB» for the ruble, and never throws for a supported or an unknown code', () => {
    for (const code of SUPPORTED_CURRENCIES) expect(currencySymbol(code).length).toBeGreaterThan(0);
    expect(currencySymbol('RUB')).not.toContain('RUB');
    expect(currencySymbol('not-a-code')).toBe('not-a-code');
  });
});
