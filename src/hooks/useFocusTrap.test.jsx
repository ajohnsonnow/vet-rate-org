import { describe, it, expect, vi, afterEach } from "vitest";
import { useRef, useState } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { useFocusTrap, isShortcutBlocked } from "./useFocusTrap";

function Harness({ onEscape }) {
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const ref = useRef(null);
  useFocusTrap(ref, {
    active: open,
    onEscape: onEscape || (() => setOpen(false)),
  });
  return (
    <div>
      <button data-testid="opener" onClick={() => setOpen(true)}>
        open
      </button>
      <button data-testid="rerender" onClick={() => setTick(tick + 1)}>
        rerender {tick}
      </button>
      {open && (
        <div ref={ref} data-testid="trap">
          <button data-testid="first">first</button>
          <button data-testid="second">second</button>
          <button data-testid="last" onClick={() => setOpen(false)}>
            last
          </button>
        </div>
      )}
    </div>
  );
}

// VKBViewer/TheTribunal activate the trap while still loading, rendering a
// bare dialog shell with nothing focusable inside it - `open` never toggles
// again for the loading->loaded transition, only the dialog's own children
// change once data arrives.
function LoadingHarness() {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const ref = useRef(null);
  useFocusTrap(ref, { active: open, onEscape: () => setOpen(false) });
  return (
    <div>
      <button data-testid="opener" onClick={() => setOpen(true)}>
        open
      </button>
      <button data-testid="finish-load" onClick={() => setReady(true)}>
        finish load
      </button>
      {open && (
        <div ref={ref} data-testid="trap">
          {ready && <button data-testid="loaded">loaded</button>}
        </div>
      )}
    </div>
  );
}

// Models Muster Call's Intelligence Briefing (D13-1): ResponsiveModal portals
// every dialog straight to document.body, so a "nested" dialog is a DOM
// *sibling* of its opener, not a descendant - both traps here are siblings
// too, exercising the same document-level escapeTrapStack real nested
// dialogs go through. The outer trap's "opener" button can be removed
// independently of the inner trap closing, modeling Muster Call swapping its
// formation view out from under a still-open Intelligence Briefing.
function NestedHarness({ onOuterEscape, onInnerEscape }) {
  const [openerPresent, setOpenerPresent] = useState(true);
  const [innerOpen, setInnerOpen] = useState(false);
  const outerRef = useRef(null);
  const innerRef = useRef(null);

  useFocusTrap(outerRef, { active: true, onEscape: onOuterEscape });
  useFocusTrap(innerRef, {
    active: innerOpen,
    onEscape: (e) => {
      setInnerOpen(false);
      onInnerEscape?.(e);
    },
  });

  return (
    <div>
      <div ref={outerRef} role="dialog" data-testid="outer">
        {openerPresent && (
          <button data-testid="opener" onClick={() => setInnerOpen(true)}>
            open inner
          </button>
        )}
        <button data-testid="outer-fallback-target">fallback target</button>
      </div>
      {innerOpen && (
        <div ref={innerRef} role="dialog" data-testid="inner">
          <button data-testid="inner-btn">inner content</button>
        </div>
      )}
      <button
        data-testid="remove-opener"
        onClick={() => setOpenerPresent(false)}
      >
        remove opener
      </button>
      <button
        data-testid="close-inner-directly"
        onClick={() => setInnerOpen(false)}
      >
        close inner (not via Escape)
      </button>
    </div>
  );
}

