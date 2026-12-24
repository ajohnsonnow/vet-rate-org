/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The 988 notice is fixed to the bottom of the screen where it has to be
 * seen whatever the panel does. A fixed notice lies over the foot of the
 * panel it is in, so the panel gives up that strip: it ends where the notice
 * begins, and scrolls if its content no longer fits. Every control stays
 * reachable by scrolling, and the notice covers none of them.
 *
 * Each step below returns the functions that undo what it set, so that
 * whatever is set can be taken back exactly, and set again after a resize.
 */

// A panel with less than this to spare is left alone: it is a sheet that sits
// under the notice, and shrinking it would only hide it.
const LEAST_ROOM = 96;
const SETTLE_PASSES = 8;
const CLIPPING = new Set(["visible", "hidden", "clip"]);
const SCROLLING = new Set(["auto", "scroll"]);

// A guided-tour step with the notice in it is tall and pinned to the bottom of
// the screen (index.css). Where there is room, it ends its top below the
// control it points at: its text scrolls, and its title, buttons and the
// notice stay whole.
const TOUR = ".driver-popover";
const DESCRIPTION = ".driver-popover-description";
const DESCRIPTION_LEAST = 48;
const TARGET_SHOWN = 160;
const STEP_GAP = 12;

const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const px = (value) => Number.parseFloat(value) || 0;

// Reduced motion leaves every element a near-zero transition, and a size read
// while one is running is still the old one: room added on top of that is
// added twice. What is set or put back here takes effect at once.
function atOnce(el, change) {
  const name = "transition-property";
  const value = el.style.getPropertyValue(name);
  const priority = el.style.getPropertyPriority(name);
  el.style.setProperty(name, "none", "important");
  change();
  el.getBoundingClientRect();
  el.style.setProperty(name, value, priority);
}

// Sets inline style on `el` and returns the function that puts back what was
// there before. The tour's own sizes are !important, so a value that has to
// beat them is set with that priority. A property the app has changed since
// is left as the app set it.
function hold(el, values, priority = "") {
  const before = Object.keys(values).map((name) => [
    kebab(name),
    el.style.getPropertyValue(kebab(name)),
    el.style.getPropertyPriority(kebab(name)),
  ]);
  atOnce(el, () => {
    for (const [name, value] of Object.entries(values)) {
      el.style.setProperty(kebab(name), value, priority);
    }
  });
  const mine = before.map(([name]) => [
    el.style.getPropertyValue(name),
    el.style.getPropertyPriority(name),
  ]);
  return () =>
    atOnce(el, () => {
      before.forEach(([name, value, was], at) => {
        const [set, setPriority] = mine[at];
        if (
          el.style.getPropertyValue(name) === set &&
          el.style.getPropertyPriority(name) === setPriority
        ) {
          el.style.setProperty(name, value, was);
        }
      });
    });
}

// A blurred or filtered box, such as a dialog's backdrop, is what its fixed
// children are placed in instead of the screen: padded to make room, it would
// grow past the screen and take the notice with it. The root is the exception,
// so a theme's filter there stays.
function placeAgainstScreen(notice) {
  const undo = [];
  const root = document.documentElement;
  for (
    let el = notice.parentElement;
    el && el !== root;
    el = el.parentElement
  ) {
    const css = getComputedStyle(el);
    const filtered = [
      css.backdropFilter,
      css.webkitBackdropFilter,
      css.filter,
    ].some((value) => value && value !== "none");
    if (!filtered) continue;
    const off = {
      backdropFilter: "none",
      WebkitBackdropFilter: "none",
      filter: "none",
    };
    undo.push(hold(el, off, "important"));
  }
  return undo;
}

/** The nearest fixed layer the panel is in: its backdrop, or the panel itself. */
function layerOf(panel) {
  for (let el = panel; el && el !== document.body; el = el.parentElement) {
    if (getComputedStyle(el).position === "fixed") return el;
  }
  return null;
}

