/**
 * VIS1-06: the War Game checks text with fixed rules and calls no AI, so it
 * must not ask for one, and its Run button must say why it is off.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { LanguageProvider } from "../contexts/LanguageContext";
import ClaimStressTest from "./ClaimStressTest";
import HomeFeatureCards from "../features/home-cta/HomeFeatureCards";
import { TOOLKIT_CATEGORIES } from "../data/toolkitData";
import {
  saveClaim,
  getSavedClaims,
  saveStatement,
} from "../utils/claimsStorage";

vi.mock("../utils/unifiedAIService", async (importOriginal) => ({
  ...(await importOriginal()),
  isAnyAIAvailable: () => false,
}));

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.classList.remove("modal-open");
});

const openWarGame = () =>
  render(
    <LanguageProvider>
      <ClaimStressTest onClose={() => {}} />
    </LanguageProvider>,
  );
const runButton = () =>
  screen.getByRole("button", { name: /run red team analysis/i });

describe("The War Game says what it is", () => {
  it("does not claim to use AI or point at a button it lacks", () => {
    openWarGame();
    const dialog = screen.getByRole("dialog");
    expect(dialog).not.toHaveTextContent(/AI Required|AI Status button/);
    expect(screen.getByRole("heading", { level: 2 })).not.toHaveTextContent(
      /\bAI\b/,
    );
    expect(dialog).toHaveTextContent(/does not use AI/);
  });

  it("greys out Run and says why until there is text", () => {
    openWarGame();
    expect(runButton()).toBeDisabled();
    expect(runButton()).toHaveAccessibleDescription(/paste or load/i);
    expect(runButton().className).not.toMatch(/bg-red-/);

    fireEvent.change(screen.getByPlaceholderText(/paste your claim text/i), {
      target: { value: "My knee has hurt since service." },
    });
    expect(runButton()).toBeEnabled();
    expect(runButton().className).toMatch(/bg-red-/);
    expect(screen.queryByText(/paste or load/i)).not.toBeInTheDocument();
  });

  it("still shows weaknesses, questions and next steps after a run", () => {
    vi.useFakeTimers();
    openWarGame();
    fireEvent.change(screen.getByPlaceholderText(/paste your claim text/i), {
      target: { value: "My knee has hurt since service." },
    });
    fireEvent.click(runButton());
    // No timer is advanced: the check is as quick as the rules it runs.
    expect(screen.getByText(/weaknesses detected/i)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent(/practice/i);
  });

  it("is not sold as AI on the home page or in the toolkit list", () => {
    render(
      <LanguageProvider>
        <HomeFeatureCards />
      </LanguageProvider>,
    );
    const card = screen.getByRole("heading", { name: "The War Game" })
      .parentElement.parentElement.parentElement;
    expect(card).toHaveTextContent(/stress test my claim/i);
    expect(card).not.toHaveTextContent(/\bAI\b/);

    const entry = JSON.stringify(TOOLKIT_CATEGORIES).match(
      /\{"name":"The War Game"[^}]*\}/,
    )[0];
    expect(entry).not.toMatch(/\bAI\b/);
  });
});

describe("The War Game loads a saved statement as text", () => {
  const loadFirstClaim = () => {
    openWarGame();
    fireEvent.click(screen.getByRole("button", { name: /my packet/i }));
    const section = screen.getByText(/saved claims/i).parentElement;
    fireEvent.click(within(section).getAllByRole("button")[0]);
    return screen.getByPlaceholderText(/paste your claim text/i);
  };

  it.each([
    [
      "Nexus Builder",
      { statement: "My knee has hurt since service." },
      "My knee has hurt since service.",
    ],
    [
      "the demo data",
      {
        inServiceEvent: "I hurt my knee on a march.",
        currentDiagnosis: "It still swells.",
        nexusStatement: "It began in service.",
      },
      "I hurt my knee on a march.\n\nIt still swells.\n\nIt began in service.",
    ],
  ])("from %s", (_name, saved, expected) => {
    saveClaim({ conditionName: "Knee" });
    saveStatement(getSavedClaims()[0].id, { condition: "Knee", ...saved });
    expect(loadFirstClaim()).toHaveValue(expected);
  });
});

describe("The War Game names the claims in My Packet", () => {
  // What DisabilityDetails and QuickConditionPicker save.
  const appSaved = {
    conditionName: "Tinnitus",
    diagnosticCode: "6260",
    parentCondition: null,
    status: "Drafting",
  };
  const box = () => screen.getByPlaceholderText(/paste your claim text/i);

  const listEntry = (claim) => {
    saveClaim(claim);
    openWarGame();
    fireEvent.click(screen.getByRole("button", { name: /my packet/i }));
    const section = screen.getByText(/saved claims/i).parentElement;
    return within(section).getAllByRole("button")[0];
  };

  it("shows the name in the list, the banner and the box", () => {
    const entry = listEntry(appSaved);
    expect(entry.textContent).toBe("Tinnitus");
    fireEvent.click(entry);
    expect(screen.getByText(/loaded:/i)).toHaveTextContent("Loaded: Tinnitus");
    expect(box()).toHaveValue("Condition: Tinnitus");
  });

  it("keeps the notes a claim does have", () => {
    fireEvent.click(listEntry({ ...appSaved, notes: "Since 2010." }));
    expect(box()).toHaveValue("Condition: Tinnitus\nNotes: Since 2010.");
  });

  it("falls back to an older claim's condition field", () => {
    const entry = listEntry({ condition: "Knee", code: "5260", rating: 10 });
    expect(entry.textContent).toBe("Knee(5260)10%");
    fireEvent.click(entry);
    expect(box()).toHaveValue("Condition: Knee\nCode: 5260\nRating: 10%");
  });

  it.each([
    ["no name", {}],
    ["a name that is not text", { conditionName: { a: 1 } }],
  ])("leaves the name out cleanly for %s", (_name, claim) => {
    const entry = listEntry({ ...claim, status: "Drafting" });
    expect(entry.textContent).toBe("Unnamed claim");
    fireEvent.click(entry);
    expect(screen.getByText(/loaded:/i)).toHaveTextContent("Unnamed claim");
    expect(box()).toHaveValue("");
  });
});