describe("useFocusTrap: nested traps (Muster Call / Intelligence Briefing shape)", () => {
  it("Escape closes only the topmost (inner) trap while both are active", () => {
    const onOuterEscape = vi.fn();
    const onInnerEscape = vi.fn();
    render(
      <NestedHarness
        onOuterEscape={onOuterEscape}
        onInnerEscape={onInnerEscape}
      />,
    );

    screen.getByTestId("opener").focus();
    fireEvent.click(screen.getByTestId("opener"));

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onInnerEscape).toHaveBeenCalledTimes(1);
    expect(onOuterEscape).not.toHaveBeenCalled();
  });

  it("after the inner trap closes, Escape closes the outer trap (stack correctly pops)", () => {
    const onOuterEscape = vi.fn();
    const onInnerEscape = vi.fn();
    render(
      <NestedHarness
        onOuterEscape={onOuterEscape}
        onInnerEscape={onInnerEscape}
      />,
    );

    fireEvent.click(screen.getByTestId("opener"));
    fireEvent.click(screen.getByTestId("close-inner-directly"));

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onOuterEscape).toHaveBeenCalledTimes(1);
  });

  it("teardown falls back to the nearest still-mounted dialog when the opener has left the DOM", () => {
    render(<NestedHarness onOuterEscape={() => {}} onInnerEscape={() => {}} />);

    fireEvent.click(screen.getByTestId("opener"));
    fireEvent.click(screen.getByTestId("remove-opener"));
    expect(screen.queryByTestId("opener")).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" }); // closes inner

    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByTestId("outer").contains(document.activeElement)).toBe(
      true,
    );
  });

  // Regression: restoreFocusOnTeardown used to treat <body> as a valid
  // "opener" (it passes document.contains + has a real .focus), so when the
  // inner trap activated while focus had already fallen to <body> - e.g. a
  // still-mounted outer dialog whose last-focused control just unmounted -
  // restoreRef captured <body>, and closing the inner trap called
  // document.body.focus() instead of ever reaching the nearest-mounted-
  // dialog fallback. The outer dialog stayed open but lost focus into it.
  it("falls back to the nearest mounted dialog, not <body>, when the inner dialog opened while focus was already on <body>", () => {
    render(<NestedHarness onOuterEscape={() => {}} onInnerEscape={() => {}} />);

    document.body.focus?.();
    document.activeElement?.blur?.();
    expect(document.activeElement).toBe(document.body);

    // No .focus() call here (unlike the other tests' opener.focus()) - jsdom
    // does not move focus on a bare click, so this opens the inner trap with
    // focus still on <body>, exactly the state restoreRef captures as
    // "opener".
    fireEvent.click(screen.getByTestId("opener"));

    fireEvent.keyDown(document, { key: "Escape" }); // closes inner

    expect(document.activeElement).not.toBe(document.body);
    expect(screen.getByTestId("outer").contains(document.activeElement)).toBe(
      true,
    );
  });

  it("Escape closes the topmost trap even when focus has fallen to <body>", () => {
    const onInnerEscape = vi.fn();
    render(
      <NestedHarness onOuterEscape={() => {}} onInnerEscape={onInnerEscape} />,
    );

    fireEvent.click(screen.getByTestId("opener"));
    document.body.focus?.();
    document.activeElement?.blur?.();
    expect(document.activeElement).toBe(document.body);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onInnerEscape).toHaveBeenCalledTimes(1);
  });
});

describe("useFocusTrap", () => {
  it("auto-focuses the first focusable when activated", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId("opener"));
    expect(document.activeElement).toBe(screen.getByTestId("first"));
  });

  it("wraps focus from last back to first on Tab", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId("opener"));
    const last = screen.getByTestId("last");
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByTestId("first"));
  });

  it("wraps focus from first back to last on Shift+Tab", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId("opener"));
    const first = screen.getByTestId("first");
    first.focus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByTestId("last"));
  });

  it("invokes onEscape when Escape is pressed", () => {
    const onEscape = vi.fn();
    render(<Harness onEscape={onEscape} />);
    fireEvent.click(screen.getByTestId("opener"));
    fireEvent.keyDown(screen.getByTestId("first"), { key: "Escape" });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it("restores focus to the opener when deactivated", () => {
    render(<Harness />);
    const opener = screen.getByTestId("opener");
    opener.focus();
    fireEvent.click(opener); // activates trap; restore target = opener
    fireEvent.click(screen.getByTestId("last")); // closes -> deactivates
    expect(document.activeElement).toBe(opener);
  });

  // Regression: the effect used to list onEscape in its dependency array.
  // Callers pass an inline arrow (`onEscape={() => setOpen(false)}`), so every
  // parent re-render gave it a new identity, tearing the trap down and
  // rebuilding it. Teardown focuses the opener and the rebuild re-runs
  // autoFocus, so a user who had tabbed to the third field got yanked back to
  // the first one whenever anything re-rendered - a real focus-management bug
  // (WCAG 3.2.2), not just churn.
  it("does not steal focus back to the top of the dialog when the parent re-renders", () => {
    render(<Harness />);
    const opener = screen.getByTestId("opener");
    opener.focus();
    fireEvent.click(opener);

    screen.getByTestId("second").focus();
    expect(document.activeElement).toBe(screen.getByTestId("second"));

    // A parent re-render that does not change `open` or the trap's config.
    fireEvent.click(screen.getByTestId("rerender"));

    expect(document.activeElement).toBe(screen.getByTestId("second"));
  });

  it("still restores focus to the opener after a parent re-render", () => {
    render(<Harness />);
    const opener = screen.getByTestId("opener");
    opener.focus();
    fireEvent.click(opener);

    screen.getByTestId("second").focus();
    fireEvent.click(screen.getByTestId("rerender"));
    fireEvent.click(screen.getByTestId("last")); // close

    expect(document.activeElement).toBe(opener);
  });

  // Dead-zone regression: a dialog that activates before it has any
  // focusable content (VKBViewer/TheTribunal while loading) used to never
  // get a second autoFocus attempt once real content rendered, so focus
  // stayed on whatever opened it - and Escape, bound to the dialog node
  // itself, never bubbled through to close it.
  it("moves focus into content that appears after the dialog activates empty (loading dead zone)", async () => {
    render(<LoadingHarness />);
    const opener = screen.getByTestId("opener");
    opener.focus();
    fireEvent.click(opener);

    expect(document.activeElement).toBe(opener);

    fireEvent.click(screen.getByTestId("finish-load"));

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId("loaded"));
    });
  });
});

