/**
 * The Indicator says "Presumptive condition" for every mapped code, and names
 * the PACT Act only where pactActData.json credits it (a condition the
 * 2022 Act added), not for original Agent Orange or Camp Lejeune conditions.
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  PACTActAlert,
  PACTActBadge,
  PACTActInfoCard,
} from "../../components/PACTActIndicator.jsx";

afterEach(cleanup);

const text = () => document.body.textContent.replace(/\s+/g, " ");

describe("a code the PACT Act did not add (type 2 diabetes, Agent Orange)", () => {
  it("has a badge that says Presumptive, not PACT Act", () => {
    render(<PACTActBadge diagnosticCode="7913" />);
    expect(screen.getByLabelText("Presumptive condition")).toBeTruthy();
    expect(text()).toContain("Presumptive");
    expect(text()).not.toContain("PACT Act");
  });

  it("has an info card header without PACT Act", () => {
    render(<PACTActInfoCard diagnosticCode="7913" />);
    expect(text()).toContain("Presumptive Condition");
    expect(text()).not.toContain("PACT Act");
  });

  it("has an alert without PACT Act", () => {
    render(<PACTActAlert diagnosticCodes={["7913"]} />);
    expect(text()).toContain("Presumptive Condition Found!");
    expect(text()).toMatch(/may qualify for presumptive service connection/);
    expect(text()).not.toContain("PACT Act");
  });
});

describe("a code the PACT Act added (asthma, burn pits)", () => {
  it("names the PACT Act on the badge, card and alert", () => {
    render(<PACTActBadge diagnosticCode="6602" />);
    expect(
      screen.getByLabelText("PACT Act presumptive condition"),
    ).toBeTruthy();
    cleanup();
    render(<PACTActInfoCard diagnosticCode="6602" />);
    expect(text()).toContain("PACT Act Presumptive Condition");
    cleanup();
    render(<PACTActAlert diagnosticCodes={["6602"]} />);
    expect(text()).toMatch(/The PACT Act added some of these conditions/);
  });
});

describe("several codes, or a code another law added", () => {
  it("names the PACT Act in an alert only when one of the codes is credited to it", () => {
    render(<PACTActAlert diagnosticCodes={["7913", "8004"]} />);
    expect(text()).not.toContain("PACT Act");
    cleanup();
    render(<PACTActAlert diagnosticCodes={["7913", "6602"]} />);
    expect(text()).toMatch(/PACT Act/);
  });

  it("does not credit the PACT Act for hypothyroidism (Public Law 116-283)", () => {
    render(<PACTActBadge diagnosticCode="7903" />);
    expect(text()).not.toContain("PACT Act");
  });
});

describe("cards do not assume the veteran's exposure", () => {
  const open = (code) => {
    render(<PACTActInfoCard diagnosticCode={code} />);
    fireEvent.click(screen.getByText(/Presumptive Condition$/));
    return text();
  };

  it("does not open with Good news", () => {
    render(<PACTActInfoCard diagnosticCode="6602" />);
    expect(text()).not.toContain("Good news");
    expect(text()).toMatch(/Presumptive if you/);
  });

  it("shows the burn pit registry tip and the PACT Act link only for burn pit conditions", () => {
    const burn = open("6602");
    expect(burn).toContain("Airborne Hazards and Open Burn Pit Registry");
    expect(burn).toContain("Learn More About the PACT Act on VA.gov");
  });

  it.each([
    ["5012", "radiation"],
    ["7913", "Agent Orange"],
    ["8004", "Agent Orange and Camp Lejeune"],
    ["6354", "Gulf War"],
  ])(
    "leaves the registry tip and the PACT Act link off a %s card (%s)",
    (code) => {
      const card = open(code);
      expect(card).not.toMatch(/Burn Pit Registry/i);
      expect(card).not.toContain("Open Burn Pit Registry");
      expect(card).not.toContain("Learn More About the PACT Act");
      expect(card).toContain("Learn more on VA.gov");
    },
  );
});
