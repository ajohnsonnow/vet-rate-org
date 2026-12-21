import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import CAPSimulator from "../../components/CAPSimulator.jsx";
import SimulatorFeedback from "../../components/SimulatorFeedback.jsx";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import { getConditionByCode } from "../../services/knowledgeQuery";
import { calculateKneePainRating } from "../../utils/capSimulatorLogic";

const pdf = vi.hoisted(() => ({ texts: [] }));
vi.mock("jspdf", () => ({
  default: class {
    constructor() {
      pdf.texts.length = 0;
      return new Proxy(this, {
        get: (_, name) => {
          if (name === "internal")
            return {
              pageSize: { getWidth: () => 210, getHeight: () => 297 },
              getNumberOfPages: () => 1,
            };
          if (name === "splitTextToSize") return (text) => [text];
          if (name === "text")
            return (text) => {
              pdf.texts.push(String(text));
            };
          return () => {};
        },
      });
    }
  },
}));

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
    const [result, , code] = onSend.mock.calls[0];
    expect(code).toBe("5261");
    expect(result.predictedRating).toBe(40);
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
    return pdf.texts.join("\n");
  }

  it("prints every code, each per-code line, the whole rationale and the levels list", () => {
    const text = download(result);
    expect(text).toContain("Diagnostic Codes: 5260, 5261");
    expect(text).not.toContain("Diagnostic Code: 5260");
    expect(text).toContain(result.ratingRationale);
    expect(result.ratingRationale.length).toBeGreaterThan(200);
    for (const line of result.codeLevels)
      expect(text).toContain(
        `${line.percent}%  DC ${line.diagnosticCode} - ${line.name}`,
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
