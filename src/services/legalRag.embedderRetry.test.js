// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const hub = vi.hoisted(() => ({ attempts: 0 }));
vi.mock("@huggingface/transformers", () => ({
  pipeline: async () => {
    hub.attempts += 1;
    if (hub.attempts === 1) throw new Error("model download failed");
    return async () => ({ data: new Float32Array(384).fill(0.05) });
  },
}));

import { embedQuery, _resetForTesting } from "./legalRag";

beforeEach(() => {
  _resetForTesting();
  hub.attempts = 0;
});

describe("the query embedder after a failed start", () => {
  it("tries again on the next question instead of failing every question until reload", async () => {
    await expect(embedQuery("first")).rejects.toThrow(/model download failed/);

    const vector = await embedQuery("second");

    expect(vector).toHaveLength(384);
    expect(hub.attempts).toBe(2);
  });

  it("two questions asked while the first start is running share one start", async () => {
    const [a, b] = await Promise.all([
      embedQuery("one").catch(() => null),
      embedQuery("two").catch(() => null),
    ]);

    expect(a).toBeNull();
    expect(b).toBeNull();
    expect(hub.attempts).toBe(1);
  });
});
