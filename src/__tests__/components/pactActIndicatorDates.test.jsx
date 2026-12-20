/**
 * The PACT Act Indicator shows the same locations and date windows as the
 * Navigator, because both read src/data/pactActData.json.
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PACTActInfoCard } from "../../components/PACTActIndicator.jsx";
import PACTActNavigator from "../../components/PACTActNavigator.jsx";
import pactActData from "../../data/pactActData.json";
import { formatWindow } from "../../utils/pactActWindows";

afterEach(cleanup);

function expandedCard(code) {
  render(<PACTActInfoCard diagnosticCode={code} />);
  fireEvent.click(screen.getByText("PACT Act Presumptive Condition"));
  return document.body.textContent.replace(/\s+/g, " ");
}

describe("PACT Act Indicator service requirements", () => {
  it("shows Agent Orange windows from the data file, not 'Various'", () => {
    const text = expandedCard("7913");
    expect(text).not.toContain("Various - see VA.gov");
    expect(text).toContain("September 1, 1967 to August 31, 1971");
    expect(text).toContain("January 9, 1962 to June 30, 1976");
  });

  it("does not show Afghanistan with a 1990 start", () => {
    const text = expandedCard("6602");
    const afghanistan =
      /Afghanistan[^•]*?(On or after [A-Za-z]+ \d+, \d{4})/.exec(text);
    expect(afghanistan).toBeTruthy();
    expect(afghanistan[1]).toBe("On or after September 11, 2001");
    expect(text).not.toMatch(/Afghanistan[^•]{0,40}1990/);
  });

  it("lists every location, including those past the first few", () => {
    const text = expandedCard("6602");
    for (const loc of pactActData.exposureCategories.burnPit.serviceRequirements
      .locations) {
      expect(text, loc.name).toContain(loc.name);
    }
  });

  it("shows Camp Lejeune's dates and 30-day minimum", () => {
    const text = expandedCard("8004");
    expect(text).toContain("August 1, 1953 to December 31, 1987");
    expect(text).toContain("At least 30 days (cumulative)");
  });

  it("the chronic sinusitis tip does not start Afghanistan in 1990", () => {
    const tip = pactActData.diagnosticCodePactMapping["6510"].claimTip;
    expect(tip).not.toMatch(/Afghanistan,? or other burn pit locations after/);
    expect(tip).toContain("September 11, 2001");
  });
});

describe("Indicator and Navigator read the same windows", () => {
  it("every Navigator location text equals formatWindow of the data file", () => {
    render(<PACTActNavigator onClose={() => {}} />);
    const names = {
      "Agent Orange": "agentOrange",
      "Gulf War": "gulfWar",
      "Burn Pit": "burnPit",
      Radiation: "radiation",
      "Camp Lejeune": "campLejeune",
    };
    for (const [label, key] of Object.entries(names)) {
      cleanup();
      render(<PACTActNavigator onClose={() => {}} />);
      const exposureButton = screen
        .getAllByRole("button")
        .find((b) =>
          b.textContent.replace(/^[^A-Za-z0-9]+/, "").startsWith(label),
        );
      fireEvent.click(exposureButton);
      const text = document.body.textContent;
      for (const loc of pactActData.exposureCategories[key].serviceRequirements
        .locations) {
        expect(text, `${key} ${loc.name}`).toContain(loc.name);
        expect(text, `${key} ${loc.name}`).toContain(formatWindow(loc));
      }
    }
  });
});
