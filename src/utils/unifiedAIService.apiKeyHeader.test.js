/**
 * The Gemini key travels in the x-goog-api-key header, never in the URL: a
 * URL is kept in browser history, network logs and proxy logs.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { AI_DATA_CLASS } from "./aiDataClassPolicy.js";

const KEY = "AIzaSyValidKey12345678901234567890123";

vi.mock("./localServerClient", () => ({
  checkServerHealth: vi.fn().mockResolvedValue({ available: false }),
  chatCompletion: vi.fn(),
  getServerConfig: vi.fn(() => ({ host: "localhost", port: 8080 })),
}));

const {
  generateAI,
  setAIMode,
  AI_MODES,
  registerSwarmEngine,
  registerLocalAIEngine,
  resetAICircuitBreaker,
} = await import("./unifiedAIService.js");

beforeEach(() => {
  localStorage.clear();
  resetAICircuitBreaker();
  registerSwarmEngine(null, false, false, null);
  registerLocalAIEngine(null, false, false, null, false);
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Gemini request carries the key in a header", () => {
  it("sends x-goog-api-key and puts nothing key-like in the URL", async () => {
    setAIMode(AI_MODES.CLOUD);
    localStorage.setItem("vetrate_gemini_key", KEY);

    await generateAI("a context question", {
      dataClass: AI_DATA_CLASS.CONTEXT,
      skipCrisisCheck: true,
      skipFeatureCheck: true,
      skipHallucinationCheck: true,
      skipValidation: true,
      useDKB: false,
    });

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toMatch(
      /^https:\/\/generativelanguage\.googleapis\.com\//,
    );
    expect(String(url)).not.toContain("key=");
    expect(String(url)).not.toContain(KEY);
    expect(init.headers["x-goog-api-key"]).toBe(KEY);
    expect(init.headers["Content-Type"]).toBe("application/json");
  });
});
