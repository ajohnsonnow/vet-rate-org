const GAP = 8;
const SAFETY_ROW = 'button[aria-label^="Quick exit"], .first-run-dock';

// Where a popover of this height may start: not above the gutter, and not so
// low that it runs past the limit.
export function clampPopoverTop(top, height, gutter, limit) {
  return Math.min(Math.max(top, gutter), Math.max(gutter, limit - height));
}

const overlapsAcross = (a, b) => a.left < b.right && a.right > b.left;

// Bottom edge of the Quick Exit and 988 controls that sit over the popover's
// columns, plus a gap. A tap on the popover's X must never land on them.
function safetyRowBottom(popoverRect) {
  let bottom = 0;
  for (const el of document.querySelectorAll(SAFETY_ROW)) {
    const rect = el.getBoundingClientRect();
    if (rect.height > 0 && overlapsAcross(rect, popoverRect)) {
      bottom = Math.max(bottom, rect.bottom);
    }
  }
  return bottom > 0 ? bottom + GAP : 0;
}

function keepClear(popover) {
  const rect = popover.getBoundingClientRect();
  if (rect.height === 0) return;
  const top = clampPopoverTop(
    rect.top,
    rect.height,
    safetyRowBottom(rect),
    window.innerHeight - GAP,
  );
  if (Math.abs(top - rect.top) < 0.5) return;
  popover.style.top = `${top}px`;
  popover.style.bottom = "auto";
}

// The popover may have been moved over the element it points at. Scroll the
// page so the element is clear of it, as far as the page can scroll.
function revealTarget(popover) {
  const target = document.querySelector(".driver-active-element");
  if (!target) return;
  const t = target.getBoundingClientRect();
  const p = popover.getBoundingClientRect();
  if (t.width === 0 || t.height === 0) return;
  const overlaps = overlapsAcross(t, p) && t.top < p.bottom && t.bottom > p.top;
  if (!overlaps) return;
  if (t.top < p.top) {
    const gutter = safetyRowBottom(t);
    const wanted = t.bottom - (p.top - GAP);
    window.scrollBy(0, Math.min(wanted, Math.max(0, t.top - gutter)));
  } else {
    window.scrollBy(0, -Math.min(p.bottom + GAP - t.top, window.scrollY));
  }
}

/**
 * While the tour runs, keeps its popover below the Quick Exit and 988 row and
 * on screen, wherever driver.js placed it, on every step and after a resize or
 * a change of text size. Returns the function that stops it.
 */
export function keepTourPopoverClear() {
  let popover = null;
  let styleWatcher = null;
  let sizeWatcher = null;
  let revealTimer = null;

  const apply = () => {
    if (!popover) return;
    keepClear(popover);
    clearTimeout(revealTimer);
    revealTimer = setTimeout(() => popover && revealTarget(popover), 450);
  };

  const attach = (el) => {
    popover = el;
    styleWatcher = new MutationObserver(apply);
    styleWatcher.observe(el, { attributes: true, attributeFilter: ["style"] });
    sizeWatcher = new ResizeObserver(apply);
    sizeWatcher.observe(el);
    for (const control of document.querySelectorAll(SAFETY_ROW)) {
      sizeWatcher.observe(control);
    }
    apply();
  };

  const detach = () => {
    styleWatcher?.disconnect();
    sizeWatcher?.disconnect();
    clearTimeout(revealTimer);
    popover = null;
  };

  const find = () => {
    const el = document.querySelector(".driver-popover");
    if (el && el !== popover) {
      detach();
      attach(el);
    } else if (!el && popover) {
      detach();
    }
  };

  const domWatcher = new MutationObserver(find);
  domWatcher.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("resize", apply);
  find();

  return () => {
    domWatcher.disconnect();
    window.removeEventListener("resize", apply);
    detach();
  };
}
