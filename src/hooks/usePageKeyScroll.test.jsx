import { describe, it, expect, vi, afterEach } from "vitest";
import { useRef } from "react";
import { render, fireEvent } from "@testing-library/react";
import usePageKeyScroll, { keyScrollStep } from "./usePageKeyScroll";

describe("keyScrollStep", () => {
  const step = (key, mods = {}) => keyScrollStep({ key, ...mods }, 800);

  it("moves most of a screen for Page Down, Page Up and Space", () => {
    expect(step("PageDown")).toEqual({ by: 700 });
    expect(step("PageUp")).toEqual({ by: -700 });
    expect(step(" ")).toEqual({ by: 700 });
    expect(step(" ", { shiftKey: true })).toEqual({ by: -700 });
  });

  it("moves a whole number of pixels on a page of any height", () => {
    expect(keyScrollStep({ key: "PageDown" }, 900)).toEqual({ by: 788 });
    expect(keyScrollStep({ key: " ", shiftKey: true }, 900)).toEqual({
      by: -788,
    });
  });

  it("moves a line for the arrow keys", () => {
    expect(step("ArrowDown")).toEqual({ by: 40 });
    expect(step("ArrowUp")).toEqual({ by: -40 });
  });

  it("goes to either end for Home and End", () => {
    expect(step("Home")).toEqual({ to: "start" });
    expect(step("End")).toEqual({ to: "end" });
  });

  it("leaves other keys and browser shortcuts alone", () => {
    expect(step("a")).toBeNull();
    expect(step("Tab")).toBeNull();
    expect(step("ArrowLeft")).toBeNull();
    expect(step("ArrowDown", { altKey: true })).toBeNull();
    expect(step("End", { ctrlKey: true })).toBeNull();
    expect(step("PageDown", { metaKey: true })).toBeNull();
    expect(step("PageDown", { shiftKey: true })).toBeNull();
  });
});

// jsdom has no layout, so the scroller's sizes and its scroll methods are
// stand-ins here. The real scrolling is checked in a browser by
// tests/e2e/keyboard-home.spec.ts.
let scroller;

function standIn(el) {
  scroller = el;
  if (!el) return;
  Object.defineProperty(el, "clientHeight", { value: 800 });
  Object.defineProperty(el, "scrollHeight", {
    value: 5000,
    configurable: true,
  });
  el.scrollBy = vi.fn();
  el.scrollTo = vi.fn();
}

function Page() {
  const ref = useRef(null);
  usePageKeyScroll(ref);
  return (
    <div
      ref={(el) => {
        ref.current = el;
        standIn(el);
      }}
    >
      <input aria-label="field" />
    </div>
  );
}

describe("usePageKeyScroll", () => {
  afterEach(() => document.body.classList.remove("modal-open"));

  it("scrolls the page when a scroll key is pressed with nothing focused", () => {
    render(<Page />);
    const notPrevented = fireEvent.keyDown(document.body, { key: "PageDown" });
    expect(scroller.scrollBy).toHaveBeenCalledWith({
      top: 700,
      behavior: "auto",
    });
    expect(notPrevented).toBe(false);
  });

  it("goes to the end on End and back to the start on Home", () => {
    render(<Page />);
    fireEvent.keyDown(document.body, { key: "End" });
    expect(scroller.scrollTo).toHaveBeenLastCalledWith({
      top: 5000,
      behavior: "auto",
    });
    fireEvent.keyDown(document.body, { key: "Home" });
    expect(scroller.scrollTo).toHaveBeenLastCalledWith({
      top: 0,
      behavior: "auto",
    });
  });

  it("steps at once while a key is held down", () => {
    render(<Page />);
    fireEvent.keyDown(document.body, { key: "ArrowDown", repeat: true });
    expect(scroller.scrollBy).toHaveBeenCalledWith({
      top: 40,
      behavior: "instant",
    });
  });

  it("leaves a key pressed inside a control to that control", () => {
    const { getByLabelText } = render(<Page />);
    const notPrevented = fireEvent.keyDown(getByLabelText("field"), {
      key: " ",
    });
    expect(scroller.scrollBy).not.toHaveBeenCalled();
    expect(notPrevented).toBe(true);
  });

  it("does not move the page behind an open dialog", () => {
    render(<Page />);
    document.body.classList.add("modal-open");
    const notPrevented = fireEvent.keyDown(document.body, { key: "PageDown" });
    expect(scroller.scrollBy).not.toHaveBeenCalled();
    expect(notPrevented).toBe(true);
  });

  it("stands aside where the page itself scrolls, as on a phone", () => {
    render(<Page />);
    Object.defineProperty(scroller, "scrollHeight", { value: 800 });
    const notPrevented = fireEvent.keyDown(document.body, { key: "PageDown" });
    expect(scroller.scrollBy).not.toHaveBeenCalled();
    expect(notPrevented).toBe(true);
  });

  it("stands aside when another handler has already used the key", () => {
    render(<Page />);
    const used = (event) => event.preventDefault();
    document.body.addEventListener("keydown", used);
    fireEvent.keyDown(document.body, { key: "PageDown" });
    document.body.removeEventListener("keydown", used);
    expect(scroller.scrollBy).not.toHaveBeenCalled();
  });

  it("stops listening when the page is gone", () => {
    const { unmount } = render(<Page />);
    const last = scroller;
    unmount();
    fireEvent.keyDown(document.body, { key: "PageDown" });
    expect(last.scrollBy).not.toHaveBeenCalled();
  });
});
