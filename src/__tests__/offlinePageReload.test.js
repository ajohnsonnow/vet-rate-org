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
  const listeners = { window: new Map(), document: new Map() };
  const reload = vi.fn();
  const target = (name) => ({
    addEventListener: (type, fn) => {
      listeners[name].set(type, [...(listeners[name].get(type) ?? []), fn]);
    },
  });
  const page = { ...target("window"), location: { reload } };
  const navigator = { onLine };
  const document = { ...target("document"), visibilityState };
  // The script under test is the checked-in public/offline.html, run as shipped.
  // eslint-disable-next-line sonarjs/code-eval
  vm.runInNewContext(scripts.join("\n"), {
    window: page,
    navigator,
    document,
    setTimeout,
    clearTimeout,
  });
  const fireOn = (name, type, event = {}) =>
    (listeners[name].get(type) ?? []).forEach((fn) => fn(event));
  return {
    reload,
    navigator,
    document,
    fire: (type, event) => fireOn("window", type, event),
    show: () => {
      document.visibilityState = "visible";
      fireOn("document", "visibilitychange");
    },
    hide: () => {
      document.visibilityState = "hidden";
      fireOn("document", "visibilitychange");
    },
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

describe("offline.html auto-retry after a cancelled navigation, a hidden tab or a cache restore", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("still reloads after a navigation away was cancelled and the page stayed", () => {
    const page = bootPage();
    page.fire("beforeunload");
    vi.advanceTimersByTime(3100);
    page.fire("online");
    vi.advanceTimersByTime(600);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload for an online event inside the window of a navigation away", () => {
    const page = bootPage();
    page.fire("beforeunload");
    vi.advanceTimersByTime(1000);
    page.fire("online");
    vi.advanceTimersByTime(600);
    expect(page.reload).not.toHaveBeenCalled();
  });

  it("reloads once when online arrived while hidden and the tab is shown again", () => {
    const page = bootPage({ visibilityState: "hidden" });
    page.fire("online");
    vi.advanceTimersByTime(600);
    expect(page.reload).not.toHaveBeenCalled();
    page.show();
    vi.advanceTimersByTime(600);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload when the tab is shown again and the browser is offline", () => {
    const page = bootPage({ visibilityState: "hidden", onLine: false });
    page.show();
    vi.advanceTimersByTime(600);
    expect(page.reload).not.toHaveBeenCalled();
  });

  it("reloads once for a page restored from the back/forward cache while online", () => {
    const page = bootPage();
    page.fire("pagehide");
    page.fire("pageshow", { persisted: true });
    vi.advanceTimersByTime(600);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload a restored page that is still offline", () => {
    const page = bootPage({ onLine: false });
    page.fire("pageshow", { persisted: true });
    vi.advanceTimersByTime(600);
    expect(page.reload).not.toHaveBeenCalled();
  });
});
