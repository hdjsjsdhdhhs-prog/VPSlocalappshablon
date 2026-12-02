import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { publicFunctionsBaseUrl } from './public-url.ts';

const envOf = (vars: Record<string, string>) => (name: string) => vars[name];
const FUNCTIONS_DIR = join(process.cwd(), 'supabase', 'functions');

describe('publicFunctionsBaseUrl', () => {
  it('self-hosted: the public HTTPS URL wins over the internal gateway address', () => {
    const env = envOf({ SUPABASE_URL: 'http://api-gw:8000', SUPABASE_PUBLIC_URL: 'https://api.example.com' });
    expect(publicFunctionsBaseUrl(env)).toBe('https://api.example.com/functions/v1');
  });

  it('normalises trailing slashes and whitespace', () => {
    expect(publicFunctionsBaseUrl(envOf({ SUPABASE_PUBLIC_URL: ' https://api.example.com/// ' }))).toBe('https://api.example.com/functions/v1');
  });

  it('falls back to SUPABASE_URL only when no public URL is configured (local CLI stack)', () => {
    expect(publicFunctionsBaseUrl(envOf({ SUPABASE_URL: 'http://kong:8000/' }))).toBe('http://kong:8000/functions/v1');
    expect(publicFunctionsBaseUrl(envOf({ SUPABASE_URL: 'http://kong:8000', SUPABASE_PUBLIC_URL: '' }))).toBe('http://kong:8000/functions/v1');
  });

  it('returns "" (webhook not configured) for nothing, junk, non-http schemes, credentials, query or fragment', () => {
    for (const value of [undefined, '', '   ', 'api.example.com', 'ftp://api.example.com', 'javascript:alert(1)', 'https://u:p@api.example.com', 'https://api.example.com?x=1', 'https://api.example.com#f']) {
      const vars: Record<string, string> = {};
      if (value !== undefined) vars.SUPABASE_PUBLIC_URL = value;
      expect(publicFunctionsBaseUrl(envOf(vars)), String(value)).toBe('');
    }
  });

  it('an invalid public URL never silently falls back to the internal address', () => {
    const env = envOf({ SUPABASE_URL: 'http://api-gw:8000', SUPABASE_PUBLIC_URL: 'not a url' });
    expect(publicFunctionsBaseUrl(env)).toBe('');
  });
});

// The Edge Functions cannot be imported by vitest (Deno.serve), so the wiring is pinned as source text: both functions
// that register or serve the Telegram webhook must derive the base URL from the helper, never from SUPABASE_URL alone.
describe('webhook URL wiring of the Edge Functions', () => {
  for (const fn of ['bot-connection', 'telegram-webhook']) {
    it(`${fn} builds the functions base URL with publicFunctionsBaseUrl (SUPABASE_PUBLIC_URL)`, () => {
      const src = readFileSync(join(FUNCTIONS_DIR, fn, 'index.ts'), 'utf8');
      expect(src).toContain("from '../_shared/public-url.ts'");
      expect(src).toMatch(/functionsBaseUrl:\s*publicFunctionsBaseUrl\(/);
      expect(src).not.toMatch(/SUPABASE_URL['"]\)[^\n]*\/functions\/v1/);
      expect(src).not.toMatch(/\$\{supabaseUrl[^}]*\}\/functions\/v1/);
    });
  }
});
