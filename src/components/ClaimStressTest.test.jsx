/**
 * VIS1-06: the War Game checks text with fixed rules and calls no AI, so it
 * must not ask for one, and its Run button must say why it is off.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "../contexts/LanguageContext";
import ClaimStressTest from "./ClaimStressTest";
import HomeFeatureCards from "../features/home-cta/HomeFeatureCards";
import { TOOLKIT_CATEGORIES } from "../data/toolkitData";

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
