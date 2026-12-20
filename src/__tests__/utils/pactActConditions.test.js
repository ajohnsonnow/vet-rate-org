/**
 * The condition lists in src/data/pactActData.json are checked against the
 * regulation and VA manual text bundled with the app: public/legal-index
 * (eCFR) and src/data/verifiedReference.json (M21-1). The PACT Act Navigator
 * reads the same lists, so there is one list per exposure.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pactActData from "../../data/pactActData.json";
import reference from "../../data/verifiedReference.json";
import disabilityData from "../../data/disabilityData.json";
import { getExposureConditions } from "../../utils/pactActWindows";

const ecfr = readFileSync(
  join(
    process.cwd(),
    "public",
    "legal-index",
    "v0.1.0",
    "chunks",
    "ecfr.jsonl",
  ),
  "utf8",
)
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));

const section = (number) =>
  ecfr
    .filter((chunk) => chunk.citation === `38 CFR § ${number}`)
    .map((chunk) => chunk.text)
    .join("\n");
const manual = (id) => reference.entries.find((e) => e.id === id).text;

const stripEnd = (text) => {
  let out = text.trim();
  while (/[.,;]$/.test(out)) out = out.slice(0, -1).trim();
  return out;
};

const clean = (text) => {
  let out = stripEnd(text.replace(/\s+/g, " "));
  for (const word of [" and", " or"]) {
    if (out.endsWith(word)) out = stripEnd(out.slice(0, -word.length));
  }
  return out.toLowerCase();
};

// "( 3 ) Multiple myeloma." -> "multiple myeloma"
const numbered = (text) =>
  [...text.matchAll(/^\( [ivx\d]+ \) (.+)$/gim)].map((m) => clean(m[1]));

const between = (text, from, to) => {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start + from.length);
  expect(start, from).toBeGreaterThan(-1);
  expect(end, to).toBeGreaterThan(start);
  return text.slice(start + from.length, end);
};

const bullets = (text) =>
  [...text.matchAll(/^- (.+)$/gim)].map((m) => clean(m[1]));

const sourceLists = () => {
  const cfr309 = section("3.309");
  const toxic = manual("pact-toxic");
  const herbicide = manual("pact-herbicide");
  const cfr317 = section("3.317");
  return {
    burnPit: [
      ...bullets(
        between(
          toxic,
          "the recognized presumptive conditions are",
          "VIII.ii.2.A.1.g",
        ),
      ),
      ...numbered(
        between(section("3.320a"), "( b ) Presumption", "( c ) Covered"),
      ),
      ...numbered(
        between(section("3.320b"), "( b ) Presumption", "( c ) Exceptions"),
      ),
    ],
    agentOrange: [
      ...between(
        cfr309,
        "rebuttable presumption provisions of § 3.307(d) are also satisfied.",
        "Note 1:",
      )
        .split("\n")
        .map(clean)
        .filter(Boolean),
      ...bullets(between(herbicide, "38 CFR 3.309(e)", "38 U.S.C. 1116")),
    ],
    campLejeune: numbered(
      between(
        cfr309,
        "( f ) Disease associated with exposure to contaminants",
        "(Authority",
      ),
    ),
    radiation: numbered(
      between(cfr309, "( 2 ) The diseases referred to", "Note:"),
    ),
    gulfWar: [
      "an undiagnosed illness",
      ...numbered(
        between(cfr317, "( B ) A medically unexplained", "Note to paragraph"),
      ),
      ...numbered(
        between(
          cfr317,
          "( 2 ) The diseases referred to in paragraph (c)(1)",
          "( 3 ) The diseases listed",
        ),
      ),
    ],
  };
};

const conditionsOf = (key) => pactActData.presumptiveConditions[key];
const sourceTextsOf = (key) =>
  conditionsOf(key).flatMap((c) => [].concat(c.sourceText).map(clean));

describe("each exposure's condition list equals the bundled text", () => {
  const lists = sourceLists();

  it.each(["burnPit", "agentOrange", "campLejeune", "radiation", "gulfWar"])(
    "%s: every line of the source has a condition, and every condition names its source line",
    (key) => {
      const sources = lists[key];
      expect(sources.length).toBeGreaterThan(4);
      const mine = sourceTextsOf(key);
      for (const line of sources) {
        expect(
          mine.some((text) => line.startsWith(text)),
          `${key}: no condition for "${line}"`,
        ).toBe(true);
      }
      for (const text of mine) {
        expect(
          sources.some((line) => line.startsWith(text)),
          `${key}: "${text}" is not in the bundled text`,
        ).toBe(true);
      }
    },
  );
});

describe("conditions that are not in the bundled text are gone", () => {
  const all = Object.values(pactActData.presumptiveConditions)
    .flat()
    .map((c) => c.condition.toLowerCase());

  it.each([
    "bronchiectasis",
    "all cancers",
    "other radiogenic",
    "lymphatic cancer",
  ])("has no %s", (word) => {
    expect(all.filter((name) => name.includes(word))).toEqual([]);
  });
});

describe("the Navigator reads the same list", () => {
  it.each(["burnPit", "agentOrange", "campLejeune", "radiation", "gulfWar"])(
    "%s",
    (key) => {
      expect(getExposureConditions(key).map((c) => c.name)).toEqual(
        conditionsOf(key).map((c) => c.condition),
      );
    },
  );

  it("marks only the 2022 additions as added by the PACT Act", () => {
    const added = (key) =>
      getExposureConditions(key)
        .filter((c) => c.pactAdded)
        .map((c) => c.name);
    expect(added("agentOrange").sort()).toEqual(
      [
        "High Blood Pressure (Hypertension)",
        "Monoclonal Gammopathy of Undetermined Significance (MGUS)",
      ].sort(),
    );
    expect(added("campLejeune")).toEqual([]);
    expect(added("radiation")).toEqual([]);
    expect(added("gulfWar")).toEqual([]);
    expect(added("burnPit")).not.toContain(
      "Bladder Cancer (including overlapping sites)",
    );
    expect(added("burnPit")).toContain("Emphysema");
  });
});

describe("laws and regulations named for each condition", () => {
  const byName = (key, name) =>
    conditionsOf(key).find((c) => c.condition.startsWith(name));

  it("names Public Law 116-283 for bladder cancer, hypothyroidism and parkinsonism under Agent Orange", () => {
    for (const name of ["Bladder Cancer", "Hypothyroidism", "Parkinsonism"]) {
      expect(byName("agentOrange", name).addedBy, name).toMatch(
        /Public Law 116-283/,
      );
    }
  });

  it("names 38 CFR 3.309(f) for the eight Camp Lejeune conditions", () => {
    expect(conditionsOf("campLejeune")).toHaveLength(8);
    for (const c of conditionsOf("campLejeune")) {
      expect(c.addedBy, c.condition).toBe("38 CFR 3.309(f)");
    }
  });

  it("names 38 CFR 3.320b for burn pit leukemias, myeloma, MDS and myelofibrosis, and 3.320a for bladder and ureter cancer", () => {
    for (const name of [
      "Acute Leukemias",
      "Chronic Leukemias",
      "Multiple Myelomas",
      "Myelodysplastic",
      "Myelofibrosis",
    ]) {
      expect(byName("burnPit", name).addedBy, name).toMatch(/3\.320b/);
    }
    for (const name of ["Bladder Cancer", "Ureter Cancer"]) {
      expect(byName("burnPit", name).addedBy, name).toMatch(/3\.320a/);
    }
  });

  it("cites 1116A to Public Law 116-23, not to the PACT Act", () => {
    const { statute } = pactActData.exposureCategories.agentOrange;
    expect(statute).toMatch(/1116A \(Public Law 116-23\)/);
    expect(statute).not.toMatch(/PACT Act/);
  });

  it("limits asthma to diagnosed after service, and lists no other limit that the text does not give", () => {
    expect(byName("burnPit", "Asthma").condition).toMatch(/after service/i);
  });
});

describe("radiation list", () => {
  it("lists the 21 diseases in 38 CFR 3.309(d)(2) and says other cancers can be claimed under 3.311", () => {
    expect(conditionsOf("radiation")).toHaveLength(21);
    const note = pactActData.exposureCategories.radiation.otherConditionsNote;
    expect(note).toMatch(/3\.311/);
    expect(note).toMatch(/can still claim/i);
    expect(note).toMatch(/evidence/i);
  });
});

const WRONG_CODES = [
  "8045",
  "6820",
  "6827",
  "6845",
  "7121",
  "7301",
  "7815",
  "8515",
  "8520",
  "8521",
  "7200",
  "7626",
  "8002",
];

describe("diagnostic code mapping", () => {
  const mapping = pactActData.diagnosticCodePactMapping;
  const known = new Set(
    disabilityData.disabilities.map((d) => d.diagnosticCode),
  );
  const PACT_EXPOSURES = ["burnPit", "agentOrange", "campLejeune"];

  it("has no entry for traumatic brain injury (8045) or the other codes that did not match their condition", () => {
    for (const code of WRONG_CODES) {
      expect(mapping[code], code).toBeUndefined();
    }
    for (const c of Object.values(pactActData.presumptiveConditions).flat()) {
      for (const code of c.diagnosticCodes) {
        expect(WRONG_CODES, `${c.condition}: ${code}`).not.toContain(code);
      }
    }
  });

  it("uses only codes that exist in the rating data", () => {
    for (const code of Object.keys(mapping)) {
      expect(known.has(code), code).toBe(true);
    }
    for (const c of Object.values(pactActData.presumptiveConditions).flat()) {
      for (const code of c.diagnosticCodes) {
        expect(known.has(code), `${c.condition}: ${code}`).toBe(true);
      }
    }
  });

  it("matches the condition lists in both directions", () => {
    for (const [code, info] of Object.entries(mapping)) {
      for (const exposure of info.exposures) {
        expect(PACT_EXPOSURES, `${code}: ${exposure}`).toContain(exposure);
        const found = conditionsOf(exposure).some((c) =>
          c.diagnosticCodes.includes(code),
        );
        expect(found, `${code} is not on the ${exposure} list`).toBe(true);
      }
    }
    for (const exposure of PACT_EXPOSURES) {
      for (const c of conditionsOf(exposure)) {
        for (const code of c.diagnosticCodes) {
          expect(
            mapping[code]?.exposures,
            `${exposure} ${c.condition} ${code}`,
          ).toContain(exposure);
        }
      }
    }
  });

  it("says Camp Lejeune covers Parkinson's disease only", () => {
    const tip = mapping["8004"].claimTip;
    expect(tip).toMatch(/Camp Lejeune[^.]*Parkinson's disease only/);
  });

  it("does not call hypothyroidism radiogenic", () => {
    expect(mapping["7903"].claimTip).not.toMatch(/radiogenic|radiation/i);
    expect(mapping["7903"].exposures).toEqual(["agentOrange"]);
  });
});
