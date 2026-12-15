import { createContext, useContext, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * One "Сохранить" bar for every admin page with a form. The page registers its state with `useSaveBar`; the
 * shell (`AdminShopLayout`) draws the bar; the provider owns the save phase (idle → saving → saved → idle, or
 * error), the unsaved-changes guard and Ctrl/Cmd+S. A page never draws its own save button.
 */

/**
 * What `onSave` resolves with when the user backed out of a confirmation the page opened (the «Отправить» mode): the bar goes
 * back to what it was — not «Сохранено», no error, no timer — and `save()` answers false. Any other value is a success.
 */
export const SAVE_CANCELLED: unique symbol = Symbol('save-bar:cancelled');

/** The texts of the bar's states. `dirtyShort` and `savedShort` are what fits on a phone (< 640 px); `error` is the lead of the failure text. */
export interface SaveBarLabels {
  clean: string;
  dirty: string;
  dirtyShort: string;
  saving: string;
  saved: string;
  savedShort: string;
  error: string;
  /** Text of the cancel button (from 640 px; on a phone it is an icon) and its accessible name. */
  reset: string;
  resetAria: string;
}

/** The «Сохранить» wording: what every page has unless it asks for another (`labels` of `useSaveBar`). */
export const DEFAULT_SAVE_LABELS: SaveBarLabels = {
  clean: 'Все изменения сохранены',
  dirty: 'Есть несохранённые изменения',
  dirtyShort: 'Есть изменения',
  saving: 'Сохраняем…',
  saved: 'Сохранено',
  savedShort: 'Сохранено',
  error: 'Не сохранилось',
  reset: 'Отменить',
  resetAria: 'Отменить изменения',
};

/** What leaving the page with unsaved changes asks: `save` — «Сохранить изменения?» (Сохранить / Не сохранять / Остаться); `discard` — «Выйти без отправки?» (Остаться / Выйти). */
export type SaveBarLeaveGuard = 'save' | 'discard';

export interface SaveBarConfig {
  /** The form differs from what is stored. */
  dirty: boolean;
  /**
   * Does the saving. A rejected promise is an error: its message is shown in the bar. Resolving with `SAVE_CANCELLED` means the user
   * backed out of a confirmation (see above); the bar stays in the saving state while the page waits for the answer.
   */
  onSave: () => Promise<unknown>;
  /** Puts the form back to the stored state. Without it the bar has no «Отменить». */
  onReset?: () => void;
  /** Text of the main button; «Сохранить» by default. */
  saveLabel?: string;
  /** What will happen on save (grey under the label from 768 px; the `title` of the label on a phone). */
  hint?: string;
  /** Blocks the main button (the page cannot be saved right now). */
  disabled?: boolean;
  /** Other texts of the states (a page whose action is not «save», e.g. «Отправить»); what is left out stays as `DEFAULT_SAVE_LABELS`. */
  labels?: Partial<SaveBarLabels>;
  /** What leaving the page with unsaved changes asks; `'save'` by default. With `'discard'` the dialog has no save button. */
  leaveGuard?: SaveBarLeaveGuard;
  /** Ctrl/Cmd+S saves; `true` by default. `false`: the key saves nothing (and the browser's own «Сохранить страницу» stays away). */
  hotkey?: boolean;
}

export interface SaveBarHandlers {
  onSave: () => Promise<unknown>;
  onReset?: () => void;
}

/** What the bar draws: only primitives, so a change of the callbacks never re-renders the bar. */
export interface SaveBarMeta {
  dirty: boolean;
  saveLabel: string;
  hint: string | null;
  disabled: boolean;
  canReset: boolean;
  /** Every text is a string; compared field by field (`sameLabels`), so a new object with the same texts changes nothing. */
  labels: SaveBarLabels;
  leaveGuard: SaveBarLeaveGuard;
  hotkey: boolean;
}

const LABEL_KEYS = Object.keys(DEFAULT_SAVE_LABELS) as Array<keyof SaveBarLabels>;

export function sameLabels(a: SaveBarLabels, b: SaveBarLabels): boolean {
  return a === b || LABEL_KEYS.every((key) => a[key] === b[key]);
}

export type SaveBarStatus = 'clean' | 'dirty' | 'saving' | 'saved' | 'error';

/** Where the last save got to; the shown status also depends on whether the form is dirty. */
export type SaveBarPhase = 'idle' | 'saving' | 'saved' | 'error';

/** How long «Сохранено» stays before the bar calms down to «Все изменения сохранены». */
export const SAVED_VISIBLE_MS = 3000;

/**
 * `saving` always shows; an `error` only while the form is still dirty (a user who undid the edit by hand has
 * nothing left to retry); `saved` only while the form is clean (a new edit shows `dirty` at once).
 */
export function deriveStatus(phase: SaveBarPhase, dirty: boolean): SaveBarStatus {
  if (phase === 'saving') return 'saving';
  if (phase === 'error' && dirty) return 'error';
  if (phase === 'saved' && !dirty) return 'saved';
  return dirty ? 'dirty' : 'clean';
}

export interface SaveBarView {
  /** Some page registered a form. No registration: no bar. */
  registered: boolean;
  status: SaveBarStatus;
  /** Message of the last failed save while `status` is `error`. */
  error: string | null;
  meta: SaveBarMeta;
}

/** Stable (never changes identity): pages and the bar call it, so they do not re-render with the save phase. */
export interface SaveBarApi {
  /** Resolves with true when the page saved; false on a failure (the error is already in the bar) or when there is nothing to call. */
  save: () => Promise<boolean>;
  reset: () => void;
  /** Registers the handlers of a page; the returned function removes the registration. */
  register: (handlers: RefObject<SaveBarHandlers>) => () => void;
  update: (meta: SaveBarMeta) => void;
}

export const DEFAULT_SAVE_LABEL = 'Сохранить';

export const IDLE_META: SaveBarMeta = {
  dirty: false,
  saveLabel: DEFAULT_SAVE_LABEL,
  hint: null,
  disabled: false,
  canReset: false,
  labels: DEFAULT_SAVE_LABELS,
  leaveGuard: 'save',
  hotkey: true,
};

export const SaveBarViewContext = createContext<SaveBarView | null>(null);
export const SaveBarApiContext = createContext<SaveBarApi | null>(null);

export function useSaveBarView(): SaveBarView | null {
  return useContext(SaveBarViewContext);
}

export function useSaveBarApi(): SaveBarApi | null {
  return useContext(SaveBarApiContext);
}

/**
 * Registers the page with the bar of the shell. Only primitive state is sent to the bar; the callbacks stay in a
 * ref, so a new `onSave` closure on every render neither re-renders the bar nor re-registers the page.
 * Unmounting the page removes the registration (a page without a form has no bar).
 */
export function useSaveBar(config: SaveBarConfig): void {
  const api = useContext(SaveBarApiContext);
  if (!api) throw new Error('useSaveBar outside SaveBarProvider');
  const { dirty, saveLabel = DEFAULT_SAVE_LABEL, hint = null, disabled = false, leaveGuard = 'save', hotkey = true, onSave, onReset } = config;
  const canReset = onReset !== undefined;
  // Each text on its own, so the effect below depends on strings, not on the identity of the `labels` object a page builds every render.
  const given = config.labels;
  const clean = given?.clean ?? DEFAULT_SAVE_LABELS.clean;
  const dirtyText = given?.dirty ?? DEFAULT_SAVE_LABELS.dirty;
  const dirtyShort = given?.dirtyShort ?? DEFAULT_SAVE_LABELS.dirtyShort;
  const saving = given?.saving ?? DEFAULT_SAVE_LABELS.saving;
  const saved = given?.saved ?? DEFAULT_SAVE_LABELS.saved;
  const savedShort = given?.savedShort ?? DEFAULT_SAVE_LABELS.savedShort;
  const error = given?.error ?? DEFAULT_SAVE_LABELS.error;
  const reset = given?.reset ?? DEFAULT_SAVE_LABELS.reset;
  const resetAria = given?.resetAria ?? DEFAULT_SAVE_LABELS.resetAria;
  const handlers = useRef<SaveBarHandlers>({ onSave, onReset });
  useLayoutEffect(() => {
    handlers.current = { onSave, onReset };
  });
  useEffect(() => api.register(handlers), [api]);
  useEffect(() => {
    const labels: SaveBarLabels = { clean, dirty: dirtyText, dirtyShort, saving, saved, savedShort, error, reset, resetAria };
    api.update({ dirty, saveLabel, hint, disabled, canReset, labels, leaveGuard, hotkey });
  }, [api, dirty, saveLabel, hint, disabled, canReset, leaveGuard, hotkey, clean, dirtyText, dirtyShort, saving, saved, savedShort, error, reset, resetAria]);
}
