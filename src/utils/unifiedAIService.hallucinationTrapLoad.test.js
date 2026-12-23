/**
 * The Hallucination Trap reads the full condition data, so it loads when a
 * request needs it instead of at start-up. It must still run on every answer,
 * and if its code can't be fetched the request must fail before any prompt is
 * sent, not go out unchecked.
 *
 * Same mocking conventions as unifiedAIService.redactionFailClosed.test.js
 * (mock localServerClient, stub global fetch, real generateAI).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("./localServerClient", () => ({
  checkServerHealth: vi.fn().mockResolvedValue({ available: false }),
  chatCompletion: vi.fn().mockResolvedValue("local server response"),
  getServerConfig: vi.fn(() => ({ host: "localhost", port: 8080 })),
}));

const OPTIONS = {
  systemPrompt: "You are a helpful assistant.",
  skipCrisisCheck: true,
  skipFeatureCheck: true,
  skipValidation: true,
  useDKB: false,
};

async function loadService() {
  const service = await import("./unifiedAIService.js");
  const { AI_DATA_CLASS } = await import("./aiDataClassPolicy.js");
  service.resetAICircuitBreaker();
  service.setAIMode(service.AI_MODES.CLOUD);
  return { ...service, AI_DATA_CLASS };
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          { content: { parts: [{ text: "Rated under DC 6260." }] } },
        ],
      }),
    }),
  );
  localStorage.setItem(
    "vetrate_gemini_key",
    "AIzaSyValidKey12345678901234567890123",
  );
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.doUnmock("./hallucinationTrap");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Hallucination Trap loading", () => {
  it("checks the answer with the trap it loads for the request", async () => {
    const validateAIResponse = vi.fn(() => ({ skipped: true }));
    vi.doMock("./hallucinationTrap", () => ({ validateAIResponse }));
    const { generateAI, AI_DATA_CLASS } = await loadService();

    await generateAI("What is tinnitus rated at?", {
      ...OPTIONS,
      dataClass: AI_DATA_CLASS.CONTEXT,
    });

    expect(validateAIResponse).toHaveBeenCalledTimes(1);
    expect(validateAIResponse.mock.calls[0][0]).toContain("DC 6260");
  });

  it("fails before sending anything when the trap can't be loaded", async () => {
    vi.doMock("./hallucinationTrap", () => {
      throw new Error("Failed to fetch dynamically imported module");
    });
    const { generateAI, AI_DATA_CLASS } = await loadService();

    await expect(
      generateAI("What is tinnitus rated at?", {
        ...OPTIONS,
        dataClass: AI_DATA_CLASS.CONTEXT,
      }),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("doesn't load the trap for a request that skips it", async () => {
    const loaded = vi.fn();
    vi.doMock("./hallucinationTrap", () => {
      loaded();
      return { validateAIResponse: vi.fn() };
    });
    const { generateAI, AI_DATA_CLASS } = await loadService();

    await generateAI("What is tinnitus rated at?", {
      ...OPTIONS,
      skipHallucinationCheck: true,
      dataClass: AI_DATA_CLASS.CONTEXT,
    });

    expect(loaded).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalled();
  });
});
