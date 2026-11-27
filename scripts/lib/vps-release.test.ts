import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { assertBundleTargetsVps, assertDistTargetsVps, assertVpsPublicOrigin, assertVpsReleaseTarget, ORIGINAL_PRODUCTION_REF } from './vps-release';

describe('assertVpsPublicOrigin', () => {
  it('accepts a public https domain and canonicalises it', () => {
    expect(assertVpsPublicOrigin('https://api.shop.example.com', 'API')).toBe('https://api.shop.example.com');
    expect(assertVpsPublicOrigin(' https://API.Shop.Example.com/ ', 'API')).toBe('https://api.shop.example.com');
    expect(assertVpsPublicOrigin('https://api.144-31-234-199.sslip.io', 'API')).toBe('https://api.144-31-234-199.sslip.io');
    expect(assertVpsPublicOrigin('https://api.example.com:443', 'API')).toBe('https://api.example.com');
  });

  it('refuses hosted Supabase (any project), the original production project, poolers and Cloudflare Pages', () => {
    for (const url of [
      `https://${ORIGINAL_PRODUCTION_REF}.supabase.co`,
      'https://abcdefghijklmnopqrst.supabase.co',
      'https://abcdefghijklmnopqrst.supabase.in',
      'https://aws-0-eu.pooler.supabase.com',
      'https://miniappdemo.pages.dev',
      'https://x.workers.dev',
      'https://x.vercel.app',
    ]) {
      expect(() => assertVpsPublicOrigin(url, 'API'), url).toThrow(/hosted|original production/);
    }
  });

  it('refuses the original production ref in any host (even a lookalike)', () => {
    expect(() => assertVpsPublicOrigin(`https://${ORIGINAL_PRODUCTION_REF}.example.com`, 'API')).toThrow(/original production/);
  });

  it('refuses plain http, localhost, Docker-internal names and bare IPs (a webhook must be public HTTPS)', () => {
    expect(() => assertVpsPublicOrigin('http://api.example.com', 'API')).toThrow(/https/);
    expect(() => assertVpsPublicOrigin('http://api-gw:8000', 'API')).toThrow(/https/);
    expect(() => assertVpsPublicOrigin('https://api-gw', 'API')).toThrow(/internal/);
    expect(() => assertVpsPublicOrigin('https://kong', 'API')).toThrow(/internal/);
    expect(() => assertVpsPublicOrigin('https://localhost', 'API')).toThrow(/local/);
    expect(() => assertVpsPublicOrigin('https://db.internal', 'API')).toThrow(/local/);
    expect(() => assertVpsPublicOrigin('https://127.0.0.1', 'API')).toThrow(/IP/);
    expect(() => assertVpsPublicOrigin('https://144.31.234.199', 'API')).toThrow(/IP/);
    expect(() => assertVpsPublicOrigin('https://[::1]', 'API')).toThrow();
  });

  it('refuses credentials, ports, paths, query, fragment, junk and empty values', () => {
    for (const url of ['https://u:p@api.example.com', 'https://api.example.com:8443', 'https://api.example.com/rest', 'https://api.example.com?x=1', 'https://api.example.com#x', 'not a url', '', '   ']) {
      expect(() => assertVpsPublicOrigin(url, 'API'), url).toThrow(/VPS release/);
    }
    expect(() => assertVpsPublicOrigin(undefined, 'API')).toThrow(/not set/);
  });

  it('the error never echoes credentials', () => {
    try {
      assertVpsPublicOrigin('https://user:secret-pass@api.example.com', 'API');
    } catch (e) {
      expect(String(e)).not.toContain('secret-pass');
    }
  });
});

describe('assertVpsReleaseTarget', () => {
  it('needs two different public origins', () => {
    expect(assertVpsReleaseTarget({ appUrl: 'https://app.example.com', apiUrl: 'https://api.example.com' })).toEqual({ app: 'https://app.example.com', api: 'https://api.example.com' });
    expect(() => assertVpsReleaseTarget({ appUrl: 'https://example.com', apiUrl: 'https://example.com' })).toThrow(/different origins/);
    expect(() => assertVpsReleaseTarget({ appUrl: 'https://app.example.com' })).toThrow(/API url is not set/);
    expect(() => assertVpsReleaseTarget({ apiUrl: 'https://api.example.com' })).toThrow(/APP url is not set/);
  });
});

describe('bundle checks', () => {
  const API = 'https://api.example.com';
  it('accepts a bundle that points at the VPS API only', () => {
    expect(() => assertBundleTargetsVps(`fetch("${API}/rest/v1/x")`, API)).not.toThrow();
  });
  it('refuses a bundle without the VPS API, or with any hosted Supabase project / the original ref', () => {
    expect(() => assertBundleTargetsVps('nothing here', API)).toThrow(/does not contain the VPS API origin/);
    expect(() => assertBundleTargetsVps(`${API} https://abcdefghijklmnopqrst.supabase.co`, API)).toThrow(/hosted Supabase project/);
    expect(() => assertBundleTargetsVps(`${API} ${ORIGINAL_PRODUCTION_REF}`, API)).toThrow(/original production/);
    expect(() => assertBundleTargetsVps(`${API} https://placeholder.supabase.co`, API)).toThrow(/hosted Supabase project/);
  });

  const root = mkdtempSync(join(tmpdir(), 'vps-release-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  it('assertDistTargetsVps reads every built file of a dist directory', () => {
    const dist = join(root, 'dist');
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<html></html>');
    writeFileSync(join(dist, 'assets', 'a.js'), `x("${API}")`);
    expect(assertDistTargetsVps(dist, API)).toBe(2);
    writeFileSync(join(dist, 'assets', 'b.js'), 'y("https://abcdefghijklmnopqrst.supabase.co")');
    expect(() => assertDistTargetsVps(dist, API)).toThrow(/hosted Supabase project/);
    const empty = join(root, 'empty');
    mkdirSync(empty);
    expect(() => assertDistTargetsVps(empty, API)).toThrow(/no built files/);
  });
});
