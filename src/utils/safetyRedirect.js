/**
 * Vet-Rate.org - Safety Redirect ("Panic Key")
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * 🛡️ Trauma-Informed Safety System
 *
 * Provides instant "escape hatch" functionality for veterans who need to
 * quickly hide the application. This is critical for:
 * - Veterans in unsafe domestic situations
 * - Those discussing sensitive topics (MST, trauma) in shared spaces
 * - Anyone who needs immediate privacy when interrupted
 *
 * Features:
 * - Triple-tap Escape key to trigger
 * - Optional "Quick Exit" button
 * - Silences all audio immediately
 * - Clears session data (not persistent data)
 * - Redirects to neutral site (weather.com)
 */

import { clearBeforeUnloadWarning } from "./beforeUnloadGuard";
import { stopAutoBackup } from "./autoBackup";
import { clearAllImportMarkers } from "./importProgressMarker";
// Side-effect-only: installs the cross-tab data-wipe listener (decision B).
// safetyRedirect.js is reliably imported early in every tab (via
// QuickExitButton -> AppShellOverlays), so this import is what guarantees
// every tab listens, regardless of which tool (if any) is open in it.
import "./dataWipeChannel";

// Storage key to track safety feature usage (for UX analytics, no PII)
const SAFETY_USE_KEY = "vetrate_safety_use_count";

// Neutral redirect target
const SAFE_REDIRECT_URL = "https://www.weather.com";

// Escape key tracking
let escapeKeyCount = 0;
let escapeTimer = null;
// Exported so tests can derive correct wait times instead of hardcoding a
// copy of these numbers that could silently drift from the real values.
export const ESCAPE_THRESHOLD = 3;
export const ESCAPE_WINDOW_MS = 600; // Must tap 3 times within 600ms

// A browser that blocks site storage throws a SecurityError on any access to
// it. That is a state the veteran chose, not a fault, so it is not logged.
const isBlockedStorageError = (error) => error?.name === "SecurityError";

// Every step of the redirect runs on its own: one that fails must never cost
// the veteran the steps after it, or the redirect itself.
const runStep = (step) => {
  try {
    step();
  } catch (error) {
    if (!isBlockedStorageError(error)) {
      console.error("Panic redirect step failed (still redirecting):", error);
    }
  }
};

/**
 * Trigger the panic redirect - silences audio, clears session, redirects
 */
export const triggerPanicRedirect = () => {
  // 1. IMMEDIATELY silence all AI voice output
  runStep(() => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  });

  // 2. Stop any playing audio elements
  runStep(() => {
    document.querySelectorAll("audio, video").forEach((el) => {
      el.pause();
      el.muted = true;
    });
  });

  // 3. Clear temporary session data (NOT persistent localStorage)
  runStep(() => sessionStorage.clear());
  runStep(clearAllImportMarkers);

  // 3b. Stop autoBackup's pending debounced backup (D13-8) - a write from
  // moments before this redirect can still be sitting in its 2s debounce
  // window, and navigating away doesn't reliably cancel it (e.g. under
  // test, or if replace() is briefly async) before it would otherwise
  // fire and write a fresh snapshot to IndexedDB after a veteran asked to
  // leave immediately.
  runStep(stopAutoBackup);

  // 4. Increment safety use counter (anonymous UX metric)
  runStep(incrementSafetyUseCount);

  // 5. Dispatch event for any listeners (e.g., analytics)
  runStep(() => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("vetrate:panic-triggered"));
    }
  });

  // 6. Disable every beforeunload guard before navigating away. A
  // `beforeunload` handler that calls preventDefault() shows the browser's
  // native "Leave site?" prompt, which blocks location.replace() exactly
  // like any other navigation - the panic redirect must never be
  // blockable, in any state (mid-migration, with unsaved changes, etc).
  // `onbeforeunload = null` is a second, independent guard for any
  // property-style (not addEventListener) registration, present or future.
  runStep(clearBeforeUnloadWarning);
  runStep(() => {
    if (typeof window !== "undefined") {
      window.onbeforeunload = null;
    }
  });

  // 7. Redirect to neutral site using replace (no back button). Only if
  // replace itself fails does it fall back to href, which leaves a history
  // entry but still leaves the page.
  try {
    window.location.replace(SAFE_REDIRECT_URL);
  } catch (error) {
    console.error("Panic redirect could not replace the page:", error);
    window.location.href = SAFE_REDIRECT_URL;
  }
};

