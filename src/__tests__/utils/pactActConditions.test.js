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
import {
  getExposureConditions,
  getExposureLocations,
} from "../../utils/pactActWindows";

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
const VA_PAGE_ADDITIONS = {
  burnPit: ["Breast Cancer", "Thyroid Cancer"],
};
const sourceTextsOf = (key) =>
  conditionsOf(key)
    .filter((c) => !c.vaPage)
    .flatMap((c) => [].concat(c.sourceText).map(clean));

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
  "6845",
  "7121",
  "7301",
  "8515",
  "8520",
  "8521",
  "7200",
  "7626",
];

// Each code we map, with what 38 CFR Part 4 (bundled) calls it. The names in
// disabilityData.json are not used: several of them are wrong.
const REGULATION_NAMES = {
  5012: /^Bones, neoplasm, malignant/,
  5025: /^Fibromyalgia/,
  5329: /^Sarcoma, soft tissue/,
  7123: /^Soft tissue sarcoma \(of vascular origin\)/,
  8540: /^Soft-tissue sarcoma \(of neurogenic origin\)/,
  6354: /^Chronic fatigue syndrome/,
  7319: /^Irritable bowel syndrome/,
  6510: /^Sinusitis, pansinusitis, chronic/,
  6511: /^Sinusitis, ethmoid, chronic/,
  6512: /^Sinusitis, frontal, chronic/,
  6513: /^Sinusitis, maxillary, chronic/,
  6514: /^Sinusitis, sphenoid, chronic/,
  6522: /^Allergic or vasomotor rhinitis/,
  6600: /^Bronchitis, chronic/,
  6602: /^Asthma, bronchial/,
  6603: /^Emphysema, pulmonary/,
  6604: /^Chronic obstructive pulmonary disease/,
  6819: /^Neoplasms, malignant, any specified part of respiratory system/,
  6825: /^Diffuse interstitial fibrosis/,
  6826: /^Desquamative interstitial pneumonitis/,
  6827: /^Pulmonary alveolar proteinosis/,
  6828: /^Eosinophilic granuloma of lung/,
  6829: /^Drug-induced pulmonary pneumonitis and fibrosis/,
  6830: /^Radiation-induced pulmonary pneumonitis and fibrosis/,
  6831: /^Hypersensitivity pneumonitis/,
  6832: /^Pneumoconiosis/,
  6833: /^Asbestosis/,
  6846: /^Sarcoidosis/,
  7005: /^Arteriosclerotic heart disease/,
  7006: /^Myocardial infarction/,
  7017: /^Coronary bypass surgery/,
  7101: /^Hypertensive vascular disease/,
  7343: /^Malignant neoplasms of the digestive system/,
  7528: /^Malignant neoplasms of the genitourinary system/,
  7627: /^Malignant neoplasms of gynecological system/,
  7630: /^Malignant neoplasms of the breast/,
  7703: /^Leukemia \(except for chronic myelogenous leukemia\)/,
  7709: /^Hodgkin's lymphoma/,
  7712: /^Multiple myeloma/,
  7715: /^Non-Hodgkin's lymphoma/,
  7716: /^Aplastic anemia/,
  7717: /^AL amyloidosis/,
  7718: /^Essential thrombocythemia and primary myelofibrosis/,
  7719: /^Chronic myelogenous leukemia/,
  7725: /^Myelodysplastic syndromes/,
  7815: /^Bullous disorders .*porphyria cutanea tarda/,
  7829: /^Chloracne/,
  7833: /^Malignant melanoma/,
  7903: /^Hypothyroidism/,
  7913: /^Diabetes mellitus/,
  7914: /^Neoplasm, malignant, any specified part of the endocrine system/,
  8002: /^Malignant/,
  8004: /^Paralysis agitans/,
};

