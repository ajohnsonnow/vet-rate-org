import { describe, it, expect, vi, afterEach } from "vitest";
import { afterFirstScreen } from "./afterFirstScreen";

const setReadyState = (value) =>
  Object.defineProperty(document, "readyState", {
    configurable: true,
    get: () => value,
  });

afterEach(() => {
  delete document.readyState;
  delete window.requestIdleCallback;
  delete window.cancelIdleCallback;
  vi.useRealTimers();
});

describe("afterFirstScreen", () => {
  it("waits for the load event, then for an idle moment", () => {
    setReadyState("loading");
    let idleCallback = null;
    window.requestIdleCallback = vi.fn((cb) => {
      idleCallback = cb;
      return 7;
    });
    const task = vi.fn();

    afterFirstScreen(task);
    expect(window.requestIdleCallback).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("load"));
    expect(window.requestIdleCallback).toHaveBeenCalledWith(
      expect.any(Function),
      { timeout: 3000 },
    );
    expect(task).not.toHaveBeenCalled();

    idleCallback();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("falls back to setTimeout when requestIdleCallback is missing", () => {
    vi.useFakeTimers();
    setReadyState("complete");
    const task = vi.fn();

    afterFirstScreen(task);
    expect(task).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("never runs the task once cancelled", () => {
    vi.useFakeTimers();
    setReadyState("loading");
    const task = vi.fn();

    const cancel = afterFirstScreen(task);
    cancel();
    window.dispatchEvent(new Event("load"));
    vi.runAllTimers();
    expect(task).not.toHaveBeenCalled();
  });
});
