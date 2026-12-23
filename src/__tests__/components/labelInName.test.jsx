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
import { renderToStaticMarkup } from "react-dom/server";
import DKB_STATS from "../../data/dkbStats.json";

const { generateChangelog } = vi.hoisted(() => ({
  generateChangelog: vi.fn(),
}));

// DD214Analyzer and MyPacket transitively import pdfjs-dist, which reads
// canvas globals jsdom does not provide.
vi.hoisted(() => {
  globalThis.DOMMatrix ??= class DOMMatrix {};
  globalThis.Path2D ??= class Path2D {};
  globalThis.ImageData ??= class ImageData {};
});

vi.mock("../../utils/documentAnalyzer", () => ({
  OCR_STATES: {},
  getProgressStyling: () => ({}),
  formatFileSize: (bytes) => `${bytes} bytes`,
  isFileSupported: () => true,
  getAcceptString: () => "",
}));
vi.mock("../../utils/smolVLMService", () => ({
  smolVLMService: {},
  isSmolVLMSupported: () => false,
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

import { LanguageProvider, useLanguage } from "../../contexts/LanguageContext";
import { HelperModeProvider } from "../../contexts/HelperModeContext";
import { ThemeProvider } from "../../contexts/ThemeContext";
import KnowledgeBaseStatus from "../../components/KnowledgeBaseStatus";
import { setFullDKBGroundingEnabled } from "../../utils/dkbGroundingFlag";
import HelperModeToggle from "../../components/HelperModeToggle";
import VersionDropdown from "../../components/VersionDropdown";
import AboutUs from "../../components/AboutUs";
import CommunityRoadmap from "../../components/CommunityRoadmap";
import WhatIfSandbox from "../../components/WhatIfSandbox";
import LanguageSelector from "../../components/LanguageSelector";
import Header from "../../components/Header";
import SecurityBadge from "../../components/SecurityBadge";
import AIAssistantBubble from "../../features/ai-assistant/AIAssistantBubble";
import { DD214InputMethodTabs } from "../../components/DD214Analyzer";
import { MyPacketTabNav } from "../../components/MyPacket";
import MobileBottomNav from "../../components/MobileBottomNav";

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
  // The counts come from src/data/dkbStats.json, not a download.
  const loadedCount = DKB_STATS.entryCount.toLocaleString();

  const renderBadge = () =>
    render(inLanguage(<KnowledgeBaseStatus compact />)).container.querySelector(
      "button",
    );

  it("names the loading label", () => {
    // The markup of the first render, before any effect has run.
    const holder = document.createElement("div");
    // Markup React renders from this repo's own component, in a test.
    // nosemgrep: semgrep.no-inner-html-unsanitized
    holder.innerHTML = renderToStaticMarkup(
      inLanguage(<KnowledgeBaseStatus compact />),
    );
    document.body.append(holder);
    const badge = holder.querySelector("button");
    expect(badge.textContent).toContain("DKB: Loading...");
    expectVisibleTextInName(badge);
    holder.remove();
  });

  it("names a loaded count", async () => {
    const badge = renderBadge();
    await waitFor(() => expect(badge.textContent).toContain(loadedCount));
    expectVisibleTextInName(badge);
  });

  it("names the expanded state", async () => {
    const badge = renderBadge();
    await waitFor(() => expect(badge.textContent).toContain(loadedCount));
    await act(async () => {
      setFullDKBGroundingEnabled(true);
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
    expect(options).toHaveLength(5);
    options.forEach(expectVisibleTextInName);
  });

  it("separates a language's note from its name with a dash in the grouped list", () => {
    const withNote = openCompact().filter((option) =>
      option.querySelector("span.truncate"),
    );
    expect(withNote.length).toBeGreaterThan(0);
    withNote.forEach((option) => {
      const note = option.querySelector("span.truncate").textContent;
      expect(option.getAttribute("aria-label")).toContain(
        `- ${note} - Switch to`,
      );
    });
  });

  it("names every language in the flat list", () => {
    const options = openCompact({ groupByRegion: false });
    expect(options).toHaveLength(5);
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

describe("Bottom navigation badges", () => {
  const renderNav = (props) =>
    render(
      <ThemeProvider>
        <MobileBottomNav {...props} />
      </ThemeProvider>,
    );
  const navButton = (pattern) =>
    screen
      .getAllByRole("button")
      .find((button) => pattern.test(button.textContent));

  it("names the combined rating the Calculator button shows", () => {
    renderNav({ currentRating: 30 });
    const calculator = navButton(/Calculator/);
    expect(calculator.textContent).toBe("30% Calculator");
    expectVisibleTextInName(calculator);
    expect(calculator).toHaveAccessibleName("30% Calculator - combined rating");
  });

  it.each([
    [1, "1 My Packet - 1 condition"],
    [3, "3 My Packet - 3 conditions"],
  ])(
    "names the %i condition count the My Packet button shows",
    (count, name) => {
      renderNav({ conditionCount: count });
      const packet = navButton(/My Packet/);
      expect(packet.textContent).toBe(`${count} My Packet`);
      expectVisibleTextInName(packet);
      expect(packet).toHaveAccessibleName(name);
    },
  );

  it("keeps the plain names when no badge shows", () => {
    renderNav({});
    expect(
      screen.getByRole("button", { name: "Calculator" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "My Packet" }),
    ).toBeInTheDocument();
    screen.getAllByRole("button").forEach(expectVisibleTextInName);
  });
});

function WithT({ children }) {
  const { t } = useLanguage();
  return children(t);
}

describe("DD214 Analyzer input method buttons", () => {
  const renderTabs = (code, extractedTexts) => {
    localStorage.setItem("vetrate_language", code);
    return render(
      inLanguage(
        <WithT>
          {(t) => (
            <DD214InputMethodTabs
              inputMethod="paste"
              setInputMethod={() => {}}
              extractedTexts={extractedTexts}
              t={t}
            />
          )}
        </WithT>,
      ),
    );
  };

  it.each([
    ["en", [], "Paste Text"],
    ["en", ["page one", "page two"], "Drop In PDF (2)"],
    ["es", [], "Pegar Texto"],
    ["es", ["page one"], "Soltar PDF (1)"],
  ])(
    "name what the three buttons show in %s with %j extracted texts",
    (code, extractedTexts, expectedShown) => {
      renderTabs(code, extractedTexts);
      const buttons = screen.getAllByRole("button");
      expect(buttons).toHaveLength(3);
      buttons.forEach(expectVisibleTextInName);
      expect(
        buttons.some((button) =>
          normalise(button.textContent).startsWith(normalise(expectedShown)),
        ),
      ).toBe(true);
    },
  );
});

describe("My Packet tabs", () => {
  const packetProps = (count) => {
    const items = (n) => Array.from({ length: n }, (_, i) => ({ id: i }));
    return {
      activeTab: "claims",
      setActiveTab: () => {},
      claims: items(count),
      myRatings: items(count),
      serviceHistory: {
        deployments: items(count),
        awards: items(count),
        dutyStations: items(count),
      },
      timelineEvents: items(count),
      vkbTimeline: items(count),
      painMaps: items(count),
      veteranProfile: { firstName: count > 0 ? "Pat" : "" },
      savedForms: items(count),
      vaRecords: count > 0 ? { claims: items(count), appeals: [] } : null,
      documents: { evidence: { count } },
    };
  };

  it.each([
    ["en", 0],
    ["en", 1],
    ["en", 4],
    ["es", 0],
    ["es", 1],
    ["es", 4],
  ])("name what every tab shows in %s with a count of %i", (code, count) => {
    localStorage.setItem("vetrate_language", code);
    render(
      inLanguage(
        <WithT>
          {(t) => <MyPacketTabNav {...packetProps(count)} t={t} />}
        </WithT>,
      ),
    );
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(9);
    tabs.forEach(expectVisibleTextInName);
  });

  it("names a tab's count after its label", () => {
    render(
      inLanguage(
        <WithT>{(t) => <MyPacketTabNav {...packetProps(3)} t={t} />}</WithT>,
      ),
    );
    expect(document.getElementById("mypacket-tab-claims")).toHaveAccessibleName(
      "Claims 3",
    );
    expect(
      document.getElementById("mypacket-tab-service"),
    ).toHaveAccessibleName("Service 9");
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
