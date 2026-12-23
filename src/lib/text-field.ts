import { useEffect } from "react";

const NOT_TYPED = ["button", "checkbox", "radio", "submit", "reset", "file", "range", "color", "hidden", "image"];

// An element that brings up the soft keyboard (or a native picker).
export function isTextField(el: Element | null): el is HTMLElement {
  return (
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !NOT_TYPED.includes(el.type)) ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}

// Puts the soft keyboard away.
export function blurTextField() {
  if (isTextField(document.activeElement)) document.activeElement.blur();
}

// Puts the keyboard away as soon as a dialog/sheet starts closing, however
// it was closed. Otherwise the field was removed at the end of the exit
// animation, so the keyboard only started to go while the page underneath
// was already being unpinned (see ui/ios-scroll-lock.tsx) — on iOS that
// left the bottom nav out of place.
export function useBlurOnClose(open: boolean | undefined) {
  useEffect(() => {
    if (open) return blurTextField;
  }, [open]);
}

// Use as `ref` instead of autoFocus inside a sheet: autoFocus runs while
// the sheet is still below the screen edge, and the browser scrolls to
// chase the field there. Still runs in the tap that opened the sheet, which
// iOS needs to bring up the keyboard.
export function focusOnMount(el: HTMLElement | null) {
  el?.focus({ preventScroll: true });
}
