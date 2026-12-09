// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  tokenize,
  buildBM25Index,
  bm25ScoreAll,
  bm25ScoreTexts,
} from "./legalRag";

const viaIndex = (texts, query, params) =>
  bm25ScoreAll(buildBM25Index(texts), tokenize(query), params);
const viaTexts = (texts, query, params) =>
  bm25ScoreTexts(texts, tokenize(query), params);

const ecfrTexts = readFileSync("public/legal-index/v0.1.0/chunks/ecfr.jsonl", {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line).text);

describe("bm25ScoreTexts gives bm25ScoreAll(buildBM25Index()) exactly", () => {
  it.each([
    "effective date of an increased rating",
    "sleep apnea secondary to PTSD",
    "SERVICE connection for tinnitus, tinnitus and hearing loss",
    "38 CFR 3.309 presumptive diseases",
    "a the of and",
    "zzqxv nothing in the corpus matches this",
    "",
  ])("every eCFR chunk, query: %j", (query) => {
    expect(ecfrTexts.length).toBeGreaterThan(500);

    const expected = viaIndex(ecfrTexts, query);
    const actual = viaTexts(ecfrTexts, query);

    expect(actual).toHaveLength(expected.length);
    expect(Array.from(actual)).toEqual(Array.from(expected));
  });

  it("honours custom k1 and b", () => {
    const params = { k1: 2.1, b: 0.4 };

    expect(Array.from(viaTexts(ecfrTexts, "rating decision", params))).toEqual(
      Array.from(viaIndex(ecfrTexts, "rating decision", params)),
    );
  });

  it("handles an empty corpus, empty documents and a repeated query term", () => {
    const texts = ["", "Back pain pain", "   ", "pain", "knee"];

    expect(viaTexts([], "pain")).toEqual(viaIndex([], "pain"));
    expect(Array.from(viaTexts(texts, "pain pain back"))).toEqual(
      Array.from(viaIndex(texts, "pain pain back")),
    );
  });

  it("scores zero for a document that shares no query term", () => {
    const scores = viaTexts(["alpha beta", "gamma delta"], "alpha");

    expect(scores[0]).toBeGreaterThan(0);
    expect(scores[1]).toBe(0);
  });
});
