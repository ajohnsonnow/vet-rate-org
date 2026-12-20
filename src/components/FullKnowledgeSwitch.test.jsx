/**
 * The "Search VA's full source library" switch in Settings: default off,
 * on and off, a stored value, blocked storage, another tab, the text and size
 * for each kind of AI backend, and the accessible name and description.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, within, fireEvent } from "@testing-library/react";
import axe from "axe-core";

const { courtScope } = vi.hoisted(() => ({
  courtScope: { value: null },
}));
vi.mock("../utils/unifiedAIService", () => ({
  fullSearchIncludesCourtDecisions: () => courtScope.value,
}));

import FullKnowledgeSwitch from "./FullKnowledgeSwitch";
import { LanguageProvider } from "../contexts/LanguageContext";
import { APP_TRANSLATIONS } from "../i18n/translations";
import { FULL_DKB_GROUNDING_KEY } from "../utils/dkbGroundingFlag";
import { fullSearchDownloadMB } from "../utils/fullKnowledgeSearch";

const renderSwitch = () =>
  render(
    <LanguageProvider>
      <FullKnowledgeSwitch />
    </LanguageProvider>,
  );

const theSwitch = () =>
  screen.getByRole("switch", { name: "Search VA's full source library" });

const setSaveData = (value) => {
  Object.defineProperty(navigator, "connection", {
    value: value === undefined ? undefined : { saveData: value },
    configurable: true,
  });
};

beforeEach(() => {
  localStorage.clear();
  courtScope.value = null;
  setSaveData(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  setSaveData(undefined);
});

describe("default and stored value", () => {
  it("is off when nothing is stored, and writes nothing just by being shown", () => {
    renderSwitch();
    expect(theSwitch()).toHaveAttribute("aria-checked", "false");
    expect(localStorage.getItem(FULL_DKB_GROUNDING_KEY)).toBeNull();
  });

  it("shows on when the stored value is true", () => {
    localStorage.setItem(FULL_DKB_GROUNDING_KEY, "true");
    renderSwitch();
    expect(theSwitch()).toHaveAttribute("aria-checked", "true");
  });

  it("shows off for any other stored value", () => {
    localStorage.setItem(FULL_DKB_GROUNDING_KEY, "1");
    renderSwitch();
    expect(theSwitch()).toHaveAttribute("aria-checked", "false");
  });
});

describe("turning it on and off", () => {
  it("on stores true, off removes it, and the page says what happened", () => {
    renderSwitch();

    fireEvent.click(theSwitch());
    expect(theSwitch()).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem(FULL_DKB_GROUNDING_KEY)).toBe("true");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Search of VA's full source library is on",
    );

    fireEvent.click(theSwitch());
    expect(theSwitch()).toHaveAttribute("aria-checked", "false");
    expect(localStorage.getItem(FULL_DKB_GROUNDING_KEY)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Search of VA's full source library is off",
    );
  });

  it("is a real button a keyboard reaches: focusable, in the tab order, activated by click (which Space and Enter produce)", () => {
    renderSwitch();
    const sw = theSwitch();
    expect(sw.tagName).toBe("BUTTON");
    expect(sw).toHaveAttribute("type", "button");
    expect(sw).not.toHaveAttribute("tabindex", "-1");
    sw.focus();
    expect(sw).toHaveFocus();
  });

  it("is at least 44 by 44 pixels to touch", () => {
    renderSwitch();
    expect(theSwitch().className).toMatch(/min-h-\[44px\]/);
    expect(theSwitch().className).toMatch(/min-w-\[44px\]/);
  });
});

describe("storage that will not save", () => {
  it("the switch does not look on, and says why", () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    renderSwitch();

    fireEvent.click(theSwitch());

    expect(theSwitch()).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your browser would not save this setting, so it is still off",
    );
  });

  it("a later save that works clears the warning", () => {
    const setItem = vi
      .spyOn(localStorage, "setItem")
      .mockImplementationOnce(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
    renderSwitch();
    fireEvent.click(theSwitch());
    expect(screen.getByRole("alert")).toBeInTheDocument();

    setItem.mockRestore();
    fireEvent.click(theSwitch());

    expect(screen.queryByRole("alert")).toBeNull();
    expect(theSwitch()).toHaveAttribute("aria-checked", "true");
  });
});

describe("another tab", () => {
  it("follows a change made in another tab", () => {
    renderSwitch();
    expect(theSwitch()).toHaveAttribute("aria-checked", "false");

    act(() => {
      localStorage.setItem(FULL_DKB_GROUNDING_KEY, "true");
      window.dispatchEvent(
        new StorageEvent("storage", { key: FULL_DKB_GROUNDING_KEY }),
      );
    });
    expect(theSwitch()).toHaveAttribute("aria-checked", "true");

    act(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(theSwitch()).toHaveAttribute("aria-checked", "false");
  });
});

describe("text and size for each kind of AI backend", () => {
  const description = () => document.getElementById(descriptionId());
  const descriptionId = () => theSwitch().getAttribute("aria-describedby");

  it("an on-device backend: no court decisions, the smaller size", () => {
    courtScope.value = false;
    renderSwitch();
    const text = description().textContent;

    expect(text).toContain("VA General Counsel opinions");
    expect(text).toContain("claims manuals");
    expect(text).toContain("38 CFR");
    expect(text).toContain(
      `about ${fullSearchDownloadMB({ courts: false })} MB`,
    );
    expect(text).toMatch(/court decisions are left out/i);
    expect(text).not.toContain(`${fullSearchDownloadMB({ courts: true })} MB`);
  });

  it("a cloud or local-server backend: court decisions named, the larger size", () => {
    courtScope.value = true;
    renderSwitch();
    const text = description().textContent;

    expect(text).toContain("federal court decisions");
    expect(text).not.toMatch(/left out/i);
    expect(text).toContain(
      `about ${fullSearchDownloadMB({ courts: true })} MB`,
    );
  });

  it("no backend ready yet: the smaller size, and what changes with Cloud AI or a local server", () => {
    courtScope.value = null;
    renderSwitch();
    const text = description().textContent;

    expect(text).toContain(
      `about ${fullSearchDownloadMB({ courts: false })} MB`,
    );
    expect(text).toContain("Cloud AI or a local server");
    expect(text).toContain(
      `about ${fullSearchDownloadMB({ courts: true })} MB`,
    );
  });

  it("never names Board decisions or a placeholder collection, in any state", () => {
    for (const scope of [false, true, null]) {
      courtScope.value = scope;
      const { unmount } = renderSwitch();
      const all = document.body.textContent;
      expect(all).not.toMatch(/board of veterans|BVA|M21-4|Board decision/i);
      unmount();
    }
  });

  it("follows the backend when it changes while the page is open", () => {
    vi.useFakeTimers();
    try {
      courtScope.value = false;
      renderSwitch();
      expect(description().textContent).toMatch(/left out/i);

      courtScope.value = true;
      act(() => {
        vi.advanceTimersByTime(1500);
      });
      expect(description().textContent).not.toMatch(/left out/i);
      expect(description().textContent).toContain("federal court decisions");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the browser asks to save data", () => {
  it("says the files are not downloaded ahead of time, next to the switch", () => {
    setSaveData(true);
    renderSwitch();
    const ids = theSwitch().getAttribute("aria-describedby").split(" ");
    const texts = ids.map((id) => document.getElementById(id)?.textContent);
    expect(texts.join(" ")).toContain("set to save data");
  });

  it("says nothing about saving data otherwise", () => {
    setSaveData(false);
    renderSwitch();
    expect(document.body.textContent).not.toContain("set to save data");
  });
});

describe("what a person is told besides the size", () => {
  it("turning it off is immediate, downloaded files stay in the cache, Clear All Data resets it", () => {
    renderSwitch();
    const more = screen.getByText("More about this").closest("details");
    const text = within(more).getByText(/Nothing downloads/).textContent;
    expect(text).toMatch(/right away/);
    expect(text).toMatch(/stay in your browser's cache/);
    expect(text).toMatch(/Clear All Data/);
  });
});

describe("accessible name and description", () => {
  it("the switch is named by its label and described by the paragraph under it", () => {
    renderSwitch();
    const sw = theSwitch();
    expect(sw).toHaveAccessibleName("Search VA's full source library");
    expect(sw.getAttribute("aria-describedby")).toBeTruthy();
    expect(sw).toHaveAccessibleDescription(/downloads about \d+ MB/);
  });

  it("has no axe violations in any state", async () => {
    for (const [scope, saveData] of [
      [false, false],
      [true, false],
      [null, true],
    ]) {
      courtScope.value = scope;
      setSaveData(saveData);
      const { container, unmount } = renderSwitch();
      const results = await axe.run(container, {
        rules: { "color-contrast": { enabled: false } },
      });
      expect(
        results.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`),
      ).toEqual([]);
      unmount();
    }
  });
});

describe("languages", () => {
  const KEYS = [
    "label",
    "descriptionNoCourts",
    "descriptionCourts",
    "courtsLeftOut",
    "courtsLater",
    "stateOn",
    "stateOff",
    "announceOn",
    "announceOff",
    "dataSaver",
    "saveFailed",
    "moreSummary",
    "moreBody",
  ];
  const LANGUAGES = ["en", "es", "tl", "vi", "ko"];

  it("has every text in all five languages", () => {
    for (const key of KEYS) {
      for (const lang of LANGUAGES) {
        expect(
          APP_TRANSLATIONS.fullSearch?.[key]?.[lang],
          `fullSearch.${key}.${lang}`,
        ).toBeTruthy();
      }
    }
  });

  it("keeps the {size} placeholder wherever the size is stated", () => {
    for (const key of [
      "descriptionNoCourts",
      "descriptionCourts",
      "courtsLater",
    ]) {
      for (const lang of LANGUAGES) {
        expect(
          APP_TRANSLATIONS.fullSearch[key][lang],
          `${key}.${lang}`,
        ).toContain("{size}");
      }
    }
  });

  it("never names Board decisions or a placeholder collection in any language", () => {
    for (const key of KEYS) {
      for (const lang of LANGUAGES) {
        expect(APP_TRANSLATIONS.fullSearch[key][lang]).not.toMatch(
          /BVA|M21-4|Board of Veterans/i,
        );
      }
    }
  });
});