/**
 * Soft exit - clears voice and sensitive UI but stays on page
 * Use this for less urgent "mute everything" needs
 */
export const triggerSoftExit = () => {
  try {
    // Silence voice
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }

    // Clear any visible sensitive content
    const sensitiveElements = document.querySelectorAll(
      '[data-sensitive="true"]',
    );
    sensitiveElements.forEach((el) => {
      el.style.display = "none";
    });

    // Dispatch event
    window.dispatchEvent(new CustomEvent("vetrate:soft-exit"));
  } catch (error) {
    console.error("Soft exit error:", error);
  }
};

// Modal dialogs/alertdialogs (incl. the aria-modal-only kind, which also
// covers the mobile nav drawer). MOST close synchronously in response to
// their own Escape handler (useFocusTrap's onEscape or equivalent) - a
// dialog that does is never counted (see the dialog-count comparison in
// handleEscapeKey). But "a dialog is open" must not mean "trust it forever,
// no matter what": some dialogs never respond to Escape at all - a
// non-dismissible one by design (CrisisModal has no onEscape - it must not
// close), or one whose useFocusTrap never got a chance to trap focus in the
// first place (a loading/initializing state with no focusable content -
// VKBViewer and TheTribunal both render a bare ResponsiveModal shell with no
// header/footer while their data loads - so a keydown fired at whatever had
// focus before the dialog opened never bubbles through the dialog's own
// element-scoped keydown listener at all: that listener lives on the panel
// node, not window/document, and only sees events that pass through it).
// Either way, the panic key must not go dead for as long as that dialog
// happens to be open - so "closed" is verified after the fact, not assumed.
// Owner decision C: ONLY an Escape that closes a tool dialog (role="dialog" /
// role="alertdialog" / aria-modal="true") is exempt from the panic count.
// Escapes that close (or fail to close) a popup, menu, tooltip, or combobox
// still count, same as one that closes nothing - so this selector is
// deliberately scoped to dialogs only, not every dismissible overlay.
//
// `:not([data-vetrate-nav-menu])` excludes navigation/search surfaces - e.g.
// Header.jsx's mobile menu drawer and GlobalCommandSearch's Quick search
// palette - that are marked role="dialog" aria-modal="true" for real
// accessibility reasons (focus trap, background inertness, index.css's
// floating-widget-hiding rule) but aren't a tool dialog - decision C is
// explicit that a menu/drawer/search-palette's Escape counts toward the
// panic threshold, unlike a tool dialog's. The marker attribute is scoped to
// this one exemption only; it does not change either surface's ARIA
// semantics or remove it from useFocusTrap's or index.css's own (unrelated)
// selectors.
const DIALOG_SELECTOR =
  '[role="dialog"]:not([data-vetrate-nav-menu]), [role="alertdialog"]:not([data-vetrate-nav-menu]), [aria-modal="true"]:not([data-vetrate-nav-menu])';

// Snapshot of what was open at the moment an Escape was pressed, taken
// during the capture phase (see snapshotEscapeContext) and read back during
// the bubble-phase decision (see handleEscapeKey). Safe as shared module
// state: capture always runs before bubble for the same dispatched event,
// and the next Escape's capture call always overwrites these before its own
// bubble call would read them, so there is no cross-event leakage.
let pendingDialogCount = 0;

