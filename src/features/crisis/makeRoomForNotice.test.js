import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import makeRoomForNotice from "./makeRoomForNotice";

// jsdom does no layout, so each element is given the box the browser would.
function boxOf(el, { top, height }) {
  el.getBoundingClientRect = () => ({
    top,
    height,
    bottom: top + height,
    left: 0,
    right: 390,
    width: 390,
  });
}

function setUp({ noticePosition = "fixed", panelStyle = "" } = {}) {
  const panel = document.createElement("div");
  panel.setAttribute("style", panelStyle);
  const notice = document.createElement("section");
  notice.style.position = noticePosition;
  panel.append(notice);
  document.body.append(panel);
  boxOf(panel, { top: 80, height: 764 });
  boxOf(notice, { top: 665, height: 179 });
  return { panel, notice };
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  document.documentElement.removeAttribute("style");
});

describe("makeRoomForNotice", () => {
  it("ends a panel at the top of a fixed notice, and lets it scroll", () => {
    const { panel, notice } = setUp({ panelStyle: "overflow-y: hidden" });
    makeRoomForNotice(panel, notice);

    // 80 + 764 = 844 is the foot; the notice begins at 665, so 179 goes.
    expect(panel.style.maxHeight).toBe("585px");
    expect(panel.style.overflowY).toBe("auto");
  });

  it("gives the panel back exactly as it was", () => {
    const { panel, notice } = setUp({
      panelStyle: "overflow-y: hidden; max-height: 700px",
    });
    const undo = makeRoomForNotice(panel, notice);
    expect(panel.style.maxHeight).toBe("585px");

    undo();
    expect(panel.style.maxHeight).toBe("700px");
    expect(panel.style.overflowY).toBe("hidden");
  });

  it("leaves a panel that the notice does not reach, and a notice in the flow", () => {
    const clear = setUp();
    boxOf(clear.panel, { top: 80, height: 500 });
    makeRoomForNotice(clear.panel, clear.notice);
    expect(clear.panel.style.maxHeight).toBe("");

    document.body.replaceChildren();
    const inFlow = setUp({ noticePosition: "relative" });
    makeRoomForNotice(inFlow.panel, inFlow.notice);
    expect(inFlow.panel.style.maxHeight).toBe("");
  });

  it("leaves a sheet that sits under the notice alone", () => {
    const { panel, notice } = setUp();
    boxOf(panel, { top: 700, height: 144 });
    makeRoomForNotice(panel, notice);
    expect(panel.style.maxHeight).toBe("");
  });

  it("keeps a centred panel's top reachable once it scrolls", () => {
    const { panel, notice } = setUp({
      panelStyle:
        "display: flex; flex-direction: column; justify-content: center",
    });
    const undo = makeRoomForNotice(panel, notice);
    expect(panel.style.justifyContent).toBe("safe center");
    undo();
    expect(panel.style.justifyContent).toBe("center");
  });
});

describe("makeRoomForNotice in a layer, and after the app changed things", () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.documentElement.removeAttribute("style");
  });

  it("pads the nearest fixed layer, not an outer one, and never by less than nothing", () => {
    const outer = document.createElement("div");
    outer.style.position = "fixed";
    const inner = document.createElement("div");
    inner.style.position = "fixed";
    const { panel, notice } = setUp();
    inner.append(panel);
    outer.append(inner);
    document.body.append(outer);
    boxOf(outer, { top: 0, height: 844 });
    boxOf(inner, { top: 0, height: 844 });

    const undo = makeRoomForNotice(panel, notice);
    expect(inner.style.paddingBottom).toBe("179px");
    expect(outer.style.paddingBottom).toBe("");
    undo();
    expect(inner.style.paddingBottom).toBe("");

    boxOf(inner, { top: 0, height: 600 });
    makeRoomForNotice(panel, notice);
    expect(inner.style.paddingBottom).toBe("0px");
  });

  it("leaves what the app set meanwhile as the app set it", () => {
    const { panel, notice } = setUp({ panelStyle: "max-height: 700px" });
    const undo = makeRoomForNotice(panel, notice);
    expect(panel.style.maxHeight).toBe("585px");

    panel.style.maxHeight = "300px";
    undo();
    expect(panel.style.maxHeight).toBe("300px");
  });
});

