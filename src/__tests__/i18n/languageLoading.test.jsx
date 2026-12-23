/**
 * English and the crisis strings ship with the first screen; every other
 * language's strings load when that language is in use. These tests run on a
 * fresh copy of LanguageContext (the shared test setup preloads every
 * language, which would hide the loading).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, waitFor } from "@testing-library/react";
import { APP_TRANSLATIONS } from "../../i18n/translations";

const ES_FILE = "../../generated/i18n/lang/es.json";
const KO_FILE = "../../generated/i18n/lang/ko.json";

let seen = null;
async function renderProvider() {
  const { LanguageProvider, useLanguage } =
    await import("../../contexts/LanguageContext");
  function Probe() {
    seen = useLanguage();
    return null;
  }
  render(
    <LanguageProvider>
      <Probe />
    </LanguageProvider>,
  );
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  seen = null;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.doUnmock(ES_FILE);
  vi.doUnmock(KO_FILE);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a returning visitor whose saved language is Spanish", () => {
  it("holds start-up until the Spanish strings arrive, then shows them", async () => {
    localStorage.setItem("vetrate_language", "es");
    await renderProvider();

    expect(seen.localeReady).toBe(false);
    expect(seen.pendingLanguage).toBe("es");
    expect(seen.language).toBe("en");

    await waitFor(() => expect(seen.localeReady).toBe(true));
    expect(seen.language).toBe("es");
    expect(seen.pendingLanguage).toBeNull();
    expect(seen.t("common", "close")).toBe(APP_TRANSLATIONS.common.close.es);
    expect(document.documentElement.lang).toBe("es");
  });

  it("has the crisis and Quick Exit strings in Spanish before the file arrives", async () => {
    vi.doMock(ES_FILE, () => new Promise(() => {}));
    localStorage.setItem("vetrate_language", "es");
    await renderProvider();

    expect(seen.localeReady).toBe(false);
    expect(seen.crisisLanguage).toBe("es");
    expect(seen.t("crisisModal", "callNow")).toBe(
      APP_TRANSLATIONS.crisisModal.callNow.es,
    );
    expect(seen.crisisTextLang("callNow")).toBe("es");
  });

  it("stops waiting after the time limit and shows English meanwhile", async () => {
    vi.useFakeTimers();
    vi.doMock(ES_FILE, () => new Promise(() => {}));
    localStorage.setItem("vetrate_language", "es");
    const { LOCALE_WAIT_MS } = await import("../../contexts/LanguageContext");
    await renderProvider();
    expect(seen.localeReady).toBe(false);

    act(() => vi.advanceTimersByTime(LOCALE_WAIT_MS));
    expect(seen.localeReady).toBe(true);
    expect(seen.pendingLanguage).toBe("es");
    expect(seen.t("common", "close")).toBe(APP_TRANSLATIONS.common.close.en);
  });

  it("falls back to English, says so, and keeps crisis text in Spanish when the file fails", async () => {
    vi.doMock(ES_FILE, () => {
      throw new Error("Failed to fetch dynamically imported module");
    });
    localStorage.setItem("vetrate_language", "es");
    await renderProvider();

    await waitFor(() => expect(seen.failedLanguage).toBe("es"));
    expect(seen.localeReady).toBe(true);
    expect(seen.language).toBe("en");
    expect(seen.t("common", "close")).toBe(APP_TRANSLATIONS.common.close.en);
    expect(seen.t("crisisModal", "callNow")).toBe(
      APP_TRANSLATIONS.crisisModal.callNow.es,
    );
    expect(localStorage.getItem("vetrate_language")).toBe("es");
  });
});

describe("an English visitor", () => {
  it("is ready at once, with nothing to load", async () => {
    await renderProvider();
    expect(seen.localeReady).toBe(true);
    expect(seen.language).toBe("en");
    expect(seen.pendingLanguage).toBeNull();
  });

  it("who picks Korean sees a loading state, then Korean", async () => {
    await renderProvider();
    act(() => seen.setLanguage("ko"));

    expect(seen.pendingLanguage).toBe("ko");
    expect(seen.language).toBe("en");
    expect(seen.crisisLanguage).toBe("ko");
    expect(seen.localeReady).toBe(true);

    await waitFor(() => expect(seen.language).toBe("ko"));
    expect(seen.pendingLanguage).toBeNull();
    expect(seen.t("common", "close")).toBe(APP_TRANSLATIONS.common.close.ko);
  });
});

describe("the splash and the notice", () => {
  it("keeps the splash's Enter button disabled while the saved language loads", async () => {
    vi.doMock(ES_FILE, () => new Promise(() => {}));
    vi.useFakeTimers();
    localStorage.setItem("vetrate_language", "es");
    const { LanguageProvider, LOCALE_WAIT_MS } =
      await import("../../contexts/LanguageContext");
    const { default: DisclaimerSplash } =
      await import("../../components/DisclaimerSplash");
    const view = render(
      <LanguageProvider>
        <DisclaimerSplash onAcknowledge={() => {}} />
      </LanguageProvider>,
    );
    act(() => vi.advanceTimersByTime(LOCALE_WAIT_MS));

    const enter = view.getByRole("button", {
      name: APP_TRANSLATIONS.splash.enterVetRate.en,
    });
    expect(enter).toBeDisabled();
    expect(view.getByRole("status")).toHaveTextContent("Español");
  });

  it("offers Try again when a chosen language couldn't load", async () => {
    vi.doMock(KO_FILE, () => {
      throw new Error("Failed to fetch dynamically imported module");
    });
    const { LanguageProvider, useLanguage } =
      await import("../../contexts/LanguageContext");
    const { default: LanguageLoadNotice } =
      await import("../../components/LanguageLoadNotice");
    function Picker() {
      seen = useLanguage();
      return <LanguageLoadNotice />;
    }
    const view = render(
      <LanguageProvider>
        <Picker />
      </LanguageProvider>,
    );
    act(() => seen.setLanguage("ko"));
    expect(view.getByRole("status")).toHaveTextContent("한국어");

    expect(await view.findByRole("alert")).toHaveTextContent(
      "could not be loaded",
    );
    expect(view.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});