// The phone's bottom bar is fixed to the foot of the screen, so the notice
// stands on top of it, where the bar is what a thumb would press. Under a
// dialog's backdrop the bar is out of reach, and the notice stays at the foot.
function barUnderThumb(notice) {
  const bar = document.querySelector("[data-mobile-bottom-nav]");
  const box = bar?.getBoundingClientRect();
  if (!box || box.height === 0) return null;
  const touched = document
    .elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    .find((el) => !notice.contains(el));
  return bar.contains(touched) ? box : null;
}

function standAboveBottomBar(notice) {
  const box = barUnderThumb(notice);
  if (!box) return [];
  const foot = `${window.innerHeight - box.top}px`;
  return [
    hold(notice, {
      bottom: foot,
      paddingBottom: "0.5rem",
      // Its height limit (CrisisNotice) is measured from where it stands.
      "--crisis-foot": foot,
    }),
  ];
}

// A notice too tall for the screen scrolls, and then shows the numbers to call
// and text before its words.
function linksFirstIfItScrolls(notice) {
  if (notice.scrollHeight <= notice.clientHeight + 1) return [];
  notice.setAttribute("data-scrolls", "");
  return [() => notice.removeAttribute("data-scrolls")];
}

// What a notice fixed to the screen needs, whatever panel it was raised in.
function settleFixedNotice(notice) {
  return [...placeAgainstScreen(notice), ...linksFirstIfItScrolls(notice)];
}

// The floating buttons sit above whatever stands at the foot of the screen
// (index.css), so they are told how tall that now is.
function liftFloatingButtons(notice) {
  const { top } = notice.getBoundingClientRect();
  return [
    hold(document.documentElement, {
      "--crisis-lift": `${Math.max(0, window.innerHeight - top)}px`,
    }),
  ];
}

// The page has no edge to shrink: whatever scrolls under the notice gets the
// strip as padding, so the page can scroll up past it.
function padScrollersUnder(notice, noticeTop) {
  const undo = [];
  const centre = window.innerWidth / 2;
  for (const el of document.elementsFromPoint(centre, noticeTop - 2)) {
    if (notice.contains(el) || el === document.documentElement) continue;
    const page = el === document.body;
    const scrolls = page
      ? document.documentElement.scrollHeight > window.innerHeight
      : SCROLLING.has(getComputedStyle(el).overflowY) &&
        el.scrollHeight > el.clientHeight;
    if (!scrolls) continue;
    const foot = page ? window.innerHeight : el.getBoundingClientRect().bottom;
    const strip = Math.max(0, Math.min(foot, window.innerHeight) - noticeTop);
    const own = px(getComputedStyle(el).paddingBottom);
    undo.push(hold(el, { paddingBottom: `${own + strip}px` }));
  }
  return undo;
}

// A box centred in its parent loses the part that overflows at its top, which
// can never be scrolled to. `safe` keeps it from the start instead.
function keepTopReachable(panel) {
  const css = getComputedStyle(panel);
  if (!css.display.includes("flex")) return [];
  if (css.flexDirection.startsWith("column")) {
    return css.justifyContent === "center"
      ? [hold(panel, { justifyContent: "safe center" })]
      : [];
  }
  return css.alignItems === "center"
    ? [hold(panel, { alignItems: "safe center" })]
    : [];
}

// Ending the panel at the notice moves a panel that is centred in its parent,
// and moves its foot with it, so this settles in a few passes.
function shrinkToFit(panel, noticeTop) {
  const undo = [];
  for (let pass = 0; pass < SETTLE_PASSES; pass += 1) {
    const box = panel.getBoundingClientRect();
    const overlap = box.bottom - noticeTop;
    const room = box.height - overlap;
    if (overlap < 1 || room < LEAST_ROOM) break;
    const clipped = CLIPPING.has(getComputedStyle(panel).overflowY);
    undo.push(
      hold(panel, {
        maxHeight: `${room}px`,
        ...(clipped && { overflowY: "auto" }),
      }),
      ...keepTopReachable(panel),
    );
  }
  return undo;
}

