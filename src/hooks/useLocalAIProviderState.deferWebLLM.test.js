/**
 * @mlc-ai/web-llm is about 1.8 MB. Start-up must not import it for a visitor
 * who has never used local AI; a device that has gets its model-cache scan
 * once the first screen is up.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";

const h = vi.hoisted(() => ({
  imports: 0,
  hasModelInCache: null,
  scheduledTask: null,
}));

vi.mock("@mlc-ai/web-llm", () => ({
  CreateMLCEngine: () => {},
  CreateWebWorkerMLCEngine: () => {},
  WebWorkerMLCEngineHandler: class {},
  ModelType: {},
  get hasModelInCache() {
    h.imports += 1;
    return h.hasModelInCache;
  },
  prebuiltAppConfig: { model_list: [] },
}));

vi.mock("../utils/afterFirstScreen", () => ({
  afterFirstScreen: (task) => {
    h.scheduledTask = task;
    return () => {
      h.scheduledTask = null;
    };
  },
}));

const { useLocalAIProviderState, localAISavedAsOn, scanInstalledModels } =
  await import("./useLocalAIProviderState");

beforeEach(() => {
  localStorage.clear();
  h.imports = 0;
  h.scheduledTask = null;
  h.hasModelInCache = vi.fn(async (id) => id === "plain-cached");
});

describe("local AI start-up", () => {
  it("never schedules a scan or imports web-llm for a visitor who never used local AI", async () => {
    const { result } = renderHook(() => useLocalAIProviderState());
    await waitFor(() => expect(result.current.webGPUStatus.checked).toBe(true));

    expect(h.scheduledTask).toBeNull();
    expect(h.imports).toBe(0);
    expect(result.current.installedModels.size).toBe(0);
  });

  it("schedules the scan after the first screen when a saved setting says local AI is on", async () => {
    localStorage.setItem("vet_rate_ai_mode", "swarm");
    const { result } = renderHook(() => useLocalAIProviderState());
    expect(h.scheduledTask).toEqual(expect.any(Function));
    expect(h.imports).toBe(0);

    await act(async () => {
      await h.scheduledTask();
    });
    // Every panel model is a Diamond Swarm role, which WebLLM's cache
    // cannot report on, so the scan has nothing to ask it.
    expect(h.imports).toBe(0);
    expect(result.current.installedModels.size).toBe(0);
  });

  it("scans at most once however often local AI asks", async () => {
    const { result } = renderHook(() => useLocalAIProviderState());
    const first = result.current.checkInstalledModels();
    const second = result.current.checkInstalledModels();
    expect(second).toBe(first);
    await act(async () => {
      await first;
    });
  });
});

describe("scanInstalledModels", () => {
  it("asks WebLLM about plain models and adds the cached ones", async () => {
    let installed = new Set(["already-loaded"]);
    const setInstalled = (update) => {
      installed = update(installed);
    };

    await scanInstalledModels(setInstalled, [
      { id: "plain-cached" },
      { id: "plain-missing" },
      { id: "diamond-rater", isDiamond: true },
      { id: "custom", isCustomModel: true },
    ]);

    expect(h.imports).toBe(1);
    expect(h.hasModelInCache.mock.calls.map(([id]) => id)).toEqual([
      "plain-cached",
      "plain-missing",
    ]);
    expect([...installed]).toEqual(["already-loaded", "plain-cached"]);
  });
});

describe("localAISavedAsOn", () => {
  it("is on for a saved model or a saved local mode, off otherwise", () => {
    expect(localAISavedAsOn()).toBe(false);
    localStorage.setItem("vet_rate_ai_mode", "cloud");
    expect(localAISavedAsOn()).toBe(false);
    localStorage.setItem("vet_rate_ai_mode", "swarm");
    expect(localAISavedAsOn()).toBe(true);
    localStorage.setItem("vet_rate_ai_mode", "local");
    expect(localAISavedAsOn()).toBe(true);
    localStorage.clear();
    localStorage.setItem("vet_rate_local_ai_model", "any-model");
    expect(localAISavedAsOn()).toBe(true);
  });
});
