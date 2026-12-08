/**
 * WCAG 2.5.3 Label in Name: a speech-input user says the words they see on a
 * control, so each control's accessible name must contain its visible text.
 * axe-core's label-content-name-mismatch rule checks this for the one state
 * the e2e run reaches; this file checks the states it does not (loading,
 * expanded, helper mode on, voted).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  act,
  waitFor,
  fireEvent,
} from "@testing-library/react";

const { generateChangelog } = vi.hoisted(() => ({
  generateChangelog: vi.fn(),
}));

vi.mock("../../utils/changelogGenerator", () => ({
  generateWhatsNewChangelog: generateChangelog,
}));

vi.mock("../../utils/dkbIndexedDB", () => ({
  isMobileDevice: vi.fn(() => true),
  isFullDKBCached: vi.fn(async () => false),
  downloadFullDKB: vi.fn(async () => ({ success: false })),
  getCachedEntryCount: vi.fn(async () => 0),
  getCachedSourceCounts: vi.fn(async () => ({})),
  FULL_DATABASE_COUNT: 130508,
}));

vi.mock("../../hooks/useColorSchemas", () => {
  const anyColor = new Proxy({}, { get: () => anyColor });
  return {
    useColorSchemas: () =>
      new Proxy(
        { colors: anyColor },
        { get: (target, key) => target[key] ?? (() => "") },
      ),
  };
});

import { LanguageProvider } from "../../contexts/LanguageContext";
import { HelperModeProvider } from "../../contexts/HelperModeContext";
import { ThemeProvider } from "../../contexts/ThemeContext";
import KnowledgeBaseStatus from "../../components/KnowledgeBaseStatus";
import HelperModeToggle from "../../components/HelperModeToggle";
import VersionDropdown from "../../components/VersionDropdown";
import AboutUs from "../../components/AboutUs";
import CommunityRoadmap from "../../components/CommunityRoadmap";
import WhatIfSandbox from "../../components/WhatIfSandbox";
import LanguageSelector from "../../components/LanguageSelector";
import Header from "../../components/Header";

const normalise = (text) =>
  text
    .toLowerCase()
    .replace(/[\p{Extended_Pictographic}️]/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

function expectVisibleTextInName(control) {
  const visible = normalise(control.textContent);
  expect(visible, "the control shows text").not.toBe("");
  expect(control).toHaveAccessibleName({
    asymmetricMatch: (name) => normalise(name).includes(visible),
    toString: () => `a name containing "${visible}"`,
  });
}

const byVisibleText = (pattern) =>
  screen
    .getAllByRole("button")
    .find((button) => pattern.test(normalise(button.textContent)));

const inLanguage = (ui) => <LanguageProvider>{ui}</LanguageProvider>;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("matchMedia", (query) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  generateChangelog.mockReturnValue({ version: "9.9.9", changelog: [] });
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("KnowledgeBaseStatus compact badge", () => {
  const stubDkb = (entryCount) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          entries: Array.from({ length: entryCount }, (_, i) => ({
            id: i,
            source: "eCFR",
          })),
          full_database_count: 130508,
        }),
      })),
    );

  const renderBadge = () =>
    render(inLanguage(<KnowledgeBaseStatus compact />)).container.querySelector(
      "button",
    );

  it("names the loading label", async () => {
    stubDkb(0);
    const badge = renderBadge();
    expect(badge.textContent).toContain("DKB: Loading...");
    expectVisibleTextInName(badge);
    await act(async () => {});
  });

  it("names a loaded count", async () => {
    stubDkb(1234);
    const badge = renderBadge();
    await waitFor(() => expect(badge.textContent).toContain("1,234"));
    expectVisibleTextInName(badge);
  });

  it("names the expanded state", async () => {
    stubDkb(1234);
    const badge = renderBadge();
    await waitFor(() => expect(badge.textContent).toContain("1,234"));
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent("local-ai-status-change", {
          detail: { ready: true, modelId: "m", fullDKBAvailable: true },
        }),
      );
    });
    expect(badge.textContent).toContain("EXPANDED DKB");
    expectVisibleTextInName(badge);
  });
});

describe("HelperModeToggle compact toggle", () => {
  const renderToggle = () =>
    render(
      <HelperModeProvider>
        <HelperModeToggle compact />
      </HelperModeProvider>,
    ).container.querySelector("button");

  it("names the helper mode off label", () => {
    const toggle = renderToggle();
    expect(toggle.textContent).toContain("Helping");
    expectVisibleTextInName(toggle);
  });

  it("names the helper mode on label", () => {
    localStorage.setItem("vetrate-helper-mode", "true");
    const toggle = renderToggle();
    expect(toggle.textContent).toContain("Helper ON");
    expectVisibleTextInName(toggle);
  });
});

describe("version buttons", () => {
  it("VersionDropdown names its loading and loaded labels", () => {
    generateChangelog.mockReturnValue(null);
    const loading = render(<VersionDropdown />);
    expect(loading.container.querySelector("button").textContent).toBe(
      "v1.0.0",
    );
    expectVisibleTextInName(loading.container.querySelector("button"));
    loading.unmount();

    generateChangelog.mockReturnValue({ version: "9.9.9", changelog: [] });
    const loaded = render(<VersionDropdown />);
    expect(loaded.container.querySelector("button").textContent).toBe("v9.9.9");
    expectVisibleTextInName(loaded.container.querySelector("button"));
  });

  it("the About dialog's version button names its loading and loaded labels", () => {
    generateChangelog.mockReturnValue(null);
    const loading = render(inLanguage(<AboutUs onClose={() => {}} />));
    expect(byVisibleText(/^v1 ?0 ?0$/)).toBeDefined();
    expectVisibleTextInName(byVisibleText(/^v1 ?0 ?0$/));
    loading.unmount();

    generateChangelog.mockReturnValue({ version: "9.9.9", changelog: [] });
    render(inLanguage(<AboutUs onClose={() => {}} />));
    expect(byVisibleText(/^v9 ?9 ?9$/)).toBeDefined();
    expectVisibleTextInName(byVisibleText(/^v9 ?9 ?9$/));
  });
});

describe("Community Roadmap vote button", () => {
  it("names the vote count whether or not the veteran has voted", async () => {
    const { container } = render(
      inLanguage(<CommunityRoadmap onClose={() => {}} />),
    );
    const notVoted = 'button[aria-label$="Vote for this feature"]';
    await waitFor(() =>
      expect(container.ownerDocument.querySelector(notVoted)).not.toBeNull(),
    );
    const votes = [...document.querySelectorAll(notVoted)];
    votes.forEach(expectVisibleTextInName);

    fireEvent.click(votes[0]);
    const voted = document.querySelector(
      'button[aria-label$="You voted for this!"]',
    );
    expect(voted).not.toBeNull();
    expectVisibleTextInName(voted);
  });
});

describe("What-If Sandbox condition pills", () => {
  it("name the condition and its rating", async () => {
    render(inLanguage(<WhatIfSandbox onClose={() => {}} />));
    await screen.findByRole("dialog");
    const pills = screen
      .getAllByRole("button")
      .filter((button) => button.getAttribute("draggable") === "true");
    expect(pills.length).toBeGreaterThan(0);
    pills.forEach(expectVisibleTextInName);
  });
});

describe("LanguageSelector compact toggle", () => {
  it("names the language code it shows", () => {
    const { container } = render(
      inLanguage(<LanguageSelector variant="compact" />),
    );
    expectVisibleTextInName(container.querySelector("button"));
  });
});

describe("Header quick actions", () => {
  it("name the visible text of Watch, Missions and Ideas", () => {
    stubHeaderFetch();
    render(
      <ThemeProvider>
        <HelperModeProvider>{inLanguage(<Header />)}</HelperModeProvider>
      </ThemeProvider>,
    );
    expectVisibleTextInName(byVisibleText(/^watch$/));
    expectVisibleTextInName(document.getElementById("tour-workflow-guide-btn"));
    expectVisibleTextInName(byVisibleText(/^ideas$/));
  });
});

function stubHeaderFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ entries: [], full_database_count: 130508 }),
    })),
  );
}
