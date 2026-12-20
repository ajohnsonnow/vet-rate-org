/**
 * The December 31, 2026 cutoff and a 10 percent minimum for Gulf War illness
 * come from the printed text of 38 CFR 3.317(a)(1)(i). 38 U.S.C. 1117(a)(1),
 * as amended by Public Law 117-168 section 405(a), covers symptoms of any
 * degree at any time. The screens and data the app ships must not present
 * the older limits as conditions.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import cfr3 from "../../data/cfr3Regulations.json";

const read = (...parts) => readFileSync(join(process.cwd(), ...parts), "utf8");

const gulfEntry = JSON.parse(
  read("public", "data", "vet_rate_knowledge.json"),
).find((entry) => entry.id === "gulf_war_undiagnosed_illness");

const findSection = (node, section) => {
  if (!node || typeof node !== "object") return null;
  if (node.section === section) return node;
  for (const child of Object.values(node)) {
    const found = findSection(child, section);
    if (found) return found;
  }
  return null;
};

const gulfSection = JSON.stringify(findSection(cfr3, "\u00a73.317"));

describe("the shipped 38 CFR 3.317 summary", () => {
  it("is found", () => {
    expect(gulfSection).toContain("Gulf War Presumptives");
  });

  it("does not require 10 percent", () => {
    expect(gulfSection).not.toMatch(/10 ?%|10 percent/);
    expect(gulfSection).toMatch(/any degree at any time/);
  });
});

describe("the shipped Gulf War undiagnosed illness knowledge entry", () => {
  it("is found", () => {
    expect(gulfEntry.title).toMatch(/Undiagnosed Illness/);
  });

  it("does not put a December 31, 2026 limit on symptoms or in its metadata", () => {
    expect(gulfEntry.content).not.toMatch(/December 31, 2026|2026/);
    expect(gulfEntry.metadata.deadline).toBeUndefined();
    expect(gulfEntry.content).toMatch(/any degree at any time/);
  });
});