// Set on the specific KeyboardEvent object by handleEscapeKey (window BUBBLE
// phase) the moment it actually runs, and read back by the capture-phase
// fallback below - lets the fallback tell "the normal bubble path already
// decided THIS Escape" apart from "the normal bubble path never got a turn
// at all". Deliberately a property on the event, not shared module state: a
// module-level flag looked equivalent but broke under rapid-fire Escapes
// (verified live - three Escapes ~1ms apart, well inside a single
// setTimeout(0) tick) - snapshotEscapeContext's deferred check for Escape 1
// could run AFTER Escape 2 and 3's captures had already reset a shared flag,
// reading THEIR reachability instead of its own. A Symbol keeps this off the
// event's enumerable/visible surface.
const REACHED_BUBBLE = Symbol("vetrateReachedBubble");

/**
 * Capture-phase snapshot of "what's open right now", PLUS an unblockable
 * fallback decision for this same Escape. Registered on window's CAPTURE
 * phase (see initializePanicKey), which is load-bearing for two reasons:
 *
 * 1. A dialog's own Escape handler (e.g. useFocusTrap's onEscape) closes it
 *    via a React state update, and — verified live against the real app, not
 *    assumed — the DOM has already been updated to remove that dialog's
 *    `role="dialog"` node by the time a *bubble*-phase listener on window
 *    would run, so a query for "is a dialog open right now" at that point
 *    reads a false "no". Capture fires on window before the event even
 *    reaches the dialog's own bubble-phase listener, so this always observes
 *    the true pre-close DOM state instead of racing it.
 *
 * 2. Window's capture phase is the very first listener in the ENTIRE
 *    dispatch - nothing downstream can prevent it from running. handleEscapeKey
 *    below, registered on window's BUBBLE phase, can't say the same: any
 *    listener earlier in the path that calls stopPropagation() (verified live
 *    against Tooltip.jsx's own document capture-phase dismiss-on-Escape
 *    handler, which does exactly this) stops the event before it ever
 *    bubbles back to window, so handleEscapeKey silently never runs at all -
 *    not delayed, skipped. Decision C says only a dialog-closing Escape is
 *    exempt; a tooltip (or anything else) swallowing the event first must
 *    still count. The deferred check here is what makes that true regardless
 *    of whether the normal bubble path was reachable for this particular
 *    Escape - see REACHED_BUBBLE.
 *
 * Counting dialogs (not just a boolean) is what lets both this fallback and
 * handleEscapeKey tell "a dialog closed" (count went down) apart from
 * "nothing closed" (count unchanged) when more than one dialog is stacked -
 * closing the top one of two must not count, but leaving both open when
 * neither responds to Escape must.
 * @param {KeyboardEvent} event
 */
const snapshotEscapeContext = (event) => {
  if (event.key !== "Escape" || event.repeat) return;
  const countAtCapture = document.querySelectorAll(DIALOG_SELECTOR).length;
  pendingDialogCount = countAtCapture;

  // Deferred so every listener anywhere on the dispatch path - reachable or
  // not - has finished (or definitively never will) before this decides.
  setTimeout(() => {
    if (event[REACHED_BUBBLE]) return; // handleEscapeKey already decided this one
    if (event.defaultPrevented) return;
    if (
      countAtCapture > 0 &&
      document.querySelectorAll(DIALOG_SELECTOR).length < countAtCapture
    ) {
      return; // a dialog closed - exempt per decision C
    }
    recordEscapePress();
  }, 0);
};

