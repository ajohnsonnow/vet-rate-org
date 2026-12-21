import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import CAPSimulator from "../../components/CAPSimulator.jsx";
import SimulatorFeedback from "../../components/SimulatorFeedback.jsx";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import { getConditionByCode } from "../../services/knowledgeQuery";
import {
  calculateBackPainRating,
  calculateKneePainRating,
} from "../../utils/capSimulatorLogic";
import dbqLogicMap from "../../data/dbq_logic_map.json";

const PAGE_HEIGHT = 297;
const pdf = vi.hoisted(() => ({ calls: [], pages: 1 }));
vi.mock("jspdf", () => ({
  default: class {
    constructor() {
      pdf.calls.length = 0;
      pdf.pages = 1;
      return new Proxy(this, {
        get: (_, name) => {
          if (name === "internal")
            return {
              pageSize: { getWidth: () => 210, getHeight: () => 297 },
              getNumberOfPages: () => pdf.pages,
            };
          if (name === "splitTextToSize")
            return (text, width) => {
              const perLine = Math.floor(width * 0.55);
              const lines = [];
              let line = "";
              for (const word of String(text).split(/\s+/)) {
                if (line && line.length + word.length + 1 > perLine) {
                  lines.push(line);
                  line = word;
                } else line = line ? `${line} ${word}` : word;
              }
              lines.push(line);
              return lines;
            };
          if (name === "addPage")
            return () => {
              pdf.pages += 1;
            };
          if (name === "text")
            return (text, x, y) => {
              pdf.calls.push({ text: String(text), x, y, page: pdf.pages });
            };
          return () => {};
        },
      });
    }
  },
}));

const pdfText = () =>
  pdf.calls
    .map((c) => c.text)
    .join(" ")
    .replace(/\s+/g, " ");
const squash = (text) => text.replace(/\s+/g, " ");

// Answers the knee questions in order: flexion, extension, instability, locking.
function runKnee(choices) {
  const onSend = vi.fn();
  render(
    <LanguageProvider>
      <CAPSimulator onClose={vi.fn()} onSendToCalculator={onSend} />
    </LanguageProvider>,
  );
  fireEvent.click(screen.getByText("Start Simulation"));
  fireEvent.change(
    screen.getByPlaceholderText(
      "Search by condition name or diagnostic code...",
    ),
    { target: { value: "5260" } },
  );
  fireEvent.click(
    screen.getAllByText(getConditionByCode("5260").conditionName)[0],
  );
  for (const choose of choices) {
    const heading = screen.getByText("Select your answer:");
    const buttons = heading.parentElement.querySelectorAll("button");
    fireEvent.click(buttons[choose]);
    fireEvent.click(screen.getByText(/^(Next|Get Results)$/));
  }
  return onSend;
}

describe("the calculator hand-off carries the code that gave the level", () => {
  it("sends a 5261 level as 5261, not 5260", () => {
    // flexion normal, extension 30 to 44 short, no instability, no locking
    const onSend = runKnee([4, 1, 3, 2]);
    fireEvent.click(screen.getByText("Send to Tactical Calculator"));
    expect(onSend).toHaveBeenCalledTimes(1);
    const [result, name, code] = onSend.mock.calls[0];
    expect(code).toBe("5261");
    expect(name).toBe(getConditionByCode("5261").conditionName);
    expect(name).toBe(result.codeLevels[0].name);
    expect(name).not.toBe(getConditionByCode("5260").conditionName);
    expect(result.predictedRating).toBe(40);
  });

  it("sends an all-normal knee as 5260 with its own name", () => {
    // flexion normal, extension fully straight or under 10 short, nothing else
    const onSend = runKnee([4, 5, 3, 2]);
    fireEvent.click(screen.getByText("Send to Tactical Calculator"));
    const [result, name, code] = onSend.mock.calls[0];
    expect(result.predictedRating).toBe(0);
    expect(code).toBe("5260");
    expect(name).toBe(getConditionByCode("5260").conditionName);
    expect(name).toBe(result.codeLevels[0].name);
  });

  it("offers no hand-off when two codes produced a level, and says why", () => {
    // flexion 16 to 30, extension 30 to 44 short
    runKnee([1, 1, 3, 2]);
    expect(screen.queryByText("Send to Tactical Calculator")).toBeNull();
    expect(
      screen.getByText(/more than one diagnostic code, and this simulator/),
    ).toBeTruthy();
    expect(screen.getByText(/DC 5260 - /)).toBeTruthy();
    expect(screen.getByText(/DC 5261 - /)).toBeTruthy();
    expect(screen.getByText("Levels by diagnostic code")).toBeTruthy();
  });
});

