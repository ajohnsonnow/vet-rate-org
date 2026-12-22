/**
 * buildDKBContext fills a small budget with the entries that fit. An entry too
 * big for what is left is skipped, not the end of the list: a top-ranked
 * rating entry of 2,000 characters must not leave a 2,500-character on-device
 * context empty.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const DATA = "public/data/diamond_knowledge.json";
const raw = existsSync(DATA) ? readFileSync(DATA, "utf8") : "";
const available = raw.startsWith("{");

// The module keeps the file it fetched first, so each describe imports its own
// copy once, with the entries it wants.
async function loadBuilder(entries) {
  vi.resetModules();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ entries }) })),
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
  const { buildDKBContext } = await import("../../utils/aiSystemPrompts");
  return buildDKBContext;
}

const entry = (id, source, words, filler = "") => ({
  id,
  instruction: `What is ${words}?`,
  output: `${words} ${filler}`,
  metadata: { source, condition_name: words },
});

describe("buildDKBContext with an entry too big for the budget", () => {
  let build;
  beforeAll(async () => {
    build = await loadBuilder([
      entry("big", "ECFR", "zebra zebra zebra", "x".repeat(3000)),
      entry("s1", "M21_1", "zebra manual", "short"),
      entry("s2", "M21_1", "zebra guide", "short"),
      entry("s3", "M21_1", "zebra extra", "short"),
    ]);
  });

  it("skips it and keeps the smaller entries in rank order", async () => {
    const out = await build("zebra zebra zebra", {
      maxChars: 2000,
      maxEntries: 3,
    });
    expect(out).toContain("[2 reference entries provided from M21_1]");
    expect(out).not.toContain("xxxx");
    expect(out.indexOf("zebra manual")).toBeLessThan(
      out.indexOf("zebra guide"),
    );
  });

  it("never lists more than maxEntries", async () => {
    const out = await build("zebra", { maxChars: 8000, maxEntries: 2 });
    expect(out).toContain("[2 reference entries provided");
  });

  it("names the source of the first entry it kept", async () => {
    const out = await build("zebra zebra zebra", {
      maxChars: 2000,
      maxEntries: 2,
    });
    expect(out).toContain("[1 reference entries provided from M21_1]");
  });
});

describe.skipIf(!available)(
  "the real curated file at on-device budgets",
  () => {
    let build;
    beforeAll(async () => {
      build = await loadBuilder(JSON.parse(raw).entries);
    }, 60000);

    it.each([
      ["hearing loss rating", "6100"],
      ["TBI rating 8045", "8045"],
    ])(
      "%s at 2,500 characters includes an ECFR entry for code %s",
      async (query, code) => {
        const out = await build(query, { maxChars: 2500, maxEntries: 6 });
        expect(out).toContain(
          `Q: What are the rating criteria for diagnostic code ${code} (`,
        );
      },
    );
  },
);
