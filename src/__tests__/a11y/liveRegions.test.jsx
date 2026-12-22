/**
 * Results and errors reach a screen reader: the condition search count, the
 * Tactical Calculator's combined rating and the Feature Request form's errors
 * each change the text of a polite status region (or a role=alert) that is
 * already on the page, and the bad field is marked invalid and described.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";

vi.mock("../../utils/featureRequestStorage", () => ({
  saveFeatureRequest: vi.fn().mockResolvedValue(undefined),
  saveFeatureToLocalStorage: vi.fn(),
  generateFeatureId: () => "FR-TEST1",
}));
vi.mock("../../utils/veteranProfile", async (importOriginal) => ({
  ...(await importOriginal()),
  getVeteranProfile: () => ({}),
}));

import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import HomeMain from "../../features/home/HomeMain.jsx";
import TacticalCalculator from "../../components/TacticalCalculator.jsx";
import FeatureRequest from "../../components/FeatureRequest.jsx";

const inApp = (ui) => <LanguageProvider>{ui}</LanguageProvider>;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  document.body.classList.remove("modal-open");
});

const searchProps = (overrides) => ({
  searchTerm: "knee",
  setSearchTerm: () => {},
  results: [],
  selectedResult: null,
  setSelectedResult: () => {},
  isLoading: false,
  error: null,
  hasSearched: true,
  setHasSearched: () => {},
  handleClearSearch: () => {},
  handleBuildStatementFromSearch: () => {},
  handleSecondaryConditionClick: () => {},
  ...overrides,
});

const result = (id, name) => ({
  id,
  name,
  diagnosticCode: "5260",
  bodySystem: "Musculoskeletal",
  ratings: [],
});

describe("condition search announcement", () => {
  it("announces the number found in a status region that was already there", () => {
    const { rerender } = render(
      inApp(<HomeMain {...searchProps({ results: [], hasSearched: false })} />),
    );
    const region = screen
      .getAllByRole("status")
      .find((node) => node.querySelector(".sr-only") !== null);
    expect(region).toBeTruthy();
    expect(region).toHaveTextContent("");

    rerender(
      inApp(
        <HomeMain
          {...searchProps({
            results: [
              result("a", "Knee strain"),
              result("b", "Knee arthritis"),
            ],
          })}
        />,
      ),
    );
    expect(region).toHaveTextContent("Search Results (2 found)");

    rerender(inApp(<HomeMain {...searchProps({ results: [] })} />));
    expect(region).toHaveTextContent("No matching disabilities found.");
  });
});

describe("Tactical Calculator combined rating announcement", () => {
  it("changes the status text when a rating is added", async () => {
    render(
      inApp(
        <TacticalCalculator
          onClose={() => {}}
          onReportBug={() => {}}
          capSimulatorResults={[]}
          onClearCapResults={() => {}}
        />,
      ),
    );
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("tab", { name: /^🧮|calculator/i }));
    const region = screen
      .getAllByRole("status")
      .find((node) => /combined/i.test(node.textContent));
    expect(region).toBeTruthy();
    expect(region).toHaveTextContent(/combined:\s*0%/i);

    fireEvent.change(screen.getByLabelText(/body part/i), {
      target: { value: "knee" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add to calculator/i }));
    expect(region).not.toHaveTextContent(/combined:\s*0%/i);
    expect(region).toHaveTextContent(/combined:\s*\d+%/i);
  });
});

describe("Feature Request errors", () => {
  function reachStep2() {
    render(inApp(<FeatureRequest onClose={() => {}} />));
    fireEvent.change(document.getElementById("feature-request-category"), {
      target: { value: "ENHANCEMENT" },
    });
    fireEvent.click(screen.getByRole("button", { name: /medium/i }));
    fireEvent.click(screen.getByRole("button", { name: /next|continue/i }));
  }

  it("marks a too-short title invalid and explains it in a live region", () => {
    reachStep2();
    const title = document.getElementById("feature-request-title-input");
    const status = screen
      .getAllByRole("status")
      .find((node) => /⚠️/.test(node.textContent));
    expect(status).toBeTruthy();
    expect(title).not.toHaveAttribute("aria-invalid", "true");

    fireEvent.change(title, { target: { value: "abc" } });
    expect(title).toHaveAttribute("aria-invalid", "true");
    const hint = document.getElementById(
      title.getAttribute("aria-describedby"),
    );
    expect(hint).toHaveTextContent("3/5");

    fireEvent.change(title, { target: { value: "A clear title" } });
    expect(title).toHaveAttribute("aria-invalid", "false");
  });

  it("announces a bad email as an alert tied to the field", () => {
    reachStep2();
    const email = document.getElementById("feature-request-email");
    expect(email).toHaveAttribute("aria-invalid", "false");

    fireEvent.change(email, { target: { value: "not-an-email" } });
    expect(email).toHaveAttribute("aria-invalid", "true");
    const alert = screen.getByRole("alert");
    expect(alert.id).toBe(email.getAttribute("aria-describedby"));
    expect(alert).toHaveTextContent(/email/i);
  });
});
