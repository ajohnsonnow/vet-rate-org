/**
 * The Consistency Engine reports a pass only for statements it has read, and
 * says what it found in plain, calm words.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ConsistencyEngine from "./ConsistencyEngine";
import { loadDemoData } from "./DemoDataLoader";
import { saveStatementForCondition } from "../utils/claimsStorage";
import { buildPersonalStatementTemplate } from "../utils/writerTemplates";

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

// The one left and right case that is flagged: the other side from the condition.
const WRONG_SIDE = { condition: "Right Knee", content: "My left knee hurts." };
const WRONG_SIDE_FOUND =
  "Your statement for Right Knee only mentions your left knee. Check that it describes the right one.";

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

  it("claims no more than it checks", () => {
    const dialog = open();
    expect(dialog).toHaveTextContent(
      "Checks the wording of your saved statements",
    );
    expect(dialog).not.toHaveTextContent(/across all your data/i);
  });
});

describe("Consistency Engine when it could not read something", () => {
  it.each([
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
      ...statements(WRONG_SIDE),
      vet_rate_veteran_profile: "{not json",
    });
    const dialog = open();
    expect(dialog).toHaveTextContent(WRONG_SIDE_FOUND);
    expect(dialog).toHaveTextContent(/this list may be incomplete/i);
  });

  it("says the list is incomplete when something else was found", () => {
    store(statements(WRONG_SIDE, { content: "" }));
    const dialog = open();
    expect(dialog).toHaveTextContent(WRONG_SIDE_FOUND);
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
    store(statements(WRONG_SIDE));
    const dialog = open();
    expect(dialog).toHaveTextContent(/please check/i);
    expect(dialog.textContent).not.toContain("\u{1F6A8}");
  });

  it.each([
    ["the wrong side", statements(WRONG_SIDE), WRONG_SIDE_FOUND],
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
      {
        ...statements({ content: "My knee hurts daily." }),
        vetrate_symptom_logs: [
          { condition: "Knee", date: "2026-01-01" },
          { condition: "Knee", date: "2026-06-01" },
        ],
      },
      'Your statement about Knee says "daily", and your symptom logs show "rarely".',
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

// The shape SymptomLogger saves: it records no condition.
const loggerEntry = (date, notes = "") => ({
  id: date,
  type: "pain",
  date,
  time: "09:00",
  severity: 6,
  duration: "",
  bodyLocation: "left knee",
  painScale: 6,
  activityImpact: "moderate",
  prostrating: false,
  medication: "",
  triggers: [],
  weather: "",
  stressLevel: 5,
  notes,
  createdAt: `${date}T09:00:00.000Z`,
});

const QUIET = /no contradictions found by these checks/i;

const openWith = (content, extra = {}) => {
  store({ ...statements({ content }), ...extra });
  return open();
};

// True cases use the shape Nexus Builder saves, as a veteran's own would.
const openSaved = (text, extra = {}) => {
  store({ ...statements(nexus(text)), ...extra });
  return open();
};

const lowRating = {
  vet_rate_my_ratings: [{ id: "r1", name: "Knee", rating: 20 }],
};

describe("Consistency Engine stays quiet on ordinary statements", () => {
  it.each([
    [
      "daily pain with logger entries",
      "I injured my left knee on a ruck march in 2010. It hurts daily and swells after I stand for a long time.",
      {
        vetrate_symptom_logs: Array.from({ length: 10 }, (_, i) =>
          loggerEntry(`2026-12-${10 + i}`),
        ),
      },
    ],
    [
      "left the Army, right up to today",
      "I left the Army in 2012. My lower back still bothers me right up to today, most when I bend to pick things up.",
    ],
    [
      "both left and right knees",
      "Both my left and right knees ache from years of parachute jumps. The pain started during deployment.",
    ],
    [
      "right-handed with a left shoulder",
      "I am right-handed and hurt my left shoulder lifting ammunition cans. It aches when the weather turns.",
    ],
    [
      "right hand dominant with a left hand",
      "I am right hand dominant. I broke my left hand in training.",
    ],
    [
      "a left ankle and a right shoulder",
      "My left ankle rolls often. My right shoulder aches at night.",
    ],
    [
      "leaving the service with a bad knee",
      "I left the Army with a bad knee, and right up to today that knee aches.",
    ],
    [
      "cannot work overhead",
      "My shoulder has bothered me since service. I cannot work overhead for more than a few minutes.",
      lowRating,
    ],
    [
      "cannot work long hours",
      "I cannot work more than four hours.",
      lowRating,
    ],
    ["only on bad days", "On bad days I cannot work.", lowRating],
    [
      "cannot work, with a condition on it",
      "I cannot work, unless I can sit down.",
      lowRating,
    ],
    [
      "completely unable to do one task",
      "I am completely unable to work on ladders.",
      lowRating,
    ],
    [
      "both knees, one worse",
      "Both knees hurt. My left knee is worse than my right knee.",
    ],
    [
      "both my ankles, each described",
      "Both my ankles roll. My left ankle swells and my right ankle clicks.",
    ],
    [
      "a bilateral knee condition",
      "I have bilateral knee pain: my left knee locks and my right knee grinds.",
    ],
    [
      "ringing ears",
      "The ringing in my ears began after range qualification without hearing protection. It makes it hard to fall asleep.",
    ],
  ])("%s", (_name, content, extra) => {
    const dialog = openWith(content, extra);
    expect(dialog).toHaveTextContent(QUIET);
  });
});

describe("Consistency Engine still finds the true cases", () => {
  it.each([
    ["Right Knee Strain", "My left knee was hurt on a march and still swells."],
    ["Left Shoulder Strain", "I hurt my right shoulder lifting ammunition."],
    ["Right Ankle", "My left ankle rolls. My left knee is fine."],
    ["Right Knee", "I left the Army right after my left knee was operated on."],
  ])("flags %s when the text names only the other side", (condition, text) => {
    store(statements({ condition, ...nexus(text) }));
    expect(open()).toHaveTextContent(
      `Your statement for ${condition} only mentions your`,
    );
  });

  it.each([
    "I cannot work.",
    "I am unable to work at all.",
    "I can't hold a job.",
    "I am completely unable to work.",
    "My knee gave out. I can\u2019t work anymore.",
    "Effect on my work: I cannot work.",
  ])("flags total inability with a low rating: %s", (content) => {
    expect(openSaved(content, lowRating)).toHaveTextContent(
      /says you are unable to work, and your saved rating for it is 20%/i,
    );
  });

  it("does not set a form against a statement about both sides", () => {
    store({
      vet_rate_statements: {
        c0: {
          condition: "left knee",
          content: "Both knees hurt, and my right knee is worse.",
        },
      },
      vet_rate_saved_forms: [{ condition: "left knee" }],
    });
    expect(open()).toHaveTextContent(QUIET);
  });

  it("compares a form with the statement about the same body part", () => {
    store({
      vet_rate_statements: {
        c0: {
          condition: "left knee",
          content: "My left knee hurts. My right shoulder and right hip ache.",
        },
      },
      vet_rate_saved_forms: [{ condition: "left knee" }],
    });
    expect(open()).toHaveTextContent(QUIET);
  });
});

describe("Consistency Engine and symptom logs without a condition", () => {
  const content =
    "It hurts daily. It has hurt since service. I cannot walk far.";
  const logger = {
    vet_rate_veteran_profile: { serviceEndDate: "2012-06-01" },
    vetrate_symptom_logs: [
      loggerEntry("2011-01-01", "walked to work"),
      loggerEntry("2026-01-01", "walked to work"),
    ],
  };

  it("never uses what SymptomLogger saves", () => {
    expect(openWith(content, logger)).toHaveTextContent(QUIET);
  });

  it("does not match them to a statement with no condition either", () => {
    store({ ...logger, vet_rate_statements: { c0: { content } } });
    expect(open()).toHaveTextContent(QUIET);
  });

  it("does not judge how often from a single entry", () => {
    const dialog = openWith("My knee hurts daily.", {
      vetrate_symptom_logs: [{ condition: "Knee", date: "2026-01-01" }],
    });
    expect(dialog).toHaveTextContent(QUIET);
  });
});

describe("Consistency Engine reads what the app saves", () => {
  it("checks a Nexus Builder statement", () => {
    store(
      statements({
        condition: "Right Knee",
        ...nexus("My left knee hurts."),
      }),
    );
    expect(open()).toHaveTextContent(WRONG_SIDE_FOUND);
  });

  it("checks every part of a demo-data statement", () => {
    store(
      statements({
        condition: "Right Knee",
        inServiceEvent: "I hurt it on a march.",
        currentDiagnosis: "",
        nexusStatement: "My left knee has hurt ever since.",
      }),
    );
    expect(open()).toHaveTextContent(WRONG_SIDE_FOUND);
  });

  it("raises nothing on the demo statements", () => {
    loadDemoData();
    expect(open()).toHaveTextContent(QUIET);
  });

  it("goes from nothing to check to a real check after a save", () => {
    const dialog = open();
    expect(dialog).toHaveTextContent(/nothing to check yet/i);

    const answers = { workImpact: "I cannot work overhead." };
    saveStatementForCondition({
      condition: "Knee",
      primaryCondition: "",
      answers,
      statement: buildPersonalStatementTemplate(answers, "Knee"),
    });
    fireEvent.click(screen.getByRole("button", { name: /re-check now/i }));
    expect(dialog).toHaveTextContent(QUIET);
  });
});

describe("Consistency Engine and a condition that names a side", () => {
  const secondary =
    "I am submitting this statement in support of my claim for Right Knee Strain as secondary to my service-connected Left Knee Strain.";
  const cause =
    "My right knee pain is caused by my service-connected left knee injury.";
  const favor = "I favor my left knee, which put strain on my right knee.";
  const bothHurt = "My left knee and my right knee both hurt.";
  const oneToo = "My left knee hurts. My right knee hurts too.";

  const openFor = (condition, text) => {
    store(statements({ condition, ...nexus(text) }));
    return open();
  };

  it.each([
    ["Right Knee Strain", secondary],
    ["Right Knee Strain", cause],
    ["Right Knee Strain", favor],
    ["Right Knee Strain", bothHurt],
    ["Left Knee Strain", bothHurt],
    ["Right Knee Strain", oneToo],
    ["Left Knee Strain", oneToo],
    ["Left Knee Strain", "Both my left and right knees ache."],
    ["Left Knee Strain", "My right and left knee ache."],
    ["Right Knee Strain", "My right-knee pain followed my left knee injury."],
    ["Right Knee Strain", "My R knee hurts since I injured my left knee."],
    ["Right Knee Strain", "My left knee went first, and now the right one."],
    ["Right Knee Strain", "My left knee was hurt and now the other knee is."],
    ["Right Knee Strain", "I hurt my knees on a march, mostly the left knee."],
    ["Right Knee Strain", "My knee hurts after I stand."],
    ["Knee Strain", "My left knee hurts."],
    ["Bilateral Knee Strain", "My left knee hurts."],
    ["Tinnitus", "The ringing is worse in my left ear."],
  ])("stays quiet for %s: %s", (condition, text) => {
    expect(openFor(condition, text)).toHaveTextContent(QUIET);
  });

  it("stays quiet on the app's own unedited secondary draft", () => {
    const draft = buildPersonalStatementTemplate(
      {},
      "Right Knee Strain",
      "Left Knee Strain",
    );
    expect(openFor("Right Knee Strain", draft)).toHaveTextContent(QUIET);
  });
});
