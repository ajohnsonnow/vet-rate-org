/**
 * Screens that describe what the AI searches must agree with the Settings
 * switch: nothing says the full source collections are used while it is off,
 * and they say which ones when it is on, for the AI backend that answers.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

const { scope, aiStatus } = vi.hoisted(() => ({
  scope: { value: null },
  aiStatus: {
    value: {
      effectiveMode: "cloud",
      cloudModelName: "Gemini 2.5 Flash",
      localModelName: "m",
      localInitializing: false,
      wllamaInitializing: false,
    },
  },
}));

vi.mock("../utils/dkbIndexedDB", () => ({
  isMobileDevice: vi.fn(() => false),
  isFullDKBCached: vi.fn(async () => false),
  downloadFullDKB: vi.fn(async () => ({ success: false })),
  getCachedEntryCount: vi.fn(async () => 0),
  getCachedSourceCounts: vi.fn(async () => ({})),
  FULL_DATABASE_COUNT: 130508,
}));
vi.mock("../hooks/useColorSchemas", () => ({ useColorSchemas: () => ({}) }));
vi.mock("../utils/unifiedAIService", async (importOriginal) => ({
  ...(await importOriginal()),
  fullSearchIncludesCourtDecisions: () => scope.value,
  getAIStatus: () => aiStatus.value,
}));

import KnowledgeBaseStatus from "./KnowledgeBaseStatus";
import DKB_STATS from "../data/dkbStats.json";
import { AIStatusBadge } from "./AIModeSelector";
import { LanguageProvider } from "../contexts/LanguageContext";
import { setFullDKBGroundingEnabled } from "../utils/dkbGroundingFlag";

const renderStatus = async (props) => {
  const view = render(
    <LanguageProvider>
      <KnowledgeBaseStatus {...props} />
    </LanguageProvider>,
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  return view;
};

const openCompactDetails = async (container) => {
  await act(async () => {
    container.querySelector("button").click();
  });
};

beforeEach(() => {
  localStorage.clear();
  scope.value = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        entries: [{ metadata: { source: "eCFR_OFFICIAL" } }],
        full_database_count: 130508,
      }),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("KnowledgeBaseStatus with the switch off", () => {
  it("does not say the assistant searches the shard collections, even when Local AI reports ready", async () => {
    const { container } = await renderStatus({ compact: true });
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent("local-ai-status-change", {
          detail: { ready: true, modelId: "m", fullDKBAvailable: true },
        }),
      );
    });
    await openCompactDetails(container);

    const text = document.body.textContent;
    expect(text).not.toContain("EXPANDED");
    expect(text).not.toMatch(/Answers can also draw passages/);
    expect(text).not.toMatch(/General Counsel/);
    expect(text).toMatch(/Search VA's full source library/);
  });

  it("the full view says the answers use the curated set and points to the switch", async () => {
    await renderStatus({});
    const text = document.body.textContent;
    expect(text).toMatch(/curated/);
    expect(text).toMatch(/turn on .Search VA's full source library./);
    expect(text).not.toContain("EXPANDED");
  });
});

describe("KnowledgeBaseStatus with the switch on", () => {
  beforeEach(() => {
    setFullDKBGroundingEnabled(true);
  });

  it("on-device backend: names the collections it searches and says court decisions are left out", async () => {
    scope.value = false;
    const { container } = await renderStatus({ compact: true });
    await openCompactDetails(container);

    const text = document.body.textContent.replace(/\s+/g, " ");
    expect(text).toContain("EXPANDED DKB");
    expect(text).toMatch(
      /Answers can also draw passages from the eCFR, M21-1 and M21-5 sources, and from some VA General Counsel precedent opinions/,
    );
    expect(text).toMatch(/General Counsel precedent opinion/);
    expect(text).toMatch(
      /Court decisions, BVA decisions and the M21-4 manual are not searched/,
    );
    expect(text).not.toMatch(/CAVC and Federal Circuit sources/);
  });

  it("cloud or local server: names the court decisions too, without any Local AI event", async () => {
    scope.value = true;
    const { container } = await renderStatus({ compact: true });
    await openCompactDetails(container);

    const text = document.body.textContent.replace(/\s+/g, " ");
    expect(text).toContain("EXPANDED DKB");
    expect(text).toMatch(
      /CAVC and Federal Circuit sources, and from some VA General Counsel precedent opinions/,
    );
    expect(text).toMatch(/BVA decisions and the M21-4 manual are not searched/);
    expect(text).not.toMatch(/Court decisions, BVA/);
  });

  it("no backend ready: names the on-device set and what Cloud AI or a local server adds", async () => {
    scope.value = null;
    const { container } = await renderStatus({ compact: true });
    await openCompactDetails(container);

    const text = document.body.textContent.replace(/\s+/g, " ");
    expect(text).toMatch(/Cloud AI or a local server/);
  });

  it("full view labels the entry count as cached and never claims the complete corpus", async () => {
    scope.value = true;
    await renderStatus({});
    const text = document.body.textContent;
    expect(text).toMatch(/cached entries \(BVA and\s+M21-4 are not searched\)/);
    expect(text).not.toMatch(/complete/i);
    expect(text).not.toMatch(/same curated/);
    expect(text).not.toMatch(/not yet in use/);
  });

  it("turning the switch off while the page is open takes the claims away and leaves the count alone", async () => {
    scope.value = true;
    const { container } = await renderStatus({ compact: true });
    await openCompactDetails(container);
    expect(document.body.textContent).toContain("EXPANDED DKB");

    await act(async () => {
      setFullDKBGroundingEnabled(false);
    });

    const text = document.body.textContent;
    expect(text).not.toContain("EXPANDED");
    expect(text).not.toMatch(/Answers can also draw passages/);
    expect(text).toContain(`DKB: ${DKB_STATS.entryCount.toLocaleString()}`);
  });
});

describe("the AI status badge", () => {
  it("off: says the answers use the curated set", () => {
    const { getByTestId } = render(<AIStatusBadge />);
    const label = getByTestId("ai-status-badge").getAttribute("aria-label");
    expect(label).toMatch(/web-optimized/);
    expect(label).not.toMatch(/full source library/);
    expect(document.body.innerHTML).toMatch(
      /the same set every AI mode currently uses/,
    );
  });

  it("on: says the full source library is added, and no longer says nothing expands the answers", async () => {
    setFullDKBGroundingEnabled(true);
    const { getByTestId } = render(<AIStatusBadge />);
    const label = getByTestId("ai-status-badge").getAttribute("aria-label");
    expect(label).toMatch(/full source library/);
    expect(label).not.toMatch(/web-optimized/);
    expect(document.body.innerHTML).not.toMatch(/doesn't yet expand/);
    expect(document.body.innerHTML).not.toMatch(/doesn&#39;t yet expand/);
  });
});
