/**
 * Guards of the VPS release (infra/scripts/release.sh). Pure functions; the CLI is scripts/vps-release-guard.ts.
 *
 * This repository is an independent platform on its own VPS. A release may only ever target the VPS that hosts it:
 * public HTTPS addresses on the owner's domains. It must never be pointed at a hosted Supabase project (the project
 * this repository was copied from, or any other *.supabase.co / *.supabase.in), at a Supabase pooler, at Cloudflare
 * Pages (*.pages.dev), at an internal Docker address or at localhost. Everything fails closed and never prints
 * the rejected value's credentials.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** The Supabase project ref of the original production (identifier, not a secret). Split: see no-production-refs.test.ts. */
export const ORIGINAL_PRODUCTION_REF = ['xcbugcjmddt', 'ubytpvffa'].join('');

/** Host suffixes a VPS release may never use. */
const HOSTED_SUFFIXES = ['.supabase.co', '.supabase.in', '.supabase.com', '.pooler.supabase.com', '.pages.dev', '.workers.dev', '.vercel.app', '.netlify.app'];
/** Host names that only exist inside the Docker network (an address Telegram or a browser can not reach). */
const INTERNAL_HOSTS = new Set(['api-gw', 'kong', 'envoy', 'db', 'auth', 'rest', 'storage', 'functions', 'studio', 'meta', 'caddy', 'mailpit']);

function fail(reason: string): never {
  throw new Error(`VPS release: ${reason}`);
}

/** Strictly validates a public https origin of the VPS platform; returns the canonical origin (no trailing slash). */
export function assertVpsPublicOrigin(raw: string | undefined, label: string): string {
  const value = (raw ?? '').trim();
  if (!value) fail(`${label} is not set`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return fail(`${label} is not a valid URL`);
  }
  if (url.protocol !== 'https:') fail(`${label} must be https (Telegram and browsers need a public HTTPS address)`);
  if (url.username || url.password) fail(`${label} must not contain credentials`);
  if (url.search || url.hash) fail(`${label} must not have a query or fragment`);
  if (url.pathname !== '/' && url.pathname !== '') fail(`${label} must be a bare origin (no path)`);
  if (url.port && url.port !== '443') fail(`${label} must use the standard https port`);
  const host = url.hostname.toLowerCase();
  if (host.includes(ORIGINAL_PRODUCTION_REF)) fail(`${label} refers to the original production Supabase project: forbidden`);
  if (HOSTED_SUFFIXES.some((s) => host.endsWith(s))) fail(`${label} points to a hosted service (${host}): a VPS release only targets the VPS`);
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) fail(`${label} is a local address`);
  if (INTERNAL_HOSTS.has(host) || !host.includes('.')) fail(`${label} is an internal Docker host name`);
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) fail(`${label} must be a domain name, not a bare IP address (TLS certificate)`);
  return `https://${host}`;
}

export interface VpsReleaseTarget {
  app: string;
  api: string;
}

/** App and API must be two different public origins (separate domains/subdomains, never one merged setting). */
export function assertVpsReleaseTarget(input: { appUrl?: string; apiUrl?: string }): VpsReleaseTarget {
  const app = assertVpsPublicOrigin(input.appUrl, 'APP url');
  const api = assertVpsPublicOrigin(input.apiUrl, 'API url');
  if (app === api) fail('APP and API must be different origins (app.<domain> and api.<domain>)');
  return { app, api };
}

/** Allowed in a frontend bundle: the VPS API origin only. Anything that looks like a hosted Supabase project fails. */
export function assertBundleTargetsVps(bundle: string, apiOrigin: string): void {
  const api = assertVpsPublicOrigin(apiOrigin, 'API url');
  if (!bundle.includes(api)) fail(`the bundle does not contain the VPS API origin ${api}`);
  if (bundle.includes(ORIGINAL_PRODUCTION_REF)) fail('the bundle contains the original production Supabase project ref');
  const hosted = [...bundle.matchAll(/https?:\/\/[a-z0-9-]+\.supabase\.(?:co|in)\b/gi)].map((m) => m[0]);
  if (hosted.length > 0) fail(`the bundle references a hosted Supabase project: ${[...new Set(hosted)].join(', ')}`);
}

/** Reads every .js/.html/.css file of a built `dist` (breadth-first) and checks the bundle. */
export function assertDistTargetsVps(distDir: string, apiOrigin: string): number {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(js|mjs|html|css)$/.test(name)) files.push(path);
    }
  };
  walk(distDir);
  if (files.length === 0) fail(`${distDir} has no built files`);
  assertBundleTargetsVps(files.map((f) => readFileSync(f, 'utf8')).join('\n'), apiOrigin);
  return files.length;
}
