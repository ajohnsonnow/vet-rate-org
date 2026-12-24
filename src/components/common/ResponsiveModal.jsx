/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * ResponsiveModal — the mobile-first modal shell for the S9–S17 cycle.
 *
 * Phones: full-bleed sheet at 100dvh (the dynamic viewport keeps the footer
 * CTA above the URL bar). >=640px: centered, rounded, capped by `size`.
 * Single scroll region (body) with sticky header + sticky footer so the
 * primary action is always reachable without scrolling. Body scroll lock +
 * focus trap + dialog semantics are wired in.
 *
 * Two header modes: pass `title` for the default bar (heading + close-X), or
 * `header` for a custom full-bleed bar (gradient gates, urgency states) — then
 * pass `labelledBy` pointing at the heading id inside it. `showClose` hides the
 * default close-X, `dismissable={false}` removes ESC/backdrop close (mandatory
 * consent gates), `zIndex` lifts nested children above their parent shell, and
 * `backdropClassName` overrides the default scrim (e.g. a branded gradient).
 * `closeOnEscape={false}` keeps Escape for the panic key (three presses leave
 * the site) while the X, buttons and backdrop still close; `crisisLink` shows
 * the crisis line above the dialog, for dialogs that appear on their own, and
 * puts that link and Quick Exit into the dialog's Tab order.
 *
 * A custom `header` stays pinned above the body until it (plus the footer)
 * would take more than 40% of the dialog - a wrapped tool header on a 320px
 * phone or at 200% text. It then moves into the scrolling body so the content
 * keeps most of the dialog, and goes back once there is room again. Meanwhile
 * the close button takes space of its own - a row above the body on a phone,
 * a column beside it from `sm` up, where height is what runs short - so it
 * never covers anything, and the header's own close is hidden: the one in
 * HeaderCloseSlot, or marked `data-header-close`, or labelled "Close...".
 *
 * Migration target for the legacy `max-w-* + max-h-[90vh]` modals
 * (docs/SPRINT_PLAN_S9-S17.md, Layer 3).
 */

import { useEffect, useLayoutEffect, useRef, useState, useId } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import useBodyScrollLock from "../../utils/useBodyScrollLock";
import useFocusTrap from "../../hooks/useFocusTrap";
import { useOptionalLanguage } from "../../contexts/LanguageContext";
import {
  useFirstRunSafetyBar,
  useFirstRunSafetyBarVisible,
} from "../../utils/firstRunSafety";

// The space kept above a full-screen phone dialog for Quick Exit: its top
// margin, then 48px or its line of text if that is taller, then a gap. 5rem is
// that space at normal text and about twice what Quick Exit takes at 200%, so
// it stops growing there; the small text setting keeps its smaller 5rem. The
// first-run 988 link sits in the same space and can drop to a second row, so
// while it is up the gutter stays at 5rem.
const PHONE_GUTTER = {
  firstRun: "[--modal-gutter:5rem]",
  plain: "[--modal-gutter:min(5rem,max(80px,calc(2.75rem+2px)))]",
};

// Desktop ceiling only — phones are always full width.
const SIZE = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl 3xl:max-w-3xl",
  xl: "sm:max-w-4xl 3xl:max-w-5xl",
  "2xl": "sm:max-w-6xl 3xl:max-w-7xl 4xl:max-w-[88rem]",
  full: "sm:max-w-[95vw]",
};

// Tracks whether the modal body actually overflows so the scroll-region
// tabIndex is only applied when content overflows (see the tabIndex comment
// below).
function useBodyScrollable(bodyRef, isOpen, children) {
  const [bodyScrollable, setBodyScrollable] = useState(false);

  useEffect(() => {
    const el = bodyRef.current;
    if (!isOpen || !el) return undefined;
    const measure = () => setBodyScrollable(el.scrollHeight > el.clientHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isOpen, children, bodyRef]);

  return bodyScrollable;
}

// Header plus footer may take this share of the dialog before the header
// scrolls with the content; it returns to its pinned place below the lower
// share, so a size that sits on the line does not flip back and forth.
const COMPACT_ENTER = 0.4;
const COMPACT_LEAVE = 0.32;

function useScrollingHeader(panelRef, isOpen, hasCustomHeader) {
  const [scrolling, setScrolling] = useState(false);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !hasCustomHeader || !panel) return undefined;
    const measure = () => {
      const header = panel.querySelector("[data-modal-header]");
      const limit = parseFloat(getComputedStyle(panel).maxHeight);
      if (!header || !limit) return;
      const footer = panel.querySelector(".modal-footer");
      const used = header.offsetHeight + (footer ? footer.offsetHeight : 0);
      setScrolling((was) =>
        was ? used / limit > COMPACT_LEAVE : used / limit > COMPACT_ENTER,
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    panel
      .querySelectorAll("[data-modal-header], .modal-footer")
      .forEach((el) => observer.observe(el));
    observer.observe(panel);
    return () => observer.disconnect();
  }, [isOpen, hasCustomHeader, scrolling, panelRef]);

  return scrolling;
}

