/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { useEffect } from "react";

// A browser's own sizes for a line and a page of keyboard scrolling.
const LINE = 40;
const PAGE = 0.875;

/** How far a key press scrolls a page of the given height, or null. */
export function keyScrollStep(event, pageHeight) {
  if (event.ctrlKey || event.altKey || event.metaKey) return null;
  // Whole pixels, so that a page down and a page up end where they began.
  const page = Math.round(pageHeight * PAGE);
  if (event.key === " ") return { by: event.shiftKey ? -page : page };
  if (event.shiftKey) return null;
  switch (event.key) {
    case "PageDown":
      return { by: page };
    case "PageUp":
      return { by: -page };
    case "ArrowDown":
      return { by: LINE };
    case "ArrowUp":
      return { by: -LINE };
    case "Home":
      return { to: "start" };
    case "End":
      return { to: "end" };
    default:
      return null;
  }
}

/**
 * On wide screens the page scrolls inside the app container, not the window
 * (src/index.css, "Fixed header with scrolling body+footer"). A browser sends
 * the scroll keys to the window when nothing has focus, so Page Down, Space,
 * the arrows, Home and End did nothing until something inside the container
 * was clicked or focused. This passes those keys on to the container.
 */
export default function usePageKeyScroll(scrollerRef) {
  useEffect(() => {
    const onKeyDown = (event) => {
      const scroller = scrollerRef.current;
      if (!scroller || event.defaultPrevented) return;
      if (event.target !== document.body) return;
      if (document.body.classList.contains("modal-open")) return;
      if (scroller.scrollHeight <= scroller.clientHeight) return;
      const step = keyScrollStep(event, scroller.clientHeight);
      if (!step) return;
      event.preventDefault();
      // A held key repeats faster than a smooth scroll gets going.
      const behavior = event.repeat ? "instant" : "auto";
      if (step.by) scroller.scrollBy({ top: step.by, behavior });
      else {
        const top = step.to === "end" ? scroller.scrollHeight : 0;
        scroller.scrollTo({ top, behavior });
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [scrollerRef]);
}
