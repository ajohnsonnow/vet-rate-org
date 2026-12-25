/**
 * The PACT Act Navigator's support card and Luna's note appear only when a
 * chosen condition is on VA's presumptive list for the place, and neither may
 * promise a grant or a saving the tool cannot know. All dates are invented.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import PACTActNavigator from "../../components/PACTActNavigator.jsx";

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const label = (button) => button.textContent.replace(/^[^A-Za-z0-9]+/, "");
const clickButton = (name) =>
  fireEvent.click(
    screen.getAllByRole("button").find((b) => label(b).startsWith(name)),
  );

function runKoreanDmz({ from, to }) {
  render(<PACTActNavigator onClose={() => {}} />);
  clickButton("Agent Orange");
  clickButton("Korean DMZ");
  const [start, end] = document.querySelectorAll('input[type="month"]');
  fireEvent.change(start, { target: { value: from } });
  fireEvent.change(end, { target: { value: to } });
  clickButton("Bladder Cancer");
  fireEvent.click(
    screen.getByText("Check Presumptive Status", { exact: false }),
  );
  act(() => vi.advanceTimersByTime(2500));
}

const supportCard = () =>
  screen.queryByText(/This database took months to compile/);
const lunaNote = () => document.querySelector(".luna-toast");

describe("the support card and Luna's note on the results page", () => {
  it("appear when a condition is presumptive, and name it", () => {
    runKoreanDmz({ from: "1968-09", to: "1969-06" });
    expect(supportCard()).not.toBeNull();
    expect(lunaNote().textContent).toContain("Bladder Cancer");
  });

  it("stay away when the dates are outside VA's window", () => {
    runKoreanDmz({ from: "1990-01", to: "1991-01" });
    expect(screen.getAllByText(/outside VA's dates/).length).toBeGreaterThan(0);
    expect(supportCard()).toBeNull();
    expect(lunaNote()).toBeNull();
  });

  it("promise neither a saving nor a grant", () => {
    runKoreanDmz({ from: "1968-09", to: "1969-06" });
    const card = supportCard().parentElement.textContent;
    const words = `${card} ${lunaNote().textContent}`;
    expect(words).not.toMatch(/\$\d|just saved|MUST grant|qualifies as/);
    expect(words).toMatch(/VA (still )?decides/);
  });
});
