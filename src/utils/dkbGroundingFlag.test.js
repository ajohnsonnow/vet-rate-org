import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  FULL_DKB_GROUNDING_KEY,
  FULL_DKB_GROUNDING_EVENT,
  isFullDKBGroundingEnabled,
  setFullDKBGroundingEnabled,
  subscribeFullDKBGrounding,
} from "./dkbGroundingFlag";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isFullDKBGroundingEnabled", () => {
  it("is off for everyone who has nothing stored", () => {
    expect(localStorage.getItem(FULL_DKB_GROUNDING_KEY)).toBeNull();
    expect(isFullDKBGroundingEnabled()).toBe(false);
  });

  it("is on only for the stored string true", () => {
    localStorage.setItem(FULL_DKB_GROUNDING_KEY, "true");
    expect(isFullDKBGroundingEnabled()).toBe(true);
    for (const other of ["false", "1", "TRUE", "yes", "", " true"]) {
      localStorage.setItem(FULL_DKB_GROUNDING_KEY, other);
      expect(isFullDKBGroundingEnabled(), other).toBe(false);
    }
  });

  it("is off when the browser refuses to read storage", () => {
    vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(isFullDKBGroundingEnabled()).toBe(false);
  });
});

describe("setFullDKBGroundingEnabled", () => {
  it("turns it on, reads it back and says so", () => {
    expect(setFullDKBGroundingEnabled(true)).toBe(true);
    expect(localStorage.getItem(FULL_DKB_GROUNDING_KEY)).toBe("true");
    expect(isFullDKBGroundingEnabled()).toBe(true);
  });

  it("turns it off by removing the key, so off looks the same as never set", () => {
    setFullDKBGroundingEnabled(true);
    expect(setFullDKBGroundingEnabled(false)).toBe(true);
    expect(localStorage.getItem(FULL_DKB_GROUNDING_KEY)).toBeNull();
    expect(isFullDKBGroundingEnabled()).toBe(false);
  });

  it("reports failure and stays off when the browser will not save", () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(setFullDKBGroundingEnabled(true)).toBe(false);
    expect(isFullDKBGroundingEnabled()).toBe(false);
  });

  it("reports failure when a write is accepted but does not stick", () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {});
    expect(setFullDKBGroundingEnabled(true)).toBe(false);
    expect(isFullDKBGroundingEnabled()).toBe(false);
  });

  it("reports failure when turning it off cannot be saved", () => {
    localStorage.setItem(FULL_DKB_GROUNDING_KEY, "true");
    vi.spyOn(localStorage, "removeItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(setFullDKBGroundingEnabled(false)).toBe(false);
    expect(isFullDKBGroundingEnabled()).toBe(true);
  });

  it("tells this tab's listeners, on and off", () => {
    const heard = vi.fn();
    window.addEventListener(FULL_DKB_GROUNDING_EVENT, heard);
    setFullDKBGroundingEnabled(true);
    setFullDKBGroundingEnabled(false);
    window.removeEventListener(FULL_DKB_GROUNDING_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(2);
  });
});

describe("subscribeFullDKBGrounding", () => {
  it("fires for a change made in this tab", () => {
    const listener = vi.fn();
    const stop = subscribeFullDKBGrounding(listener);
    setFullDKBGroundingEnabled(true);
    stop();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("fires for another tab changing the switch or clearing storage, not for other keys", () => {
    const listener = vi.fn();
    const stop = subscribeFullDKBGrounding(listener);
    window.dispatchEvent(
      new StorageEvent("storage", { key: FULL_DKB_GROUNDING_KEY }),
    );
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    window.dispatchEvent(new StorageEvent("storage", { key: "other" }));
    stop();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("stops listening when asked", () => {
    const listener = vi.fn();
    subscribeFullDKBGrounding(listener)();
    setFullDKBGroundingEnabled(true);
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(listener).not.toHaveBeenCalled();
  });
});
