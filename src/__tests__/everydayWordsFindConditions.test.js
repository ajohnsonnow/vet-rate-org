// @vitest-environment node
import { describe, it, expect } from "vitest";

import {
  getAllConditions,
  getPactActData,
  searchConditions,
} from "../services/knowledgeQuery";

// What a veteran types, not what the schedule calls it. Each term must put one
// of the listed codes first. The codes were read from the titles in the bundled
// 38 CFR Part 4 (for example 7813 names tinea pedis, which is athlete's foot,
// and ringworm and jock itch), not from what the search returned.

const heartCodes = () =>
  getAllConditions()
    .map((e) => e.diagnosticCode)
    .filter((c) => /^\d{4}$/.test(c) && c >= "7000" && c <= "7020");

const EVERYDAY = [
  ["ringing in ears", ["6260"]],
  ["bad back", ["5237", "5242", "5243"]],
  ["sleep apnea", ["6847"]],
  ["bad knees", ["5256-5262"]],
  ["depression", ["9434"]],
  ["flat feet", ["5276"]],
  ["migraines", ["8100"]],
  ["acid reflux", ["7206"]],
  ["heartburn", ["7206"]],
  ["PTSD nightmares", ["9411"]],
  ["hearing loss", ["6100"]],
  ["trouble hearing", ["6100"]],
  ["erectile dysfunction", ["7522"]],
  ["high blood pressure", ["7101"]],
  ["carpal tunnel", ["8515"]],
  ["numb hands", ["8510-8540", "8515"]],
  ["plantar fasciitis", ["5269"]],
  ["neck pain", ["5237"]],
  ["shoulder pain", ["5200", "5201", "5202", "5203"]],
  ["head injury", ["8045"]],
  ["concussion", ["8045"]],
  ["memory loss", ["8045", "9304", "9312"]],
  ["dizziness", ["6204"]],
  ["irritable bowel", ["7319"]],
  ["kidney stones", ["7508"]],
  ["sciatica", ["8520"]],
  ["stroke", ["8007", "8008", "8009"]],
  ["athlete's foot", ["7813"]],
  ["sinus problems", ["6510"]],
  ["hay fever", ["6522"]],
  ["heart problems", heartCodes()],
  ["bad hip", ["5250-5259"]],
  ["bunions", ["5280"]],
  ["hammer toe", ["5282"]],
  ["joint pain", ["5002", "5003", "5010"]],
  ["tennis elbow", ["5024"]],
  ["blurry vision", ["6066"]],
  ["ear infection", ["6200", "6201"]],
  ["urinary incontinence", ["7542"]],
  ["spinal stenosis", ["5238"]],
  ["hepatitis C", ["7354"]],
  ["glaucoma", ["6012", "6013"]],
  ["hair loss", ["7830", "7831"]],
  ["prostate", ["7527", "7528"]],
];

describe("everyday words find the condition", () => {
  it("the list is about forty terms, each with a code to expect", () => {
    expect(EVERYDAY.length).toBeGreaterThanOrEqual(40);
    for (const [term, codes] of EVERYDAY) {
      expect(codes.length, term).toBeGreaterThan(0);
    }
  });

  it.each(EVERYDAY)("%s", (term, codes) => {
    const results = searchConditions(term);
    expect(results.length, `${term} finds nothing`).toBeGreaterThan(0);
    expect(codes, `${term} led to ${results[0].diagnosticCode}`).toContain(
      results[0].diagnosticCode,
    );
  });
});

describe("an exposure leads to the conditions VA presumes for it", () => {
  const { diagnosticCodePactMapping } = getPactActData();
  const presumed = (exposure) =>
    Object.entries(diagnosticCodePactMapping)
      .filter(([, v]) => v.exposures?.includes(exposure))
      .map(([code]) => code)
      .sort();

  it.each([
    ["burn pits", "burnPit"],
    ["agent orange", "agentOrange"],
    ["gulf war illness", "gulfWar"],
    ["radiation exposure", "radiation"],
    ["camp lejeune", "campLejeune"],
  ])("%s", (term, exposure) => {
    const expected = presumed(exposure);
    expect(expected.length).toBeGreaterThan(2);
    const results = searchConditions(term);
    const named = results
      .filter((r) => r.matchScore >= 80)
      .map((r) => r.diagnosticCode)
      .sort();
    expect(named).toEqual(expected);
    expect(expected).toContain(results[0].diagnosticCode);
  });
});

describe("an everyday phrase does not pull in conditions that only share a word or a spelling", () => {
  const codesFor = (term) =>
    searchConditions(term).map((r) => r.diagnosticCode);

  it("ear problems finds no back, sinus or heart code", () => {
    const found = codesFor("ear problems");
    const stray = [
      "5237",
      "5242",
      "5243",
      "6510",
      "6511",
      "6512",
      "6513",
      "6514",
      ...heartCodes(),
    ];
    expect(found.filter((c) => stray.includes(c))).toEqual([]);
  });

  it("skin problems does not find sinusitis", () => {
    expect(codesFor("skin problems")).not.toContain("6510");
  });

  it("the word bad alone finds nothing, as it did before the phrases were added", () => {
    expect(codesFor("bad")).toEqual([]);
  });

  it("trouble and problems alone do not find the conditions named by a phrase", () => {
    expect(codesFor("trouble")).toEqual([]);
    expect(codesFor("problems")).toHaveLength(5);
  });

  it("ear still puts tinnitus in the top two", () => {
    expect(codesFor("ear").slice(0, 2)).toContain("6260");
  });

  it("heart and sinus keep the order they had before the phrases were added", () => {
    expect(codesFor("heart").slice(0, 3)).toEqual(["7005", "7007", "7020"]);
    expect(codesFor("sinus").slice(0, 3)).toEqual(["6510", "6511", "6512"]);
  });

  it("an exposure phrase does not find its conditions from a single word of it", () => {
    expect(codesFor("radiation")).toEqual(["6830"]);
    expect(codesFor("pits")).toEqual([]);
  });
});
