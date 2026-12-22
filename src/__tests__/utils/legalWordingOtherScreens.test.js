/**
 * The wording the S3-3 source check settled, on the screens other than the
 * three tools: the user manual glossary, the VA glossary, and the two
 * regulation summaries. Higher-Level Review (38 CFR 3.2601), rating
 * protection (38 CFR 3.344(a),(c), 3.951(b)) and the CAVC deadline
 * (38 U.S.C. 7266(a)).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { walkSourceFiles } from "../helpers/walkSourceFiles.js";
import VA_GLOSSARY from "../../utils/vaGlossary.js";
import cfr3 from "../../data/cfr3Regulations.json";
import title38 from "../../data/title38Regulations.json";

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), "utf-8");

const texts = {
  "UserManual.jsx": read("src/components/UserManual.jsx"),
  "cfr3Regulations.json": read("src/data/cfr3Regulations.json"),
  "title38Regulations.json": read("src/data/title38Regulations.json"),
  "vaGlossary.js": read("src/utils/vaGlossary.js"),
};

const FORM_20_0996 =
  "Used to ask for a Higher-Level Review: a fresh look at your claim by an experienced reviewer who didn't take part in the earlier decision";

describe("legal wording on the manual, glossary and regulation summaries", () => {
  it.each([
    [/senior reviewer/i],
    [/essentially permanent/i],
    [/almost no exceptions/i],
    [/CAVC appeals is ABSOLUTE/],
  ])("no file says %s", (banned) => {
    for (const [file, text] of Object.entries(texts)) {
      expect(text, file).not.toMatch(banned);
    }
  });

  it("describes Form 20-0996 as a request for a fresh look by an experienced reviewer, in the manual and the glossary", () => {
    expect(texts["UserManual.jsx"]).toContain(
      `- **VA Form 20-0996** - Decision Review Request: Higher-Level Review - ${FORM_20_0996}`,
    );
    expect(VA_GLOSSARY["VA Form 20-0996"]).toBe(
      `Decision Review Request: Higher-Level Review - ${FORM_20_0996}`,
    );
  });

  it("states rating protection as the source check settled it in the manual", () => {
    const manual = texts["UserManual.jsx"];
    expect(manual).toContain(
      "- **Rating Stabilization** - Protection against reduction: a rating held at or above a level for 20 years or more can't be lowered below that level except for fraud (38 CFR 3.951(b)); for a rating held 5+ years, VA must have evidence that clearly shows sustained improvement before lowering it (38 CFR 3.344(a),(c)), which doesn't cover conditions still expected to improve",
    );
    expect(manual).toContain(
      "- **Sustained Improvement** - Improvement that is maintained in ordinary conditions of life - VA must have evidence that clearly shows it before lowering a rating held 5+ years (38 CFR 3.344(a),(c)); this doesn't cover conditions still expected to improve",
    );
  });

  const findings = (data, key) => {
    const hits = [];
    const walk = (node) => {
      if (Array.isArray(node)) node.forEach(walk);
      else if (node && typeof node === "object") {
        if (typeof node[key] === "string") hits.push(node);
        Object.values(node).forEach(walk);
      }
    };
    walk(data);
    return hits;
  };

  it("summarises the Higher-Level Review regulation without 'senior reviewer' or 'error only'", () => {
    const hlr = findings(cfr3, "summary").find((n) => n.section === "§3.2601");
    expect(hlr.summary).toBe(
      "A fresh (de novo) review by an experienced reviewer who didn't take part in the earlier decision. It can change the decision for an error or a difference of opinion. No new evidence is considered.",
    );
  });

  it("gives the 20-year rating tip without 'essentially permanent'", () => {
    const tips = findings(cfr3, "veteranTip").map((n) => n.veteranTip);
    expect(tips).toContain(
      "If a rating has been at or above a level for 20 years, VA can't lower it below that level except for fraud.",
    );
  });

  it("gives the CAVC tip as 120 days after the decision notice is issued, without 'absolute'", () => {
    const tips = findings(title38, "veteranTip").map((n) => n.veteranTip);
    expect(tips).toContain(
      "Your notice of appeal is due within 120 days after the Board's decision notice is issued. Don't count on the court accepting a late appeal; if you're considering the Court of Appeals for Veterans Claims, talk to an accredited attorney or agent early.",
    );
  });
});

describe("the rejected legal wording appears nowhere in src", () => {
  const BANNED = [
    /senior reviewer/i,
    /senior adjudicator/i,
    /senior VA employee/i,
    /essentially permanent/i,
    /almost no exceptions/i,
    /is ABSOLUTE/,
    /kicked out/i,
    /senior rater/i,
    /=\s*permanent/i,
    /1 year to choose/i,
    /not a denial/i,
    /often lead to grants/i,
    /longest wait/i,
    /fastest[^.\n]{0,30}(docket|lane|path|appeal|review)/i,
    /(docket|lane|path|appeal|review)[^.\n]{0,30}fastest/i,
    /typically\s+(under\s+)?\d+(-\d+)?\+?\s+(day|week|month|year)/i,
    /(docket|appeal|review|remand|board|HLR)[^.\n]{0,60}(wait|takes?)[^.\n]{0,40}\d\+?\s+(day|week|month|year)/i,
  ];
  const FIVE_YEARS = /5\+ years|5 years or more|5-year/i;

  const lines = walkSourceFiles(path.join(process.cwd(), "src")).flatMap(
    ({ file, text }) =>
      text.split("\n").map((line, i) => ({ where: `${file}:${i + 1}`, line })),
  );

  it("reads the source tree", () => {
    expect(lines.length).toBeGreaterThan(10000);
  });

  it.each(BANNED.map((b) => [String(b), b]))(
    "no user-facing text says %s",
    (_label, banned) => {
      expect(
        lines.filter(({ line }) => banned.test(line)).map((l) => l.where),
      ).toEqual([]);
    },
  );

  it("no line offers '5+ years' rating protection without saying the evidence must clearly show improvement", () => {
    expect(
      lines
        .filter(
          ({ line }) =>
            FIVE_YEARS.test(line) &&
            /protect/i.test(line) &&
            !/clearly/i.test(line),
        )
        .map((l) => l.where),
    ).toEqual([]);
  });
});