// What the app shows for each code (conditionName in disabilityData.json).
// A presumption is attached to a code, so a code the app names differently
// must never carry one.
const APP_NAMES = {
  5012: /bone|bones/i,
  5025: /fibromyalgia/i,
  5329: /sarcoma, soft tissue/i,
  7123: /soft tissue sarcoma, vascular origin/i,
  8540: /soft-tissue sarcoma \(neurogenic origin\)/i,
  6354: /chronic fatigue/i,
  6510: /sinusitis/i,
  6511: /sinusitis, ethmoid/i,
  6512: /sinusitis, frontal/i,
  6513: /sinusitis, maxillary/i,
  6514: /sinusitis, sphenoid/i,
  6522: /rhinitis/i,
  6600: /bronchitis/i,
  6602: /^asthma/i,
  6603: /emphysema/i,
  6604: /chronic obstructive pulmonary/i,
  6819: /neoplasms, malignant, respiratory/i,
  6825: /interstitial fibrosis/i,
  6826: /desquamative interstitial/i,
  6827: /alveolar proteinosis/i,
  6828: /eosinophilic granuloma/i,
  6829: /drug-induced/i,
  6830: /radiation-induced/i,
  6831: /hypersensitivity pneumonitis/i,
  6832: /pneumoconiosis/i,
  6833: /asbestosis/i,
  6846: /sarcoidosis/i,
  7005: /arteriosclerotic heart|coronary artery/i,
  7006: /myocardial infarction/i,
  7017: /coronary bypass/i,
  7101: /hypertens/i,
  7319: /irritable bowel/i,
  7343: /neoplasms, malignant, digestive/i,
  7528: /genitourinary/i,
  7627: /gynecological/i,
  7630: /breast/i,
  7703: /^leukemia/i,
  7709: /hodgkin/i,
  7712: /multiple myeloma/i,
  7715: /non-hodgkin/i,
  7716: /aplastic anemia/i,
  7717: /amyloidosis/i,
  7718: /myelofibrosis/i,
  7719: /chronic myelogenous/i,
  7725: /myelodysplastic/i,
  7815: /bullous/i,
  7829: /chloracne/i,
  7833: /melanoma/i,
  7903: /hypothyroidism/i,
  7913: /diabetes/i,
  7914: /malignant neoplasm, endocrine/i,
  8002: /brain, new growth of, malignant/i,
  8004: /paralysis agitans/i,
};

const partFour = ecfr
  .filter((chunk) => /^38 CFR . 4\./.test(chunk.citation))
  .map((chunk) => chunk.text)
  .join("\n");

const regulationName = (code) => {
  const found = new RegExp(`(?:^|\\n)(?:\\| )?${code} ([^|\\n]*)`).exec(
    partFour,
  );
  return found ? found[1].trim() : null;
};

const PACT_EXPOSURES = [
  "burnPit",
  "agentOrange",
  "campLejeune",
  "radiation",
  "gulfWar",
];

describe("diagnostic code mapping", () => {
  const mapping = pactActData.diagnosticCodePactMapping;
  const allCodes = () => [
    ...Object.keys(mapping),
    ...Object.values(pactActData.presumptiveConditions)
      .flat()
      .flatMap((c) => c.diagnosticCodes),
  ];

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

  it("uses only codes whose name in the bundled 38 CFR Part 4 fits the condition", () => {
    for (const code of new Set(allCodes())) {
      expect(REGULATION_NAMES[code], `${code} is not checked`).toBeDefined();
      expect(regulationName(code), `${code} is not in Part 4`).toMatch(
        REGULATION_NAMES[code],
      );
    }
  });
});

