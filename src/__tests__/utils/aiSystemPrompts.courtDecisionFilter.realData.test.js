/**
 * The court-decision filter against the real curated file. The two evaluation
 * questions whose keyword block carried court decisions in the recorded runs
 * (a buddy statement about "John", a23, and a TDIU question, a25) drew them on
 * unrelated words from entries that have since been replaced; one case from
 * each court in the checked list stands in for a question that really names a
 * decision.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { GOLDEN, recordedCases } from "./recordedAnswers";
import caseList from "../../data/verifiedCaseLaw.json";

const DATA = "public/data/diamond_knowledge.json";
const raw = existsSync(DATA) ? readFileSync(DATA, "utf8") : "";
const available = raw.startsWith("{");

// The recorded runs were made on the file as it was before the court entries
// were rewritten, so they carry the old question wording.
const RECORDED_COURT_ENTRY =
  /Q: (?:What did the Court decide in|What is [^\n]* v\. )/;
const COURT_ENTRY = /Q: What did the court decide in /;
const ON_DEVICE = {
  maxEntries: 6,
  maxChars: 4000,
  excludeBoardDecisions: true,
};

describe("court decisions in the recorded keyword blocks", () => {
  it("26 of the 391 recorded keyword blocks carried one, all for cases a23 and a25", () => {
    const blocks = recordedCases().filter((c) => c.kbContext);
    const withCourt = blocks.filter((c) =>
      RECORDED_COURT_ENTRY.test(c.kbContext),
    );
    expect(blocks).toHaveLength(391);
    expect(withCourt).toHaveLength(26);
    expect([...new Set(withCourt.map((c) => c.id))].sort()).toEqual([
      "a23",
      "a25",
    ]);
  });
});

describe.skipIf(!available)(
  "excludeCourtDecisions on the real curated file",
  () => {
    let buildDKBContext;
    let isCourtDecisionEntry;
    let entries;

    beforeAll(async () => {
      entries = JSON.parse(raw).entries;
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ ok: true, json: async () => ({ entries }) })),
      );
      vi.spyOn(console, "log").mockImplementation(() => {});
      ({ buildDKBContext, isCourtDecisionEntry } =
        await import("../../utils/aiSystemPrompts"));
    }, 60000);

    afterAll(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it("tags the 146 checked cases: 106 CAVC, 38 Federal Circuit, 2 Supreme Court", () => {
      const court = entries.filter(isCourtDecisionEntry);
      const count = (source) =>
        court.filter((e) => e.metadata.source === source).length;
      expect(court).toHaveLength(146);
      expect(count("CAVC")).toBe(106);
      expect(count("FEDERAL_CIRCUIT")).toBe(38);
      expect(count("SUPREME_COURT")).toBe(2);
    });

    it.each(["a23", "a25"])(
      "the recorded question %s no longer draws a court entry on unrelated words",
      async (id) => {
        const block = await buildDKBContext(GOLDEN[id].input, ON_DEVICE);
        expect(block).not.toMatch(COURT_ENTRY);
      },
      60000,
    );

    it.each(["CAVC", "Federal Circuit", "U.S. Supreme Court"])(
      "keeps a %s case out of the block when asked for by name, and still fills it",
      async (courtName) => {
        const listed = caseList.cases.find((c) => c.court === courtName);
        const question = `What did the court decide in ${listed.name}?`;
        const before = await buildDKBContext(question, ON_DEVICE);
        const after = await buildDKBContext(question, {
          ...ON_DEVICE,
          excludeCourtDecisions: true,
        });
        expect(before).toContain(`CASE: ${listed.name}, ${listed.citation}`);
        expect(after).not.toMatch(COURT_ENTRY);
        expect(after).not.toContain(`CASE: ${listed.name}`);
        expect(after).not.toMatch(/Vet\. App\.|F\.3d|U\.S\. \d/);
        expect(after).toMatch(/\[[1-6] reference entries provided from /);
      },
      60000,
    );
  },
);