const recordEscapePress = () => {
  escapeKeyCount++;

  // Clear existing timer
  if (escapeTimer) {
    clearTimeout(escapeTimer);
  }

  // Check if threshold reached. Reset before firing (not just relying on
  // triggerPanicRedirect's own navigation to blow away this module's state):
  // clearTimeout above cancels whatever reset timer was pending without
  // scheduling a new one, so without this the counter would otherwise stay
  // stuck at/above the threshold forever - re-firing on every subsequent
  // Escape, single deliberate presses included, in any context where the
  // redirect doesn't actually unload the page (e.g. navigation blocked).
  if (escapeKeyCount >= ESCAPE_THRESHOLD) {
    escapeKeyCount = 0;
    triggerPanicRedirect();
    return;
  }

  // Reset count after window expires
  escapeTimer = setTimeout(() => {
    escapeKeyCount = 0;
  }, ESCAPE_WINDOW_MS);
};

/**
 * Bubble-phase decision of whether this Escape counts toward the panic
 * threshold. Registered on window's BUBBLE phase (see initializePanicKey),
 * which is load-bearing for `event.defaultPrevented`: it's only meaningful
 * once every other handler along the dispatch path (a dialog's own handler,
 * etc.) has had a chance to run - guaranteed by the time a bubble-phase
 * listener on window runs, since window is the last stop in the bubble
 * phase. Reading it during the capture-phase snapshot above would always see
 * false, since capture runs before any of those handlers exist yet.
 *
 * This is the fast/normal path, not the only path: whenever something
 * earlier in the dispatch (a document capture-phase listener like Tooltip's)
 * stops propagation before it gets here, this never runs at all for that
 * Escape - snapshotEscapeContext's own deferred fallback is what still
 * decides it correctly in that case. REACHED_BUBBLE, set on the event
 * itself, tells that fallback this path already ran for THIS Escape, so the
 * two never double-count it.
 * @param {KeyboardEvent} event
 */
const handleEscapeKey = (event) => {
  if (event.key !== "Escape" || event.repeat) return;
  event[REACHED_BUBBLE] = true;

  // Don't count ESC presses already handled by a dialog dismissing itself
  // (or any handler that called preventDefault before this listener ran).
  // Owner decision C: only a dialog-closing Escape is exempt - a popup,
  // menu, tooltip, or combobox closing (or failing to close) still counts,
  // same as one that closes nothing, so there is no equivalent exemption
  // for them below.
  if (event.defaultPrevented) return;

  if (pendingDialogCount > 0) {
    const countAtCapture = pendingDialogCount;
    // Defer the recount a tick instead of reading it synchronously here.
    // Verified live against the real app, not assumed: a dialog's own
    // Escape handler closes it via a React state update, and browsers
    // differ on whether that update - and the DOM removal of its
    // `role="dialog"` node - has already flushed by the time a bubble-phase
    // listener on window runs for the SAME event. Chromium's has; Firefox's
    // hasn't, so reading synchronously here saw the dialog as still open and
    // counted a genuinely dialog-closing Escape as a panic press. A
    // macrotask always runs after the full synchronous dispatch (and any
    // microtask flush) completes in both engines, so it sees the true
    // post-close state either way. It also gives a *later*-registered window
    // bubble listener (e.g. a component that closes its own overlay on
    // Escape, registered after this module's listener during boot) a chance
    // to run first, instead of this recount running before that listener
    // even gets a turn and treating its dialog as still open too.
    setTimeout(() => {
      // Fewer dialogs now than at capture time means this Escape actually
      // dismissed one - don't count it, even if others remain stacked
      // underneath. The same count (or more) means nothing closed - a
      // non-dismissible dialog (CrisisModal), or one whose element-scoped
      // Escape handler never saw this event because focus never made it
      // inside (a loading-state dialog with no focusable content) - so this
      // Escape counts like any other unhandled one instead of being
      // swallowed for as long as that dialog stays open.
      if (document.querySelectorAll(DIALOG_SELECTOR).length < countAtCapture) {
        return;
      }
      recordEscapePress();
    }, 0);
    return;
  }

  recordEscapePress();
};

/**
 * Initialize the panic key listener
 * Should be called once at app startup
 */