describe("makeRoomForNotice fitting again", () => {
  let watchers;
  beforeEach(() => {
    watchers = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(onSize) {
          watchers.push(onSize);
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal("requestAnimationFrame", (run) => setTimeout(run, 0));
    vi.stubGlobal("cancelAnimationFrame", (id) => clearTimeout(id));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
    document.documentElement.removeAttribute("style");
  });

  const later = () => new Promise((resolve) => setTimeout(resolve, 20));

  it("shrinks the panel again when the screen is resized", async () => {
    const { panel, notice } = setUp({ panelStyle: "overflow-y: hidden" });
    makeRoomForNotice(panel, notice);
    expect(panel.style.maxHeight).toBe("585px");

    boxOf(notice, { top: 600, height: 244 });
    boxOf(panel, { top: 80, height: 764 });
    panel.style.maxHeight = "";
    window.dispatchEvent(new Event("resize"));
    await later();
    expect(panel.style.maxHeight).toBe("520px");
  });

  it("shrinks the panel again when the notice or the panel changes size", async () => {
    const { panel, notice } = setUp({ panelStyle: "overflow-y: hidden" });
    makeRoomForNotice(panel, notice);
    expect(watchers).toHaveLength(1);

    boxOf(notice, { top: 700, height: 144 });
    boxOf(panel, { top: 80, height: 764 });
    watchers.forEach((onSize) => onSize());
    await later();
    expect(panel.style.maxHeight).toBe("620px");
  });

  it("stands on the bottom bar once what covered it is taken away", async () => {
    Object.defineProperty(window, "innerHeight", {
      value: 844,
      configurable: true,
    });
    const { panel, notice } = setUp();
    const bar = document.createElement("nav");
    bar.setAttribute("data-mobile-bottom-nav", "");
    document.body.append(bar);
    boxOf(bar, { top: 774, height: 70 });
    const cover = document.createElement("div");
    let covered = true;
    document.elementsFromPoint = () => [notice, covered ? cover : bar];

    makeRoomForNotice(panel, notice);
    expect(notice.style.bottom).toBe("");

    covered = false;
    cover.remove();
    document.body.append(document.createElement("i"));
    await later();
    delete document.elementsFromPoint;
    expect(notice.style.bottom).toBe("70px");
  });

  it("stops fitting once it is released", async () => {
    const { panel, notice } = setUp({ panelStyle: "overflow-y: hidden" });
    const undo = makeRoomForNotice(panel, notice);
    undo();
    boxOf(notice, { top: 600, height: 244 });
    window.dispatchEvent(new Event("resize"));
    await later();
    expect(panel.style.maxHeight).toBe("");
  });
});

describe("makeRoomForNotice with the phone's bottom bar", () => {
  const FOOT = 844;

  function withBar(coveredBy) {
    const { panel, notice } = setUp();
    const bar = document.createElement("nav");
    bar.setAttribute("data-mobile-bottom-nav", "");
    document.body.append(bar);
    boxOf(bar, { top: FOOT - 70, height: 70 });
    document.elementsFromPoint = () => [notice, coveredBy?.(bar) ?? bar];
    return { panel, notice, bar };
  }

  beforeEach(() => {
    Object.defineProperty(window, "innerHeight", {
      value: FOOT,
      configurable: true,
    });
  });

  afterEach(() => {
    delete document.elementsFromPoint;
    document.body.replaceChildren();
    document.documentElement.removeAttribute("style");
  });

  it("stands on the bar where it can be pressed, and tells the floating buttons", () => {
    const { panel, notice } = withBar();
    const undo = makeRoomForNotice(panel, notice);

    expect(notice.style.bottom).toBe("70px");
    expect(
      document.documentElement.style.getPropertyValue("--crisis-lift"),
    ).toBe("179px");
    undo();
    expect(notice.style.bottom).toBe("");
    expect(
      document.documentElement.style.getPropertyValue("--crisis-lift"),
    ).toBe("");
  });

  it("stays at the foot when a dialog's backdrop is over the bar", () => {
    const backdrop = document.createElement("div");
    const { panel, notice } = withBar(() => backdrop);
    makeRoomForNotice(panel, notice);
    expect(notice.style.bottom).toBe("");
  });

  it("stays at the foot when the bar is not shown", () => {
    const { panel, notice, bar } = withBar();
    boxOf(bar, { top: 0, height: 0 });
    makeRoomForNotice(panel, notice);
    expect(notice.style.bottom).toBe("");
  });
});

describe("makeRoomForNotice in a tour step", () => {
  afterEach(() => {
    document.body.replaceChildren();
    document.documentElement.removeAttribute("style");
  });

  it("stands a tour step on a notice that is fixed to the screen", () => {
    Object.defineProperty(window, "innerHeight", {
      value: 390,
      configurable: true,
    });
    const { panel, notice } = setUp();
    panel.classList.add("driver-popover");
    boxOf(notice, { top: 306, height: 84 });
    const undo = makeRoomForNotice(panel, notice);

    expect(
      document.documentElement.style.getPropertyValue("--crisis-lift"),
    ).toBe("84px");
    undo();
    expect(
      document.documentElement.style.getPropertyValue("--crisis-lift"),
    ).toBe("");
  });
});

describe("makeRoomForNotice, for the notice itself", () => {
  it("takes the filter off a box the fixed notice is inside, and puts it back", () => {
    const { panel, notice } = setUp();
    const backdrop = document.createElement("div");
    backdrop.setAttribute("style", "filter: blur(4px)");
    backdrop.append(panel);
    document.body.append(backdrop);

    const undo = makeRoomForNotice(panel, notice);
    expect(backdrop.style.filter).toBe("none");

    undo();
    expect(backdrop.style.filter).toBe("blur(4px)");
    expect(backdrop.style.transitionProperty).toBe("");
  });

  it("leaves a filter on the root, which moves nothing that is fixed", () => {
    const { panel, notice } = setUp();
    document.documentElement.style.filter = "sepia(10%)";

    makeRoomForNotice(panel, notice);
    expect(document.documentElement.style.filter).toBe("sepia(10%)");
  });

  it("marks a notice that has to scroll for as long as it is raised", () => {
    const { panel, notice } = setUp();
    Object.defineProperty(notice, "scrollHeight", { value: 600 });
    Object.defineProperty(notice, "clientHeight", { value: 400 });

    const undo = makeRoomForNotice(panel, notice);
    expect(notice.hasAttribute("data-scrolls")).toBe(true);

    undo();
    expect(notice.hasAttribute("data-scrolls")).toBe(false);
  });
});
