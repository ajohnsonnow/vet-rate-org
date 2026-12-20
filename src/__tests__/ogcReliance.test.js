/**
 * An opinion in the shard can lean on something VA no longer stands behind: an
 * opinion that is not in the shard, or a court decision that a later opinion
 * reports as reversed, overruled, withdrawn or superseded. Searching for later
 * opinions that cite the earlier one by number misses some of these. The
 * scripts in ogc-checks.mjs find the places to read; the rulings, with the
 * reason, are in ogc-crossref-review.json. A place without a ruling, or a
 * ruling for a place no text calls for, fails here.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { comparable } from "../../scripts/legal-ingestion/ogc-text.mjs";
import {
  findCourtDecisionReports,
  findPhraseDocs,
  findReliances,
  rowsForAllowList,
} from "../../scripts/legal-ingestion/ogc-checks.mjs";

const ROOT = process.cwd();
const SOURCE = "scripts/legal-ingestion/ogc-source";
const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), "utf8"));
const texts = readFileSync(join(ROOT, SOURCE, "text.jsonl"), "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l));
const opinions = readJson(`${SOURCE}/opinions.json`);
const table = readJson("scripts/legal-ingestion/ogc-status-table.json");
const review = readJson("scripts/legal-ingestion/ogc-crossref-review.json");
const keep = JSON.parse(
  readFileSync(
    join(ROOT, "scripts/legal-ingestion/ogc-keep-list.json"),
    "utf8",
  ),
).keep;
const shown = rowsForAllowList(opinions.rows, keep);
const statusByKey = new Map(table.rows.map((r) => [r.key, r]));
const textByFile = new Map(texts.map((t) => [t.file, comparable(t.text)]));

const RULINGS = new Set([
  "answer_stands",
  "doc_is_the_later_opinion",
  "not_relied_on",
]);
const sortedKeys = (list, key) => list.map(key).sort();

function expectRuled(entry, where) {
  expect(RULINGS.has(entry.ruling), `${where}: ${entry.ruling}`).toBe(true);
  expect(entry.note.length, `${where}: note`).toBeGreaterThan(20);
  if (entry.doc) expect(keep.includes(entry.doc), `${where}: doc`).toBe(true);
}

function expectQuoted(report, where) {
  expect(textByFile.has(report.file), `${where}: ${report.file}`).toBe(true);
  expect(textByFile.get(report.file), where).toContain(comparable(report.text));
}

describe("opinions in the shard that cite an opinion that is not in it", () => {
  const refKeys = opinions.rows
    .map((r) => r.key)
    .filter((k) => !keep.includes(k));
  const found = findReliances(texts, shown, refKeys);
  const id = (p) => `${p.doc}>${p.ref}`;

  it("has a ruling on every one, and none for a place no text calls for", () => {
    expect(sortedKeys(review.relies_on, id)).toEqual(sortedKeys(found, id));
  });

  it("gives each ruling a reason, on an opinion in the shard citing one that is not", () => {
    for (const e of review.relies_on) {
      expectRuled(e, id(e));
      expect(keep.includes(e.ref), id(e)).toBe(false);
    }
  });

  it("names, for each opinion ruled to be the later one, VA's own opinion in the status it quotes", () => {
    for (const e of review.relies_on.filter(
      (x) => x.ruling === "doc_is_the_later_opinion",
    )) {
      const row = statusByKey.get(e.ref);
      expect(row, id(e)).toBeDefined();
      const [n, y] = e.doc.split("-");
      const named = new RegExp(`\\b0*${n}-(?:${y}|${y.slice(2)})\\b`);
      expect(
        row.quotes.some(
          (q) => named.test(q.source ?? "") || named.test(row.label),
        ),
        id(e),
      ).toBe(true);
    }
  });
});

describe("opinions in the shard that cite a court decision a later opinion reports as changed", () => {
  const found = findCourtDecisionReports(texts, shown);
  const id = (c) => `${c.case}@${c.later}`;

  it("has a ruling on every one, with the opinions in the shard that cite the decision", () => {
    expect(sortedKeys(review.court_decisions, id)).toEqual(
      sortedKeys(found, id),
    );
    for (const f of found) {
      const ruled = review.court_decisions.find((c) => id(c) === id(f));
      const docs = ruled.docs.map((d) => d.doc ?? d);
      expect(docs.sort(), id(f)).toEqual([...f.docs].sort());
    }
  });

  it("gives each decision VA's words when the later opinion reports it changed, and a ruling and a reason for each opinion built on it", () => {
    for (const c of review.court_decisions) {
      if (c.ruling === "not_reported_as_changed") {
        expect(c.note.length, id(c)).toBeGreaterThan(20);
        continue;
      }
      expect(c.ruling, id(c)).toBe("reported_changed");
      expectQuoted(c.report, id(c));
      for (const d of c.docs) expectRuled(d, `${id(c)} ${d.doc}`);
    }
  });
});

describe("opinions in the shard on the subject of a rule a later opinion reports changed", () => {
  it("has a ruling on every opinion on the subject, whether or not it cites the rule", () => {
    expect(review.topics.length).toBeGreaterThanOrEqual(3);
    for (const t of review.topics) {
      expectQuoted(t.report, `topic ${t.later}`);
      const found = findPhraseDocs(texts, shown, t.phrase, t.later);
      expect(
        sortedKeys(t.docs, (d) => d.doc),
        `topic ${t.later}`,
      ).toEqual(found.sort());
      for (const d of t.docs) expectRuled(d, `topic ${t.later} ${d.doc}`);
    }
  });
});