export const initializePanicKey = () => {
  if (typeof window === "undefined") return;

  // Remove any existing listeners to prevent duplicates.
  window.removeEventListener("keydown", snapshotEscapeContext, true);
  window.removeEventListener("keydown", handleEscapeKey);

  // Capture-phase snapshot, then bubble-phase decision (see each handler's
  // doc comment for why they're split this way).
  window.addEventListener("keydown", snapshotEscapeContext, true);
  window.addEventListener("keydown", handleEscapeKey);

  // eslint-disable-next-line no-console
  console.log("🛡️ Panic key initialized (triple-tap Escape to exit)");
};

/**
 * Cleanup the panic key listener
 * Call on app unmount if needed
 */
export const cleanupPanicKey = () => {
  if (typeof window === "undefined") return;

  window.removeEventListener("keydown", snapshotEscapeContext, true);
  window.removeEventListener("keydown", handleEscapeKey);

  if (escapeTimer) {
    clearTimeout(escapeTimer);
  }
};

/**
 * Track anonymous safety feature usage
 */
const incrementSafetyUseCount = () => {
  try {
    const count = Number.parseInt(
      localStorage.getItem(SAFETY_USE_KEY) || "0",
      10,
    );
    localStorage.setItem(SAFETY_USE_KEY, String(count + 1));
  } catch (e) {
    // Silently fail - this is just UX analytics
    if (!isBlockedStorageError(e)) {
      console.warn("Failed to update safety usage counter:", e);
    }
  }
};

/**
 * Get safety feature usage count (for UX improvement purposes)
 * @returns {number}
 */
export const getSafetyUseCount = () => {
  try {
    return Number.parseInt(localStorage.getItem(SAFETY_USE_KEY) || "0", 10);
  } catch (e) {
    console.warn("Failed to read safety usage counter:", e);
    return 0;
  }
};

/**
 * Check if user has ever used the panic feature
 * (To potentially show additional support resources)
 * @returns {boolean}
 */
export const hasUsedPanicFeature = () => {
  return getSafetyUseCount() > 0;
};

/**
 * Mobile support: handle shake gesture for exit
 * @param {number} threshold - Shake intensity threshold
 */
export const initializeShakeToExit = (threshold = 15) => {
  if (typeof window === "undefined" || !window.DeviceMotionEvent) return;

  let lastX = 0,
    lastY = 0,
    lastZ = 0;
  let shakeCount = 0;
  let shakeTimer = null;

  const handleMotion = (event) => {
    const { x, y, z } = event.accelerationIncludingGravity || {};

    if (x === undefined) return;

    const deltaX = Math.abs(x - lastX);
    const deltaY = Math.abs(y - lastY);
    const deltaZ = Math.abs(z - lastZ);

    if (deltaX + deltaY + deltaZ > threshold) {
      shakeCount++;

      if (shakeTimer) clearTimeout(shakeTimer);

      if (shakeCount >= 3) {
        triggerPanicRedirect();
        return;
      }

      shakeTimer = setTimeout(() => {
        shakeCount = 0;
      }, 1000);
    }

    lastX = x;
    lastY = y;
    lastZ = z;
  };

  window.addEventListener("devicemotion", handleMotion);

  return () => {
    window.removeEventListener("devicemotion", handleMotion);
  };
};

const QUICK_EXIT_ID = "vetrate-quick-exit";
const QUICK_EXIT_STYLE_ID = "vetrate-quick-exit-style";

// QuickExitButton.jsx dispatches this when the app's own button mounts.
const QUICK_EXIT_MOUNTED_EVENT = "vetrate:quick-exit-mounted";

