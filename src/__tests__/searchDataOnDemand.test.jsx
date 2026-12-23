/**
 * The search data (conditions, regulations, secondary claims) loads on first
 * use and in the background after the first screen, not with it. The first
 * screen's condition count and verified date come from
 * src/data/conditionStats.json, which scripts/generate-condition-stats.mjs
 * writes at build time.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  renderHook,
  waitFor,
  act,
} from "@testing-library/react";
import { conditionStats } from "../../scripts/generate-condition-stats.mjs";
import CONDITION_STATS from "../data/conditionStats.json";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

const CHUNK_FAILURE = "Failed to fetch dynamically imported module";
const LOAD_ERROR =
  "The search data could not be loaded. Check your connection and try again.";

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.doUnmock("../services/knowledgeQuery");
  vi.doUnmock("../utils/afterFirstScreen");
  vi.restoreAllMocks();
});

const failingKnowledgeQuery = () => {
  vi.doMock("../services/knowledgeQuery", () => {
    throw new Error(CHUNK_FAILURE);
  });
};

describe("src/data/conditionStats.json", () => {
  it("matches a fresh count of src/data/disabilityData.json", async () => {
    const data = JSON.parse(read("src/data/disabilityData.json"));
    expect(CONDITION_STATS).toEqual(conditionStats(data));
    const { getAllConditions } = await import("../services/knowledgeQuery");
    expect(CONDITION_STATS.conditionCount).toBe(getAllConditions().length);
  });

  it("is rebuilt by every build", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts["generate-condition-stats"]).toBe(
      "node scripts/generate-condition-stats.mjs",
    );
    expect(pkg.scripts.build).toContain("npm run generate-condition-stats");
  });
});

describe("knowledgeQueryLoader", () => {
  it("loads the module once and shares it", async () => {
    const { loadKnowledgeQuery, loadedKnowledgeQuery } =
      await import("../services/knowledgeQueryLoader");
    expect(loadedKnowledgeQuery()).toBeNull();
    const [a, b] = await Promise.all([
      loadKnowledgeQuery(),
      loadKnowledgeQuery(),
    ]);
    expect(a).toBe(b);
    expect(loadedKnowledgeQuery()).toBe(a);
    expect(typeof a.searchConditions).toBe("function");
  });

  it("tries again on the next use after a failed load", async () => {
    let fail = true;
    vi.doMock("../services/knowledgeQuery", async (orig) => {
      if (fail) throw new Error(CHUNK_FAILURE);
      return orig();
    });
    const { loadKnowledgeQuery } =
      await import("../services/knowledgeQueryLoader");
    await expect(loadKnowledgeQuery()).rejects.toThrow();

    fail = false;
    vi.resetModules();
    const retried = await loadKnowledgeQuery();
    expect(typeof retried.searchConditions).toBe("function");
  });

  it("prefetches after the first screen, not before", async () => {
    let scheduled = null;
    vi.doMock("../utils/afterFirstScreen", () => ({
      afterFirstScreen: (task) => {
        scheduled = task;
        return () => {};
      },
    }));
    const { prefetchKnowledgeQuery, loadedKnowledgeQuery } =
      await import("../services/knowledgeQueryLoader");

    prefetchKnowledgeQuery();
    expect(loadedKnowledgeQuery()).toBeNull();

    scheduled();
    await waitFor(() => expect(loadedKnowledgeQuery()).not.toBeNull());
  });
});

const HOME_CHILDREN = [
  "../components/CommandersChecklist",
  "../components/SearchBar",
  "../components/QuickConditionPicker",
  "../components/DemoDataLoader",
  "../features/home-cta/HomeFeatureCards",
];
const RESULT_VIEWS = [
  "../components/SearchResultCard",
  "../components/DisabilityDetails",
];

describe("where the prefetch starts", () => {
  afterEach(() => {
    for (const mod of [...HOME_CHILDREN, ...RESULT_VIEWS]) vi.doUnmock(mod);
  });

  it("starts from HomeMain, which mounts after the boot screen, not from App's boot-time search hook", () => {
    expect(read("src/features/search/useDisabilitySearch.js")).not.toContain(
      "prefetchKnowledgeQuery",
    );
    expect(read("src/App.jsx")).not.toContain("prefetchKnowledgeQuery");
  });

  it("fetches the search data and both result views once HomeMain's first screen is up", async () => {
    let scheduled = null;
    vi.doMock("../utils/afterFirstScreen", () => ({
      afterFirstScreen: (task) => {
        scheduled = task;
        return () => {};
      },
    }));
    for (const mod of HOME_CHILDREN) {
      vi.doMock(mod, () => ({ default: () => null }));
    }
    const loaded = [];
    for (const mod of RESULT_VIEWS) {
      vi.doMock(mod, () => {
        loaded.push(mod);
        return { default: () => null };
      });
    }
    const { default: HomeMain } = await import("../features/home/HomeMain");
    const { loadedKnowledgeQuery } =
      await import("../services/knowledgeQueryLoader");
    render(<HomeMain results={[]} searchTerm="" hasSearched={false} />);
    expect(loaded).toEqual([]);

    scheduled();
    await waitFor(() =>
      expect(loaded.toSorted()).toEqual(RESULT_VIEWS.toSorted()),
    );
    await waitFor(() => expect(loadedKnowledgeQuery()).not.toBeNull());
  });
});

describe("disability search", () => {
  it("finds conditions once the data has loaded", async () => {
    const { useDisabilitySearch } =
      await import("../features/search/useDisabilitySearch");
    const { result } = renderHook(() => useDisabilitySearch());
    act(() => result.current.setSearchTerm("tinnitus"));

    await waitFor(
      () => expect(result.current.results.length).toBeGreaterThan(0),
      {
        timeout: 3000,
      },
    );
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("says the data couldn't load, and stops loading, when the download fails", async () => {
    failingKnowledgeQuery();
    const { useDisabilitySearch } =
      await import("../features/search/useDisabilitySearch");
    const { result } = renderHook(() => useDisabilitySearch());
    act(() => result.current.setSearchTerm("tinnitus"));

    await waitFor(() => expect(result.current.error).toBe(LOAD_ERROR), {
      timeout: 3000,
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.results).toEqual([]);
  });
});

describe("Quick Condition Picker", () => {
  const renderPicker = async () => {
    const { default: QuickConditionPicker } =
      await import("../components/QuickConditionPicker");
    render(<QuickConditionPicker />);
  };
  const expand = () =>
    fireEvent.click(
      screen.getByRole("button", { name: /show condition list/i }),
    );

  it("shows the build-time count before the data loads", async () => {
    await renderPicker();
    expect(
      screen.getAllByText(new RegExp(`${CONDITION_STATS.conditionCount}`))
        .length,
    ).toBeGreaterThan(0);
  });

  it("shows a loading state, then the conditions, when expanded", async () => {
    await renderPicker();
    expand();
    expect(screen.getByRole("status")).toHaveTextContent("Loading conditions");
    expect(
      await screen.findByPlaceholderText(/search conditions by name/i),
    ).toBeInTheDocument();
  });

  it("shows an error with Try again when the data can't load", async () => {
    failingKnowledgeQuery();
    await renderPicker();
    expand();
    expect(await screen.findByRole("alert")).toHaveTextContent(LOAD_ERROR);
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});
