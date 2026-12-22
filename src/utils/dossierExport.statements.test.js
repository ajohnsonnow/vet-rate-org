/**
 * The dossier read vet_rate_statements as an array and claims by fields
 * nothing writes (name, condition), so a veteran with saved statements got
 * "No personal statements saved" and claim cards titled "Claim 1".
 * claimsStorage writes statements as an object keyed by claim id and claims
 * with conditionName/parentCondition; these tests save through those writers.
 * All names and text are made up.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  saveClaim,
  saveStatement,
  saveStatementForCondition,
} from "./claimsStorage";
import { buildDossierHTML, generateDossierHTML } from "./dossierExport";
import { loadVKB } from "./veteranKnowledgeBase";

vi.mock("./veteranKnowledgeBase", async (importOriginal) => ({
  ...(await importOriginal()),
  loadVKB: vi.fn(async () => null),
}));

const pageOf = () =>
  new DOMParser().parseFromString(generateDossierHTML(), "text/html");

const builtPageOf = async () =>
  new DOMParser().parseFromString(await buildDossierHTML(), "text/html");

const sectionFor = (page, heading) =>
  Array.from(page.querySelectorAll("section.section")).find((s) =>
    s.querySelector("h2")?.textContent.includes(heading),
  );

describe("dossier shows what the statement tools saved", () => {
  beforeEach(() => localStorage.clear());

  it("shows each saved claim by its condition name", () => {
    saveClaim({
      conditionName: "Tinnitus",
      diagnosticCode: "6260",
      status: "Drafting",
    });
    saveClaim({ conditionName: "Migraines", parentCondition: "Tinnitus" });

    const section = sectionFor(pageOf(), "Saved Claims");
    const titles = Array.from(section.querySelectorAll(".claim-card h3"), (h) =>
      h.textContent.trim(),
    );
    expect(titles).toEqual(["Tinnitus", "Migraines"]);
    expect(section.textContent).toContain("6260");
    expect(section.textContent).toContain("Secondary to: Tinnitus");
    expect(section.textContent).not.toContain("Claim 1");
  });

  it("prints a claim's notes, escaped", () => {
    saveClaim({
      conditionName: "Back",
      notes: "Gap Analysis: 60% <b>complete</b>",
    });
    saveClaim({ conditionName: "Knee" });

    const cards = sectionFor(pageOf(), "Saved Claims").querySelectorAll(
      ".claim-card",
    );
    expect(cards[0].querySelector(".notes").textContent).toContain(
      "Gap Analysis: 60% <b>complete</b>",
    );
    expect(cards[0].querySelector(".notes b")).toBeNull();
    expect(cards[1].querySelector(".notes")).toBeNull();
  });
});

describe("dossier shows saved statements", () => {
  beforeEach(() => localStorage.clear());

  it("shows a statement saved from the Nexus Builder under its condition", () => {
    expect(
      saveStatementForCondition({
        condition: "Migraines",
        primaryCondition: "Tinnitus",
        answers: { onsetDate: "2019" },
        statement: "My headaches began after the ringing started.",
        doctorNote: "unused",
        generatedDate: "2026-11-02T10:00:00.000Z",
      }),
    ).toBe(true);

    const section = sectionFor(pageOf(), "Personal Statements");
    expect(section.querySelector("h2").textContent).toContain("(1)");
    expect(section.querySelector(".statement-card h3").textContent).toBe(
      "Migraines",
    );
    expect(section.textContent).toContain("Secondary to: Tinnitus");
    expect(section.textContent).toContain(
      "My headaches began after the ringing started.",
    );
    expect(section.textContent).toContain("onset Date");
    expect(section.textContent).not.toContain("No personal statements saved");
  });

  it("names a statement saved without a condition after its claim", () => {
    saveClaim({ conditionName: "Sleep Apnea" });
    const id = JSON.parse(localStorage.getItem("vet_rate_saved_claims"))[0].id;
    saveStatement(id, { statement: "I snore and stop breathing." });

    const section = sectionFor(pageOf(), "Personal Statements");
    expect(section.querySelector(".statement-card h3").textContent).toBe(
      "Sleep Apnea",
    );
  });

  it("still says none are saved when there are none", () => {
    expect(sectionFor(pageOf(), "Personal Statements").textContent).toContain(
      "No personal statements saved",
    );
  });

  it("does not fail when the stored statements or claims are the wrong type", () => {
    localStorage.setItem("vet_rate_statements", JSON.stringify(["x", null, 4]));
    localStorage.setItem("vet_rate_saved_claims", JSON.stringify("nope"));
    expect(() => generateDossierHTML()).not.toThrow();
    localStorage.setItem(
      "vet_rate_statements",
      JSON.stringify({ a: null, b: "text", c: { statement: 5, answers: "x" } }),
    );
    localStorage.setItem(
      "vet_rate_saved_claims",
      JSON.stringify([null, 3, { conditionName: { a: 1 } }]),
    );
    expect(() => generateDossierHTML()).not.toThrow();
  });
});

describe("dossier warns about statements that still have blanks", () => {
  beforeEach(() => localStorage.clear());

  it("lists each statement with a blank, and only those", () => {
    saveStatementForCondition({
      condition: "Tinnitus",
      statement: "It began on [date the ringing began] and never stopped.",
    });
    saveStatementForCondition({
      condition: "Knee",
      statement: "My knee swells after every long walk.",
    });
    saveStatementForCondition({
      condition: "Back",
      statement: "Pain began [month] and [year] after the fall.",
    });

    const section = sectionFor(pageOf(), "Personal Statements");
    const warning = section.querySelector(".blanks-warning");
    expect(warning).not.toBeNull();
    const items = Array.from(warning.querySelectorAll("li"), (li) =>
      li.textContent.replaceAll(/\s+/g, " ").trim(),
    );
    expect(items).toEqual([
      "Tinnitus: [date the ringing began]",
      "Back: [month], [year]",
    ]);
    expect(warning.textContent).toContain("statement tool");
    expect(section.querySelectorAll(".badge.blanks")).toHaveLength(2);
    expect(section.querySelectorAll(".statement-card")).toHaveLength(3);
  });

  it("shows no warning when every blank is filled in", () => {
    saveStatementForCondition({
      condition: "Tinnitus",
      statement: "It began in 2019 and per study [1] never stopped.",
    });
    const section = sectionFor(pageOf(), "Personal Statements");
    expect(section.querySelector(".blanks-warning")).toBeNull();
    expect(section.querySelector(".badge.blanks")).toBeNull();
  });
});

describe("dossier fills the veteran's name into a statement", () => {
  beforeEach(() => localStorage.clear());

  it("fills the veteran's saved name in, as copy and download do", async () => {
    localStorage.setItem(
      "vet_rate_veteran_profile",
      JSON.stringify({ firstName: "Pat", lastName: "Example" }),
    );
    saveStatementForCondition({
      condition: "Tinnitus",
      statement: "I, [Veteran Name], hear ringing.",
    });
    const section = sectionFor(await builtPageOf(), "Personal Statements");
    expect(section.textContent).toContain("I, Pat Example, hear ringing.");
    expect(section.querySelector(".blanks-warning")).toBeNull();
  });

  it("falls back to the knowledge base name when the profile has none, as copy and download do", async () => {
    loadVKB.mockResolvedValueOnce({ personal: { fullName: "Sam Sample" } });
    saveStatementForCondition({
      condition: "Tinnitus",
      statement: "I, [Veteran Name], hear ringing.",
    });
    const section = sectionFor(await builtPageOf(), "Personal Statements");
    expect(section.textContent).toContain("I, Sam Sample, hear ringing.");
    expect(section.querySelector(".blanks-warning")).toBeNull();
  });

  it("looks no name up when no statement has a name blank", async () => {
    loadVKB.mockClear();
    saveStatementForCondition({ condition: "Knee", statement: "It swells." });
    await builtPageOf();
    expect(loadVKB).not.toHaveBeenCalled();
  });

  it("warns about the name blank when no name is saved", () => {
    saveStatementForCondition({
      condition: "Tinnitus",
      statement: "I, [Veteran Name], hear ringing.",
    });
    const warning = sectionFor(pageOf(), "Personal Statements").querySelector(
      ".blanks-warning",
    );
    expect(warning.textContent).toContain("[Veteran Name]");
  });

  it("escapes a blank's text and the condition it is listed under", () => {
    const bad = `<img src=x onerror=document.title="MARKER">`;
    saveStatementForCondition({
      condition: bad,
      statement: `Begins [${bad}] here.`,
    });
    const page = pageOf();
    expect(page.querySelectorAll("img, script")).toHaveLength(0);
    const warning = page.querySelector(".blanks-warning");
    expect(warning.textContent).toContain(bad);
  });
});
