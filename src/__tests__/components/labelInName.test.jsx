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
import SecurityBadge from "../../components/SecurityBadge";
import AIAssistantBubble from "../../features/ai-assistant/AIAssistantBubble";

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
    asymmetricMatch: (name) => {
      return ` ${normalise(name)} `.startsWith(` ${visible} `);
    },
    toString: () => `a name that starts with the words "${visible}"`,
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
    votes.forEach((button) => {
      const count = Number(button.textContent);
      expect(button.getAttribute("aria-label")).toMatch(
        new RegExp(`^${count} ${count === 1 ? "vote" : "votes"} - `),
      );
    });

    fireEvent.click(votes[0]);
    const voted = document.querySelector(
      'button[aria-label$="You voted for this!"]',
    );
    expect(voted).not.toBeNull();
    expectVisibleTextInName(voted);
    expect(voted.textContent).toBe("1");
    expect(voted.getAttribute("aria-label")).toMatch(/^1 vote - /);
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

describe("LanguageSelector", () => {
  const openCompact = (props = {}) => {
    const { container } = render(
      inLanguage(<LanguageSelector variant="compact" {...props} />),
    );
    const toggle = container.querySelector("button");
    expectVisibleTextInName(toggle);
    fireEvent.click(toggle);
    return [...container.querySelectorAll('button[aria-label*="Switch to"]')];
  };

  it("names the language code the compact toggle shows", () => {
    const { container } = render(
      inLanguage(<LanguageSelector variant="compact" />),
    );
    expectVisibleTextInName(container.querySelector("button"));
  });

  it("names every language in the grouped list", () => {
    const options = openCompact();
    expect(options.length).toBeGreaterThan(20);
    options.forEach(expectVisibleTextInName);
  });

  it("names every language in the flat list", () => {
    const options = openCompact({ groupByRegion: false });
    expect(options.length).toBeGreaterThan(20);
    options.forEach(expectVisibleTextInName);
  });

  it.each(["en", "es"])(
    "names the full toggle in %s, including the native name",
    (code) => {
      localStorage.setItem("vetrate_language", code);
      const { container } = render(inLanguage(<LanguageSelector />));
      expectVisibleTextInName(container.querySelector("button"));
    },
  );
});

describe("Header quick actions", () => {
  const renderHeader = () => {
    stubHeaderFetch();
    return render(
      <ThemeProvider>
        <HelperModeProvider>{inLanguage(<Header />)}</HelperModeProvider>
      </ThemeProvider>,
    );
  };

  it.each(["en", "es"])(
    "name the visible text of Watch, Missions and Ideas in %s",
    (code) => {
      localStorage.setItem("vetrate_language", code);
      renderHeader();
      expectVisibleTextInName(byVisibleText(/^watch$/));
      expectVisibleTextInName(
        document.getElementById("tour-workflow-guide-btn"),
      );
      const ideas = document.querySelector("button.bg-purple-600");
      expect(ideas).not.toBeNull();
      expectVisibleTextInName(ideas);
      expect(
        document
          .getElementById("tour-workflow-guide-btn")
          .getAttribute("aria-label"),
      ).toMatch(code === "es" ? /^Misiones/ : /^Missions/);
    },
  );

  it.each([
    ["en", "dark", /^light$/, "Light"],
    ["en", "light", /^dark$/, "Dark"],
    ["es", "dark", /^light$/, "Light"],
    ["es", "light", /^dark$/, "Dark"],
  ])(
    "names the %s theme toggle while the theme is %s",
    (code, theme, pattern) => {
      localStorage.setItem("vetrate_language", code);
      localStorage.setItem("vet-rate-theme", theme);
      renderHeader();
      expectVisibleTextInName(byVisibleText(pattern));
    },
  );
});

describe("SecurityBadge", () => {
  it("names the 100% Private text it shows", () => {
    const { container } = render(<SecurityBadge />);
    expectVisibleTextInName(container.querySelector("button"));
  });
});

describe("AI Navigator button", () => {
  it("names the text it shows on hover", () => {
    const { container } = render(inLanguage(<AIAssistantBubble />));
    expectVisibleTextInName(container.querySelector("button"));
  });
});

describe("About dialog Zonk button", () => {
  it.each(["en", "es"])("names the text it shows in %s", (code) => {
    localStorage.setItem("vetrate_language", code);
    generateChangelog.mockReturnValue({ version: "9.9.9", changelog: [] });
    render(inLanguage(<AboutUs onClose={() => {}} />));
    const zonk = screen
      .getAllByRole("button")
      .find((button) => /zonk/i.test(button.getAttribute("aria-label") ?? ""));
    expect(zonk).toBeDefined();
    expectVisibleTextInName(zonk);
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
