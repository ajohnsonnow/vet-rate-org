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

describe("PACT Act Navigator service dates guidance", () => {
  it("tells people who served in a place more than once to enter the whole span", () => {
    render(<PACTActNavigator onClose={() => {}} />);
    clickButton("Burn Pit");
    clickButton("Afghanistan");
    const text = document.body.textContent.replace(/\s+/g, " ");
    expect(text).toMatch(/more than once/i);
    expect(text).toMatch(/first (arrival|day)[^.]*last/i);
  });

  it("does not say no dates were entered when only a To date is filled in", () => {
    const text = runNavigator({
      exposure: "Burn Pit",
      place: "Afghanistan",
      dates: { end: "2010-06" },
      conditions: ["Melanoma"],
    });
    expect(text).not.toMatch(/did not enter service dates/i);
    expect(text).toMatch(/only a To date/i);
  });
});

describe("PACT Act Navigator Gulf War illness places", () => {
  it("shows Afghanistan from August 2, 1990 under Gulf War illness", () => {
    render(<PACTActNavigator onClose={() => {}} />);
    clickButton("Gulf War");
    const card = findButton("Afghanistan");
    expect(card.textContent).toContain("On or after August 2, 1990");
    expect(card.textContent).toMatch(/airspace not included/i);
  });

  it("treats 1995 in Afghanistan as inside for Gulf War illness but outside for burn pits", () => {
    const gulf = runNavigator({
      exposure: "Gulf War",
      place: "Afghanistan",
      dates: { start: "1995-01", end: "1995-12" },
      conditions: ["Fibromyalgia"],
    });
    expect(gulf).toContain("1 Presumptive Condition Found!");
    cleanup();
    const burn = runNavigator({
      exposure: "Burn Pit",
      place: "Afghanistan",
      dates: { start: "1995-01", end: "1995-12" },
      conditions: ["Melanoma"],
    });
    expect(burn).toContain("No Presumptive Conditions Found for Your Dates");
  });

  it("keeps infectious diseases to September 19, 2001 in Afghanistan, without marking the other conditions outside", () => {
    const text = runNavigator({
      exposure: "Gulf War",
      place: "Afghanistan",
      dates: { start: "1995-01", end: "1995-12" },
      conditions: ["Fibromyalgia", "Infectious Diseases"],
    });
    expect(text).toContain("1 Presumptive Condition Found!");
    expect(text).toMatch(/September 19, 2001/);
    expect(text).toMatch(
      /Infectious Diseases[^]*not presumptive for these dates/i,
    );
    expect(text).not.toContain(
      "No Presumptive Conditions Found for Your Dates",
    );
  });

  it("calls infectious diseases presumptive in Afghanistan after September 19, 2001", () => {
    const text = runNavigator({
      exposure: "Gulf War",
      place: "Afghanistan",
      dates: { start: "2005-01", end: "2005-12" },
      conditions: ["Fibromyalgia", "Infectious Diseases"],
    });
    expect(text).toContain("2 Presumptive Conditions Found!");
  });

  it("does not call infectious diseases presumptive for Israel", () => {
    const text = runNavigator({
      exposure: "Gulf War",
      place: "Israel",
      dates: { start: "1995-01", end: "1995-12" },
      conditions: ["Fibromyalgia", "Infectious Diseases"],
    });
    expect(text).toContain("1 Presumptive Condition Found!");
    expect(text).toMatch(/Infectious Diseases[^]*not on VA's list/i);
  });
});

describe("PACT Act Navigator C-123 aircraft", () => {
  it("shows 1969 through 1986 and the unit condition", () => {
    render(<PACTActNavigator onClose={() => {}} />);
    clickButton("Agent Orange");
    const card = findButton("C-123");
    expect(card.textContent).toMatch(/1969 through 1986/);
    expect(card.textContent).toMatch(/units/i);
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
      text.match(
        /Must manifest within 1 year after the last date you were exposed/g,
      ) || [],
    ).toHaveLength(2);
  });
});

