/**
 * The guided tour's Tools step names the entry the way the header and the menu
 * drawer do: with the translated label (common.tools), not the English word.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

const { driverConfig } = vi.hoisted(() => ({
  driverConfig: { current: null },
}));

vi.mock("driver.js", () => ({
  driver: (config) => {
    driverConfig.current = config;
    return {
      drive: vi.fn(),
      destroy: vi.fn(),
      setSteps: vi.fn(),
      moveTo: vi.fn(),
      getActiveIndex: () => 0,
    };
  },
}));
vi.mock("driver.js/dist/driver.css", () => ({}));

import BootCampTour from "../../components/BootCampTour";
import { LanguageProvider } from "../../contexts/LanguageContext";
import { APP_TRANSLATIONS } from "../../i18n/translations";

const TOOLS_STEP = 5;
const LANGUAGES = ["en", "es", "tl", "vi", "ko"];

function toolsStepText(language, phone) {
  localStorage.setItem("vetrate_language", language);
  localStorage.setItem("vet-rate-tos-accepted", "true");
  const nav = document.createElement("div");
  nav.id = "header-desktop-nav";
  nav.style.display = phone ? "none" : "block";
  document.body.appendChild(nav);
  render(
    <LanguageProvider>
      <BootCampTour forceShow />
    </LanguageProvider>,
  );
  act(() => {
    vi.advanceTimersByTime(2000);
  });
  const step = driverConfig.current.steps[TOOLS_STEP];
  nav.remove();
  return step.popover.description;
}

describe("the tour's Tools step", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    driverConfig.current = null;
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  for (const phone of [true, false]) {
    for (const language of LANGUAGES) {
      it(`${language}, ${phone ? "phone" : "wide screen"}: uses the label the header shows`, () => {
        const label = APP_TRANSLATIONS.common.tools[language];
        const text = toolsStepText(language, phone);
        expect(text).toContain(`"${label}"`);
        expect(text).not.toContain("{tools}");
        if (language !== "en") expect(text).not.toContain('"Tools"');
      });
    }
  }

  it("the phone step also names the label in its intro line", () => {
    const text = toolsStepText("tl", true);
    expect(text).toContain(APP_TRANSLATIONS.common.tools.tl);
    expect(text).not.toContain("Tools");
  });
});
