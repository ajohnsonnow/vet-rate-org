import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import CAPSimulator from "../../components/CAPSimulator.jsx";
import SimulatorFeedback from "../../components/SimulatorFeedback.jsx";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import dbqLogicMap from "../../data/dbq_logic_map.json";
import { getConditionByCode } from "../../services/knowledgeQuery";

// A veteran who finishes the questions must always land on a result: a level,
// or the regulation's list of levels when the answers cannot settle one. Never
// a dialog that stays on the last question, and never a blank page.

function openCondition(code) {
  render(
    <LanguageProvider>
      <CAPSimulator onClose={vi.fn()} onSendToCalculator={vi.fn()} />
    </LanguageProvider>,
  );
  fireEvent.click(screen.getByText("Start Simulation"));
  fireEvent.change(
    screen.getByPlaceholderText(
      "Search by condition name or diagnostic code...",
    ),
    { target: { value: code } },
  );
  const { conditionName } = getConditionByCode(code);
  fireEvent.click(screen.getAllByText(conditionName)[0]);
}

function answerAll(choose) {
  let asked = 0;
  for (let i = 0; i < 40; i += 1) {
    const heading = screen.queryByText("Select your answer:");
    if (!heading) break;
    const buttons = heading.parentElement.querySelectorAll("button");
    fireEvent.click(buttons[choose(buttons.length, asked)]);
    fireEvent.click(screen.getByText(/^(Next|Get Results)$/));
    asked += 1;
  }
  return asked;
}

function expectAResultPage() {
  expect(screen.queryByText("Select your answer:")).toBeNull();
  expect(
    screen.getAllByText("C&P Exam Simulation Results").length,
  ).toBeGreaterThan(0);
  expect(screen.getByText("Predicted Rating")).toBeTruthy();
  const text = document.body.textContent;
  expect(text).not.toMatch(/undefined|NaN|\bnull\b/);
  const hasLevel = /\d{1,3}%/.test(text);
  const hasList = /What 38 CFR Part 4 lists for DC/.test(text);
  const hasNoLevelNote = /no percentages of its own/.test(text);
  expect(hasLevel || hasList || hasNoLevelNote).toBe(true);
}

const mapCodes = Object.values(dbqLogicMap).map((e) => e.diagnostic_code);

describe("the exam simulator always ends on a result page", () => {
  it.each(mapCodes)(
    "condition %s: answering the first option of every question",
    (code) => {
      openCondition(code);
      const asked = answerAll(() => 0);
      expect(asked).toBeGreaterThan(0);
      expectAResultPage();
    },
  );

  it.each(["8100", "9411", "5237", "6260", "5260"])(
    "condition %s: answering the last option of every question",
    (code) => {
      openCondition(code);
      answerAll((count) => count - 1);
      expectAResultPage();
    },
  );

  it("tinnitus answered 'only occasionally' lists the regulation's level instead of guessing", () => {
    openCondition("6260");
    answerAll((count) => count - 2);
    expectAResultPage();
    const text = document.body.textContent;
    expect(text).toMatch(/What 38 CFR Part 4 lists for DC 6260/);
    expect(text).toContain("Tinnitus, recurrent");
    expect(screen.queryByText("Send to Tactical Calculator")).toBeNull();
  });

  it("the low back path skips the neck questions, the neck path skips the low back ones", () => {
    openCondition("5237");
    const seen = [];
    answerAll((count, asked) => {
      seen.push(document.body.textContent);
      return asked === 0 ? 1 : 0;
    });
    expect(
      seen.some((t) => /combined range of motion of your neck/i.test(t)),
    ).toBe(true);
    expect(
      seen.some((t) => /combined range of motion of your low back/i.test(t)),
    ).toBe(false);
  });
});

describe("SimulatorFeedback shows the regulation's levels when no level is given", () => {
  const result = {
    predictedRating: null,
    ratingRationale: "Your answers do not settle one level.",
    gaps: [],
    actionItems: ["Bring records."],
    warnings: [],
    levels: [
      {
        diagnosticCode: "6260",
        name: "Tinnitus, recurrent",
        ratings: [{ percent: 10, text: "Tinnitus, recurrent" }],
      },
    ],
  };

  it("lists each level with its regulation text and offers no calculator hand-off", () => {
    render(
      <SimulatorFeedback
        result={result}
        conditionName="Tinnitus"
        diagnosticCode="6260"
        answers={{}}
        questions={[]}
        onRestart={vi.fn()}
        onClose={vi.fn()}
        onSendToCalculator={vi.fn()}
      />,
    );
    expect(
      screen.getByText(/What 38 CFR Part 4 lists for DC 6260/),
    ).toBeTruthy();
    expect(screen.getByText("10%")).toBeTruthy();
    expect(
      screen.getByText("Your answers do not settle one level."),
    ).toBeTruthy();
    expect(screen.queryByText("Send to Tactical Calculator")).toBeNull();
  });
});

describe("the terminology flashcards state the regulation's levels", () => {
  function glossaryText() {
    render(
      <LanguageProvider>
        <CAPSimulator onClose={vi.fn()} onSendToCalculator={vi.fn()} />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByText("Learn Terminology"));
    fireEvent.click(screen.getByText("Expand All"));
    return document.body.textContent;
  }

  it("no longer carries the rules the criteria review found wrong", () => {
    const text = glossaryText();
    expect(text).not.toMatch(/completely prostrating[^.]*30%/i);
    expect(text).not.toMatch(/key symptom in 70%/i);
    expect(text).not.toMatch(/hallucinations \(70%\)/i);
    expect(text).not.toMatch(/Panic attacks[^.]*weekly or more/i);
  });

  it("keeps the migraine and panic-attack terms", () => {
    const text = glossaryText();
    expect(text).toMatch(/Prostrating/);
    expect(text).toMatch(/Panic Attacks/);
  });
});
