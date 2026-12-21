/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The header's second row (status badges, Accessibility, language, Roadmap)
 * is one line. With large text or a long translation it is wider than the
 * window and its ends run off both sides, out of reach. When it does not fit,
 * the row steps aside and the menu drawer, which holds all of it, takes over;
 * the row comes back once the window is wider or the text smaller.
 */

import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

const rootFontPx = () =>
  parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

// The row's children are centred in it, so a row that is too wide runs off
// both sides of the window: look at both.
function overflows(row) {
  const kids = [...row.children].map((child) => child.getBoundingClientRect());
  if (kids.length === 0) return false;
  const width = document.documentElement.clientWidth;
  const left = Math.min(...kids.map((k) => k.left));
  const right = Math.max(...kids.map((k) => k.right));
  return left < -1 || right > width + 1;
}

// A menu or dialog opened from the row (Accessibility, language) is part of
// it; taking the row away would close it under the veteran's hand, as when its
// own text-size buttons are what made the row too wide.
const hasOpenPopup = (row) =>
  !!row.querySelector('[aria-expanded="true"], [role="dialog"]');

/**
 * @param {{current: HTMLElement | null}} rowRef The row, while it is shown.
 * @returns {boolean} True while the row is stepping aside for the drawer.
 */
export function useHeaderRowFit(rowRef) {
  const [compact, setCompact] = useState(false);
  const [, setLook] = useState(0);
  const gaveUpAt = useRef(null);

  // After every render: a row that is on screen and too wide steps aside
  // before the browser paints; one that is hidden comes back to be measured
  // when the window is wider or the text smaller than when it left.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs after every render on purpose: what fits depends on the content, not on a prop
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (row) {
      if (!overflows(row)) {
        gaveUpAt.current = null;
      } else if (!hasOpenPopup(row)) {
        gaveUpAt.current = { width: window.innerWidth, rem: rootFontPx() };
        setCompact(true);
      }
      return;
    }
    const at = gaveUpAt.current;
    if (at && (window.innerWidth > at.width || rootFontPx() < at.rem)) {
      setCompact(false);
    }
  });

  useEffect(() => {
    const lookAgain = () => setLook((n) => n + 1);
    // Flushed so the DOM is settled when the next resize listener runs (the
    // guided tour reads what the header shows).
    const onResize = () => flushSync(lookAgain);
    window.addEventListener("resize", onResize);
    // The text-size setting changes the root element's style or class.
    const watcher = new MutationObserver(lookAgain);
    watcher.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });
    return () => {
      window.removeEventListener("resize", onResize);
      watcher.disconnect();
    };
  }, []);

  return compact;
}
