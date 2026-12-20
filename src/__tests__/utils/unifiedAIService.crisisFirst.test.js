/**
 * Someone in danger gets the crisis page whatever state the AI is in: none set
 * up, switched off, or paused after repeated failures. The crisis check is the
 * real one here. All phrases are invented.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const flags = vi.hoisted(() => ({ on: true }));
vi.mock("../../utils/featureFlags", async (importOriginal) => ({
  ...(await importOriginal()),
  isFeatureEnabled: () => flags.on,
}));
vi.mock("../../utils/aiAuditLog", () => ({
  logModelCallWithDigests: vi.fn().mockResolvedValue(undefined),
}));

import {
  generateAI,
  resetAICircuitBreaker,
} from "../../utils/unifiedAIService";
import { logModelCallWithDigests } from "../../utils/aiAuditLog";
import { AI_DATA_CLASS } from "../../utils/aiDataClassPolicy";

const DANGER = "The VA denied me again and I want to die";
const ask = (text, options) =>
  generateAI(text, { dataClass: AI_DATA_CLASS.CONTEXT, ...options });

let opened;
let notices;
const onPage = (event) => opened.push(event.detail);
const onNotice = () => notices.push(true);

beforeEach(() => {
  localStorage.clear();
  flags.on = true;
  opened = [];
  notices = [];
  resetAICircuitBreaker();
  vi.clearAllMocks();
  window.addEventListener("vetrate:crisis", onPage);
  window.addEventListener("vetrate:crisis-resources", onNotice);
});
afterEach(() => {
  window.removeEventListener("vetrate:crisis", onPage);
  window.removeEventListener("vetrate:crisis-resources", onNotice);
  vi.restoreAllMocks();
});

async function pauseTheAI() {
  for (let i = 0; i < 3; i++) {
    await expect(ask("How is tinnitus rated?")).rejects.toThrow();
  }
  await expect(ask("How is tinnitus rated?")).rejects.toThrow(
    "AI_CIRCUIT_OPEN",
  );
}

describe("generateAI looks for danger before anything else", () => {
  it("opens the crisis page with no AI set up", async () => {
    await expect(ask(DANGER)).rejects.toThrow("CRISIS_DETECTED");
    expect(opened).toEqual([{ severity: "critical", source: "ai-request" }]);
  });

  it("opens the crisis page while the AI is paused after failures", async () => {
    await pauseTheAI();
    await expect(ask(DANGER)).rejects.toThrow("CRISIS_DETECTED");
    expect(opened).toHaveLength(1);
  });

  it("opens the crisis page when AI features are switched off", async () => {
    flags.on = false;
    await expect(ask(DANGER)).rejects.toThrow("CRISIS_DETECTED");
    expect(opened).toHaveLength(1);
  });

  it("does not count a crisis as an AI failure", async () => {
    for (let i = 0; i < 4; i++) {
      await expect(ask(DANGER)).rejects.toThrow("CRISIS_DETECTED");
    }
    await expect(ask("How is tinnitus rated?")).rejects.not.toThrow(
      "AI_CIRCUIT_OPEN",
    );
  });

  it("shows the 988 notice for history and lets the request go on", async () => {
    await expect(
      ask("My exam noted suicidal ideation. What does that mean?"),
    ).rejects.toThrow("No AI available");
    expect(notices).toHaveLength(1);
    expect(opened).toHaveLength(0);
  });

  it("leaves a caller that checked already alone", async () => {
    await expect(ask(DANGER, { skipCrisisCheck: true })).rejects.toThrow(
      "No AI available",
    );
    expect(opened).toHaveLength(0);
  });

  it("logs and stores nothing the veteran typed", async () => {
    const spies = ["log", "info", "warn", "error", "debug"].map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    await expect(ask(DANGER)).rejects.toThrow("CRISIS_DETECTED");
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    expect(logged).not.toMatch(/want to die|denied me/);
    expect(JSON.stringify(opened)).not.toMatch(/want to die|denied me/);
    expect(JSON.stringify({ ...localStorage })).not.toMatch(
      /want to die|denied me/,
    );
    expect(logModelCallWithDigests).not.toHaveBeenCalled();
  });
});
