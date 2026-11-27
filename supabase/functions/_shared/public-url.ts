// Public URLs that leave the server (the Telegram webhook registered with `setWebhook`).
//
// `SUPABASE_URL` inside the Edge Runtime container is the INTERNAL gateway address (self-hosted: http://api-gw:8000).
// Telegram can reach only a public HTTPS address, so the base URL of the functions comes from `SUPABASE_PUBLIC_URL`
// (https://api.<domain>). `SUPABASE_URL` is only the fallback for stacks where both are the same public address (and for
// the local CLI stack, which talks to a mock Bot API). A caller that talks to the real Telegram still refuses a non-https
// result (`webhook_url_insecure`, bot-connection.ts), so an internal address can never be registered.

/** `<public API origin>/functions/v1`, or '' when no usable http(s) address is configured. */
export function publicFunctionsBaseUrl(env: (name: string) => string | undefined): string {
  const raw = (env('SUPABASE_PUBLIC_URL') ?? '').trim() || (env('SUPABASE_URL') ?? '').trim();
  if (!raw) return '';
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  if (url.username || url.password || url.search || url.hash) return '';
  return `${raw.replace(/\/+$/, '')}/functions/v1`;
}
