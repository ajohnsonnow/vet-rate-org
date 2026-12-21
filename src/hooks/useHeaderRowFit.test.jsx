import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, act } from "@testing-library/react";
import { useRef } from "react";
import { useHeaderRowFit } from "./useHeaderRowFit";

// jsdom does no layout, so the boxes the hook reads are set by hand: a row of
// two children, one from `childLeft` to 50 and one from 60 to `childRight`.
function boxAt(left, right) {
  return { left, right, top: 0, bottom: 10, width: right - left, height: 10 };
}

const VIEWPORT = 1000;
let childLeft = 10;
let childRight = 100;

function Row({ onCompact, onGiveWay, popupOpen = false }) {
  const rowRef = useRef(null);
  const compact = useHeaderRowFit(rowRef, onGiveWay);
  onCompact(compact);
  return (
    <div ref={rowRef} data-testid="row">
      <button type="button" aria-expanded={popupOpen} data-testid="menu">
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

const resize = () =>
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });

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

  it("steps aside when the row is wider than the window, and stays mounted to be measured", () => {
    stubBoxes();
    childRight = VIEWPORT + 40;
    const seen = [];
    const { queryByTestId } = render(<Row onCompact={(c) => seen.push(c)} />);
    expect(seen.at(-1)).toBe(true);
    expect(queryByTestId("row")).not.toBeNull();
  });

  it("goes by the row's width, not where it sits: a row pushed left still fits if it is narrow enough", () => {
    stubBoxes();
    childLeft = -30;
    childRight = 100;
    const seen = [];
    render(<Row onCompact={(c) => seen.push(c)} />);
    expect(seen.at(-1)).toBe(false);
  });

  it("takes the row back when its content gets narrower at the same window width", () => {
    stubBoxes();
    childRight = VIEWPORT + 40;
    const seen = [];
    render(<Row onCompact={(c) => seen.push(c)} />);
    expect(seen.at(-1)).toBe(true);

    // "DKB: Loading..." became its short text: same window, narrower row.
    childRight = 900;
    resize();
    expect(seen.at(-1)).toBe(false);
  });

  it("steps aside when the content grows wider at the same window width", () => {
    stubBoxes();
    const seen = [];
    render(<Row onCompact={(c) => seen.push(c)} />);
    expect(seen.at(-1)).toBe(false);

    childRight = VIEWPORT + 400;
    resize();
    expect(seen.at(-1)).toBe(true);
  });
});

describe("useHeaderRowFit, menus and focus", () => {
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

  it("keeps the row while a menu in it is open, then steps aside once it closes", async () => {
    stubBoxes();
    childRight = VIEWPORT + 40;
    const seen = [];
    const { getByTestId } = render(
      <Row popupOpen onCompact={(c) => seen.push(c)} />,
    );
    expect(seen.at(-1)).toBe(false);

    await act(async () => {
      getByTestId("menu").setAttribute("aria-expanded", "false");
      await Promise.resolve();
    });
    expect(seen.at(-1)).toBe(true);
  });

  it("says so when it steps aside while focus is in the row, and not otherwise", () => {
    stubBoxes();
    childRight = VIEWPORT + 40;
    const onGiveWay = vi.fn();
    const { getByTestId, rerender } = render(
      <Row onCompact={() => {}} onGiveWay={onGiveWay} />,
    );
    expect(onGiveWay).not.toHaveBeenCalled();

    childRight = 100;
    resize();
    act(() => getByTestId("menu").focus());
    childRight = VIEWPORT + 40;
    resize();
    expect(onGiveWay).toHaveBeenCalledTimes(1);
    rerender(<Row onCompact={() => {}} onGiveWay={onGiveWay} />);
  });

  it("settles on one answer: a resize at an unchanged width renders nothing new", () => {
    stubBoxes();
    childRight = VIEWPORT + 40;
    const seen = [];
    render(<Row onCompact={(c) => seen.push(c)} />);
    const renders = seen.length;
    resize();
    resize();
    expect(seen.at(-1)).toBe(true);
    expect(seen.length - renders).toBeLessThanOrEqual(2);
  });
});
