import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import type { SectionStatusState, Status } from './hub-status';
import { TONE_CLASS } from './tone-class';

/**
 * The text of a chip or a status line. It wraps at the spaces; a token that starts with «@» (the name of a bot) is never
 * broken in the middle: when it is wider than the room it is cut with an ellipsis, and `title` carries the whole name.
 */
export function StatusLabel({ text }: { text: string }) {
  return (
    <span className="min-w-0 break-words">
      {text.split(/(\s+)/).map((part, i) =>
        part.startsWith('@') ? (
          <span key={i} title={part} data-testid="status-handle" className="inline-block max-w-full truncate align-bottom">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </span>
  );
}

/**
 * A status chip (design spec §4.1): a dot and a text, `rounded-full`, 12/500. It never truncates: a long text wraps
 * (spec §11 п. 2), the dot stays put.
 */
export function StatusChip({ status, className }: { status: Status; className?: string }) {
  return (
    <span
      data-testid="status-chip"
      data-tone={status.tone}
      className={cn('inline-flex min-h-6 max-w-full items-start gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs leading-snug font-medium', TONE_CLASS[status.tone], className)}
    >
      <span aria-hidden className="mt-[5px] size-2 shrink-0 rounded-full bg-current" />
      <StatusLabel text={status.text} />
    </span>
  );
}

/** The chip while the answer is awaited: the same height, so the tile does not jump. */
export function StatusChipSkeleton() {
  return <Skeleton data-testid="status-skeleton" aria-hidden className="h-6 w-28 rounded-full" />;
}

/** What a failed request shows: a neutral dash, with the reason for assistive tech. */
export function StatusChipError() {
  return (
    <span data-testid="status-chip" data-tone="neutral" className="inline-flex min-h-6 items-center rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground">
      <span aria-hidden>—</span>
      <span className="sr-only">Не удалось загрузить</span>
    </span>
  );
}

/** A tile's status in any of its three states. */
export function StatusChipFor({ state }: { state: SectionStatusState }) {
  if (state.kind === 'loading') return <StatusChipSkeleton />;
  if (state.kind === 'error') return <StatusChipError />;
  return <StatusChip status={state.status} />;
}

/** The quieter form for a row of the «Ещё» sheet: a dot and 13 px text under the section name. */
export function StatusText({ state }: { state: SectionStatusState }) {
  if (state.kind === 'loading') return <Skeleton data-testid="status-skeleton" aria-hidden className="mt-1 h-3 w-[120px]" />;
  if (state.kind === 'error') {
    return (
      <span data-testid="status-text" data-tone="neutral" className="block text-[13px] text-muted-foreground">
        <span aria-hidden>—</span>
        <span className="sr-only">Не удалось загрузить</span>
      </span>
    );
  }
  const { status } = state;
  return (
    <span data-testid="status-text" data-tone={status.tone} className={cn('flex items-start gap-1.5 text-[13px] leading-snug', TONE_CLASS[status.tone])}>
      <span aria-hidden className="mt-[5px] size-2 shrink-0 rounded-full bg-current" />
      <StatusLabel text={status.text} />
    </span>
  );
}
