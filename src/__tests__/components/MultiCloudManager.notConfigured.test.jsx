/** A provider with no app ID in the build must not offer a sign-in that hangs. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "../../contexts/ThemeContext";
import MultiCloudManager from "../../components/MultiCloudManager";
import { contrastOf } from "../helpers/themeContrast";

const PROVIDERS = [
  ["Google Drive", "VITE_GOOGLE_DRIVE_CLIENT_ID"],
  ["Dropbox", "VITE_DROPBOX_APP_KEY"],
  ["Microsoft OneDrive", "VITE_ONEDRIVE_CLIENT_ID"],
];

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  document.documentElement.classList.remove("dark");
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const open = () =>
  render(
    <ThemeProvider>
      <MultiCloudManager onClose={() => {}} />
    </ThemeProvider>,
  );

const cardButton = (label) =>
  within(
    screen.getByRole("radio", { name: label }).closest(".rounded-lg"),
  ).getByRole("button");

// contrastOf reads the first color class it finds and skips `disabled:` ones.
const applyDisabledClasses = (button) => {
  const names = [...button.classList];
  const whenDisabled = names
    .filter((name) => name.includes("disabled:"))
    .map((name) => name.replace("disabled:", ""));
  button.className = [...whenDisabled, ...names].join(" ");
  return button;
};

const openBackupsTab = (label) => {
  fireEvent.click(screen.getByRole("radio", { name: label }));
  fireEvent.click(screen.getByRole("button", { name: /backups/i }));
};

describe.each(PROVIDERS)("%s sign-in", (label, setting) => {
  it("is turned off and labeled when its app ID is missing", () => {
    vi.stubEnv(setting, "");
    open();
    expect(cardButton(label)).toBeDisabled();
    expect(cardButton(label)).toHaveTextContent("Not Configured");
  });

  it.each(["light", "dark"])(
    "has a readable label in both places when turned off, %s theme",
    (theme) => {
      vi.stubEnv(setting, "");
      open();
      document.documentElement.classList.toggle("dark", theme === "dark");
      const contrast = (button) =>
        contrastOf(applyDisabledClasses(button), theme);
      expect(contrast(cardButton(label))).toBeGreaterThanOrEqual(4.5);
      openBackupsTab(label);
      const onTab = screen.getByRole("button", { name: /not configured/i });
      expect(contrast(onTab)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("is turned off on the backups tab when its app ID is missing", () => {
    vi.stubEnv(setting, "");
    open();
    openBackupsTab(label);
    expect(
      screen.getByRole("button", { name: /not configured/i }),
    ).toBeDisabled();
    expect(screen.queryByRole("button", { name: /connect first/i })).toBeNull();
  });

  it("is offered in both places when its app ID is set", () => {
    vi.stubEnv(setting, "fake-client");
    open();
    expect(cardButton(label)).toBeEnabled();
    expect(cardButton(label)).toHaveTextContent("Connect");
    openBackupsTab(label);
    expect(
      screen.getByRole("button", { name: /connect first/i }),
    ).toBeEnabled();
  });
});
