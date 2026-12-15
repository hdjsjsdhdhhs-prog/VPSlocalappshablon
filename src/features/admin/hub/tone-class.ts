import type { StatusTone } from './hub-status';

/** Colour of the dot and the text per tone; the text always says the same thing in words. */
export const TONE_CLASS: Record<StatusTone, string> = {
  ok: 'text-success',
  warn: 'text-warning',
  error: 'text-destructive-text',
  neutral: 'text-muted-foreground',
};
