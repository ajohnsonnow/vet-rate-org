/**
 * Enter in Quick search with nothing found does nothing. It used to hand an
 * undefined condition to onConditionSelect (the app's handler reads
 * condition.code, so it threw) and close the palette.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import GlobalCommandSearch from "../../components/GlobalCommandSearch";
import { ThemeProvider } from "../../contexts/ThemeContext";

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
});

describe("GlobalCommandSearch Enter with no results", () => {
  it("selects nothing and stays open", async () => {
    const onClose = vi.fn();
    const onToolSelect = vi.fn();
    const onConditionSelect = vi.fn((condition) => condition.code);
    render(
      <ThemeProvider>
        <GlobalCommandSearch
          isOpen
          onClose={onClose}
          onToolSelect={onToolSelect}
          onConditionSelect={onConditionSelect}
        />
      </ThemeProvider>,
    );
    const input = screen.getByLabelText("Search query");
    fireEvent.change(input, { target: { value: "zzzzqqqq" } });
    await screen.findByText("No results found");

    fireEvent.keyDown(input, { key: "Enter" });

    expect(onConditionSelect).not.toHaveBeenCalled();
    expect(onToolSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("still selects the highlighted result when there is one", async () => {
    const onClose = vi.fn();
    const onToolSelect = vi.fn();
    render(
      <ThemeProvider>
        <GlobalCommandSearch
          isOpen
          onClose={onClose}
          onToolSelect={onToolSelect}
          onConditionSelect={vi.fn()}
        />
      </ThemeProvider>,
    );
    const input = screen.getByLabelText("Search query");
    fireEvent.change(input, { target: { value: "tactical" } });
    await screen.findByText("Tactical Calculator");

    fireEvent.keyDown(input, { key: "Enter" });

    expect(onToolSelect).toHaveBeenCalledWith("tactical-calculator");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
