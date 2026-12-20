/**
 * The sentence under "Presumptive Conditions" must agree with the conditions
 * VA sets for the place. For the gaseous diffusion plants, Amchitka and the
 * Enewetak tests, dates alone are not enough. All dates are invented.
 */
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PACTActNavigator from "../../components/PACTActNavigator.jsx";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const label = (button) => button.textContent.replace(/^[^A-Za-z0-9]+/, "");
const findButton = (name) =>
  screen.getAllByRole("button").find((b) => label(b).startsWith(name));
const clickButton = (name) => fireEvent.click(findButton(name));

function sentenceUnderPresumptiveHeading({ exposure, place, dates }) {
  render(<PACTActNavigator onClose={() => {}} />);
  clickButton(exposure);
  clickButton(place);
  if (dates) {
    const [from, to] = document.querySelectorAll('input[type="month"]');
    fireEvent.change(from, { target: { value: dates.start } });
    fireEvent.change(to, { target: { value: dates.end } });
  }
  clickButton("Cancer of the Thyroid");
  fireEvent.click(
    screen.getByText("Check Presumptive Status", { exact: false }),
  );
  const heading = screen
    .getAllByRole("heading", { level: 4 })
    .find((h) => /Presumptive Conditions \(\d+\)/.test(h.textContent));
  return heading.nextElementSibling.textContent.replace(/\s+/g, " ");
}

const ALWAYS = /if your dates fall inside VA's dates/;

describe("the sentence under Presumptive Conditions", () => {
  it("says the gaseous diffusion plants depend on the days and the job, not only on dates", () => {
    const text = sentenceUnderPresumptiveHeading({
      exposure: "Radiation",
      place: "Gaseous diffusion plants",
      dates: { start: "1985-01", end: "1985-12" },
    });
    expect(text).not.toMatch(ALWAYS);
    expect(text).toMatch(/not only on (your )?dates/i);
    expect(text).toMatch(/number of days you were on the grounds and your job/);
    expect(text).toMatch(/VA decides this from your records/);
  });

  it("says Amchitka depends on duties and exposure", () => {
    const text = sentenceUnderPresumptiveHeading({
      exposure: "Radiation",
      place: "Amchitka Island",
      dates: { start: "1971-01", end: "1971-12" },
    });
    expect(text).not.toMatch(ALWAYS);
    expect(text).toMatch(/your duties and your exposure to radiation/);
  });

  it("says the Enewetak test periods need onsite participation", () => {
    const text = sentenceUnderPresumptiveHeading({
      exposure: "Radiation",
      place: "Enewetak Atoll",
      dates: { start: "1952-11", end: "1952-12" },
    });
    expect(text).not.toMatch(ALWAYS);
    expect(text).toMatch(/onsite/i);
    expect(text).toMatch(/VA decides this from your records/);
  });

  it("sends a veteran whose Enewetak dates match no listed activity to VA", () => {
    const text = sentenceUnderPresumptiveHeading({
      exposure: "Radiation",
      place: "Enewetak Atoll",
      dates: { start: "1965-01", end: "1965-12" },
    });
    expect(text).not.toMatch(ALWAYS);
    expect(text).toMatch(/do not match/i);
    expect(text).toMatch(/Ask VA or an accredited representative/);
  });

  it("keeps the plain sentence when the dates fall inside a place VA sets only by date", () => {
    const text = sentenceUnderPresumptiveHeading({
      exposure: "Radiation",
      place: "Palomares",
      dates: { start: "1966-06", end: "1966-08" },
    });
    expect(text).toMatch(/no nexus letter required/i);
    expect(text).not.toMatch(ALWAYS);
  });
});