// A footer that is only a note (no button, link or field in it) is not worth a
// pinned strip once it takes this share of the dialog, as at 200% text on a
// small phone: it goes to the end of the scrolling content instead, and comes
// back below the lower share.
const NOTE_FOOTER_ENTER = 0.3;
const NOTE_FOOTER_LEAVE = 0.24;
const INTERACTIVE = 'a[href], button, input, select, textarea, [role="button"]';

function useScrollingNoteFooter(panelRef, active) {
  const [scrolling, setScrolling] = useState(false);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!active || !panel) return undefined;
    const measure = () => {
      const footer = panel.querySelector(".modal-footer");
      const limit = parseFloat(getComputedStyle(panel).maxHeight);
      if (!footer || !limit) return;
      const share = footer.offsetHeight / limit;
      const isNote = !footer.querySelector(INTERACTIVE);
      setScrolling(
        (was) =>
          isNote &&
          (was ? share > NOTE_FOOTER_LEAVE : share > NOTE_FOOTER_ENTER),
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    panel
      .querySelectorAll(".modal-footer")
      .forEach((el) => observer.observe(el));
    observer.observe(panel);
    return () => observer.disconnect();
  }, [active, scrolling, panelRef]);

  return scrolling;
}

// Page scroll is locked and focus trapped while open; first-run dialogs also
// raise the safety bar. Returns the space to keep above a phone dialog.
function useModalLocks(panelRef, { isOpen, crisisLink, onEscape }) {
  useBodyScrollLock(isOpen);
  useFirstRunSafetyBar(isOpen && crisisLink);
  useFocusTrap(panelRef, {
    active: isOpen,
    onEscape,
    reachSelector: crisisLink ? "[data-safety-control]" : undefined,
  });
  return PHONE_GUTTER[useFirstRunSafetyBarVisible() ? "firstRun" : "plain"];
}

function usePanelPlacement({ isOpen, header, footer, closable }) {
  const panelRef = useRef(null);
  const bodyRef = useRef(null);
  const hasHeader = isOpen && Boolean(header);
  const headerScrolls = useScrollingHeader(panelRef, hasHeader, hasHeader);
  const footerScrolls = useScrollingNoteFooter(
    panelRef,
    isOpen && Boolean(footer),
  );
  const closeRow = useCloseRow(
    panelRef,
    hasHeader && headerScrolls && closable,
    footer,
  );
  return { panelRef, bodyRef, headerScrolls, footerScrolls, closeRow };
}

// A scrolled-away header takes its Close with it, so the dialog pins one of its
// own, unless the dialog's footer already has a button that closes it.
const FOOTER_CLOSE = /\b(close|done|cancel|back)\b/i;

function useCloseRow(panelRef, active, footer) {
  const [needed, setNeeded] = useState(false);

  useLayoutEffect(() => {
    const bar = panelRef.current?.querySelector(".modal-footer");
    const footerCloses = [...(bar?.querySelectorAll("button") || [])].some(
      (b) =>
        FOOTER_CLOSE.test(
          `${b.getAttribute("aria-label") || ""} ${b.textContent}`,
        ),
    );
    setNeeded(active && !footerCloses);
  }, [panelRef, active, footer]);

  return needed;
}

// Both of the dialog's own close buttons are named in the chosen language, or
// in English where a dialog renders outside the language provider.
function useCloseLabel() {
  return useOptionalLanguage()?.t("common", "close") ?? "Close";
}