describe("PACT Act Navigator other results", () => {
  it("does not compare dates for a place with no window and says so", () => {
    const text = runNavigator({
      exposure: "Radiation",
      place: "Nevada Test Site",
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
    expect(text).toMatch(/At least 30 days in total/);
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

describe("PACT Act Navigator says which law added a condition", () => {
  it("does not credit the PACT Act for bladder cancer, hypothyroidism or parkinsonism under Agent Orange", () => {
    const text = runNavigator({
      exposure: "Agent Orange",
      place: "Thailand",
      dates: { start: "1970-01", end: "1970-12" },
      conditions: [
        "Bladder Cancer",
        "Hypothyroidism",
        "Parkinsonism",
        "High Blood Pressure",
      ],
    });
    expect(text).toContain("4 Presumptive Conditions Found!");
    expect(text.match(/Added by Public Law 116-283/g) || []).toHaveLength(3);
    expect(text.match(/PACT Act Added/g) || []).toHaveLength(0);
    expect(text).toContain(
      "1 of your conditions were added as presumptive by the PACT Act in 2022",
    );
  });

  it("lists the radiation diseases and says other cancers can still be claimed", () => {
    render(<PACTActNavigator onClose={() => {}} />);
    clickButton("Radiation");
    clickButton("Hiroshima");
    const text = document.body.textContent.replace(/\s+/g, " ");
    expect(text).not.toContain("All Cancers");
    expect(text).toContain("Cancer of the Salivary Gland");
    expect(text).toMatch(/38 CFR 3\.311/);
    expect(text).toMatch(/can still claim/);
  });

  it("does not list bronchiectasis under burn pits", () => {
    render(<PACTActNavigator onClose={() => {}} />);
    clickButton("Burn Pit");
    clickButton("Iraq");
    expect(document.body.textContent).not.toMatch(/Bronchiectasis/);
    expect(document.body.textContent).toContain("Emphysema");
  });
});

describe("PACT Act Navigator results banner", () => {
  const banner = () =>
    document.querySelector("h3.text-2xl").parentElement.textContent;

  it("does not credit the PACT Act for type 2 diabetes", () => {
    runNavigator({
      exposure: "Agent Orange",
      place: "Thailand",
      dates: { start: "1970-01", end: "1970-12" },
      conditions: ["Diabetes Mellitus Type 2"],
    });
    expect(banner()).toContain("1 Presumptive Condition Found!");
    expect(banner()).not.toContain("PACT Act");
  });

  it("does not credit the PACT Act for Camp Lejeune kidney cancer or Gulf War fibromyalgia", () => {
    runNavigator({
      exposure: "Camp Lejeune",
      place: "Camp Lejeune, NC",
      dates: { start: "1970-01", end: "1970-12" },
      conditions: ["Kidney Cancer"],
    });
    expect(banner()).toContain("Found!");
    expect(banner()).not.toContain("PACT Act");
    cleanup();
    runNavigator({
      exposure: "Gulf War",
      place: "Iraq",
      dates: { start: "1995-01", end: "1995-12" },
      conditions: ["Fibromyalgia"],
    });
    expect(banner()).toContain("Found!");
    expect(banner()).not.toContain("PACT Act");
  });

  it("credits the PACT Act when every result was added by it", () => {
    runNavigator({
      exposure: "Burn Pit",
      place: "Iraq",
      dates: { start: "2005-01", end: "2005-12" },
      conditions: ["Emphysema"],
    });
    expect(banner()).toContain("under the PACT Act");
  });

  it("says the PACT Act added some when only some were", () => {
    runNavigator({
      exposure: "Agent Orange",
      place: "Thailand",
      dates: { start: "1970-01", end: "1970-12" },
      conditions: ["Diabetes Mellitus Type 2", "High Blood Pressure"],
    });
    expect(banner()).toContain("2 Presumptive Conditions Found!");
    expect(banner()).toContain("The PACT Act added some of these conditions");
    expect(banner()).not.toContain("under the PACT Act");
  });
});

describe("PACT Act Navigator at Enewetak Atoll", () => {
  const enewetak = (dates) =>
    runNavigator({
      exposure: "Radiation",
      place: "Enewetak Atoll",
      dates,
      conditions: ["Cancer of the Thyroid"],
    });

  it("finds a garrison veteran of 1952, whom a single 1977-1980 window refused", () => {
    const text = enewetak({ start: "1952-01", end: "1952-06" });
    expect(text).toMatch(/1 Presumptive Condition Found!/);
    expect(text).toContain("Garrison or maintenance forces on Eniwetok");
    expect(text).not.toMatch(/outside VA's dates/);
  });

  it("does not refuse a veteran who served during a test period", () => {
    const text = enewetak({ start: "1952-11", end: "1952-12" });
    expect(text).toContain("Operation IVY");
    expect(text).toMatch(/VA decides this from your records/);
    expect(text).not.toMatch(/No Presumptive Conditions Found/);
    expect(text).not.toMatch(/Presumptive Condition Found!/);
  });

  it("sends a veteran whose dates match no listed activity to VA, not to 'not presumptive'", () => {
    const text = enewetak({ start: "1965-01", end: "1965-12" });
    expect(text).toMatch(/do not match the activities VA lists/);
    expect(text).toMatch(/Ask VA or an accredited representative/);
    expect(text).not.toMatch(/No Presumptive Conditions Found/);
    expect(text).not.toMatch(/not presumptive/i);
    expect(text).toMatch(/1 Condition on VA's Presumptive List/);
  });

  it("shows the gaseous diffusion plant limits on the card and in the result", () => {
    render(<PACTActNavigator onClose={() => {}} />);
    clickButton("Radiation");
    const card = findButton("Gaseous diffusion plants");
    expect(card.textContent).toMatch(/250 days before February 1, 1992/);
    expect(card.textContent).toMatch(/Special Exposure Cohort/);
    expect(card.textContent).not.toMatch(/longshore/i);
    fireEvent.click(card);
    clickButton("Cancer of the Thyroid");
    click("Check Presumptive Status");
    const text = document.body.textContent.replace(/\s+/g, " ");
    expect(text).toMatch(/250 days before February 1, 1992/);
    expect(text).toMatch(/Special Exposure Cohort/);
  });
});

describe("PACT Act Navigator layout and header", () => {
  it("keeps white header text at 4.5:1 or better on both ends of the gradient", () => {
    const tailwind = {
      "amber-700": "#b45309",
      "orange-700": "#c2410c",
      "amber-600": "#d97706",
      "orange-600": "#ea580c",
    };
    const channel = (v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (hex) => {
      const n = parseInt(hex.slice(1), 16);
      return (
        0.2126 * channel(n >> 16) +
        0.7152 * channel((n >> 8) & 255) +
        0.0722 * channel(n & 255)
      );
    };
    const againstWhite = (hex) => 1.05 / (luminance(hex) + 0.05);

    render(<PACTActNavigator onClose={() => {}} onReportBug={() => {}} />);
    const title = document.getElementById("pact-act-navigator-title");
    const header = title.closest(".bg-gradient-to-r");
    const stops = [...header.className.matchAll(/(?:from|to)-([a-z]+-\d+)/g)];
    expect(stops).toHaveLength(2);
    for (const [, name] of stops) {
      expect(tailwind[name], name).toBeDefined();
      expect(againstWhite(tailwind[name]), name).toBeGreaterThanOrEqual(4.5);
    }
    for (const text of [
      screen.getByText("Presumptive Condition Checker"),
      screen.getByText("Bug?").closest("button"),
    ]) {
      expect(text.className).toMatch(/\btext-white\b/);
    }
  });

  it("lets the From and To month boxes shrink so they fit a 390 px phone", () => {
    render(<PACTActNavigator onClose={() => {}} />);
    clickButton("Burn Pit");
    clickButton("Iraq");
    for (const input of document.querySelectorAll('input[type="month"]')) {
      expect(input.className).toContain("min-w-0");
      expect(input.parentElement.className).toContain("min-w-0");
    }
  });
});