// One appearance for every background (the light and dark loading screens,
// the browser-update page): white text on navy is 14:1, and the white border
// keeps the edge visible on a navy page. Two-tone focus ring for the same
// reason. The position is the app's own button's (top-left below 640px,
// top-right from 640px, 0.75rem in), moved in by the safe-area insets.
// index.html's `.boot-status` padding-top clears the button's 44px height.
// At very large text on a phone the side padding stops at 16px and the label
// stops where it still fits beside the 0.75rem inset with 8px to spare:
// "Quick Exit" is up to 5.7em wide in the wider system fonts (DejaVu Sans),
// plus 36px of padding and border. If a font is wider still, the label wraps
// rather than leave the screen. Each is declared twice because this button
// also goes on the browser-update page, and a browser without min() keeps the
// first value.
const QUICK_EXIT_CSS = `
#${QUICK_EXIT_ID} {
  position: fixed;
  top: calc(0.75rem + env(safe-area-inset-top, 0px));
  left: calc(0.75rem + env(safe-area-inset-left, 0px));
  z-index: 99999;
  box-sizing: border-box;
  min-width: 44px;
  min-height: 44px;
  max-width: calc(100vw - 0.75rem - 8px);
  margin: 0;
  padding: 0.5rem 1rem;
  padding: 0.5rem min(1rem, 16px);
  border: 2px solid #ffffff;
  border-radius: 0.5rem;
  background: #102a43;
  color: #ffffff;
  font: 600 1rem/1.25 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  font-size: min(1rem, calc((100vw - 0.75rem - 44px) / 5.7));
  white-space: normal;
  cursor: pointer;
}
@media (min-width: 640px) {
  #${QUICK_EXIT_ID} {
    left: auto;
    right: calc(0.75rem + env(safe-area-inset-right, 0px));
    padding: 0.5rem 1rem;
  }
}
#${QUICK_EXIT_ID}:focus-visible {
  outline: 3px solid #facc15;
  outline-offset: 2px;
  box-shadow: 0 0 0 2px #102a43;
}
`;

/**
 * Add a visible "Quick Exit" button to the page. It is removed again when the
 * app's own QuickExitButton mounts, so only one is ever on the page at rest.
 * @param {HTMLElement} container - Container element to append button to
 * @returns {HTMLElement} - The created button element
 */
export const createQuickExitButton = (container = document.body) => {
  if (typeof document === "undefined") return null;

  // Check if button already exists
  const existing = document.getElementById(QUICK_EXIT_ID);
  if (existing) return existing;

  if (!document.getElementById(QUICK_EXIT_STYLE_ID)) {
    const style = document.createElement("style");
    style.id = QUICK_EXIT_STYLE_ID;
    style.textContent = QUICK_EXIT_CSS;
    document.head.appendChild(style);
  }

  const button = document.createElement("button");
  button.id = QUICK_EXIT_ID;
  button.type = "button";
  button.textContent = "Quick Exit";
  button.setAttribute("aria-label", "Quick exit - immediately leave this page");
  button.setAttribute(
    "title",
    "Quick Exit leaves this site fast. It does not erase your saved information or downloaded files, or clear your browser history. To erase what this site saved, use Clear All Data in The Bunker, or clear this site's data and cached files in your browser settings. You can also press Escape 3 times.",
  );

  button.addEventListener("click", triggerPanicRedirect);
  window.addEventListener(QUICK_EXIT_MOUNTED_EVENT, removeQuickExitButton);

  container.appendChild(button);

  return button;
};

/**
 * Remove the quick exit button
 */
export const removeQuickExitButton = () => {
  window.removeEventListener(QUICK_EXIT_MOUNTED_EVENT, removeQuickExitButton);
  document.getElementById(QUICK_EXIT_ID)?.remove();
  document.getElementById(QUICK_EXIT_STYLE_ID)?.remove();
};

// Auto-initialize panic key when module loads (browser only)
if (typeof window !== "undefined") {
  // Wait for DOM ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializePanicKey);
  } else {
    initializePanicKey();
  }
}

export default {
  triggerPanicRedirect,
  triggerSoftExit,
  initializePanicKey,
  cleanupPanicKey,
  getSafetyUseCount,
  hasUsedPanicFeature,
  initializeShakeToExit,
  createQuickExitButton,
  removeQuickExitButton,
};
