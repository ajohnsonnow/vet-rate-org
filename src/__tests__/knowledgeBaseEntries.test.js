/**
 * Replace tells two knowledge base entries apart by what the app really
 * stores, so the rows here come from the app's own writers. Entries that are
 * not certainly the same one both stay, and nothing doubles the second time.
 */
import { describe, expect, it, vi } from "vitest";
import { combineKnowledgeBases } from "../utils/knowledgeBaseRestore";
import { buildVkbMergeFromCFile } from "../utils/veteranContextProvider";
import {
  initializeVKB,
  mergeDD214IntoVKB,
  mergeRatingDecisionIntoVKB,
} from "../utils/veteranKnowledgeBase";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const emptyBase = () => ({ id: "main", ...initializeVKB() });

const fromLetter = (decision, fileName = "letter.pdf") =>
  mergeRatingDecisionIntoVKB(emptyBase(), decision, { fileName });
const fromDD214 = (data, fileName = "dd214.pdf") =>
  mergeDD214IntoVKB(emptyBase(), data, { fileName });
const at = (base, path) =>
  path.split(".").reduce((value, key) => value?.[key], base);
const holding = (path, rows) => {
  const base = emptyBase();
  const keys = path.split(".");
  const last = keys.pop();
  let parent = base;
  for (const key of keys) parent = parent[key] ??= {};
  parent[last] = rows;
  return base;
};
const replace = (device, backup) => {
  const { value, stayed } = combineKnowledgeBases([device], [backup]);
  return { base: value[0], stayed };
};

const denial = (condition, letter) =>
  fromLetter({ deniedConditions: [condition], ...letter });
const rating = (percentage) =>
  fromLetter({
    conditions: [
      { name: "Knee strain", rating: percentage, effectiveDate: "2020-01-02" },
    ],
  });
const cfile = (field, row) =>
  buildVkbMergeFromCFile({ [field]: [row] }, { method: "text" });

const DATED = { decisionDate: "2021-03-04" };
const NUMBERED = { ...DATED, claimNumber: "600-TEST-1" };
const CLAIMS = "vaClaimsHistory.claims";

// [what differs, list, the device's knowledge base, the backup's]
const DIFFERENT_ENTRIES = [
  [
    "denials of one day without a claim number",
    CLAIMS,
    denial("Back", DATED),
    denial("Knee", DATED),
  ],
  [
    "denials of one day with one claim number",
    CLAIMS,
    denial("Back", NUMBERED),
    denial("Knee", NUMBERED),
  ],
  [
    "denials where one letter has no date",
    CLAIMS,
    denial("Back", {}),
    denial("Knee", NUMBERED),
  ],
  [
    "denials where no letter has a date",
    CLAIMS,
    denial("Back", { claimNumber: "600-TEST-1" }),
    denial("Knee", { claimNumber: "600-TEST-1" }),
  ],
  [
    "ratings of one condition from one day",
    "vaClaimsHistory.ratings",
    rating(20),
    rating(10),
  ],
  [
    "combined ratings of one day",
    "vaClaimsHistory.combinedRatingHistory",
    fromLetter({
      combinedRatingHistory: [{ effectiveDate: "2020-01-02", percentage: 40 }],
    }),
    fromLetter({
      combinedRatingHistory: [{ effectiveDate: "2020-01-02", percentage: 30 }],
    }),
  ],
  [
    "service periods that start on one day",
    "serviceHistory.servicePeriods",
    fromDD214({ entryDate: "2001-01-02", separationDate: "2001-06-30" }),
    fromDD214({ entryDate: "2001-01-02", separationDate: "2005-01-01" }),
  ],
  [
    "tours in one place without a start date",
    "serviceHistory.deployments",
    fromDD214({ deployments: [{ location: "Iraq", endDate: "2008-02-03" }] }),
    fromDD214({ deployments: [{ location: "Iraq", endDate: "2005-02-03" }] }),
  ],
  [
    "one job held twice",
    "serviceHistory.mos",
    fromDD214({ mos: "11B", mosTitle: "Infantry", entryDate: "2007-01-02" }),
    fromDD214({ mos: "11B", mosTitle: "Infantry", entryDate: "2001-01-02" }),
  ],
  [
    "events of one day from two documents",
    "evidenceTimeline",
    fromDD214({ separationDate: "2005-01-01" }, "second.pdf"),
    fromDD214({ separationDate: "2005-01-01" }, "first.pdf"),
  ],
  [
    "exposures at one place in different years",
    "exposures.environmental",
    ...["2008", "2004"].map((dates) =>
      holding(
        "exposures.environmental",
        cfile("exposures", { type: "Burn pit", location: "Balad", dates })
          .environmentalExposures,
      ),
    ),
  ],
  [
    "missing evidence with different ways to get it",
    "aiInsights.missingEvidence",
    ...["Ask your doctor", "Request service records"].map((recommendation) =>
      holding(
        "aiInsights.missingEvidence",
        cfile("potential_claims", {
          condition: "Knee",
          missing_element: "nexus",
          recommendation,
        }).missingEvidence,
      ),
    ),
  ],
  [
    "findings the AI numbered itself",
    "aiInsights.cfileExposures",
    ...["Noise", "Solvents"].map((type) =>
      holding(
        "aiInsights.cfileExposures",
        cfile("exposures", { id: 1, type }).aiInsights.cfileExposures,
      ),
    ),
  ],
  [
    "one fact from two documents",
    "keyFacts",
    ...["b.pdf", "a.pdf"].map((source) =>
      holding("keyFacts", [{ fact: "Noise exposure", source }]),
    ),
  ],
  [
    "one medicine in two doses",
    "medications.current",
    ...["800 mg", "400 mg"].map((dosage) =>
      holding("medications.current", [{ name: "Ibuprofen", dosage }]),
    ),
  ],
  [
    "conditions with one name and two VA codes",
    "medicalConditions.current",
    ...["5261", "5260"].map((diagnosticCode) =>
      fromLetter({
        conditions: [{ name: "Knee strain", rating: 10, diagnosticCode }],
      }),
    ),
  ],
];

