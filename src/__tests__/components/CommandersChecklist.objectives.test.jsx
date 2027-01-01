import { describe, it, expect, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import CommandersChecklist from "../../components/CommandersChecklist";

// Under its progress bar the Mission Readiness card previews the first five
// objectives, one chip each.
describe("Mission Readiness card, objective chips", () => {
  afterEach(() => localStorage.clear());

  const chips = () =>
    screen.getAllByText(/^[○✓]/).map((chip) => chip.textContent);

  it("names each objective it previews", () => {
    render(<CommandersChecklist isEmbedded />);
    expect(chips()).toEqual([
      "○ Intent to File",
      "○ Profile",
      "○ Diagnosis",
      "○ Secondary Conditions",
      "○ Medical Records",
    ]);
  });

  it("checks off an objective that is done, and only that one", () => {
    localStorage.setItem("vet_rate_itf_status", "filed");
    render(<CommandersChecklist isEmbedded />);
    expect(chips()).toEqual([
      "✓ Intent to File",
      "○ Profile",
      "○ Diagnosis",
      "○ Secondary Conditions",
      "○ Medical Records",
    ]);
  });
});