// The close button's own space, the panel's `sm:!pe-[48px]` being the column it
// sits in from `sm` up. Sizes are in px so that it stays 44px, not 88px, at 200%
// text. The `!` padding beats the phone rule in index.css that pads every
// `.modal-content > div`.
function CloseRow({ onClose }) {
  const closeLabel = useCloseLabel();
  return (
    <div className="flex shrink-0 justify-end !p-[2px] sm:absolute sm:end-0 sm:top-0">
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        data-pinned-close
        className="grid h-[44px] w-[44px] place-items-center !p-0 rounded-lg bg-gray-900/80 text-white shadow-lg hover:bg-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
      >
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}

function useTitleId(labelledBy) {
  const generatedId = useId();
  return labelledBy || `responsive-modal-${generatedId}`;
}

function ModalHeader({ header, title, titleId, showClose, onClose }) {
  const closeLabel = useCloseLabel();

  if (header) {
    // Custom full-bleed bar. `.modal-header` exempts it from the <768px
    // `.modal-content > div` body-padding rule in index.css; `!p-0` clears
    // the mobile `.modal-header` padding so the bar reaches every edge.
    return (
      <div
        data-modal-header
        className="modal-header sticky top-0 z-10 overflow-x-clip !p-0"
      >
        {header}
      </div>
    );
  }

  if (!title) return null;

  return (
    <header className="modal-header sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-gray-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-gray-700 dark:bg-gray-900/95">
      <h2
        id={titleId}
        className="text-lg font-semibold text-gray-900 dark:text-white"
      >
        {title}
      </h2>
      {showClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      )}
    </header>
  );
}

// Cancels the body padding so the bar still reaches every edge. `invisible`,
// not `hidden`, for its close button: a header that changed size here could
// flip back to pinned and forth again. No transition on it, or the app's
// `transition: all` leaves it on show beside the pinned Close for 200ms.
function ScrollingHeader({ header, hideClose }) {
  return (
    <div
      data-modal-header
      className={`modal-header !static -mx-4 -mt-4 mb-4 overflow-x-clip !p-0 ${
        hideClose
          ? "[&_:is(button[aria-label^=Close],button[data-header-close],[data-header-close]_button)]:invisible [&_:is(button[aria-label^=Close],button[data-header-close],[data-header-close]_button)]:!transition-none"
          : ""
      }`}
    >
      {header}
    </div>
  );
}

// role="none": a <footer> outside a sectioning element maps to the
// contentinfo landmark, and the page already has one (AppFooter).
function ModalFooter({ children, inBody = false }) {
  if (!children) return null;
  // In the body the footer cancels the body padding and does not stick.
  return (
    <footer
      role="none"
      className={`modal-footer border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-gray-700 dark:bg-gray-900/95 ${
        inBody ? "!static -mx-4 -mb-4 mt-4" : "sticky bottom-0 z-10"
      }`}
      style={{
        paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))",
      }}
    >
      {children}
    </footer>
  );
}

// A dialog that brings its own surface (a dark tool passes "!bg-gray-900")
// must not also carry bg-white: the light theme repaints every .bg-white
// with !important, which left dark-styled content on a cream panel.
const surfaceFor = (className) =>
  /(?:^|\s)!?bg-/.test(className) ? "" : "bg-white dark:bg-gray-900";

