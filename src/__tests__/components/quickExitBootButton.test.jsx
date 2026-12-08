/**
 * While the app loads, the pre-boot shows its own Quick Exit button. The app's
 * QuickExitButton replaces it the moment it mounts: never two at rest.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import QuickExitButton from "../../components/QuickExitButton";
import {
  createQuickExitButton,
  removeQuickExitButton,
} from "../../utils/safetyRedirect";

const EXIT_BUTTONS =
  'button[aria-label="Quick exit - immediately leave this page"]';

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  removeQuickExitButton();
  vi.restoreAllMocks();
});

describe("the pre-boot button and the app's own", () => {
  it("leaves exactly one exit control once the app's button has mounted", () => {
    createQuickExitButton();
    expect(document.querySelectorAll(EXIT_BUTTONS)).toHaveLength(1);

    const { container } = render(<QuickExitButton />);

    expect(document.getElementById("vetrate-quick-exit")).toBeNull();
    expect(document.querySelectorAll(EXIT_BUTTONS)).toHaveLength(1);
    expect(container.querySelector(EXIT_BUTTONS)).not.toBeNull();
  });

  it("does the same for every variant the app renders", () => {
    for (const variant of ["subtle", "visible", "floating"]) {
      createQuickExitButton();

      const { container } = render(<QuickExitButton variant={variant} />);

      expect(document.getElementById("vetrate-quick-exit")).toBeNull();
      expect(container.querySelector(EXIT_BUTTONS)).not.toBeNull();
      cleanup();
    }
  });

  it("keeps the pre-boot button when the app's component renders no control", () => {
    createQuickExitButton();

    const { container } = render(<QuickExitButton variant="unknown" />);

    expect(container.querySelector("button")).toBeNull();
    expect(document.getElementById("vetrate-quick-exit")).not.toBeNull();
  });

  it("keeps the pre-boot button for as long as no app button has mounted", () => {
    createQuickExitButton();

    expect(document.getElementById("vetrate-quick-exit")).not.toBeNull();
  });
});