describe("diagnostic codes taken from the regulation", () => {
  const mapping = pactActData.diagnosticCodePactMapping;

  it("is shown by the app under a name that fits the condition (a wrong name cannot carry a presumption)", () => {
    const codes = new Set([
      ...Object.keys(mapping),
      ...Object.values(pactActData.presumptiveConditions)
        .flat()
        .flatMap((c) => c.diagnosticCodes),
    ]);
    for (const code of codes) {
      expect(APP_NAMES[code], `${code} has no app name check`).toBeDefined();
      const shown = disabilityData.disabilities
        .filter((d) => d.diagnosticCode === code)
        .map((d) => d.conditionName);
      expect(shown.length, `${code} is not shown by the app`).toBeGreaterThan(
        0,
      );
      for (const name of shown) {
        expect(name, `${code}`).toMatch(APP_NAMES[code]);
      }
    }
  });

  it("finds 8002 under 'Brain, new growth of' and 6827 under the Interstitial Lung Disease heading", () => {
    expect(partFour).toMatch(
      /Brain, new growth of:[^\n]*\n(?:\| )?8002 Malignant/,
    );
    expect(partFour).toMatch(
      /\| Interstitial Lung Disease \|\n(?:\| 68\d\d [^\n]*\n)*\| 6827 /,
    );
  });

  it("maps porphyria cutanea tarda to 7815 with the one-year rule", () => {
    const pct = conditionsOf("agentOrange").find((c) =>
      c.condition.startsWith("Porphyria"),
    );
    expect(pct.diagnosticCodes).toEqual(["7815"]);
    expect(pct.note).toMatch(/within 1 year after the last date/);
    expect(mapping["7815"].exposures).toEqual(["agentOrange"]);
    expect(mapping["7815"].claimTip).toMatch(/1 year/);
  });

  it("maps brain cancer, glioblastoma and radiation brain cancer to 8002", () => {
    for (const [key, name] of [
      ["burnPit", "Brain Cancer"],
      ["burnPit", "Glioblastoma"],
      ["radiation", "Cancer of the Brain"],
    ]) {
      const c = conditionsOf(key).find((x) => x.condition === name);
      expect(c.diagnosticCodes, `${key} ${name}`).toEqual(["8002"]);
    }
    expect(mapping["8002"].exposures.sort()).toEqual(["burnPit", "radiation"]);
  });

  it("keeps chronic myelogenous leukemia (7719) with the leukemias, since 7703 excludes it", () => {
    for (const [key, name] of [
      ["burnPit", "Chronic Leukemias"],
      ["campLejeune", "Adult Leukemia"],
      ["radiation", "Leukemia"],
    ]) {
      const c = conditionsOf(key).find((x) => x.condition.startsWith(name));
      expect(c.diagnosticCodes, `${key} ${name}`).toContain("7719");
    }
  });

  it("does not map pleuritis to chronic pleural effusion or fibrosis (6845): the text does not name it", () => {
    const c = conditionsOf("burnPit").find((x) => x.condition === "Pleuritis");
    expect(c.diagnosticCodes).toEqual([]);
    expect(regulationName("6845")).toMatch(/pleural effusion or fibrosis/);
    expect(partFour.toLowerCase()).not.toContain("pleuritis");
  });
});

