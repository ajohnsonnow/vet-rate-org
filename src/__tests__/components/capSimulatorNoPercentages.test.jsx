import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CAPSimulator from "../../components/CAPSimulator.jsx";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";

function runSimulation(code, name) {
  const onSendToCalculator = vi.fn();
  render(
    <LanguageProvider>
      <CAPSimulator onClose={vi.fn()} onSendToCalculator={onSendToCalculator} />
    </LanguageProvider>,
  );
  fireEvent.click(screen.getByText("Start Simulation"));
  fireEvent.change(
    screen.getByPlaceholderText(
      "Search by condition name or diagnostic code...",
    ),
    { target: { value: code } },
  );
  fireEvent.click(screen.getAllByText(name)[0]);
  for (let i = 0; i < 10; i += 1) {
    const heading = screen.queryByText("Select your answer:");
    if (!heading) break;
    fireEvent.click(heading.parentElement.querySelectorAll("button")[0]);
    fireEvent.click(screen.getByText(/^(Next|Get Results)$/));
  }
  return document.body.textContent;
}

describe("C&P simulator for a code without percentage levels", () => {
  it("gives no percentage and says how VA rates the code", () => {
    const text = runSimulation("6100", "Hearing Loss");
    expect(text).toContain("C&P Exam Simulation Results");
    expect(text).toContain("no percentages of its own");
    expect(text).toContain("Table VI");
    expect(text).not.toMatch(/align with a/);
    expect(text).not.toMatch(/null|undefined|NaN/);
    expect(text).not.toContain("maximum rating for this condition");
    expect(screen.queryByText("Send to Tactical Calculator")).toBeNull();
  });

  it("still gives a percentage where the code has levels", () => {
    const text = runSimulation("5206", "Forearm, limitation of flexion");
    expect(text).toMatch(/align with a \d+% rating under/);
    expect(screen.getByText("Send to Tactical Calculator")).toBeTruthy();
  });
});
