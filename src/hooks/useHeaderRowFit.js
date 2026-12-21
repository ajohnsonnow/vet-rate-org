/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The header's second row (status badges, Accessibility, language, Roadmap)
 * is one line. With large text or a long translation it is wider than the
 * window and its ends run off both sides, out of reach. When it does not fit,
 * the row steps aside and the menu drawer takes over (the drawer holds the
 * settings, the changelog and the roadmap; the status chips stay in the row).
 *
 * The row stays mounted, out of sight and out of reach, so its real width is
 * always there to be read: the decision depends only on that width and the
 * window's, never on which of the two modes the row is in, so it cannot flip
 * back and forth on its own.
 */

import { useLayoutEffect, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

// A pixel or two of rounding is not a row that does not fit.
const TOLERANCE_PX = 2;

// The span from the leftmost to the rightmost thing drawn in the row. Children
// shrink to fit the room they are given only as far as their text allows, so
// this is more than the window only when the content cannot be made to fit, in
// either mode of the row (a row given the whole window is never narrower than
// one given less). Everything inside is read, not only the row's children: a
// label can run a few pixels past the button around it. Below `md` the row is
// `display: none` and needs none.
function naturalWidth(row) {
  const boxes = [...row.querySelectorAll("*")]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 1 && r.height > 1);
  if (boxes.length === 0) return 0;
  return (
    Math.max(...boxes.map((r) => r.right)) -
    Math.min(...boxes.map((r) => r.left))
  );
}

// A menu or dialog opened from the row (Accessibility, language) is part of
// it; taking the row away would close it under the veteran's hand, as when its
// own text-size buttons are what made the row too wide. The row is measured
// again when the popup closes.
const hasOpenPopup = (row) =>
  !!row.querySelector('[aria-expanded="true"], [role="dialog"]');

/**
 * @param {{current: HTMLElement | null}} rowRef The row, mounted at all times.
 * @param {() => void} [onGiveWay] Called when the row steps aside while focus
 *   is inside it, so the caller can put focus somewhere that still exists.
 * @returns {boolean} True while the row is stepping aside for the drawer.
 */
export function useHeaderRowFit(rowRef, onGiveWay) {
  const [compact, setCompact] = useState(false);
  const giveWay = useRef(onGiveWay);
  giveWay.current = onGiveWay;

  const evaluate = useRef(() => {});
  evaluate.current = () => {
    const row = rowRef.current;
    if (!row) return;
    const tooWide =
      naturalWidth(row) > document.documentElement.clientWidth + TOLERANCE_PX;
    if (tooWide === compact) return;
    if (tooWide && hasOpenPopup(row)) return;
    if (tooWide && row.contains(document.activeElement)) giveWay.current?.();
    setCompact(tooWide);
  };

  // After every render: what fits depends on the content (translations, the
  // badges' text), not on a prop. Settles before the browser paints.
  useLayoutEffect(() => {
    evaluate.current();
  });

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return undefined;
    const look = () => evaluate.current();
    // Flushed so the DOM is settled when the next resize listener runs (the
    // guided tour reads what the header shows).
    const onResize = () => flushSync(look);
    window.addEventListener("resize", onResize);

    // Each child, not the row: the row's own box is what a decision changes.
    const sizes =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
    const watchChildren = () => {
      if (!sizes) return;
      sizes.disconnect();
      [...row.children].forEach((child) => sizes.observe(child));
    };
    watchChildren();

    // A popup closing (aria-expanded going false, a dialog leaving) gives the
    // row back its say; children coming and going are watched afresh.
    const changes = new MutationObserver((records) => {
      if (records.some((r) => r.target === row && r.type === "childList")) {
        watchChildren();
      }
      look();
    });
    changes.observe(row, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-expanded"],
    });

    return () => {
      window.removeEventListener("resize", onResize);
      sizes?.disconnect();
      changes.disconnect();
    };
  }, [rowRef]);

  return compact;
}