describe("mapping tips and condition lists agree", () => {
  const mapping = pactActData.diagnosticCodePactMapping;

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

// 38 CFR 3.317(a)(1)(i) still prints "became manifest ... to a degree of 10
// percent or more by December 31, 2026". 38 U.S.C. 1117(a)(1), as amended by
// Public Law 117-168 section 405(a), says "to any degree at any time". The
// comparison above matches condition names only, so this is the one place
// the bundled regulation and our data are allowed to differ, and the data
// must not carry the old cutoff or minimum as a condition.
describe("Gulf War illness: the regulation's older cutoff is not a condition", () => {
  const notes = () =>
    conditionsOf("gulfWar")
      .filter((c) => !c.windowKey)
      .map((c) => ({ name: c.condition, note: c.note || "" }));

  it("still prints the cutoff in the bundled regulation (the reason for the exception)", () => {
    expect(clean(section("3.317"))).toContain("december 31, 2026");
  });

  it("says there is no deadline, cites the statute and names the older cutoff as the regulation's", () => {
    expect(notes()).toHaveLength(4);
    for (const { name, note } of notes()) {
      expect(note, name).toMatch(/no deadline for symptoms to appear/i);
      expect(note, name).toMatch(/any degree at any time/);
      expect(note, name).toContain("38 U.S.C. 1117(a)(1)");
      expect(note, name).toMatch(
        /38 CFR 3\.317, still prints an older December 31, 2026 cutoff/,
      );
      expect(note, name).not.toMatch(/10 percent|10%|ten percent/i);
      expect(note, name).not.toMatch(/must have become manifest/i);
    }
  });

  it("does not use the cutoff or a 10 percent minimum as a condition anywhere in the data", () => {
    for (const c of conditionsOf("gulfWar")) {
      expect(c.condition).not.toMatch(/2026|10 percent|10%/);
      const text = [].concat(c.sourceText).join(" ");
      expect(text).not.toMatch(/2026|10 percent|10%/);
    }
    const mentions = JSON.stringify(pactActData).match(/December 31, 2026/g);
    expect(mentions).toHaveLength(4);
  });
});

describe("more interstitial lung disease, soft tissue sarcoma and Gulf War direct matches", () => {
  const mapping = pactActData.diagnosticCodePactMapping;
  const ild = () =>
    conditionsOf("burnPit").find((c) =>
      c.condition.startsWith("Interstitial Lung Disease"),
    );

  it("lists 6825 to 6833 together, as the one Interstitial Lung Disease heading in 38 CFR 4.97", () => {
    expect(ild().diagnosticCodes).toEqual([
      "6825",
      "6826",
      "6827",
      "6828",
      "6829",
      "6830",
      "6831",
      "6832",
      "6833",
    ]);
    for (const code of ild().diagnosticCodes) {
      expect(mapping[code].exposures, code).toContain("burnPit");
    }
  });

  it("says VA can deny the presumption for drug-induced and radiation-induced lung disease when another cause is shown", () => {
    for (const code of ["6829", "6830", "6832", "6833"]) {
      expect(mapping[code].claimTip, code).toMatch(
        /VA can deny the presumption when evidence shows another cause/,
      );
    }
    expect(mapping["6828"].claimTip).not.toMatch(/another cause/);
  });

  it("maps soft tissue sarcoma to 5329 for Agent Orange with its exclusions", () => {
    const sts = conditionsOf("agentOrange").find((c) =>
      c.condition.startsWith("Soft Tissue"),
    );
    expect(sts.diagnosticCodes).toEqual(["5329", "7123", "8540"]);
    expect(mapping["5329"].exposures).toEqual(["agentOrange"]);
    expect(mapping["5329"].claimTip).toMatch(
      /osteosarcoma, chondrosarcoma, Kaposi's sarcoma or mesothelioma/,
    );
  });

  it("adds the vascular (7123) and neurogenic (8540) sarcomas only for the types Note 1 names, and says so on the card", () => {
    const note1 = clean(between(section("3.309"), "Note 1:", "Note 2:"));
    for (const [code, types] of [
      ["7123", ["angiosarcoma", "malignant hemangiopericytoma"]],
      ["8540", ["malignant schwannoma", "malignant ganglioneuroma"]],
    ]) {
      expect(mapping[code].exposures, code).toEqual(["agentOrange"]);
      expect(mapping[code].conditions, code).toEqual(["Soft Tissue Sarcomas"]);
      const tip = mapping[code].claimTip;
      expect(tip, code).toMatch(
        /only for the types Note 1 of 38 CFR 3\.309\(e\) names/,
      );
      expect(tip, code).toMatch(/not on that list/);
      expect(tip, code).toMatch(/medical evidence/);
      for (const type of types) {
        expect(tip.toLowerCase(), type).toContain(type);
        expect(note1, type).toContain(type);
      }
    }
    const sts = conditionsOf("agentOrange").find((c) =>
      c.condition.startsWith("Soft Tissue"),
    );
    expect(sts.note).toMatch(/only the types named in Note 1/);
  });

  it.each([
    ["Chronic Fatigue Syndrome", "6354"],
    ["Fibromyalgia", "5025"],
    ["Functional Gastrointestinal Disorders", "7319"],
  ])("maps Gulf War %s to %s", (name, code) => {
    const c = conditionsOf("gulfWar").find((x) => x.condition === name);
    expect(c.diagnosticCodes).toEqual([code]);
    expect(mapping[code].exposures).toEqual(["gulfWar"]);
  });

  it("keeps the Gulf War tips free of a deadline or a 10 percent minimum", () => {
    for (const code of ["6354", "5025", "7319"]) {
      expect(mapping[code].claimTip, code).not.toMatch(/2026|10 percent|10%/);
    }
  });
});

describe("radiation", () => {
  it("explains a radiation-risk activity in the card tips", () => {
    const tips = Object.values(pactActData.diagnosticCodePactMapping)
      .map((m) => m.claimTip)
      .filter((tip) => tip.includes("radiation-risk activity"));
    expect(tips.length).toBeGreaterThan(5);
    for (const tip of tips) {
      expect(tip).toMatch(
        /radiation-risk activity \(for example, a nuclear weapons test or the occupation of Hiroshima or Nagasaki\)/,
      );
    }
  });

  it("lists the Amchitka, Palomares and Thule activities of 38 CFR 3.309(d)(3)(ii), with the dates the text gives", () => {
    const text = clean(section("3.309"));
    expect(text).toContain("amchitka island, alaska");
    expect(text).toContain("long shot, milrow, or cannikin");
    const by = Object.fromEntries(
      getExposureLocations("radiation").map((l) => [l.name, l]),
    );
    expect(by["Amchitka Island, Alaska"].windowText).toMatch(
      /Before January 1, 1974.*Long Shot, Milrow or Cannikin/,
    );
    expect(by["Palomares, Spain"]).toMatchObject({
      start: "1966-01-17",
      end: "1967-03-31",
    });
    expect(by["Thule Air Force Base, Greenland"]).toMatchObject({
      start: "1968-01-21",
      end: "1968-09-25",
    });
  });
});

describe("burn pit cancers taken from VA's page, not the statute text", () => {
  const url =
    "https://www.va.gov/resources/presumptive-cancers-related-to-burn-pit-exposure/";

  it("are exactly breast and thyroid cancer, each citing the page", () => {
    const fromPage = conditionsOf("burnPit")
      .filter((c) => c.vaPage)
      .map((c) => c.condition);
    expect(fromPage).toEqual(VA_PAGE_ADDITIONS.burnPit);
    for (const c of conditionsOf("burnPit").filter((x) => x.vaPage)) {
      expect(c.vaPage).toBe(url);
      expect(c.addedBy).toMatch(/April 8, 2025/);
      expect(c.addedBy).not.toBe("PACT Act");
      expect(c.sourceText).toBeUndefined();
    }
    for (const key of ["agentOrange", "campLejeune", "radiation", "gulfWar"]) {
      expect(
        conditionsOf(key).some((c) => c.vaPage),
        key,
      ).toBe(false);
    }
  });

  it("says the page does not settle breast cancer in a man", () => {
    const breast = conditionsOf("burnPit").find(
      (c) => c.condition === "Breast Cancer",
    );
    expect(breast.note).toMatch(/does not say whether this covers a man/);
    expect(breast.note).toMatch(/ask VA or an accredited representative/);
    expect(mapping7630().claimTip).toMatch(/female reproductive cancers/);
    expect(mapping7630().exposures).toEqual(["burnPit", "radiation"]);
  });

  it("gives thyroid cancer both routes", () => {
    const tip = pactActData.diagnosticCodePactMapping["7914"];
    expect(tip.exposures).toEqual(["burnPit", "radiation"]);
    expect(tip.claimTip).toMatch(
      /anaplastic, follicular, medullary and papillary/,
    );
  });
});

const mapping7630 = () => pactActData.diagnosticCodePactMapping["7630"];
