// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const hub = vi.hoisted(() => ({ starts: [] }));
vi.mock("@huggingface/transformers", () => ({
  pipeline: () =>
    new Promise((resolve, reject) => {
      hub.starts.push({
        succeed: () =>
          resolve(async () => ({ data: new Float32Array(384).fill(0.05) })),
        fail: () => reject(new Error("model download failed")),
      });
    }),
}));

import { embedQuery, _resetForTesting } from "./legalRag";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  _resetForTesting();
  hub.starts.length = 0;
});

describe("the query embedder start is cached", () => {
  it("five questions one after another start the model once", async () => {
    const first = embedQuery("one");
    await vi.waitFor(() => expect(hub.starts).toHaveLength(1));
    hub.starts[0].succeed();
    await first;

    for (const text of ["two", "three", "four", "five"]) {
      await embedQuery(text);
    }

    expect(hub.starts).toHaveLength(1);
  });

  it("a late failure of an older start does not clear a newer start", async () => {
    const older = embedQuery("older").catch(() => null);
    await vi.waitFor(() => expect(hub.starts).toHaveLength(1));
    _resetForTesting();
    const newer = embedQuery("newer");
    await vi.waitFor(() => expect(hub.starts).toHaveLength(2));

    hub.starts[0].fail();
    await older;
    await settle();
    const joined = embedQuery("joined");
    await settle();

    expect(hub.starts).toHaveLength(2);
    hub.starts[1].succeed();
    await Promise.all([newer, joined]);
  });
});
