"use client";

import { useEffect } from "react";
import { isTextField } from "@/lib/text-field";

// Tells CSS where the soft keyboard is. Neither iOS nor Chrome on Android
// shrinks the page when the keyboard opens — it just covers the bottom of
// it, and position:fixed boxes (dialogs, sheets) stay where they were, half
// hidden, while the browser pans the screen around to reveal the field.
// Only window.visualViewport knows, so it's mirrored onto <html> as:
//
//   --kb-inset   height covered by the keyboard, from the bottom
//   --vv-top     how far the browser has panned the visible area down
//   data-keyboard-open   present while typing with the keyboard up
//
// ui/dialog.tsx and ui/bottom-sheet.tsx lay themselves out inside what's
// left. In the Android app the WebView itself shrinks instead: both lengths
// stay 0 there and only the attribute applies.

// Smaller changes are browser chrome (URL bar) moving, not a keyboard.
const COVERED_MIN = 60;
const KEYBOARD_MIN = 120;

// Dialog fields: keep the focused one in view once the dialog has been
// resized. (Sheets get this from base-ui's VirtualKeyboardProvider.)
function revealInDialog(field: Element) {
  const scroller = field.closest<HTMLElement>('[data-slot="dialog-content"]');
  if (!scroller || scroller.scrollHeight <= scroller.clientHeight) return;
  const box = scroller.getBoundingClientRect();
  const rect = field.getBoundingClientRect();
  // 56px: the sticky title on top.
  if (rect.top >= box.top + 56 && rect.bottom <= box.bottom - 16) return;
  scroller.scrollTop += (rect.top + rect.bottom) / 2 - (box.top + box.bottom) / 2;
}

export function KeyboardViewport() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let frame = 0;
    // Tallest visible area seen at this width, i.e. without a keyboard.
    let fullHeight = vv.height;
    let width = vv.width;

    const update = () => {
      // Pinch-zoomed: the numbers describe the zoom, not a keyboard.
      const zoomed = Math.abs(vv.scale - 1) > 0.01;
      const covered = zoomed ? 0 : window.innerHeight - vv.height;
      // Checked on the height, not the pan: iOS can leave a stale offsetTop
      // behind after the keyboard has gone.
      const overlaid = covered > COVERED_MIN;
      const top = overlaid ? Math.max(0, vv.offsetTop) : 0;
      root.style.setProperty("--vv-top", `${Math.round(top)}px`);
      root.style.setProperty("--kb-inset", `${overlaid ? Math.max(0, Math.round(covered - top)) : 0}px`);

      const active = document.activeElement;
      const typing = isTextField(active);
      if (!zoomed) {
        if (Math.abs(vv.width - width) > 1) {
          width = vv.width;
          fullHeight = vv.height;
        }
        fullHeight = Math.max(fullHeight, vv.height);
      }
      const open = typing && !zoomed && (covered > KEYBOARD_MIN || fullHeight - vv.height > KEYBOARD_MIN);
      root.toggleAttribute("data-keyboard-open", open);
      if (open && active) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => revealInDialog(active));
      }
    };

    // The next field is only focused after focusout has finished.
    const onFocusOut = () => window.setTimeout(update, 0);

    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", onFocusOut);
      root.style.removeProperty("--vv-top");
      root.style.removeProperty("--kb-inset");
      root.removeAttribute("data-keyboard-open");
    };
  }, []);

  return null;
}
