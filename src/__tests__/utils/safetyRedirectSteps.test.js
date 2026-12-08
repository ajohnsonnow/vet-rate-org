/**
 * triggerPanicRedirect runs a fixed list of steps and then leaves the page.
 * One step failing must not cost the veteran the steps after it, and a browser
 * that blocks site storage (an expected state, not an error) must still leave
 * through location.replace, the way the normal path does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  order: [],
  stopAutoBackup: vi.fn(),
  clearBeforeUnloadWarning: vi.fn(),
}));

vi.mock("../../utils/autoBackup", () => ({
  stopAutoBackup: () => {
    calls.order.push("stopAutoBackup");
    calls.stopAutoBackup();
  },
}));
vi.mock("../../utils/beforeUnloadGuard", () => ({
  clearBeforeUnloadWarning: () => {
    calls.order.push("clearBeforeUnloadWarning");
    calls.clearBeforeUnloadWarning();
  },
}));

const { triggerPanicRedirect } = await import("../../utils/safetyRedirect");

const SAFE_URL = "https://www.weather.com";
const realLocal = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const realSession = Object.getOwnPropertyDescriptor(
  globalThis,
  "sessionStorage",
);

let replace;
let hrefAssigned;
let errorLog;
let warnLog;
let panicEvents;

function blockStorage() {
  for (const name of ["localStorage", "sessionStorage"]) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get() {
        throw new DOMException("denied", "SecurityError");
      },
    });
  }
}

const onPanicEvent = () => {
  calls.order.push("event");
  panicEvents.push("fired");
};

beforeEach(() => {
  calls.order.length = 0;
  calls.stopAutoBackup.mockClear();
  calls.clearBeforeUnloadWarning.mockClear();
  replace = vi.fn(() => calls.order.push("replace"));
  hrefAssigned = vi.fn();
  panicEvents = [];
  vi.stubGlobal("location", {
    replace,
    set href(value) {
      hrefAssigned(value);
    },
  });
  vi.stubGlobal("speechSynthesis", {
    cancel: () => calls.order.push("speech"),
  });
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  warnLog = vi.spyOn(console, "warn").mockImplementation(() => {});
  window.addEventListener("vetrate:panic-triggered", onPanicEvent);
});

afterEach(() => {
  window.removeEventListener("vetrate:panic-triggered", onPanicEvent);
  window.onbeforeunload = null;
  if (realLocal) Object.defineProperty(globalThis, "localStorage", realLocal);
  if (realSession) {
    Object.defineProperty(globalThis, "sessionStorage", realSession);
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the redirect with site storage blocked", () => {
  it("still runs every step after the storage ones, and leaves through replace", () => {
    blockStorage();
    window.onbeforeunload = () => "unsaved";

    triggerPanicRedirect();

    expect(calls.stopAutoBackup).toHaveBeenCalledTimes(1);
    expect(panicEvents).toEqual(["fired"]);
    expect(calls.clearBeforeUnloadWarning).toHaveBeenCalledTimes(1);
    expect(window.onbeforeunload).toBeNull();
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(SAFE_URL);
    expect(hrefAssigned).not.toHaveBeenCalled();
  });

  it("logs no error and no warning: blocked storage is an expected state", () => {
    blockStorage();

    triggerPanicRedirect();

    expect(errorLog).not.toHaveBeenCalled();
    expect(warnLog).not.toHaveBeenCalled();
  });
});

describe("storage failing for a reason other than being blocked", () => {
  it("still warns when the use counter cannot be written", () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    triggerPanicRedirect();

    expect(warnLog).toHaveBeenCalledWith(
      "Failed to update safety usage counter:",
      expect.objectContaining({ name: "QuotaExceededError" }),
    );
    expect(errorLog).not.toHaveBeenCalled();
  });

  it.each([
    ["a SecurityError", new DOMException("denied", "SecurityError"), 0],
    ["any other error", new Error("storage is odd"), 1],
  ])("an import marker whose removal throws %s", (_, error, warns) => {
    localStorage.setItem("vetrate_import_in_progress:x1", "{}");
    vi.spyOn(localStorage, "removeItem").mockImplementation(() => {
      throw error;
    });

    triggerPanicRedirect();

    expect(
      warnLog.mock.calls.filter(
        ([message]) =>
          message === "The import progress marker could not be cleared.",
      ),
    ).toHaveLength(warns);
    localStorage.clear();
  });

  it("still warns when the import markers cannot be cleared", () => {
    Object.defineProperty(globalThis, "sessionStorage", {
      configurable: true,
      value: {
        clear() {},
        removeItem() {
          throw new Error("storage is odd");
        },
      },
    });

    triggerPanicRedirect();

    expect(warnLog).toHaveBeenCalledWith(
      "The import progress marker could not be cleared.",
    );
  });
});

describe("one step failing", () => {
  it("does not skip the steps after it, and is reported once", () => {
    vi.stubGlobal("speechSynthesis", {
      cancel: () => {
        throw new TypeError("speech engine gone");
      },
    });

    triggerPanicRedirect();

    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0][1]).toBeInstanceOf(TypeError);
    expect(calls.stopAutoBackup).toHaveBeenCalledTimes(1);
    expect(panicEvents).toEqual(["fired"]);
    expect(calls.clearBeforeUnloadWarning).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(hrefAssigned).not.toHaveBeenCalled();
  });

  it("a failure to stop the backup does not stop the redirect", () => {
    calls.stopAutoBackup.mockImplementationOnce(() => {
      throw new Error("backup timer gone");
    });

    triggerPanicRedirect();

    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(panicEvents).toEqual(["fired"]);
    expect(calls.clearBeforeUnloadWarning).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("a failure of the beforeunload teardown still redirects", () => {
    calls.clearBeforeUnloadWarning.mockImplementationOnce(() => {
      throw new Error("guard gone");
    });
    window.onbeforeunload = () => "unsaved";

    triggerPanicRedirect();

    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(window.onbeforeunload).toBeNull();
    expect(replace).toHaveBeenCalledTimes(1);
  });
});

describe("the navigation itself", () => {
  it("uses location.href only if replace throws, and reports that once", () => {
    replace.mockImplementationOnce(() => {
      throw new Error("navigation refused");
    });

    triggerPanicRedirect();

    expect(replace).toHaveBeenCalledTimes(1);
    expect(hrefAssigned).toHaveBeenCalledTimes(1);
    expect(hrefAssigned).toHaveBeenCalledWith(SAFE_URL);
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  it("with storage blocked and replace throwing, falls back to href", () => {
    blockStorage();
    replace.mockImplementationOnce(() => {
      throw new Error("navigation refused");
    });

    triggerPanicRedirect();

    expect(hrefAssigned).toHaveBeenCalledWith(SAFE_URL);
    expect(calls.stopAutoBackup).toHaveBeenCalledTimes(1);
  });
});

describe("step order", () => {
  it("is voice, backup, event, beforeunload teardown, then the redirect", () => {
    triggerPanicRedirect();

    expect(calls.order).toEqual([
      "speech",
      "stopAutoBackup",
      "event",
      "clearBeforeUnloadWarning",
      "replace",
    ]);
  });
});
