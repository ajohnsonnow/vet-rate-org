/**
 * The shard warm-up fetches what a question asked right now would query. A
 * question picks its shards from the effective mode (which backend is ready),
 * not from the stored preference, so these cases pin the warm-up's list to the
 * list a real generateAI call hands to the keyword search.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { buildDKBContextSpy } = vi.hoisted(() => ({
  buildDKBContextSpy: vi.fn(),
}));

vi.mock("../../utils/aiSystemPrompts", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, buildDKBContext: buildDKBContextSpy };
});
vi.mock("../../utils/diamondSwarm", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    isSwarmReady: vi.fn().mockReturnValue(false),
    generateWithSwarm: vi.fn(),
    initializeSwarm: vi.fn(),
    switchAgent: vi.fn(),
    unloadSwarm: vi.fn(),
  };
});
vi.mock("../../utils/wllamaService", () => ({
  initializeWllama: vi.fn().mockResolvedValue(true),
  isWllamaAvailable: vi.fn().mockReturnValue(false),
  chatCompletion: vi.fn(),
  generateWithModel: vi.fn(),
  getWllamaStatus: vi.fn().mockReturnValue({ ready: false }),
  unloadWllama: vi.fn(),
  WLLAMA_MODELS: {
    auditor: { contextSize: 16384, systemPrompt: "" },
    rater: { contextSize: 16384, systemPrompt: "" },
  },
}));
vi.mock("../../utils/deviceCapabilityDetector", () => ({
  detectDeviceCapabilities: vi.fn().mockResolvedValue({
    tier: "desktop-high",
    contextWindowSize: 12288,
    hasWebGPU: true,
    canUseWebLLM: true,
  }),
}));
vi.mock("../../utils/localServerClient", () => ({
  checkServerHealth: vi.fn().mockResolvedValue({ available: false }),
  chatCompletion: vi.fn(),
  getServerConfig: vi.fn(() => ({ host: "localhost", port: 8080 })),
}));
vi.mock("../../utils/crisisInterceptor", () => ({
  interceptBeforeAICall: vi.fn().mockResolvedValue({ shouldBlock: false }),
}));
vi.mock("../../utils/featureFlags", () => ({
  isFeatureEnabled: vi.fn().mockResolvedValue(true),
}));

import {
  generateAI,
  getDKBShardIdsInUse,
  getDKBShardIdsByNeed,
  getEffectiveAIMode,
  setAIMode,
  AI_MODES,
  registerSwarmEngine,
  resetAICircuitBreaker,
} from "../../utils/unifiedAIService";
import * as diamondSwarm from "../../utils/diamondSwarm";
import { AI_DATA_CLASS } from "../../utils/aiDataClassPolicy";
import { DKB_SHARD_IDS, dkbShardIdsFor } from "../../utils/aiSystemPrompts";

const COURT = ["cavc", "fedcir"];
const ON_DEVICE_IDS = DKB_SHARD_IDS.filter((id) => !COURT.includes(id));
const PLACEHOLDER_KEY = "AIzaSyValidKey12345678901234567890123";

const callOptions = () => ({
  dataClass: AI_DATA_CLASS.CONTEXT,
  skipCrisisCheck: true,
  skipFeatureCheck: true,
  skipHallucinationCheck: true,
  skipValidation: true,
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  resetAICircuitBreaker();
  registerSwarmEngine(null, false, false, null);
  buildDKBContextSpy.mockResolvedValue("\n\n=== DKB CONTEXT STUB ===\n");
  diamondSwarm.generateWithSwarm.mockResolvedValue({ text: "ok" });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "ok" }] } }],
      }),
    }),
  );
});

const swarmReady = () => registerSwarmEngine({}, true, false, "auditor");
const swarmLoading = () => registerSwarmEngine(null, false, true, null);
const cloudKey = () =>
  localStorage.setItem("vetrate_gemini_key", PLACEHOLDER_KEY);

async function shardIdsAQuestionQueries() {
  await generateAI("Decode my denial", callOptions());
  const [, options] = buildDKBContextSpy.mock.calls[0];
  return dkbShardIdsFor({
    excludeCourtDecisions: Boolean(options.excludeCourtDecisions),
  });
}

describe("dkbShardIdsFor", () => {
  it("lists every grounding shard, and without the court shards when they are excluded", () => {
    expect(dkbShardIdsFor()).toEqual([...DKB_SHARD_IDS]);
    expect(dkbShardIdsFor({ excludeCourtDecisions: true })).toEqual(
      ON_DEVICE_IDS,
    );
  });
});

describe("getDKBShardIdsInUse follows the effective mode, not the stored preference", () => {
  it("default preference, on-device engine still loading, cloud key saved: all six shards", async () => {
    swarmLoading();
    cloudKey();

    expect(getEffectiveAIMode()).toBe(AI_MODES.CLOUD);
    expect(await getDKBShardIdsInUse()).toEqual([...DKB_SHARD_IDS]);
  });

  it("preference cloud, no key, on-device engine ready: no court shards", async () => {
    swarmReady();
    setAIMode(AI_MODES.CLOUD);

    expect(getEffectiveAIMode()).toBe(AI_MODES.SWARM);
    expect(await getDKBShardIdsInUse()).toEqual(ON_DEVICE_IDS);
  });

  it("preference auto, on-device engine ready: no court shards", async () => {
    swarmReady();
    setAIMode(AI_MODES.AUTO);

    expect(getEffectiveAIMode()).toBe(AI_MODES.SWARM);
    expect(await getDKBShardIdsInUse()).toEqual(ON_DEVICE_IDS);
  });

  it("preference cloud with a key: all six shards", async () => {
    cloudKey();
    setAIMode(AI_MODES.CLOUD);

    expect(await getDKBShardIdsInUse()).toEqual([...DKB_SHARD_IDS]);
  });

  it("no backend ready: a question stops before shard retrieval, so none are in use", async () => {
    expect(getEffectiveAIMode()).toBeNull();
    expect(await getDKBShardIdsInUse()).toEqual([]);
    await expect(generateAI("Decode my denial", callOptions())).rejects.toThrow(
      /No AI available/,
    );
    expect(buildDKBContextSpy).not.toHaveBeenCalled();
  });

  it("no backend ready, then a cloud key is saved: all six", async () => {
    expect(await getDKBShardIdsInUse()).toEqual([]);

    cloudKey();

    expect(await getDKBShardIdsInUse()).toEqual([...DKB_SHARD_IDS]);
  });

  it("no backend ready, then the on-device engine becomes ready: no court shards", async () => {
    expect(await getDKBShardIdsInUse()).toEqual([]);

    swarmReady();

    expect(await getDKBShardIdsInUse()).toEqual(ON_DEVICE_IDS);
  });

  it("changes when the on-device engine finishes loading", async () => {
    swarmLoading();
    cloudKey();
    expect(await getDKBShardIdsInUse()).toEqual([...DKB_SHARD_IDS]);

    swarmReady();

    expect(await getDKBShardIdsInUse()).toEqual(ON_DEVICE_IDS);
  });
});

describe("the warm-up list is the list a question queries", () => {
  const scenarios = [
    [
      "default preference, engine loading, cloud key saved",
      () => {
        swarmLoading();
        cloudKey();
      },
    ],
    [
      "default preference, engine ready, cloud key saved",
      () => {
        swarmReady();
        cloudKey();
      },
    ],
    [
      "preference cloud, no key, engine ready",
      () => {
        swarmReady();
        setAIMode(AI_MODES.CLOUD);
      },
    ],
    [
      "preference auto, engine ready",
      () => {
        swarmReady();
        setAIMode(AI_MODES.AUTO);
      },
    ],
    [
      "preference auto, engine not ready, cloud key saved",
      () => {
        cloudKey();
        setAIMode(AI_MODES.AUTO);
      },
    ],
  ];

  it.each(scenarios)("%s", async (_name, setup) => {
    setup();

    const warmUp = await getDKBShardIdsInUse();
    const asked = await shardIdsAQuestionQueries();

    const skippedButNeeded = asked.filter((id) => !warmUp.includes(id));
    const fetchedButUnused = warmUp.filter((id) => !asked.includes(id));
    expect({ skippedButNeeded, fetchedButUnused }).toEqual({
      skippedButNeeded: [],
      fetchedButUnused: [],
    });
  });
});

describe("getDKBShardIdsByNeed", () => {
  it("separates the shards every mode queries from those some mode queries", async () => {
    const { always, possible } = await getDKBShardIdsByNeed();

    expect(always).toEqual(ON_DEVICE_IDS);
    expect(possible).toEqual([...DKB_SHARD_IDS]);
  });
});
