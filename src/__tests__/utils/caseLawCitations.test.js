/**
 * The app and its AI knowledge file must not name a court decision that is not
 * in src/data/verifiedCaseLaw.json, the list of decisions that were checked
 * against a public copy. Where a reporter citation follows a name, it must be
 * one the list gives for that name.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import caseList from "../../data/verifiedCaseLaw.json";
import {
  appSourceFiles,
  findCaseMentions,
  listProblems,
  readAppSource,
  textProblems,
} from "../helpers/caseLawScan";

describe("src/data/verifiedCaseLaw.json", () => {
  it("says what it is and lists cases", () => {
    expect(caseList._about).toMatch(/not reviewed by a lawyer/i);
    expect(caseList.cases.length).toBeGreaterThan(0);
  });

  it("gives every case a holding, one of the three courts and an https source", () => {
    expect(listProblems(caseList)).toEqual([]);
  });

  it("lists no decision twice", () => {
    const keys = caseList.cases.map((c) => `${c.name}|${c.citation}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("the app's own text", () => {
  const files = appSourceFiles();

  it("reads the files appCitations.test.js reads and finds the cases they name", () => {
    expect(files.length).toBeGreaterThan(100);
    const mentions = files.flatMap((file) =>
      findCaseMentions(readAppSource(file)),
    );
    expect(mentions.length).toBeGreaterThan(5);
  });

  it("names only listed cases, and cites them as listed", () => {
    const problems = files.flatMap((file) =>
      textProblems(file.path, readAppSource(file), caseList),
    );
    expect(problems).toEqual([]);
  });
});

describe("public/data/diamond_knowledge.json", () => {
  const { entries } = JSON.parse(
    readFileSync(
      join(process.cwd(), "public", "data", "diamond_knowledge.json"),
      "utf8",
    ),
  );

  it("names only listed cases, and cites them as listed", () => {
    expect(entries.length).toBeGreaterThan(1000);
    const problems = entries.flatMap((entry) =>
      textProblems(entry.id, `${entry.instruction}\n${entry.output}`, caseList),
    );
    expect([...new Set(problems)]).toEqual([]);
  });
});

describe("the Southall-Norman entry", () => {
  it("states no more than the opinion's own words", () => {
    const entry = caseList.cases.find(
      (c) => c.name === "Southall-Norman v. McDonald",
    );
    expect(entry.holding).toBe(
      "The painful-motion regulation, 38 C.F.R. 4.59, is applicable to the evaluation of musculoskeletal disabilities, whether or not the diagnostic code is based on range-of-motion measurements.",
    );
    expect(entry.holding).not.toMatch(/must consider/);
  });
});
