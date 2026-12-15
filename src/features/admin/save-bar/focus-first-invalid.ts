/** Marks the content area of the shell: «К ошибке» looks for invalid fields only inside it. */
export const SAVE_SCOPE_ATTRIBUTE = 'data-save-scope';

/**
 * Moves focus to the first field marked `aria-invalid="true"` and scrolls it to the middle of the screen
 * (the sticky bar is accounted for by `scroll-padding-top` on <html>). Returns false when there is none.
 */
export function focusFirstInvalid(root: ParentNode = document): boolean {
  const scope = root.querySelector(`[${SAVE_SCOPE_ATTRIBUTE}]`) ?? root;
  const field = scope.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (!field) return false;
  field.focus({ preventScroll: true });
  // `?.`: jsdom (unit tests) has no scrollIntoView.
  field.scrollIntoView?.({ block: 'center' });
  return true;
}
