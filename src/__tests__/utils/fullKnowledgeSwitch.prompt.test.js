/**
 * The Settings switch end to end through the one place every AI call gets its
 * reference material (generateAI): a source passage reaches the prompt only
 * while the switch is on, and turning it off takes effect on the next
 * question. Shard data is never loaded; queryCorpus is mocked, like in
 * aiSystemPrompts.shardGrounding.test.js.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { queryCorpusMock, searchIndexedDKBMock } = vi.hoisted(() => ({
  queryCorpusMock: vi.fn(),
  searchIndexedDKBMock: vi.fn(),
}));

vi.mock("../../services/knowledgeQuery", async (importOriginal) => ({
  ...(await importOriginal()),
  queryCorpus: queryCorpusMock,
}));
vi.mock("../../utils/dkbSearchIndex", () => ({
  buildDKBIndex: vi.fn(async () => ({ built: true })),
  searchIndexedDKB: searchIndexedDKBMock,
}));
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
  isWllamaAvailable: vi.fn().mockReturnValue(false),
  getWllamaStatus: vi.fn().mockReturnValue({ ready: false }),
  WLLAMA_MODELS: {},
}));
vi.mock("../../utils/deviceCapabilityDetector", () => ({
  detectDeviceCapabilities: vi.fn().mockResolvedValue({
    tier: "desktop-high",
    contextWindowSize: 12288,
    hasWebGPU: true,
    canUseWebLLM: true,
  }),
}));
vi.mock("../../utils/crisisInterceptor", () => ({
  interceptBeforeAICall: vi.fn().mockResolvedValue({ shouldBlock: false }),
}));
vi.mock("../../utils/featureFlags", () => ({
  isFeatureEnabled: vi.fn().mockResolvedValue(true),
}));

import {
  generateAI,
  setAIMode,
  AI_MODES,
  registerSwarmEngine,
  resetAICircuitBreaker,
} from "../../utils/unifiedAIService";
import * as diamondSwarm from "../../utils/diamondSwarm";
import { AI_DATA_CLASS } from "../../utils/aiDataClassPolicy";
import {
  FULL_DKB_GROUNDING_KEY,
  setFullDKBGroundingEnabled,
} from "../../utils/dkbGroundingFlag";

const PASSAGE = "ZZ-SHARD-PASSAGE the regulation says so";
const OPINION = "ZZ-SHARD-OPINION a General Counsel opinion says so.";
const FLAT_ANSWER = "ZZ-FLAT-ENTRY curated answer";

const callOptions = () => ({
  dataClass: AI_DATA_CLASS.CONTEXT,
  skipCrisisCheck: true,
  skipFeatureCheck: true,
  skipHallucinationCheck: true,
  skipValidation: true,
});

let questionNumber = 0;
const ask = async () => {
  diamondSwarm.generateWithSwarm.mockClear();
  await generateAI(
    `How do I claim sleep apnea? ${++questionNumber}`,
    callOptions(),
  );
  const [prompt, opts] = diamondSwarm.generateWithSwarm.mock.calls[0];
  return `${opts.systemPrompt || ""}\n${prompt}`;
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  resetAICircuitBreaker();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ json: async () => ({ entries: [] }) })),
  );
  searchIndexedDKBMock.mockResolvedValue([
    {
      instruction: "What is sleep apnea?",
      output: FLAT_ANSWER,
      metadata: { cfr_section: "38 CFR 4.97", source: "diamond-flat" },
    },
  ]);
  queryCorpusMock.mockImplementation(async (_query, { only }) => ({
    chunks: only.includes("ogc")
      ? [
          {
            dkb_id: "ogc-1",
            source: "ogc",
            authority_tier: "policy",
            citation: "VAOPGCPREC 1-2000",
            title: "A General Counsel opinion",
            text: OPINION,
            score: 0.9,
          },
        ]
      : [
          {
            dkb_id: "ecfr-1",
            source: "ecfr",
            authority_tier: "regulation",
            citation: "38 CFR 4.96",
            title: "A regulation",
            text: PASSAGE,
            score: 0.9,
          },
        ],
  }));
  registerSwarmEngine({}, true, false, "auditor");
  setAIMode(AI_MODES.SWARM);
  diamondSwarm.generateWithSwarm.mockResolvedValue({ text: "ok" });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("the prompt and the Settings switch", () => {
  it("off, and for everyone who has nothing stored: no source passage, no shard is queried", async () => {
    expect(localStorage.getItem(FULL_DKB_GROUNDING_KEY)).toBeNull();

    const sent = await ask();

    expect(sent).toContain(FLAT_ANSWER);
    expect(sent).not.toContain(PASSAGE);
    expect(queryCorpusMock).not.toHaveBeenCalled();
  });

  it("on: the source passage is in the prompt, next to the curated entry", async () => {
    setFullDKBGroundingEnabled(true);

    const sent = await ask();

    expect(sent).toContain(PASSAGE);
    expect(sent).toContain(OPINION);
    expect(sent).toContain("VAOPGCPREC 1-2000");
    // Once for the regulations and manuals, once for the opinions.
    expect(queryCorpusMock).toHaveBeenCalledTimes(2);
  });

  it("turned off again: the very next question has no passage and queries no shard", async () => {
    setFullDKBGroundingEnabled(true);
    expect(await ask()).toContain(PASSAGE);
    queryCorpusMock.mockClear();

    setFullDKBGroundingEnabled(false);
    const sent = await ask();

    expect(sent).not.toContain(PASSAGE);
    expect(queryCorpusMock).not.toHaveBeenCalled();
  });

  it("on but the files cannot be loaded: the assistant still answers from the curated entries", async () => {
    setFullDKBGroundingEnabled(true);
    queryCorpusMock.mockRejectedValue(new Error("HTTP 404"));

    const sent = await ask();

    expect(sent).toContain(FLAT_ANSWER);
    expect(sent).not.toContain(PASSAGE);
  });
});
