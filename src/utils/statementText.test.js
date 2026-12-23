import { describe, it, expect } from "vitest";
import { statementText } from "./statementText";

describe("statementText", () => {
  it.each([
    [
      "Nexus Builder",
      { condition: "Knee", statement: "My knee hurts.", doctorNote: "Dear" },
      "My knee hurts.",
    ],
    [
      "the demo data",
      {
        inServiceEvent: "A march.",
        currentDiagnosis: "It swells.",
        nexusStatement: "It began in service.",
      },
      "A march.\n\nIt swells.\n\nIt began in service.",
    ],
    [
      "the demo data with a part missing",
      { inServiceEvent: "A march.", nexusStatement: "  " },
      "A march.",
    ],
    ["a content field", { content: "Older text." }, "Older text."],
    ["nothing saved", null, ""],
    ["an entry that is not a record", 7, ""],
    ["text that is not a string", { statement: { a: 1 }, content: 3 }, ""],
    ["blank text", { statement: "  " }, ""],
  ])("reads %s", (_name, saved, expected) => {
    expect(statementText(saved)).toBe(expected);
  });
});
