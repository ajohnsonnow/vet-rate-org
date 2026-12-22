/**
 * The tab rows in the Tactical Calculator and the Symptom Logger are real
 * tabs: a tablist of tab buttons with aria-selected, a roving tab stop,
 * arrow-key movement and a panel that the selected tab names.
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import SymptomLogger from "../../components/SymptomLogger.jsx";
import TacticalCalculator from "../../components/TacticalCalculator.jsx";

vi.mock("../../utils/veteranContextProvider", async (importOriginal) => ({
  ...(await importOriginal()),
  getVeteranAIContext: vi.fn().mockResolvedValue(""),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.body.classList.remove("modal-open");
});

function renderWithLanguage(node) {
  return render(<LanguageProvider>{node}</LanguageProvider>);
}

function checkTabs(tabs) {
  expect(tabs.length).toBeGreaterThan(1);
  const selected = tabs.filter(
    (t) => t.getAttribute("aria-selected") === "true",
  );
  expect(selected).toHaveLength(1);
  for (const tab of tabs) {
    expect(tab.tabIndex).toBe(tab === selected[0] ? 0 : -1);
  }
  const panel = screen.getByRole("tabpanel");
  expect(panel.getAttribute("aria-labelledby")).toBe(selected[0].id);
  expect(selected[0].getAttribute("aria-controls")).toBe(panel.id);
}

function arrowThrough(tabs) {
  const last = tabs.length - 1;
  fireEvent.keyDown(tabs[0], { key: "Home" });
  expect(document.activeElement).toBe(tabs[0]);
  expect(tabs[0].getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(tabs[0], { key: "ArrowLeft", altKey: true });
  expect(document.activeElement).toBe(tabs[0]);
  expect(tabs[0].getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
  expect(document.activeElement).toBe(tabs[1]);
  expect(tabs[1].getAttribute("aria-selected")).toBe("true");
  expect(tabs[0].getAttribute("aria-selected")).toBe("false");
  expect(screen.getByRole("tabpanel").getAttribute("aria-labelledby")).toBe(
    tabs[1].id,
  );
  fireEvent.keyDown(tabs[1], { key: "End" });
  expect(document.activeElement).toBe(tabs[last]);
  fireEvent.keyDown(tabs[last], { key: "ArrowRight" });
  expect(document.activeElement).toBe(tabs[0]);
  fireEvent.keyDown(tabs[0], { key: "ArrowLeft" });
  expect(document.activeElement).toBe(tabs[last]);
}

describe("tab rows", () => {
  it("Tactical Calculator exposes a tablist with arrow-key movement", async () => {
    renderWithLanguage(
      <TacticalCalculator
        onClose={() => {}}
        onReportBug={() => {}}
        capSimulatorResults={[]}
        onClearCapResults={() => {}}
      />,
    );
    await screen.findByRole("dialog");
    const list = screen.getByRole("tablist");
    expect(list.getAttribute("aria-label")).toBeTruthy();
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(5);
    checkTabs(tabs);
    arrowThrough(tabs);
  });

  it("Symptom Logger exposes a tablist with arrow-key movement", async () => {
    renderWithLanguage(<SymptomLogger onClose={() => {}} />);
    await screen.findByRole("dialog");
    expect(screen.getByRole("tablist").getAttribute("aria-label")).toBeTruthy();
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    checkTabs(tabs);
    arrowThrough(tabs);
  });
});