describe("the PDF prints the whole result", () => {
  const result = calculateKneePainRating({
    q1: "16_to_30",
    q_extension: "30_to_44",
    q2: "one_prescribed",
    q_cause: "not_sure",
    q3: "no",
  });

  function download(withResult) {
    render(
      <SimulatorFeedback
        result={withResult}
        conditionName="Knee Pain"
        diagnosticCode="5260"
        answers={{}}
        questions={[]}
        onRestart={vi.fn()}
        onClose={vi.fn()}
        onSendToCalculator={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("Download Results (PDF)"));
    return pdfText();
  }

  it("prints every code, each per-code line, the whole rationale and the levels list", () => {
    const text = download(result);
    expect(text).toContain("Diagnostic Codes: 5260, 5261");
    expect(text).not.toContain("Diagnostic Code: 5260");
    expect(text).toContain(squash(result.ratingRationale));
    expect(result.ratingRationale.length).toBeGreaterThan(200);
    for (const line of result.codeLevels)
      expect(text).toContain(
        squash(`${line.percent}%  DC ${line.diagnosticCode} - ${line.name}`),
      );
    expect(text).toContain("LEVELS BY DIAGNOSTIC CODE");
    expect(text).toContain("WHAT 38 CFR PART 4 LISTS FOR DC 5257");
    expect(text).toContain("No single level - see below");
  });

  it("prints a single code and its percentage when one code gave the level", () => {
    const single = calculateKneePainRating({
      q1: "normal",
      q_extension: "30_to_44",
      q2: "no",
      q3: "no",
    });
    const text = download(single);
    expect(text).toContain("Diagnostic Code: 5261");
    expect(text).toContain("40%");
  });
});

describe("the PDF title and codes name only what produced the level", () => {
  function download(result, conditionName, diagnosticCode) {
    render(
      <SimulatorFeedback
        result={result}
        conditionName={conditionName}
        diagnosticCode={diagnosticCode}
        answers={{}}
        questions={[]}
        onRestart={vi.fn()}
        onClose={vi.fn()}
        onSendToCalculator={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("Download Results (PDF)"));
    return pdf.calls;
  }
  const BACK = {
    segment: "lumbar",
    q1: "normal",
    combined_lumbar: "over_235",
    ankylosis_lumbar: "none",
    spasm: "none",
    ivds: "no",
    q2: "no_episodes",
    q3: "no",
    q4: "normal",
  };

  it("an all-normal knee at 0% is titled and coded as DC 5260", () => {
    const zero = calculateKneePainRating({
      q1: "normal",
      q_extension: "under_10",
      q2: "no",
      q3: "no",
    });
    const calls = download(zero, "Knee Pain", "5260");
    expect(calls.map((c) => c.text)).toContain(
      getConditionByCode("5260").conditionName,
    );
    expect(squash(pdfText())).toContain("Diagnostic Code: 5260");
    expect(squash(pdfText())).not.toContain("Diagnostic Code: 5261");
  });

  it("a single 5261 line is titled with the 5261 name, not the 5260 map name", () => {
    const single = calculateKneePainRating({
      q1: "normal",
      q_extension: "30_to_44",
      q2: "no",
      q3: "no",
    });
    const calls = download(single, "Knee Pain", "5260");
    const title = getConditionByCode("5261").conditionName;
    expect(calls.map((c) => c.text)).toContain(title);
    expect(calls.map((c) => c.text)).not.toContain("Knee Pain");
    expect(squash(pdfText())).toContain("Diagnostic Code: 5261");
  });

  it("a 0% spine beside a leg nerve level prints both codes, no percentage and the neutral title", () => {
    const result = calculateBackPainRating({ ...BACK, q3: "yes_moderate" });
    const calls = download(result, "Back Pain", "5237");
    const all = pdfText();
    expect(calls.map((c) => c.text)).toContain("Back Pain");
    expect(all).toContain("Diagnostic Codes: 5237, 8520");
    expect(all).not.toContain("Diagnostic Code: 8520");
    expect(all).toContain("No single level - see below");
    expect(all).not.toMatch(/\b20%\s*$/);
    expect(calls.map((c) => c.text)).not.toContain("20%");
  });
});

describe("the PDF keeps text clear of the footer and prints no emoji", () => {
  const FOOTER_LINE = PAGE_HEIGHT - 10;
  const long = (n) =>
    `Item ${n}: ` +
    "A long sentence about what the regulation lists and what the examiner may ask, repeated so that it wraps over several lines. ".repeat(
      4,
    );
  const result = {
    predictedRating: null,
    ratingRationale: long(0).repeat(3),
    gaps: [
      "**Gap heading that is long enough to wrap over more than one line of the page, to see where it lands**",
      ...Array.from({ length: 14 }, (_, i) => long(i)),
      "• Already bulleted gap line: " + long(99),
      "",
    ],
    actionItems: Array.from({ length: 14 }, (_, i) => long(i)),
    warnings: Array.from({ length: 12 }, (_, i) =>
      i % 2
        ? `⚠️ CRITICAL: ${long(i)}`
        : `ℹ️ Note ${long(i)} \u{1F6A8} \u{2705}`,
    ),
    codeLevels: Array.from({ length: 3 }, (_, i) => ({
      diagnosticCode: `523${i}`,
      name: `Spine line ${i}`,
      percent: 10 * (i + 1),
      text: long(i),
    })),
    levels: [
      {
        diagnosticCode: "5257",
        name: "Knee, other impairment",
        ratings: [
          { percent: 30, text: long(1) },
          { percent: 20, text: long(2) },
          { percent: 10, text: long(3) },
        ],
      },
    ],
  };
  const questions = Object.values(dbqLogicMap)
    .flatMap((condition) => condition.tipping_points ?? [])
    .slice(0, 30);
  const answers = Object.fromEntries(
    questions.map((q) => [q.id, q.options?.[0]?.value]),
  );

  function download() {
    render(
      <SimulatorFeedback
        result={result}
        conditionName="Back Pain"
        diagnosticCode="5237"
        answers={answers}
        questions={questions}
        onRestart={vi.fn()}
        onClose={vi.fn()}
        onSendToCalculator={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText("Download Results (PDF)"));
  }

  it("breaks the page before any text reaches the footer line", () => {
    download();
    const body = pdf.calls.filter(
      (c) => !/^(VetRate\.org|Page \d+ of)/.test(c.text),
    );
    expect(pdf.pages).toBeGreaterThan(3);
    expect(body.length).toBeGreaterThan(100);
    const lowest = Math.max(...body.map((c) => c.y));
    expect(lowest).toBeLessThanOrEqual(FOOTER_LINE - 4);
  });

  it("prints no emoji, and turns the warning and note symbols into words", () => {
    download();
    for (const call of pdf.calls)
      expect(call.text).not.toMatch(/[\p{Extended_Pictographic}\uFE0F]/u);
    const all = pdfText();
    expect(all).toContain("Warning: CRITICAL");
    expect(all).toContain("Note: Note");
  });
});
