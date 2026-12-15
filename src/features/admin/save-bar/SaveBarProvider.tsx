import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { focusFirstInvalid } from './focus-first-invalid';
import { NavigationGuard } from './NavigationGuard';
import {
  deriveStatus,
  IDLE_META,
  SAVED_VISIBLE_MS,
  SAVE_CANCELLED,
  SaveBarApiContext,
  SaveBarViewContext,
  sameLabels,
  type SaveBarApi,
  type SaveBarHandlers,
  type SaveBarMeta,
  type SaveBarPhase,
  type SaveBarView,
} from './save-bar-context';

function sameMeta(a: SaveBarMeta, b: SaveBarMeta): boolean {
  return (
    a.dirty === b.dirty &&
    a.saveLabel === b.saveLabel &&
    a.hint === b.hint &&
    a.disabled === b.disabled &&
    a.canReset === b.canReset &&
    a.leaveGuard === b.leaveGuard &&
    a.hotkey === b.hotkey &&
    sameLabels(a.labels, b.labels)
  );
}

export function SaveBarProvider({ children }: { children: ReactNode }) {
  const [registered, setRegistered] = useState(false);
  const [meta, setMeta] = useState<SaveBarMeta>(IDLE_META);
  const [phase, setPhase] = useState<SaveBarPhase>('idle');
  const [error, setError] = useState<string | null>(null);

  const current = useRef<RefObject<SaveBarHandlers> | null>(null);
  const saving = useRef(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSavedTimer = useCallback(() => {
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = null;
  }, []);

  const register = useCallback(
    (handlers: RefObject<SaveBarHandlers>) => {
      current.current = handlers;
      setRegistered(true);
      return () => {
        // Only the page that registered last may remove the registration.
        if (current.current !== handlers) return;
        current.current = null;
        clearSavedTimer();
        setRegistered(false);
        setMeta(IDLE_META);
        setPhase('idle');
        setError(null);
      };
    },
    [clearSavedTimer],
  );

  const update = useCallback((next: SaveBarMeta) => setMeta((prev) => (sameMeta(prev, next) ? prev : next)), []);

  const save = useCallback(async (): Promise<boolean> => {
    const page = current.current;
    if (!page || saving.current) return false;
    saving.current = true;
    clearSavedTimer();
    setError(null);
    setPhase('saving');
    try {
      const result = await page.current.onSave();
      // The user backed out of the page's confirmation: nothing was saved and nothing failed — the bar is what it was.
      if (result === SAVE_CANCELLED) {
        if (current.current === page) setPhase('idle');
        return false;
      }
      // The page may have been left while saving (the dialog's «Сохранить»): then there is no bar to update.
      if (current.current === page) {
        setPhase('saved');
        savedTimer.current = setTimeout(() => setPhase((p) => (p === 'saved' ? 'idle' : p)), SAVED_VISIBLE_MS);
      }
      return true;
    } catch (e) {
      if (current.current === page) {
        setError(e instanceof Error && e.message ? e.message : 'Неизвестная ошибка');
        setPhase('error');
        focusFirstInvalid();
      }
      return false;
    } finally {
      saving.current = false;
    }
  }, [clearSavedTimer]);

  const reset = useCallback(() => {
    if (saving.current) return;
    current.current?.current.onReset?.();
    clearSavedTimer();
    setError(null);
    setPhase('idle');
  }, [clearSavedTimer]);

  const api = useMemo<SaveBarApi>(() => ({ save, reset, register, update }), [save, reset, register, update]);
  const status = deriveStatus(phase, meta.dirty);
  const view = useMemo<SaveBarView>(() => ({ registered, status, error, meta }), [registered, status, error, meta]);

  // Ctrl/Cmd+S saves (and keeps the browser's own «Сохранить страницу» away) while a page with a form is open.
  // `code`, not `key`: on a Russian layout the key is «ы».
  useEffect(() => {
    if (!registered) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.code !== 'KeyS') return;
      // The browser's own «Сохранить страницу» stays away on every page with a form; a page that turned the key off saves nothing.
      e.preventDefault();
      if (meta.hotkey && meta.dirty && !meta.disabled && !saving.current) void save();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [registered, meta.hotkey, meta.dirty, meta.disabled, save]);

  // Closing the tab or reloading with unsaved changes: the browser's own confirmation.
  useEffect(() => {
    if (!registered || !meta.dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [registered, meta.dirty]);

  useEffect(() => clearSavedTimer, [clearSavedTimer]);

  return (
    <SaveBarApiContext.Provider value={api}>
      <SaveBarViewContext.Provider value={view}>
        {children}
        {registered && <NavigationGuard dirty={meta.dirty} save={save} mode={meta.leaveGuard} />}
      </SaveBarViewContext.Provider>
    </SaveBarApiContext.Provider>
  );
}