// What a tour step cannot shrink below: its own frame, title, buttons and the
// notice, and a few lines of its text.
function leastStepHeight(step) {
  const css = getComputedStyle(step);
  let least =
    px(css.paddingTop) +
    px(css.paddingBottom) +
    px(css.borderTopWidth) +
    px(css.borderBottomWidth) +
    DESCRIPTION_LEAST;
  for (const part of step.children) {
    const own = getComputedStyle(part);
    if (own.position === "absolute" || own.position === "fixed") continue;
    if (part.matches(DESCRIPTION)) continue;
    least +=
      part.getBoundingClientRect().height +
      px(own.marginTop) +
      px(own.marginBottom);
  }
  return least;
}

function keepTourTargetInView(step) {
  const target = document.querySelector(".driver-active-element");
  if (!target || target.id === "driver-dummy-element") return [];
  const aim = target.getBoundingClientRect();
  const room =
    step.getBoundingClientRect().bottom -
    (Math.min(aim.bottom, aim.top + TARGET_SHOWN) + STEP_GAP);
  return room >= leastStepHeight(step)
    ? [hold(step, { maxHeight: `${room}px` }, "important")]
    : [];
}

// A dialog centred or stretched in its layer moves up with the layer's floor.
// A panel that is its own layer, or fixed to the layer's top, has to end above
// the notice itself.
function makeRoomInDialog(panel, noticeTop) {
  const undo = [];
  const layer = layerOf(panel);
  if (layer && layer !== panel) {
    const strip = Math.max(0, layer.getBoundingClientRect().bottom - noticeTop);
    const own = px(getComputedStyle(layer).paddingBottom);
    undo.push(hold(layer, { paddingBottom: `${own + strip}px` }));
  }
  return [...undo, ...shrinkToFit(panel, noticeTop)];
}

// A step with the notice fixed to the screen ends above it, as a dialog does:
// the tour's rules in index.css stand it on --crisis-lift.
function endStepAboveNotice(step, notice) {
  return [
    ...settleFixedNotice(notice),
    ...liftFloatingButtons(notice),
    ...keepTourTargetInView(step),
  ];
}

function makeRoom(panel, notice) {
  const fixed = getComputedStyle(notice).position === "fixed";
  if (panel.matches(TOUR)) {
    return fixed
      ? endStepAboveNotice(panel, notice)
      : keepTourTargetInView(panel);
  }
  if (!fixed) return [];
  const undo = [
    ...standAboveBottomBar(notice),
    ...settleFixedNotice(notice),
    ...liftFloatingButtons(notice),
  ];
  const { top } = notice.getBoundingClientRect();
  return [
    ...undo,
    ...(panel === document.body
      ? padScrollersUnder(notice, top)
      : makeRoomInDialog(panel, top)),
  ];
}

/**
 * Makes room for `notice` in `panel` for as long as the notice stays. Returns
 * the function that gives the panel back exactly as it was.
 */
export default function makeRoomForNotice(panel, notice) {
  let undo = [];
  let onBar = false;
  const release = () => {
    undo.reverse().forEach((put) => put());
    undo = [];
  };
  const fit = () => {
    release();
    undo = makeRoom(panel, notice);
    onBar = barUnderThumb(notice) !== null;
  };

  let frame = 0;
  const fitSoon = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(fit);
  };

  // A page change can cover or uncover the bottom bar with no resize.
  let barFrame = 0;
  const barWatcher = new MutationObserver(() => {
    cancelAnimationFrame(barFrame);
    barFrame = requestAnimationFrame(() => {
      if ((barUnderThumb(notice) !== null) !== onBar) fit();
    });
  });
  if (!panel.matches(TOUR)) {
    barWatcher.observe(document.body, { childList: true, subtree: true });
  }

  fit();
  const watcher =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fitSoon);
  watcher?.observe(notice);
  watcher?.observe(panel);
  window.addEventListener("resize", fitSoon);
  // The tour moves its highlight from one control to the next by class.
  const stepWatcher = new MutationObserver(fitSoon);
  if (panel.matches(TOUR)) {
    stepWatcher.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
      subtree: true,
    });
  }
  return () => {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(barFrame);
    watcher?.disconnect();
    stepWatcher.disconnect();
    barWatcher.disconnect();
    window.removeEventListener("resize", fitSoon);
    release();
  };
}
