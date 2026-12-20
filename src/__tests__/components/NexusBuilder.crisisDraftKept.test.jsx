/**
 * The crisis page opens over the Nexus Builder when an answer speaks of
 * present danger. Going back must hand the veteran the same statement, with
 * the line they had typed into it. Fixture text is invented.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import CrisisListener from "../../features/crisis/CrisisListener";

vi.mock("../../utils/aiStatementHelper", async (importOriginal) => ({
  ...(await importOriginal()),
  isAIAvailable: () => true,
}));
const { default: NexusBuilder } =
  await import("../../components/NexusBuilder.jsx");

const LABEL = "Statement in Support of Claim (VA Form 21-4138)";
const EDIT = "A line typed into the statement on screen.";
const statementField = () => screen.getByRole("textbox", { name: LABEL });
const next = () =>
  fireEvent.click(screen.getByRole("button", { name: /next step/i }));

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

async function enhanceWith(workImpact) {
  render(
    <LanguageProvider>
      <NexusBuilder onClose={() => {}} onSave={() => {}} condition="Tinnitus" />
      <CrisisListener />
    </LanguageProvider>,
  );
  next();
  fireEvent.change(screen.getAllByRole("textbox")[0], {
    target: { value: workImpact },
  });
  next();
  fireEvent.change(statementField(), {
    target: { value: `${statementField().value}\n\n${EDIT}` },
  });
  const typed = statementField().value;
  fireEvent.click(screen.getByRole("button", { name: /enhance with ai/i }));
  fireEvent.click(
    await screen.findByRole("button", { name: /i understand, enhance/i }),
  );
  return typed;
}

describe("Nexus Builder under the crisis page", () => {
  it("still holds the typed statement after going back", async () => {
    const typed = await enhanceWith("Some nights I want to die.");
    await screen.findByRole("alertdialog");

    fireEvent.click(
      screen.getByRole("button", {
        name: "I'm safe, go back to what I was doing",
      }),
    );

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(statementField()).toHaveValue(typed);
    expect(statementField().value).toContain("Some nights I want to die.");
    expect(statementField().value).toContain(EDIT);
  });
});