export default function ResponsiveModal({
  isOpen,
  onClose,
  title,
  header,
  showClose = true,
  dismissable = true,
  zIndex = 60,
  size = "lg",
  children,
  footer,
  closeOnBackdrop = true,
  closeOnEscape = true,
  crisisLink = false,
  labelledBy,
  className = "",
  backdropClassName = "",
}) {
  const titleId = useTitleId(labelledBy);
  const { panelRef, bodyRef, headerScrolls, footerScrolls, closeRow } =
    usePanelPlacement({
      isOpen,
      header,
      footer,
      closable: showClose && dismissable,
    });
  const bodyScrollable = useBodyScrollable(bodyRef, isOpen, children);

  const gutterClass = useModalLocks(panelRef, {
    isOpen,
    crisisLink,
    onEscape: dismissable && closeOnEscape ? onClose : undefined,
  });

  if (!isOpen) return null;

  const modal = (
    <div /* eslint-disable-line jsx-a11y/no-static-element-interactions */
      className={`fixed inset-0 flex items-stretch justify-center backdrop-blur-sm sm:items-center sm:p-4 ${
        backdropClassName || "bg-black/60"
      }`}
      style={{ zIndex }}
      onMouseDown={(e) => {
        if (dismissable && closeOnBackdrop && e.target === e.currentTarget)
          onClose?.();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title || labelledBy ? titleId : undefined}
        // The `--modal-gutter` margin and height (plus the top safe-area inset)
        // below `sm` reserve a gutter above every dialog (default title bar AND
        // custom `header` bars alike) for
        // the fixed top-left Quick Exit button (see QuickExitButton.jsx),
        // whose box is top-3/left-3 at ~48px tall. A title-bar-only fix can't
        // work here: Quick Exit's screen-fixed position collides with
        // whichever header content a given tool happens to render there
        // (title text starting at the left edge, a leading icon, etc.), and
        // that varies per tool. Reserving the vertical space in this one
        // shared shell clears every dialog's header uniformly regardless of
        // its content, instead of hand-patching each header's padding.
        // The margin needs the important-modifier (same pattern as
        // ModalHeader's `!p-0` above) because a same-specificity legacy
        // `@media (width<=768px) { .modal-content { margin: 0 } }` rule in
        // index.css otherwise wins on source order and zeroes it out.
        //
        // `sm:!mt-16`/`sm:max-h-[calc(90dvh-4rem)]` (D3 wide-viewport
        // follow-up): Quick Exit moves to top-right at `sm:` (top-3/right-3,
        // ~44px tall) instead of disappearing, and on short desktop heights
        // (a tall dialog centered in a short viewport pins its top near the
        // backdrop's 16px `sm:p-4` floor) the header's own close-X can land
        // under it - measured at 1024x768/1280x720. The `sm:` breakpoint
        // (640px) still overlaps the same `<=768px` legacy rule above, so
        // this also needs `!`. The 4rem max-height reduction exactly offsets
        // the added margin so a dialog already pinned to `max-h` keeps the
        // same bottom edge - only its top moves down - instead of risking a
        // bottom-of-viewport clip the mobile gutter avoids via its own
        // matching height reduction. Trade-off: every `sm:`+ dialog now
        // renders ~64px lower (and, once max-height-bound, ~64px shorter)
        // than before, even though only wide/short combinations actually
        // reach Quick Exit - a conditional per-dialog offset would avoid that
        // cost but needs each dialog's real height at render time, which the
        // shared shell doesn't have; a flat, always-on offset is the
        // fewest-touch fix that still guarantees the whole 640-1920 sweep.
        className={`modal-content relative !mt-[calc(var(--modal-gutter)+env(safe-area-inset-top))] flex w-full max-w-full flex-col overflow-hidden overflow-clip ${surfaceFor(className)} shadow-2xl h-[calc(100dvh-var(--modal-gutter)-env(safe-area-inset-top))] max-h-[calc(100dvh-var(--modal-gutter)-env(safe-area-inset-top))] sm:!mt-[calc(4rem+env(safe-area-inset-top))] sm:h-auto sm:max-h-[calc(90dvh-4rem-env(safe-area-inset-top))] sm:rounded-2xl ${
          SIZE[size] || SIZE.lg
        } ${gutterClass} ${closeRow ? "sm:!pe-[48px]" : ""} ${className}`}
      >
        <ModalHeader
          header={headerScrolls ? null : header}
          title={headerScrolls ? undefined : title}
          titleId={titleId}
          showClose={showClose}
          onClose={onClose}
        />
        {closeRow && <CloseRow onClose={onClose} />}

        {/* tabIndex=0 gives keyboard users arrow-key access to the scroll region
            even when a modal's body holds no focusable control (axe
            scrollable-region-focusable). Applied only when content actually
            overflows so fitting content adds no pointless tab stop. */}
        <div
          ref={bodyRef}
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={bodyScrollable ? 0 : undefined}
          className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500"
        >
          {headerScrolls && (
            <ScrollingHeader header={header} hideClose={closeRow} />
          )}
          {children}
          {footerScrolls && <ModalFooter inBody>{footer}</ModalFooter>}
        </div>

        {!footerScrolls && <ModalFooter>{footer}</ModalFooter>}
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
