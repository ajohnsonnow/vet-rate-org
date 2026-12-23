/**
 * English and the crisis strings ship with the first screen; every other
 * language's strings load when that language is in use. These tests run on a
 * fresh copy of LanguageContext (the shared test setup preloads every
 * language, which would hide the loading).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { APP_TRANSLATIONS } from "../../i18n/translations";

const ES_FILE = "../../generated/i18n/lang/es.json";
const KO_FILE = "../../generated/i18n/lang/ko.json";
const ES_STRINGS = JSON.parse(
  readFileSync(new URL(ES_FILE, import.meta.url), "utf8"),
);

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

describe("a returning visitor whose saved language is Korean", () => {
  const expectEveryCrisisStringInKorean = async () => {
    const { default: CRISIS } =
      await import("../../generated/i18n/crisis.json");
    let checked = 0;
    for (const [section, keys] of Object.entries(CRISIS)) {
      const sectionStrings = seen.getSection(section);
      for (const [key, leaf] of Object.entries(keys)) {
        if (!leaf.ko) continue;
        checked += 1;
        expect(seen.t(section, key), `${section}.${key}`).toBe(leaf.ko);
        expect(sectionStrings[key], `${section}.${key}`).toBe(leaf.ko);
      }
    }
    expect(checked).toBeGreaterThan(20);
  };

  it("gets the 988 notice in Korean when the Korean file fails to load", async () => {
    vi.doMock(KO_FILE, () => {
      throw new Error("Failed to fetch dynamically imported module");
    });
    localStorage.setItem("vetrate_language", "ko");
    await renderProvider();

    await waitFor(() => expect(seen.failedLanguage).toBe("ko"));
    expect(seen.language).toBe("en");
    expect(seen.t("crisis", "youAreNotAlone")).toBe(
      APP_TRANSLATIONS.crisis.youAreNotAlone.ko,
    );
    expect(seen.t("crisis", "message")).toBe(
      APP_TRANSLATIONS.crisis.message.ko,
    );
    await expectEveryCrisisStringInKorean();
  });

  it("gets every crisis string in Korean while the Korean file is still loading", async () => {
    vi.doMock(KO_FILE, () => new Promise(() => {}));
    localStorage.setItem("vetrate_language", "ko");
    await renderProvider();

    expect(seen.pendingLanguage).toBe("ko");
    expect(seen.language).toBe("en");
    await expectEveryCrisisStringInKorean();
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
  it("holds the splash's Enter button only until the time limit, then lets the visitor in while the file still loads", async () => {
    let arrive;
    vi.doMock(
      ES_FILE,
      () =>
        new Promise((resolve) => {
          arrive = resolve;
        }),
    );
    // Only the wait's own timer is faked, so the file's import still runs.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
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
    const enterIn = (lang) =>
      view.getByRole("button", {
        name: APP_TRANSLATIONS.splash.enterVetRate[lang],
      });
    expect(enterIn("en")).toBeDisabled();

    act(() => vi.advanceTimersByTime(LOCALE_WAIT_MS));
    expect(enterIn("en")).toBeEnabled();
    expect(enterIn("en")).not.toHaveAttribute("aria-busy");
    expect(view.getByRole("status")).toHaveTextContent("Español");

    act(() => vi.advanceTimersByTime(60_000));
    expect(enterIn("en")).toBeEnabled();

    await vi.waitFor(() => expect(arrive).toBeTypeOf("function"));
    await act(async () => arrive({ default: ES_STRINGS }));
    await vi.waitFor(() => expect(enterIn("es")).toBeEnabled());
    expect(view.queryByRole("status")).toBeNull();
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
