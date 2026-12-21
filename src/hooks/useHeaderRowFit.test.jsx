import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, act } from "@testing-library/react";
import { useRef } from "react";
import { useHeaderRowFit } from "./useHeaderRowFit";

// jsdom does no layout, so the boxes the hook reads are set by hand: a row of
// two children whose ends sit at `left` and `right`.
function boxAt(left, right) {
  return { left, right, top: 0, bottom: 10, width: right - left, height: 10 };
}

const VIEWPORT = 1000;
let childLeft = 10;
let childRight = 100;

function Row({ onCompact, popupOpen = false }) {
  const rowRef = useRef(null);
  const compact = useHeaderRowFit(rowRef);
  onCompact(compact);
  if (compact) return null;
  return (
    <div ref={rowRef} data-testid="row">
      <button type="button" aria-expanded={popupOpen}>
        menu
      </button>
      <span />
      <span />
    </div>
  );
}

function stubBoxes() {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function box() {
      if (this.tagName !== "SPAN") return boxAt(0, 0);
      const first = this === this.parentElement.querySelector("span");
      return first ? boxAt(childLeft, 50) : boxAt(60, childRight);
    },
  );
}

describe("useHeaderRowFit", () => {
  beforeEach(() => {
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: VIEWPORT,
    });
  });
  afterEach(() => {
    delete document.documentElement.clientWidth;
    vi.restoreAllMocks();
    childLeft = 10;
    childRight = 100;
  });

  it("keeps the row while it fits inside the window", () => {
    stubBoxes();
    const seen = [];
    render(<Row onCompact={(c) => seen.push(c)} />);
    expect(seen.at(-1)).toBe(false);
  });

  it("steps aside when the row runs off the right edge", () => {
    stubBoxes();
    childRight = VIEWPORT + 40;
    const seen = [];
    const { queryByTestId } = render(<Row onCompact={(c) => seen.push(c)} />);
    expect(seen.at(-1)).toBe(true);
    expect(queryByTestId("row")).toBeNull();
  });

  it("steps aside when the row runs off the left edge", () => {
    stubBoxes();
    childLeft = -30;
    const seen = [];
    render(<Row onCompact={(c) => seen.push(c)} />);
    expect(seen.at(-1)).toBe(true);
  });

  it("brings the row back once the window is wider", () => {
    stubBoxes();
    childRight = VIEWPORT + 40;
    const seen = [];
    const { queryByTestId } = render(<Row onCompact={(c) => seen.push(c)} />);
    expect(seen.at(-1)).toBe(true);

    childRight = 100;
    const wider = window.innerWidth + 200;
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: wider,
    });
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(seen.at(-1)).toBe(false);
    expect(queryByTestId("row")).not.toBeNull();
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: wider - 200,
    });
  });

  it("keeps the row while a menu in it is open, even when it is too wide", () => {
    stubBoxes();
    childRight = VIEWPORT + 40;
    const seen = [];
    const { queryByTestId } = render(
      <Row popupOpen onCompact={(c) => seen.push(c)} />,
    );
    expect(seen.at(-1)).toBe(false);
    expect(queryByTestId("row")).not.toBeNull();
  });

  it("does not bring the row back at the same width while it still does not fit", () => {
    stubBoxes();
    childRight = VIEWPORT + 40;
    const seen = [];
    render(<Row onCompact={(c) => seen.push(c)} />);
    const renders = seen.length;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(seen.at(-1)).toBe(true);
    expect(seen.length - renders).toBeLessThanOrEqual(1);
  });
});
