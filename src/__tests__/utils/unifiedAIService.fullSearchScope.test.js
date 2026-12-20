/**
 * With no AI backend ready, no question can be answered, so the Settings text
 * cannot say whether court decisions are searched: fullSearchIncludesCourtDecisions
 * answers null. A file of its own so no earlier test has loaded an engine.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../utils/diamondSwarm", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, isSwarmReady: vi.fn().mockReturnValue(false) };
});
vi.mock("../../utils/wllamaService", () => ({
  isWllamaAvailable: vi.fn().mockReturnValue(false),
  getWllamaStatus: vi.fn().mockReturnValue({ ready: false }),
}));
vi.mock("../../utils/localServerClient", () => ({
  checkServerHealth: vi.fn().mockResolvedValue({ available: false }),
  getServerConfig: vi.fn(() => ({ host: "localhost", port: 8080 })),
}));

import {
  fullSearchIncludesCourtDecisions,
  registerSwarmEngine,
} from "../../utils/unifiedAIService";

beforeEach(() => {
  localStorage.clear();
});

describe("fullSearchIncludesCourtDecisions with no backend", () => {
  it("is null with nothing loaded and no cloud key", () => {
    expect(fullSearchIncludesCourtDecisions()).toBeNull();
  });

  it("is false once an on-device engine is ready", () => {
    registerSwarmEngine({}, true, false, "auditor");
    expect(fullSearchIncludesCourtDecisions()).toBe(false);
  });
});
