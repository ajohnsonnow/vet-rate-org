/**
 * The PACT Act Navigator compares the veteran's service dates and place with
 * VA's window before it calls a condition presumptive, and says plainly when
 * the dates are missing or outside it. All people and dates are invented.
 */
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PACTActNavigator from "../../components/PACTActNavigator.jsx";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const click = (text) =>
  fireEvent.click(screen.getByText(text, { exact: false }));
const label = (button) => button.textContent.replace(/^[^A-Za-z0-9]+/, "");
const findButton = (name) =>
  screen.getAllByRole("button").find((b) => label(b).startsWith(name));
const clickButton = (name) => fireEvent.click(findButton(name));

function runNavigator({ exposure, place, dates, conditions }) {
  render(<PACTActNavigator onClose={() => {}} />);
  clickButton(exposure);
  clickButton(place);
  if (dates) {
    const [from, to] = document.querySelectorAll('input[type="month"]');
    if (dates.start) fireEvent.change(from, { target: { value: dates.start } });
    if (dates.end) fireEvent.change(to, { target: { value: dates.end } });
  }
  for (const c of conditions) clickButton(c);
  click("Check Presumptive Status");
  return document.body.textContent.replace(/\s+/g, " ");
}

describe("PACT Act Navigator locations", () => {
  it("does not show Afghanistan or the other 2001 places as starting in 1990", () => {
    render(<PACTActNavigator onClose={() => {}} />);
    clickButton("Burn Pit");
    for (const place of ["Afghanistan", "Syria", "Uzbekistan", "Yemen"]) {
      const card = findButton(place);
      expect(card.textContent, place).toContain(
        "On or after September 11, 2001",
      );
      expect(card.textContent, place).not.toContain("1990");
    }
    const iraq = findButton("Iraq");
    expect(iraq.textContent).toContain("On or after August 2, 1990");
  });

  it("shows VA's Agent Orange windows", () => {
    render(<PACTActNavigator onClose={() => {}} />);
    clickButton("Agent Orange");
    const text = document.body.textContent;
    expect(text).toContain("September 1, 1967 to August 31, 1971");
    expect(text).toContain("January 9, 1962 to June 30, 1976");
    expect(text).toContain("January 9, 1962 to July 31, 1980");
    expect(text).toContain("December 1, 1965 to September 30, 1969");
    expect(text).toContain("April 16, 1969 to April 30, 1969");
    expect(text).toContain("January 1, 1972 to September 30, 1977");
    expect(text).not.toContain("1968-1971");
  });
});

describe("PACT Act Navigator results", () => {
  it("does not call 2000 in Afghanistan presumptive", () => {
    const text = runNavigator({
      exposure: "Burn Pit",
      place: "Afghanistan",
      dates: { start: "2000-01", end: "2000-12" },
      conditions: ["Melanoma"],
    });
    expect(text).toContain("No Presumptive Conditions Found for Your Dates");
    expect(text).toMatch(/outside VA's dates for Afghanistan/);
    expect(text).not.toMatch(/Presumptive Conditions? Found!/);
    expect(text).not.toContain("✅ Presumptive Conditions");
    expect(text).toContain("Not Presumptive for Your Dates");
  });

  it("calls 2010 in Afghanistan presumptive and says the dates overlap", () => {
    const text = runNavigator({
      exposure: "Burn Pit",
      place: "Afghanistan",
      dates: { start: "2010-03", end: "2010-09" },
      conditions: ["Melanoma"],
    });
    expect(text).toContain("1 Presumptive Condition Found!");
    expect(text).toMatch(/overlap VA's dates for Afghanistan/);
  });

  it("says plainly when dates are missing and does not claim a presumptive finding", () => {
    const text = runNavigator({
      exposure: "Burn Pit",
      place: "Afghanistan",
      conditions: ["Melanoma"],
    });
    expect(text).toMatch(/You did not enter service dates/);
    expect(text).not.toMatch(/Presumptive Conditions? Found!/);
    expect(text).toContain("on VA's Presumptive List");
    expect(text).toMatch(/only if your service falls inside/);
  });

  it("treats a From date after the To date as unchecked and says why", () => {
    const text = runNavigator({
      exposure: "Burn Pit",
      place: "Afghanistan",
      dates: { start: "2012-05", end: "2011-05" },
      conditions: ["Melanoma"],
    });
    expect(text).toMatch(/From date is after your To date/);
    expect(text).not.toMatch(/Presumptive Conditions? Found!/);
  });

  it("still says conditions must appear within one year of exposure", () => {
    const text = runNavigator({
      exposure: "Agent Orange",
      place: "Thailand",
      dates: { start: "1970-01", end: "1970-12" },
      conditions: ["Chloracne", "Porphyria Cutanea Tarda"],
    });
    expect(text).toContain("2 Presumptive Conditions Found!");
    expect(
      text.match(/Must manifest within 1 year of exposure/g) || [],
    ).toHaveLength(2);
  });
});

describe("PACT Act Navigator other results", () => {
  it("does not compare dates for a place with no window and says so", () => {
    const text = runNavigator({
      exposure: "Radiation",
      place: "Enewetak Atoll",
      dates: { start: "1978-01", end: "1978-12" },
      conditions: ["Leukemia"],
    });
    expect(text).toMatch(/your dates were not compared/);
    expect(text).not.toMatch(/Presumptive Conditions? Found!/);
  });

  it("cites 38 CFR 3.307(a)(7) and 3.309(f) for Camp Lejeune, not 38 USC 1118", () => {
    const text = runNavigator({
      exposure: "Camp Lejeune",
      place: "Camp Lejeune, NC",
      dates: { start: "1975-01", end: "1975-12" },
      conditions: ["Bladder Cancer"],
    });
    expect(text).toContain("38 CFR 3.307(a)(7) and 3.309(f)");
    expect(text).not.toContain("1118");
    expect(text).toContain("At least 30 days (cumulative)");
    expect(text).toContain("1 Presumptive Condition Found!");
  });

  it("does not call Camp Lejeune service after 1987 presumptive", () => {
    const text = runNavigator({
      exposure: "Camp Lejeune",
      place: "Camp Lejeune, NC",
      dates: { start: "1988-01", end: "1990-01" },
      conditions: ["Bladder Cancer"],
    });
    expect(text).toContain("No Presumptive Conditions Found for Your Dates");
  });
});
