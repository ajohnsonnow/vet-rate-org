import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const KEY = "vet-rate-tos-accepted";

async function freshModule() {
  vi.resetModules();
  return import("./analytics.js");
}

const countScripts = () =>
  [...document.head.querySelectorAll("script")].filter((s) =>
    s.src.includes("gc.zgo.at"),
  );

beforeEach(() => {
  localStorage.clear();
  document.head.querySelectorAll("script").forEach((s) => s.remove());
});

afterEach(() => {
  vi.restoreAllMocks();
  delete navigator.globalPrivacyControl;
  delete navigator.doNotTrack;
});

describe("loadAnalyticsAfterTerms", () => {
  it("adds nothing before the Terms are accepted", async () => {
    const { loadAnalyticsAfterTerms } = await freshModule();
    expect(loadAnalyticsAfterTerms()).toBe(false);
    expect(countScripts()).toHaveLength(0);
  });

  it("adds the pinned GoatCounter script once the Terms are accepted", async () => {
    const { loadAnalyticsAfterTerms } = await freshModule();
    localStorage.setItem(KEY, "true");
    expect(loadAnalyticsAfterTerms()).toBe(true);
    const [script] = countScripts();
    expect(script.src).toBe("https://gc.zgo.at/count.js");
    expect(script.integrity).toMatch(/^sha384-/);
    expect(script.crossOrigin).toBe("anonymous");
    expect(script.dataset.goatcounter).toBe(
      "https://vet-rate-org.goatcounter.com/count",
    );
  });

  it("adds it only once however often it is called", async () => {
    const { loadAnalyticsAfterTerms } = await freshModule();
    localStorage.setItem(KEY, "true");
    loadAnalyticsAfterTerms();
    expect(loadAnalyticsAfterTerms()).toBe(false);
    expect(countScripts()).toHaveLength(1);
  });

  it("adds nothing when Global Privacy Control is on", async () => {
    const { loadAnalyticsAfterTerms } = await freshModule();
    localStorage.setItem(KEY, "true");
    Object.defineProperty(navigator, "globalPrivacyControl", {
      configurable: true,
      value: true,
    });
    expect(loadAnalyticsAfterTerms()).toBe(false);
    expect(countScripts()).toHaveLength(0);
  });

  it("adds nothing when Do Not Track is on", async () => {
    const { loadAnalyticsAfterTerms } = await freshModule();
    localStorage.setItem(KEY, "true");
    Object.defineProperty(navigator, "doNotTrack", {
      configurable: true,
      value: "1",
    });
    expect(loadAnalyticsAfterTerms()).toBe(false);
    expect(countScripts()).toHaveLength(0);
  });

  it("adds nothing when storage cannot be read", async () => {
    const { loadAnalyticsAfterTerms } = await freshModule();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    });
    expect(loadAnalyticsAfterTerms()).toBe(false);
    expect(countScripts()).toHaveLength(0);
  });
});