// Quick Exit and the 988 link sit outside every first-run dialog but have to
// stay in its Tab order.
function ReachHarness() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useFocusTrap(ref, {
    active: open,
    reachSelector: "[data-safety-control]",
    onEscape: () => setOpen(false),
  });
  return (
    <div>
      <button data-testid="opener" onClick={() => setOpen(true)}>
        open
      </button>
      <button data-safety-control data-testid="exit">
        exit
      </button>
      <a href="#988" data-safety-control data-testid="link">
        988
      </a>
      {open && (
        <div ref={ref}>
          <button data-testid="first">first</button>
          <button data-testid="last" onClick={() => setOpen(false)}>
            last
          </button>
        </div>
      )}
    </div>
  );
}

function StackHarness() {
  const lower = useRef(null);
  const upper = useRef(null);
  useFocusTrap(upper, { reachSelector: "[data-safety-control]" });
  useFocusTrap(lower, { reachSelector: "[data-safety-control]" });
  return (
    <div>
      <button data-safety-control data-testid="exit">
        exit
      </button>
      <div style={{ zIndex: 80 }}>
        <div ref={upper} role="dialog">
          <button data-testid="upper-button">upper</button>
        </div>
      </div>
      <div style={{ zIndex: 50 }}>
        <div ref={lower} role="dialog">
          <button data-testid="lower-button">lower</button>
        </div>
      </div>
    </div>
  );
}

function OrdinaryOverFirstRunHarness() {
  const firstRun = useRef(null);
  const ordinary = useRef(null);
  useFocusTrap(firstRun, { reachSelector: "[data-safety-control]" });
  useFocusTrap(ordinary);
  return (
    <div>
      <button data-safety-control data-testid="exit">
        exit
      </button>
      <div style={{ zIndex: 50 }}>
        <div ref={firstRun} role="dialog">
          <button data-testid="first-run-button">first run</button>
        </div>
      </div>
      <div style={{ zIndex: 80 }}>
        <div ref={ordinary} role="dialog">
          <button data-testid="ordinary-first">one</button>
          <button data-testid="ordinary-last">two</button>
        </div>
      </div>
    </div>
  );
}

function UnderTourHarness() {
  const ref = useRef(null);
  useFocusTrap(ref);
  return (
    <div>
      <div className="driver-popover" role="dialog" style={{ zIndex: 100001 }}>
        <button data-testid="tour-next">next</button>
      </div>
      <div style={{ zIndex: 9999 }}>
        <div ref={ref} role="alertdialog">
          <button data-testid="crisis-call">call</button>
        </div>
      </div>
    </div>
  );
}

