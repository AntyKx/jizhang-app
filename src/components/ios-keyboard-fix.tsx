"use client";

import { useEffect } from "react";

function isIos() {
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isTextField(el: Element | null) {
  return (
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLInputElement && !["button", "checkbox", "radio", "submit", "reset"].includes(el.type)) ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}

// iOS (seen in the home-screen web app after an iOS update): once the
// keyboard closes, position:fixed bars can stay shifted up by part of the
// keyboard's height — the bottom nav floated above a blank strip until the
// page was scrolled. A one-pixel scroll nudge after the keyboard goes away
// makes iOS re-lay out the fixed layer. Only when focus has really left
// text entry (moving between two fields keeps the keyboard up).
export function IosKeyboardFix() {
  useEffect(() => {
    if (!isIos()) return;
    let timer: number | undefined;
    const onFocusOut = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (isTextField(document.activeElement)) return;
        const y = window.scrollY;
        window.scrollTo(0, y + 1);
        window.scrollTo(0, y);
      }, 250);
    };
    document.addEventListener("focusout", onFocusOut);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);
  return null;
}
