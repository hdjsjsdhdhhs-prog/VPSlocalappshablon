import { useEffect, useState } from 'react';

/** Fields that bring up the on-screen keyboard (checkboxes, buttons, files and selects do not). */
export function isTextEntry(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) {
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'image', 'hidden'].includes(el.type);
  }
  return false;
}

/** The keyboard is open when the visual viewport shrank below this share of the tallest height seen. */
const KEYBOARD_RATIO = 0.75;

/**
 * True while the on-screen keyboard is up: the visual viewport is under 75 % of its largest height AND a text field has
 * focus (so a browser toolbar sliding away, or a pinch-zoom, is not taken for a keyboard). The bottom bar hides then,
 * otherwise it would sit on top of the keyboard and eat half of the visible page.
 */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return;
    let tallest = Math.max(vv.height, window.innerHeight);
    const update = () => {
      tallest = Math.max(tallest, vv.height, window.innerHeight);
      setOpen(vv.height < tallest * KEYBOARD_RATIO && isTextEntry(document.activeElement));
    };
    const resetTallest = () => {
      tallest = Math.max(vv.height, window.innerHeight);
      update();
    };
    vv.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    window.addEventListener('orientationchange', resetTallest);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
      window.removeEventListener('orientationchange', resetTallest);
    };
  }, []);

  return open;
}