describe("useFocusTrap reachSelector", () => {
  const open = () => {
    render(<ReachHarness />);
    const opener = screen.getByTestId("opener");
    opener.focus();
    fireEvent.click(opener);
    return opener;
  };

  it("Tab from the last control goes to the reachable controls, then wraps", () => {
    open();
    const last = screen.getByTestId("last");
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByTestId("exit"));
    fireEvent.keyDown(document.activeElement, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByTestId("link"));
    fireEvent.keyDown(document.activeElement, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByTestId("first"));
  });

  it("Shift+Tab from the first control goes to the last reachable one, then back in", () => {
    open();
    const first = screen.getByTestId("first");
    first.focus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByTestId("link"));
    fireEvent.keyDown(document.activeElement, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByTestId("exit"));
    fireEvent.keyDown(document.activeElement, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByTestId("last"));
  });

  it("leaves Tab between controls inside the dialog to the browser", () => {
    open();
    const first = screen.getByTestId("first");
    first.focus();
    const proceeded = fireEvent.keyDown(first, { key: "Tab" });
    expect(proceeded).toBe(true);
    expect(document.activeElement).toBe(first);
  });

  it("returns focus to the opener after the dialog closes from a reachable control", () => {
    const opener = open();
    screen.getByTestId("exit").focus();
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(document.activeElement).toBe(opener);
  });

  it("does not add reachable controls to a trap that has no reachSelector", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId("opener"));
    const last = screen.getByTestId("last");
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByTestId("first"));
  });

  it("a dialog painted underneath does not take focus from the one on top", () => {
    render(<StackHarness />);
    expect(document.activeElement).toBe(screen.getByTestId("upper-button"));
    screen.getByTestId("exit").focus();
    fireEvent.keyDown(document.activeElement, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByTestId("upper-button"));
  });

  it("an ordinary dialog painted over a first-run one keeps Tab to itself", () => {
    render(<OrdinaryOverFirstRunHarness />);
    expect(document.activeElement).toBe(screen.getByTestId("ordinary-first"));
    const last = screen.getByTestId("ordinary-last");
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByTestId("ordinary-first"));
    fireEvent.keyDown(document.activeElement, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("a dialog opened while the tour's popover is still up still takes focus", () => {
    render(<UnderTourHarness />);
    expect(document.activeElement).toBe(screen.getByTestId("crisis-call"));
  });
});

describe("useFocusTrap: dialogs with the same paint order", () => {
  function Dialog({ testId, children, onEscape }) {
    const ref = useRef(null);
    useFocusTrap(ref, { active: true, onEscape });
    return (
      <div ref={ref} role="dialog" data-testid={testId}>
        {children}
      </div>
    );
  }

  it("leaves focus in the dialog mounted last when the content under it changes", async () => {
    const both = (extra) => (
      <>
        <Dialog testId="outer">
          <button>outer close</button>
          {extra && <p>The list has loaded.</p>}
        </Dialog>
        <Dialog testId="inner">
          <button data-testid="inner-button">inner</button>
        </Dialog>
      </>
    );
    const { rerender } = render(both(false));
    expect(screen.getByTestId("inner-button")).toHaveFocus();
    rerender(both(true));
    await Promise.resolve();
    expect(screen.getByTestId("inner-button")).toHaveFocus();
  });

  it("Escape closes only the dialog painted on top, not the one mounted last", () => {
    const closeLower = vi.fn();
    const closeUpper = vi.fn();
    render(
      <>
        <div style={{ zIndex: 80 }}>
          <Dialog testId="upper" onEscape={closeUpper}>
            <button>upper</button>
          </Dialog>
        </div>
        <div style={{ zIndex: 60 }}>
          <Dialog testId="lower" onEscape={closeLower}>
            <button>lower</button>
          </Dialog>
        </div>
      </>,
    );
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(closeUpper).toHaveBeenCalledTimes(1);
    expect(closeLower).not.toHaveBeenCalled();
  });
});

describe("isShortcutBlocked", () => {
  const dialogAt = (z, extra = {}) => {
    const el = document.createElement("div");
    el.setAttribute("role", "dialog");
    el.style.zIndex = String(z);
    el.style.position = "fixed";
    Object.entries(extra).forEach(([k, v]) => el.setAttribute(k, v));
    document.body.appendChild(el);
    return el;
  };
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("is free when nothing is open", () => {
    expect(isShortcutBlocked(100)).toBe(false);
  });

  it("is free while only a dialog painted below is open", () => {
    dialogAt(50);
    dialogAt(80);
    expect(isShortcutBlocked(100)).toBe(false);
  });

  it("is blocked by a dialog painted above or level with it", () => {
    dialogAt(9999);
    expect(isShortcutBlocked(100)).toBe(true);
    document.body.innerHTML = "";
    dialogAt(100);
    expect(isShortcutBlocked(100)).toBe(true);
  });

  it("is blocked by the tour's popover and the crisis page", () => {
    const popover = dialogAt(100001);
    popover.className = "driver-popover";
    expect(isShortcutBlocked(100)).toBe(true);
    popover.remove();
    dialogAt(9999, { role: "alertdialog" });
    expect(isShortcutBlocked(100)).toBe(true);
  });

  it("ignores a dialog that is not shown", () => {
    dialogAt(9999).style.display = "none";
    expect(isShortcutBlocked(100)).toBe(false);
  });
});
