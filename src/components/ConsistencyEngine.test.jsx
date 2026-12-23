/**
 * The Consistency Engine reports a pass only for statements it has read, and
 * says what it found in plain, calm words.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import ConsistencyEngine from "./ConsistencyEngine";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.body.classList.remove("modal-open");
});

const PASS = /all clear|internally consistent|no contradictions/i;
const HARSH =
  /deny|will catch|immediately|cannot even|delete contradictory|ammunition|crystal clear/i;

const store = (items) =>
  Object.entries(items).forEach(([key, value]) =>
    localStorage.setItem(
      key,
      typeof value === "string" ? value : JSON.stringify(value),
    ),
  );

const open = () => {
  render(<ConsistencyEngine onClose={() => {}} />);
  return screen.getByRole("dialog");
};

const statements = (...entries) => ({
  vet_rate_statements: Object.fromEntries(
    entries.map((entry, i) => [`c${i}`, { condition: "Knee", ...entry }]),
  ),
});

// What Nexus Builder saves: the text is in `statement`.
const nexus = (statement) => ({
  primaryCondition: "",
  answers: {},
  statement,
  doctorNote: "",
  generatedDate: "2026-12-01T00:00:00.000Z",
});

describe("Consistency Engine with nothing to check", () => {
  it.each([
    ["an empty packet", {}],
    [
      "ratings and claims but no statement",
      {
        vet_rate_my_ratings: '[{"name":"Knee","rating":10}]',
        vet_rate_saved_claims: '[{"id":"c1","conditionName":"Knee"}]',
      },
    ],
  ])("says so for %s", (_name, stored) => {
    store(stored);
    const dialog = open();
    expect(dialog).toHaveTextContent(/nothing to check yet: add/i);
    expect(dialog).not.toHaveTextContent(PASS);
  });
});

describe("Consistency Engine when it could not read something", () => {
  it.each([
    [
      "a Nexus Builder statement",
      statements(nexus("My left knee hurts. My right knee hurts.")),
    ],
    ["an empty statement", statements({ content: "  " })],
    ["an entry that is not a statement", { vet_rate_statements: { c1: 7 } }],
    ["a damaged statement store", { vet_rate_statements: "{not json" }],
    ["a store of the wrong shape", { vet_rate_statements: "[1]" }],
    [
      "damaged symptom logs",
      {
        ...statements({ content: "My knee hurts." }),
        vetrate_symptom_logs: "{not json",
      },
    ],
    [
      "a saved form a rule cannot use",
      {
        ...statements({ content: "My knee hurts." }),
        vet_rate_saved_forms: "[null]",
      },
    ],
    [
      "damaged ratings",
      {
        ...statements({ content: "My knee hurts." }),
        vet_rate_my_ratings: "{not json",
      },
    ],
    [
      "a damaged profile",
      {
        ...statements({ content: "My knee hurts." }),
        vet_rate_veteran_profile: "{not json",
      },
    ],
    [
      "ratings of the wrong shape",
      {
        ...statements({ content: "My knee hurts." }),
        vet_rate_my_ratings: "{}",
      },
    ],
  ])("does not pass %s", (_name, stored) => {
    store(stored);
    const dialog = open();
    expect(dialog).toHaveTextContent(/couldn't check/i);
    expect(dialog).not.toHaveTextContent(PASS);
  });

  it("still reports what it can when the profile is unreadable", () => {
    store({
      ...statements({ content: "My left knee and my right knee hurt." }),
      vet_rate_veteran_profile: "{not json",
    });
    const dialog = open();
    expect(dialog).toHaveTextContent(/mentions both left and right/i);
    expect(dialog).toHaveTextContent(/this list may be incomplete/i);
  });

  it("says the list is incomplete when something else was found", () => {
    store(
      statements(
        { content: "My left knee and my right knee hurt." },
        nexus("My back hurts."),
      ),
    );
    const dialog = open();
    expect(dialog).toHaveTextContent(/mentions both left and right/i);
    expect(dialog).toHaveTextContent(/this list may be incomplete/i);
  });

  it("does not log what a damaged store holds", () => {
    store({ vet_rate_statements: "private words" });
    open();
    expect(console.error.mock.calls.flat().map(String).join(" ")).not.toMatch(
      /private/,
    );
  });
});

describe("Consistency Engine results in plain words", () => {
  it("says what a pass does and does not mean", () => {
    store(statements({ content: "My knee hurts after I stand." }));
    const dialog = open();
    expect(dialog).toHaveTextContent(
      /no contradictions found by these checks/i,
    );
    expect(dialog).toHaveTextContent(/only compare wording/i);
    expect(dialog).not.toHaveTextContent(/all clear|internally consistent/i);
    expect(dialog).not.toHaveTextContent(HARSH);
  });

  it("flags an issue without a siren", () => {
    store(statements({ content: "My left knee and my right knee hurt." }));
    const dialog = open();
    expect(dialog).toHaveTextContent(/please check/i);
    expect(dialog.textContent).not.toContain("\u{1F6A8}");
  });

  it.each([
    [
      "left and right",
      statements({ content: "My left knee and my right knee hurt." }),
      "Your statement about Knee mentions both left and right. Check which one you mean.",
    ],
    [
      "a form naming the other side",
      {
        vet_rate_statements: {
          c0: { condition: "left knee", content: "My right knee hurts." },
        },
        vet_rate_saved_forms: [{ condition: "left knee" }],
      },
      'Your saved form says "left" and your statement about left knee says "right".',
    ],
    [
      "how often",
      statements({ content: "My knee hurts daily." }),
      'Your statement about Knee says "daily", and your symptom logs show "never".',
    ],
    [
      "work and rating",
      {
        ...statements({ content: "I cannot work." }),
        vet_rate_my_ratings: [{ id: "r1", name: "Knee", rating: 20 }],
      },
      "Your statement about Knee says you are unable to work, and your saved rating for it is 20%.",
    ],
    [
      "when it started",
      {
        ...statements({ content: "It has hurt since service." }),
        vet_rate_veteran_profile: { serviceEndDate: "2012-06-01" },
        vetrate_symptom_logs: [{ condition: "Knee", date: "2011-01-01" }],
      },
      "Your statement about Knee says this goes back to your service, and your symptom log has entries dated before your service ended.",
    ],
    [
      "an activity",
      {
        ...statements({ content: "I cannot walk far." }),
        vetrate_symptom_logs: [
          { condition: "Knee", date: "2026-01-01", notes: "walked to work" },
        ],
      },
      'Your statement about Knee says you cannot walk, and a symptom log note mentions "walked".',
    ],
  ])("reports %s calmly", (_name, stored, message) => {
    store(stored);
    const dialog = open();
    expect(dialog).toHaveTextContent(message);
    expect(dialog).not.toHaveTextContent(HARSH);
  });
});
