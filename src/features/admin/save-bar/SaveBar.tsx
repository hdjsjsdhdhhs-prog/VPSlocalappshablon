import { ArrowCounterClockwiseIcon, CheckCircleIcon, CheckIcon, CircleNotchIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { focusFirstInvalid } from './focus-first-invalid';
import { useSaveBarApi, useSaveBarView, type SaveBarLabels, type SaveBarStatus } from './save-bar-context';

/** Texts of the states (from the page's `labels`, `DEFAULT_SAVE_LABELS` unless it asked for others); `short` is what fits on a phone (< 640 px). */
function stateLabel(status: Exclude<SaveBarStatus, 'error'>, labels: SaveBarLabels): { full: string; short: string } {
  switch (status) {
    case 'clean':
      return { full: labels.clean, short: labels.clean };
    case 'dirty':
      return { full: labels.dirty, short: labels.dirtyShort };
    case 'saving':
      return { full: labels.saving, short: labels.saving };
    case 'saved':
      return { full: labels.saved, short: labels.savedShort };
  }
}

function StatusIcon({ status }: { status: SaveBarStatus }): ReactNode {
  switch (status) {
    case 'clean':
      return <CheckIcon aria-hidden className="size-4 text-muted-foreground" />;
    case 'dirty':
      // Amber dot; the state is also written out, so colour is not the only signal.
      return <span aria-hidden className="mx-1 size-2 rounded-full bg-warning" />;
    case 'saving':
      return <CircleNotchIcon aria-hidden className="size-4 animate-spin text-muted-foreground" />;
    case 'saved':
      return <CheckCircleIcon aria-hidden weight="fill" className="size-4 text-success" />;
    case 'error':
      return <WarningCircleIcon aria-hidden weight="fill" className="size-4 text-destructive-text" />;
  }
}

/**
 * While the bar shows an error its height can exceed the resting one (a phone: the reason takes a second row), and the
 * browser's `scroll-padding-top` on <html> must follow, or a focused field would stop under the bar. So the measured
 * height is written to `--admin-savebar-h` on <html> — only while the bar is in the error state, removed afterwards.
 * (`.admin-theme` redefines the token for everything inside the shell, so the bar itself keeps reading the resting height.)
 */
function useMeasuredBarHeight(bar: RefObject<HTMLElement | null>, active: boolean): void {
  useLayoutEffect(() => {
    const element = bar.current;
    if (!active || !element) return;
    const root = document.documentElement;
    const apply = () => {
      const height = element.getBoundingClientRect().height;
      if (height > 0) root.style.setProperty('--admin-savebar-h', `${height}px`);
      else root.style.removeProperty('--admin-savebar-h');
    };
    apply();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--admin-savebar-h');
    };
  }, [bar, active]);
}

/**
 * The save bar of the shell: sticky under the header, opaque. The first row has one fixed height (48 px with the border);
 * the label takes whatever is left and truncates; the buttons have fixed widths, so nothing moves when the state changes.
 * Only on a phone, in the error state, the reason gets a second row under the first one (the bar grows, nothing else moves).
 * Rendered only while a page with a form is open.
 */
export function SaveBar() {
  const view = useSaveBarView();
  const api = useSaveBarApi();
  const bar = useRef<HTMLDivElement>(null);
  useMeasuredBarHeight(bar, view?.registered === true && view.status === 'error');
  if (!view || !api || !view.registered) return null;

  const { status, error, meta } = view;
  const saving = status === 'saving';
  const isError = status === 'error';
  const { labels } = meta;
  const label = status === 'error' ? null : stateLabel(status, labels);
  const mainDisabled = saving || meta.disabled || (!meta.dirty && !isError);
  const showCancel = meta.canReset && (status === 'dirty' || saving || isError);

  return (
    <div
      ref={bar}
      data-testid="save-bar"
      aria-busy={saving}
      className="sticky z-30 mb-4 border-b bg-background"
      style={{ top: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="flex items-center gap-2" style={{ height: 'calc(var(--admin-savebar-h, 3rem) - 1px)' }}>
        <div className="min-w-0 flex-1" title={isError && error ? `${labels.error}: ${error}` : (meta.hint ?? undefined)}>
          <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
            <span className="flex size-4 shrink-0 items-center justify-center">
              <StatusIcon status={status} />
            </span>
            {/* A live region has to exist before its text changes, so «status» stays mounted and is empty in the error state. */}
            <span role="status" aria-live="polite" className="min-w-0 truncate" data-testid="save-bar-status">
              {label && (
                <>
                  <span className="sm:hidden">{label.short}</span>
                  <span className="hidden sm:inline">{label.full}</span>
                </>
              )}
            </span>
            {isError && (
              // The one alert of the bar. On a phone its visible text is the short «Не сохранилось» (the reason is in the second
              // row below), but the whole sentence stays in it for a screen reader: visually hidden below 640 px (`max-sm:sr-only`;
              // not `sm:not-sr-only`, which would reset `white-space` and stop the one-line truncation), ordinary text from 640 px.
              <span role="alert" tabIndex={-1} className="min-w-0 truncate text-destructive-text" data-testid="save-bar-error">
                <span aria-hidden className="sm:hidden">
                  {labels.error}
                </span>
                {/* Two text nodes, as it always was: splitting «lead», «: », reason into three shifts the glyphs by a sub-pixel. */}
                <span className="max-sm:sr-only">
                  {`${labels.error}: `}
                  {error}
                </span>
              </span>
            )}
          </div>
          {meta.hint && (
            <p className="hidden truncate pl-6 text-xs text-muted-foreground md:block" data-testid="save-bar-hint">
              {meta.hint}
            </p>
          )}
        </div>

        {isError && (
          <Button
            variant="ghost"
            className="hidden h-11 px-3 sm:inline-flex lg:h-9"
            onClick={() => {
              if (!focusFirstInvalid()) document.querySelector<HTMLElement>('[data-testid="save-bar-error"]')?.focus();
            }}
            data-testid="save-bar-goto-error"
          >
            К ошибке
          </Button>
        )}
        {showCancel && (
          <Button
            variant="ghost"
            aria-label={labels.resetAria}
            disabled={saving}
            onClick={api.reset}
            className="size-11 shrink-0 px-0 sm:w-auto sm:px-3 lg:h-9"
            data-testid="save-bar-reset"
          >
            <ArrowCounterClockwiseIcon aria-hidden className="size-5 sm:hidden" />
            <span className="hidden sm:inline">{labels.reset}</span>
          </Button>
        )}
        <Button
          disabled={mainDisabled}
          onClick={() => void api.save()}
          className="h-11 w-[104px] shrink-0 px-0 sm:w-32 lg:h-9"
          data-testid="save-bar-save"
        >
          {saving ? (
            <>
              <CircleNotchIcon aria-hidden className="animate-spin" />
              <span className="sr-only sm:not-sr-only">{labels.saving}</span>
            </>
          ) : isError ? (
            'Повторить'
          ) : (
            meta.saveLabel
          )}
        </Button>
      </div>
      {isError && error && (
        // Phone only: the reason as plain wrapped text (the `title` and the alert above keep the whole sentence). A visual copy:
        // hidden from assistive technology, because the alert already says it.
        <p
          aria-hidden
          title={error}
          className="line-clamp-3 pb-2 pl-6 text-sm leading-5 break-words text-destructive-text sm:hidden"
          data-testid="save-bar-error-detail"
        >
          {error}
        </p>
      )}
    </div>
  );
}
