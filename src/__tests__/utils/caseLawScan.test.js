/**
 * The reader behind caseLawCitations.test.js, run on made-up names: it finds
 * "Name v. Name" in prose, reads the reporter citation after it and says what
 * is missing from a case list.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  findCaseMentions,
  listProblems,
  textProblems,
} from "../helpers/caseLawScan";

const list = JSON.parse(
  readFileSync(
    join(import.meta.dirname, "..", "fixtures", "courtRewrite", "cases.json"),
    "utf8",
  ),
);
const names = (text) => findCaseMentions(text).map((m) => m.text);

describe("findCaseMentions", () => {
  it("reads hyphenated, apostrophe and multi-word names, and 'of' inside a name", () => {
    expect(
      names(
        "Alpha v. Beta, Van Gamma v. Delta; Vaz-Epsilon v. Zeta and D'Eta v. Theta, then Iota v. Sec'y of Veterans Affairs.",
      ),
    ).toEqual([
      "Alpha v. Beta",
      "Van Gamma v. Delta",
      "Vaz-Epsilon v. Zeta",
      "D'Eta v. Theta",
      "Iota v. Sec'y of Veterans Affairs",
    ]);
  });

  it("keeps a sentence-opening word out of the name it can still be read without", () => {
    const [mention] = findCaseMentions("Under Alpha v. Beta, the examiner");
    expect(mention.candidates).toContain("alpha v. beta");
    expect(mention.candidates).toContain("under alpha v. beta");
  });

  it("reads a possessive as the name it belongs to", () => {
    expect(names("the court departed from Alpha v. Beta's wording")).toEqual([
      "Alpha v. Beta",
    ]);
    expect(names("departed from Alpha v. Beta’s wording")).toEqual([
      "Alpha v. Beta",
    ]);
  });

  it("splits a parenthesised pair and ignores prose that merely has 'v.' in it", () => {
    expect(names("(Alpha v. Beta, Gamma v. Delta)")).toEqual([
      "Alpha v. Beta",
      "Gamma v. Delta",
    ]);
    expect(names("the claim was filed v. nothing")).toEqual([]);
  });

  it.each([
    ["Alpha v. Beta, 6 Vet. App. 465 (1994)", "6vetapp465"],
    ["Alpha v. Beta, 6 Vet.App. 465", "6vetapp465"],
    ["Alpha v. Beta, 381 F.3d 1163 (Fed. Cir. 2004)", "381f3d1163"],
    ["Alpha v. Beta, 100 F.2d 5", "100f2d5"],
    ["Alpha v. Beta, 3 F.4th 100", "3f4th100"],
    ["Alpha v. Beta, 562 U.S. 428 (2011)", "562us428"],
    ["Alpha v. Beta (1994)", null],
    ["Alpha v. Beta, the court held", null],
  ])("reads the reporter citation in %s", (text, citation) => {
    expect(findCaseMentions(text)[0].citation).toBe(citation);
  });
});

describe("textProblems", () => {
  it("passes a listed case with a matching citation, with or without a lead-in word", () => {
    expect(
      textProblems(
        "x",
        "See Fixture v. Example, 1 Vet. App. 100 (1990). Under Other v. Sample, 2 F.3d 200 (Fed. Cir. 1995), and Third v. Party.",
        list,
      ),
    ).toEqual([]);
  });

  it("flags a made-up name and names where it was found", () => {
    expect(textProblems("file.js", "cite Made Up v. Case", list)).toEqual([
      'file.js: "Made Up v. Case" is not in the case list',
    ]);
  });

  it("flags a listed name cited with another reporter citation", () => {
    const problems = textProblems(
      "file.js",
      "Fixture v. Example, 9 Vet. App. 9 (1990)",
      list,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(
      "is cited as 9vetapp9, the list has 1 Vet. App. 100",
    );
  });

  it("accepts either decision when two share a name", () => {
    const twins = {
      cases: [
        { ...list.cases[0], citation: "1 Vet. App. 100" },
        { ...list.cases[0], citation: "5 Vet. App. 50" },
      ],
    };
    expect(
      textProblems(
        "x",
        "Fixture v. Example, 5 Vet. App. 50 and Fixture v. Example, 1 Vet. App. 100",
        twins,
      ),
    ).toEqual([]);
    expect(
      textProblems("x", "Fixture v. Example, 7 Vet. App. 70", twins),
    ).toHaveLength(1);
  });
});

describe("listProblems", () => {
  it("passes the fixture and names each fault", () => {
    expect(listProblems(list)).toEqual([]);
    const [c] = list.cases;
    expect(
      listProblems({
        cases: [
          { ...c, holding: "" },
          { ...c, court: "Court of Appeals" },
          { ...c, source_url: "http://example.test/" },
        ],
      }),
    ).toEqual([
      "Fixture v. Example (1 Vet. App. 100): no holding",
      'Fixture v. Example (1 Vet. App. 100): court "Court of Appeals"',
      "Fixture v. Example (1 Vet. App. 100): source_url is not https",
    ]);
  });
});
