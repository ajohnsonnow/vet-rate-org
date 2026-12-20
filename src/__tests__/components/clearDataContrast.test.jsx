/** The small Clear Data button in The Bunker. WCAG 2.2 AA, both themes. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import BackupManager from "../../components/BackupManager";
import { ThemeProvider } from "../../contexts/ThemeContext";
import { contrastOf } from "../helpers/themeContrast";

vi.mock("../../utils/dbqOfflineStorage.js", () => ({
  getCacheStats: vi.fn().mockResolvedValue(null),
}));

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
});

afterEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
  delete window.matchMedia;
});

it.each(["light", "dark"])("can be read in the %s theme", async (theme) => {
  localStorage.setItem("vet-rate-theme", theme);
  render(
    <ThemeProvider>
      <BackupManager onClose={() => {}} />
    </ThemeProvider>,
  );
  const button = await screen.findByRole("button", { name: /^clear data/i });
  expect(contrastOf(button, theme)).toBeGreaterThanOrEqual(4.5);
});
