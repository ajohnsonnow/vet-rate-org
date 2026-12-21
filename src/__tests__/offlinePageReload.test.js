/**
 * public/offline.html reloads itself when the browser says it is back online.
 * Chromium also fires "online" at a page that is being navigated away from
 * (CI run 50630192029: "/" was served from the cache while offline, and 5 ms
 * later the page being left reloaded and took over). So the reload has to wait
 * and re-check, and a page that has been left must never reload.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const html = fs.readFileSync(path.join(ROOT, "public/offline.html"), "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
  (match) => match[1],
);

function bootPage({ onLine = true, visibilityState = "visible" } = {}) {
  const listeners = new Map();
  const reload = vi.fn();
  const page = {
    addEventListener: (type, fn) => {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    location: { reload },
  };
  const navigator = { onLine };
  const document = { visibilityState };
  // The script under test is the checked-in public/offline.html, run as shipped.
  // eslint-disable-next-line sonarjs/code-eval
  vm.runInNewContext(scripts.join("\n"), {
    window: page,
    navigator,
    document,
    setTimeout,
    clearTimeout,
  });
  return {
    reload,
    navigator,
    document,
    fire: (type, event = {}) =>
      (listeners.get(type) ?? []).forEach((fn) => fn(event)),
  };
}

describe("offline.html auto-retry", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("has exactly one inline script", () => {
    expect(scripts).toHaveLength(1);
  });

  it("does not reload the instant the browser reports online", () => {
    const page = bootPage();
    page.fire("online");
    expect(page.reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(499);
    expect(page.reload).not.toHaveBeenCalled();
  });

  it("reloads once after the wait when still online and visible", () => {
    const page = bootPage();
    page.fire("online");
    page.fire("online");
    vi.advanceTimersByTime(600);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload when the network dropped again during the wait", () => {
    const page = bootPage();
    page.fire("online");
    page.navigator.onLine = false;
    vi.advanceTimersByTime(600);
    expect(page.reload).not.toHaveBeenCalled();
  });

  it("does not reload when the page is hidden at the end of the wait", () => {
    const page = bootPage();
    page.fire("online");
    page.document.visibilityState = "hidden";
    vi.advanceTimersByTime(600);
    expect(page.reload).not.toHaveBeenCalled();
  });

  it("never reloads a page that has been left (pagehide)", () => {
    const page = bootPage();
    page.fire("online");
    page.fire("pagehide");
    vi.advanceTimersByTime(600);
    expect(page.reload).not.toHaveBeenCalled();
    page.fire("online");
    vi.advanceTimersByTime(600);
    expect(page.reload).not.toHaveBeenCalled();
  });

  it("never reloads a page that is being navigated away from (beforeunload)", () => {
    const page = bootPage();
    page.fire("beforeunload");
    page.fire("online");
    vi.advanceTimersByTime(600);
    expect(page.reload).not.toHaveBeenCalled();
  });

  it("works again when a left page is restored from the back/forward cache", () => {
    const page = bootPage();
    page.fire("pagehide");
    page.fire("pageshow", { persisted: true });
    page.fire("online");
    vi.advanceTimersByTime(600);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });
});
