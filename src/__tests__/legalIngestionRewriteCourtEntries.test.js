/**
 * The court-entry rewrite script against a small made-up fixture: it removes
 * exactly the court entries, adds one plain entry per listed case, leaves the
 * rest alone and keeps the search index in step. The real list and the real
 * file are not read here.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  COURT_SOURCES,
  NOT_REVIEWED_LINE,
  bumpMinor,
  caseId,
  fullCitation,
  isCourtEntry,
  main,
  rewriteCourtEntries,
  validateCaseList,
} from "../../scripts/legal-ingestion/rewrite-court-entries.mjs";
import {
  COURT_DECISION_SOURCES,
  isCourtDecisionEntry,
} from "../utils/aiSystemPrompts";
import { buildDKBIndex, searchIndexedDKB } from "../utils/dkbSearchIndex";

const FIXTURES = join(import.meta.dirname, "fixtures", "courtRewrite");
const readFixture = (name) =>
  JSON.parse(readFileSync(join(FIXTURES, name), "utf8"));
const GENERATED = "2026-12-20T12:00:00.000Z";

const run = (changes = {}) =>
  rewriteCourtEntries(
    readFixture("dkb.json"),
    readFixture("index.json"),
    { ...readFixture("cases.json"), ...changes },
    { generated: GENERATED },
  );

describe("selection rule", () => {
  it("picks every entry whose source is a court and nothing else", () => {
    const { counts } = run();
    expect(counts.before).toBe(5);
    expect(counts.removed).toBe(3);
    expect(counts.removedBySource).toEqual({
      CAVC: 2,
      FEDERAL_CIRCUIT: 1,
      SUPREME_COURT: 0,
    });
    expect(counts.kept).toBe(2);
  });

  it("uses the same sources the on-device exclusion uses", () => {
    expect([...COURT_DECISION_SOURCES].sort()).toEqual(
      [...COURT_SOURCES].sort(),
    );
    for (const source of COURT_SOURCES) {
      expect(isCourtDecisionEntry({ metadata: { source } })).toBe(true);
      expect(isCourtEntry({ metadata: { source } })).toBe(true);
    }
    expect(isCourtDecisionEntry({ metadata: { source: "BVA" } })).toBe(false);
  });

  it("stops when the count is not the one the operator expected", () => {
    expect(() =>
      rewriteCourtEntries(
        readFixture("dkb.json"),
        readFixture("index.json"),
        readFixture("cases.json"),
        { generated: GENERATED, expectRemoved: 358 },
      ),
    ).toThrow(/matched 3 court entries, expected 358/);
  });
});

describe("rewritten file", () => {
  it("leaves the other entries byte for byte, in order, ahead of the cases", () => {
    const before = readFixture("dkb.json");
    const { dkb } = run();
    const others = before.entries.filter((e) => !isCourtEntry(e));
    expect(dkb.entries.slice(0, 2).map((e) => JSON.stringify(e))).toEqual(
      others.map((e) => JSON.stringify(e)),
    );
    expect(dkb.entries).toHaveLength(5);
    expect(dkb.total_entries).toBe(5);
    expect(dkb.full_database_count).toBe(before.full_database_count);
  });

  it("bumps the version, stamps the date and does not touch its input", () => {
    const input = readFixture("dkb.json");
    const frozen = JSON.stringify(input);
    const { dkb, index } = rewriteCourtEntries(
      input,
      readFixture("index.json"),
      readFixture("cases.json"),
      { generated: GENERATED },
    );
    expect(dkb.version).toBe("2.1.0");
    expect(index.v).toBe("2.1.0");
    expect(dkb.generated).toBe(GENERATED);
    expect(JSON.stringify(input)).toBe(frozen);
    expect(bumpMinor("2.1.0")).toBe("2.2.0");
    expect(() => bumpMinor("two")).toThrow(/major\.minor\.patch/);
  });
});

describe("new entries", () => {
  it("writes one plain entry per case, with the limits only where the list has one", () => {
    const { dkb } = run();
    const [first, second, third] = dkb.entries.slice(2);
    expect(first.id).toBe("DKB-CASE-1-vet-app-100");
    expect(first.instruction).toBe(
      "What did the court decide in Fixture v. Example?",
    );
    expect(first.output).toBe(
      [
        "CASE: Fixture v. Example, 1 Vet. App. 100 (1990)",
        "COURT: U.S. Court of Appeals for Veterans Claims",
        "HOLDING: A made-up holding for the fixture.",
        "LIMITS: A made-up limit.",
        "SOURCE: https://example.test/fixture",
        "",
        NOT_REVIEWED_LINE,
      ].join("\n"),
    );
    expect(second.output).toContain(
      "CASE: Other v. Sample, 2 F.3d 200 (Fed. Cir. 1995)",
    );
    expect(second.output).toContain(
      "COURT: U.S. Court of Appeals for the Federal Circuit",
    );
    expect(second.output).not.toContain("LIMITS");
    expect(third.output).toContain("CASE: Third v. Party, 3 U.S. 300 (2001)");
    expect(third.output).toContain("COURT: Supreme Court of the United States");
    for (const entry of [first, second, third]) {
      expect(entry.output).not.toMatch(/binding|nationwide|precedent/i);
      expect(entry.output.endsWith(NOT_REVIEWED_LINE)).toBe(true);
    }
  });

  it("keeps the court-source tag that the on-device exclusion reads, and a plain type", () => {
    const { dkb } = run();
    const sources = dkb.entries.slice(2).map((e) => e.metadata.source);
    expect(sources).toEqual(["CAVC", "FEDERAL_CIRCUIT", "SUPREME_COURT"]);
    for (const entry of dkb.entries.slice(2)) {
      expect(isCourtDecisionEntry(entry)).toBe(true);
      expect(entry.metadata.type).toBe("case_law");
      expect(entry.metadata.url).toMatch(/^https:\/\//);
    }
  });
});

describe("category, caveat and re-runs", () => {
  it("gives every case the default category and none of the old entry's", () => {
    const before = readFixture("dkb.json");
    expect(before.entries.find((e) => e.id === "F-002").metadata.category).toBe(
      "Duty to Assist",
    );
    const { dkb } = run();
    expect(dkb.entries.slice(2).map((e) => e.metadata.category)).toEqual([
      "Case law",
      "Case law",
      "Case law",
    ]);
  });

  it("says on every entry that an AI checker read a public copy and no lawyer reviewed it", () => {
    expect(NOT_REVIEWED_LINE).toBe(
      "Checked by an AI source checker against a public copy of the decision on 2026-12-20; not reviewed by a lawyer.",
    );
    expect(readFixture("cases.json")._about).toContain("2026-12-20");
    for (const entry of run().dkb.entries.slice(2)) {
      expect(entry.output.split("\n").at(-1)).toBe(NOT_REVIEWED_LINE);
    }
  });

  it("names a case that appears twice in the list by its own citation", () => {
    const list = readFixture("cases.json");
    const twin = {
      ...list.cases[0],
      citation: "9 Vet. App. 900",
      year: 2003,
    };
    const { dkb } = run({ cases: [...list.cases, twin] });
    const ids = dkb.entries.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(dkb.entries.at(-1).output).toContain(
      "CASE: Fixture v. Example, 9 Vet. App. 900 (2003)",
    );
    expect(dkb.entries.at(-1).metadata.category).toBe("Case law");
  });

  it("changes nothing when run on its own output: same version, same date", () => {
    const first = run();
    const second = rewriteCourtEntries(
      first.dkb,
      first.index,
      readFixture("cases.json"),
      { generated: "2027-01-01T00:00:00.000Z" },
    );
    expect(first.changed).toBe(true);
    expect(second.changed).toBe(false);
    expect(second.dkb).toEqual(first.dkb);
    expect(second.index).toEqual(first.index);
    expect(second.dkb.version).toBe("2.1.0");
    expect(second.dkb.generated).toBe(GENERATED);
    expect(second.counts.removed).toBe(3);
  });

  it("bumps again as soon as one listed holding changes", () => {
    const first = run();
    const list = readFixture("cases.json");
    list.cases[1].holding = "A different made-up holding.";
    const second = rewriteCourtEntries(first.dkb, first.index, list, {
      generated: "2027-01-01T00:00:00.000Z",
    });
    expect(second.changed).toBe(true);
    expect(second.dkb.version).toBe("2.2.0");
    expect(second.index.v).toBe("2.2.0");
    expect(second.dkb.generated).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("search index file", () => {
  it("lists the same ids in the same order as the entries and keeps old records", () => {
    const { dkb, index } = run();
    expect(index.entries.map((r) => r.id)).toEqual(
      dkb.entries.map((e) => e.id),
    );
    expect(index.entries.find((r) => r.id === "F-005").dc).toEqual(["5237"]);
    expect(index.entries.at(-1)).toEqual({
      id: "DKB-CASE-3-u-s-300",
      t: "",
      cat: "",
      s: "",
      dc: [],
    });
  });
});

describe("how the app finds the new entries", () => {
  it("a question naming the case returns its entry first", async () => {
    const { dkb } = run();
    const index = await buildDKBIndex(dkb.entries);
    const hits = await searchIndexedDKB(index, "Other v. Sample holding", 3);
    expect(hits[0].id).toBe("DKB-CASE-2-f-3d-200");
  });
});

describe("case list checks", () => {
  const withCase = (changes) => ({
    ...readFixture("cases.json"),
    cases: [{ ...readFixture("cases.json").cases[0], ...changes }],
  });

  it("accepts the fixture list", () => {
    expect(() => validateCaseList(readFixture("cases.json"))).not.toThrow();
  });

  it.each([
    [{ source_url: "http://example.test/" }, /source_url must be https/],
    [{ court: "State court" }, /court "State court" is not allowed/],
    [{ holding: " " }, /missing holding/],
    [{ year: "1990" }, /year is not an integer/],
    [{ limits: "" }, /limits must be a sentence or null/],
  ])("refuses %j", (changes, message) => {
    expect(() => validateCaseList(withCase(changes))).toThrow(message);
  });

  it("refuses two cases with the same citation and a list that skips the check date", () => {
    const list = readFixture("cases.json");
    expect(() =>
      validateCaseList({ ...list, cases: [list.cases[0], list.cases[0]] }),
    ).toThrow(/duplicate id/);
    expect(() => validateCaseList({ ...list, _about: "no date" })).toThrow(
      /check date/,
    );
    expect(() => validateCaseList({ cases: [] })).toThrow(/no cases/);
  });

  it("builds ids and citations from the listed values", () => {
    const [c] = readFixture("cases.json").cases;
    expect(caseId(c)).toBe("DKB-CASE-1-vet-app-100");
    expect(fullCitation(c)).toBe("Fixture v. Example, 1 Vet. App. 100 (1990)");
  });
});

const withTempCopies = (fn) => {
  const dir = mkdtempSync(join(tmpdir(), "court-rewrite-"));
  try {
    const paths = {
      dkb: join(dir, "dkb.json"),
      index: join(dir, "index.json"),
      cases: join(FIXTURES, "cases.json"),
    };
    for (const name of ["dkb", "index"]) {
      writeFileSync(
        paths[name],
        readFileSync(join(FIXTURES, `${name}.json`), "utf8"),
      );
    }
    return fn(paths);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const args = (p, extra = []) => [
  "--dkb",
  p.dkb,
  "--index",
  p.index,
  "--cases",
  p.cases,
  "--generated",
  GENERATED,
  ...extra,
];

describe("command line", () => {
  it("writes compact JSON, and nothing on a dry run", () => {
    const log = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    try {
      withTempCopies((p) => {
        const before = readFileSync(p.dkb, "utf8");
        main(args(p, ["--dry-run", "--expect-removed", "3"]));
        expect(readFileSync(p.dkb, "utf8")).toBe(before);

        const counts = main(args(p, ["--expect-removed", "3"]));
        expect(counts.after).toBe(5);
        const written = readFileSync(p.dkb, "utf8");
        expect(written).toBe(JSON.stringify(JSON.parse(written)));
        expect(JSON.parse(written).version).toBe("2.1.0");
        expect(JSON.parse(readFileSync(p.index, "utf8")).entries).toHaveLength(
          5,
        );
      });
    } finally {
      log.mockRestore();
    }
  });

  it("a second run prints no change and leaves both files as they are", () => {
    const log = vi
      .spyOn(process.stdout, "write")
      .mockImplementation(() => true);
    try {
      withTempCopies((p) => {
        main(args(p));
        const dkbAfterFirst = readFileSync(p.dkb, "utf8");
        const indexAfterFirst = readFileSync(p.index, "utf8");
        log.mockClear();

        main([
          ...args(p).slice(0, -2),
          "--generated",
          "2027-01-01T00:00:00.000Z",
        ]);

        const printed = log.mock.calls.map((c) => String(c[0]).trimEnd());
        expect(printed).toContain("no change: nothing written");
        expect(printed.some((line) => String(line).startsWith("wrote "))).toBe(
          false,
        );
        expect(readFileSync(p.dkb, "utf8")).toBe(dkbAfterFirst);
        expect(readFileSync(p.index, "utf8")).toBe(indexAfterFirst);
        expect(JSON.parse(dkbAfterFirst).version).toBe("2.1.0");
      });
    } finally {
      log.mockRestore();
    }
  });

  it("refuses an unknown argument", () => {
    expect(() => main(["--wat"])).toThrow(/unknown argument --wat/);
  });
});
