/**
 * 38 CFR Part 4 has no code named "lung cancer" or "colon cancer". It rates a
 * cancer under the malignant neoplasm code of the body system the organ
 * belongs to, so the search has to know which code that is.
 */
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import disabilityData from "../../data/disabilityData.json";
import {
  getSearchSuggestions,
  searchDisabilityData,
} from "../../utils/searchUtils";

const part4 = readFileSync("public/pubs/va/38_CFR_Part4.xml", "utf8");

const CANCER_CODES = {
  6819: "Neoplasms, malignant, any specified part of respiratory system exclusive of skin growths",
  7343: "Malignant neoplasms of the digestive system, exclusive of skin growths",
  5012: "Bones, neoplasm, malignant, primary or secondary",
  7818: "Malignant skin neoplasms (other than malignant melanoma):",
  7914: "Neoplasm, malignant, any specified part of the endocrine system",
  9918: "Neoplasm, hard and soft tissue, malignant",
};

const SITES = [
  ["6819", ["lung cancer", "laryngeal cancer", "throat cancer"]],
  [
    "7343",
    [
      "colon cancer",
      "liver cancer",
      "hepatocellular carcinoma",
      "pancreatic cancer",
      "esophageal cancer",
      "stomach cancer",
      "gastric cancer",
      "bile duct cancer",
      "gallbladder cancer",
      "small intestine cancer",
      "salivary gland cancer",
    ],
  ],
  ["5012", ["bone cancer"]],
  ["7818", ["skin cancer"]],
  ["7914", ["pituitary cancer"]],
];

describe("the codes used for cancer searches exist in 38 CFR Part 4", () => {
  it.each(Object.entries(CANCER_CODES))("code %s reads '%s'", (code, title) => {
    const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    expect(part4).toMatch(new RegExp(`>${code} ${escaped}`));
    const entry = disabilityData.disabilities.find(
      (d) => d.diagnosticCode === code,
    );
    expect(entry).toBeDefined();
  });
});

describe("searching for cancer of a body site", () => {
  describe.each(SITES)("code %s", (code, terms) => {
    it.each(terms)(`finds it first for "%s"`, (term) => {
      const found = searchDisabilityData(term, disabilityData);
      expect(found[0]?.diagnosticCode).toBe(code);
    });
  });

  it("still lists the oral tumor code after the digestive code for salivary gland cancer", () => {
    const found = searchDisabilityData("salivary gland cancer", disabilityData);
    expect(found.map((d) => d.diagnosticCode).slice(0, 2)).toEqual([
      "7343",
      "9918",
    ]);
  });

  it("does not list the oral tumor code for the bare word gland", () => {
    const found = searchDisabilityData("gland", disabilityData);
    expect(found.slice(0, 3).map((d) => d.diagnosticCode)).not.toContain(
      "9918",
    );
  });

  it.each([["intestine cancer"], ["intestinal cancer"]])(
    "finds code 7343 first for %s",
    (term) => {
      const found = searchDisabilityData(term, disabilityData);
      expect(found[0]?.diagnosticCode).toBe("7343");
    },
  );

  it.each([["bladder cancer"], ["duct cancer"], ["bladder"], ["colon"]])(
    "does not list the digestive cancer code for %s",
    (term) => {
      const found = searchDisabilityData(term, disabilityData);
      expect(found.map((d) => d.diagnosticCode)).not.toContain("7343");
    },
  );

  it("still lists bone cancer for the bare word bone", () => {
    const found = searchDisabilityData("bone", disabilityData);
    expect(found.map((d) => d.diagnosticCode)).toContain("5012");
  });

  it("lists the pituitary dysfunction code, then the endocrine neoplasm codes, for pituitary", () => {
    const codes = searchDisabilityData("pituitary", disabilityData).map(
      (d) => d.diagnosticCode,
    );
    expect(codes.slice(0, 3)).toEqual(["7916", "7914", "7915"]);
  });

  it("finds nothing for the bare word throat, as before", () => {
    expect(searchDisabilityData("throat", disabilityData)).toEqual([]);
  });

  it("suggests the cancer phrase while typing the organ", () => {
    const suggestions = getSearchSuggestions("colon c", disabilityData);
    expect(suggestions).toContain("colon cancer");
  });

  it("still lists melanoma for skin cancer", () => {
    const found = searchDisabilityData("skin cancer", disabilityData);
    expect(found.map((d) => d.diagnosticCode)).toContain("7833");
  });
});

describe("terms that already worked keep their first hit", () => {
  it.each([
    ["melanoma", "7833"],
    ["malignant melanoma", "7833"],
    ["peptic ulcer", "7304"],
    ["stomach ulcer", "7304"],
    ["laryngectomy", "6518"],
    ["hyperpituitarism", "7916"],
    ["thyroid cancer", "7914"],
    ["hypothyroidism", "7903"],
    ["colon", "7319"],
    ["skin", "7806"],
    ["pancreatic", "7347"],
    ["bone", "5001"],
    ["bon", "5001"],
    ["one", "5001"],
    ["neoplasm", "7914"],
    ["bladder cancer", "7528"],
    ["pituitary", "7916"],
    ["salivary", "7724"],
  ])("%s -> %s", (term, code) => {
    const found = searchDisabilityData(term, disabilityData);
    expect(found[0]?.diagnosticCode).toBe(code);
  });
});