describe("Replace keeps both", () => {
  it.each(DIFFERENT_ENTRIES)("%s", (_name, path, device, backup) => {
    const { base, stayed } = replace(device, backup);
    expect(at(base, path)).toEqual([...at(backup, path), ...at(device, path)]);
    expect(stayed).toBeGreaterThanOrEqual(1);
  });

  it.each(DIFFERENT_ENTRIES)(
    "%s, once each after a second restore",
    (_name, _path, device, backup) => {
      const { base } = replace(device, backup);
      expect(replace(base, backup).base).toEqual(base);
      expect(replace(backup, backup)).toEqual({ base: backup, stayed: 0 });
    },
  );
});

const twoRows = (path, device, backup) => [
  path,
  holding(path, device),
  holding(path, backup),
];

describe("Replace uses the backup's version of", () => {
  it.each([
    [
      "a condition whose rating changed",
      "medicalConditions.current",
      fromLetter({ conditions: [{ name: "Tinnitus", rating: 10 }] }),
      fromLetter({ conditions: [{ name: "tinnitus", rating: 30 }] }, "new.pdf"),
    ],
    [
      "an award that gained a device",
      "serviceHistory.awards",
      fromDD214({ awards: [{ name: "Army Commendation Medal" }] }),
      fromDD214({
        awards: [
          { name: "Army Commendation Medal", devices: [{ type: "oak_leaf" }] },
        ],
      }),
    ],
    [
      "a tour that gained its end date",
      "serviceHistory.deployments",
      fromDD214({
        deployments: [{ location: "Iraq", startDate: "2004-01-02" }],
      }),
      fromDD214({
        deployments: [
          { location: "Iraq", startDate: "2004-01-02", endDate: "2005-01-02" },
        ],
      }),
    ],
    [
      "a service period with the same dates",
      "serviceHistory.servicePeriods",
      fromDD214({ entryDate: "2001-01-02", separationDate: "2005-01-01" }),
      fromDD214({
        entryDate: "2001-01-02",
        separationDate: "2005-01-01",
        rank: "SGT",
      }),
    ],
    [
      "an issue VA listed again",
      ...twoRows(
        "legal.appealableIssues",
        [{ description: "Knee", importedAt: "2026-11-01T00:00:00.000Z" }],
        [{ description: "Knee", importedAt: "2026-12-01T00:00:00.000Z" }],
      ),
    ],
  ])("%s", (_name, path, device, backup) => {
    expect(at(replace(device, backup).base, path)).toEqual(at(backup, path));
  });
});

describe("a name the device or the backup uses twice", () => {
  it("is not taken for one entry", () => {
    const path = "medicalConditions.current";
    const [, device, backup] = twoRows(
      path,
      [
        { name: "Scar", ratedPercentage: 10 },
        { name: "Scar", ratedPercentage: 20 },
      ],
      [{ name: "Scar", ratedPercentage: 30 }],
    );
    const { base } = replace(device, backup);
    expect(at(base, path).map((row) => row.ratedPercentage)).toEqual([
      30, 10, 20,
    ]);
    expect(replace(base, backup).base).toEqual(base);
  });
});

describe("older service periods in a backup", () => {
  it("are still brought up to date when the app next opens", () => {
    const [, device, backup] = twoRows(
      "serviceHistory.servicePeriods",
      [],
      [{ entryDate: "2001-01-02", separationDate: "2005-01-01" }],
    );
    device.personal.fullName = "Pat Example";
    device.metadata.migratedOffSchema = true;
    device.metadata.migratedServicePeriodFieldNames = true;
    backup.metadata.migratedOffSchema = true;
    const { metadata } = replace(device, backup).base;
    expect(metadata.migratedOffSchema).toBe(true);
    expect(metadata.migratedServicePeriodFieldNames).toBeFalsy();
  });
});
