// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

import { buildSectionMap } from "../../scripts/legal-ingestion/build-inverse-index.mjs";
import disabilityData from "../data/disabilityData.json";

// The weekly freshness job uses this map to say which codes a changed section
// of 38 CFR Part 4 affects. A section left out would report no codes.

const { sections } = JSON.parse(
  readFileSync("public/data/ecfr-dc-map.json", "utf8"),
);

describe("ecfr-dc-map.json", () => {
  it("matches disabilityData.json", () => {
    expect(sections).toEqual(buildSectionMap(disabilityData.disabilities));
  });

  it("maps § 4.115a to the codes rated by its formulas", () => {
    expect(sections["4.115a"]).toEqual([
      ...["7500", "7501", "7502", "7504", "7507", "7508", "7509", "7511"],
      ...["7512", "7515", "7516", "7517", "7518", "7519", "7525", "7527"],
      ...["7528", "7529", "7530", "7531", "7532", "7533", "7534", "7535"],
      ...["7536", "7537", "7538", "7539", "7540", "7541", "7542", "7544"],
      "7545",
    ]);
  });

  it("maps the other sections that hold rules for codes listed elsewhere", () => {
    expect(sections["4.96"]).toEqual(
      expect.arrayContaining(["6600", "6829", "6847"]),
    );
    expect(sections["4.88a"]).toEqual(["6354"]);
    expect(sections["4.56"]).toContain("5301");
    expect(sections["4.89"]).toContain("7505");
  });

  it("takes only sections of Part 4 from the criteria, not measurements", () => {
    const map = buildSectionMap([
      {
        diagnosticCode: "1",
        ratingSchedule: "38 CFR § 4.79",
        ratingCriteria: {
          type: "rated-as",
          ratedUnder: "Acuity 15/200 (4.5/60). See §§ 4.75-4.78 and § 3.350.",
        },
      },
    ]);
    expect(Object.keys(map)).toEqual(["4.75", "4.78", "4.79"]);
  });
});
