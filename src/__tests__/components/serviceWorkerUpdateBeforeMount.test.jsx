/**
 * The update notice and an offer made before it existed.
 *
 * The service worker is registered once the app has rendered, and another tab
 * can let a new worker take over while this one is still loading. Either way
 * `sw-update-available` can be dispatched before the notice's listener is
 * attached. serviceWorkerRegistration.js keeps the last offer for that case;
 * the notice asks for it when it mounts.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";

const registration = vi.hoisted(() => ({ pending: null }));
vi.mock("../../utils/serviceWorkerRegistration", () => ({
  pendingServiceWorkerUpdate: () => registration.pending,
}));
vi.mock("../../utils/importProgressMarker", () => ({
  readActiveImportMarker: () => null,
}));
vi.mock("../../utils/updateChecker", () => ({
  startUpdateChecker: vi.fn(),
  stopUpdateChecker: vi.fn(),
  applyUpdate: vi.fn(),
}));
vi.mock("../../utils/changelogGenerator", () => ({
  generateWhatsNewChangelog: () => null,
}));

const { useUpdateOrchestrator } =
  await import("../../features/update/useUpdateOrchestrator.jsx");

const TEXT = "A new version is ready. Reload to update.";

function Harness() {
  const { updateBanner } = useUpdateOrchestrator();
  return <div>{updateBanner}</div>;
}

const tick = (ms) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

let reload;
beforeEach(() => {
  vi.useFakeTimers();
  registration.pending = null;
  localStorage.clear();
  reload = vi.fn();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { ...window.location, reload },
  });
});
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe("an update offered before the notice mounted", () => {
  it("is shown, and Reload asks that waiting worker to take over", () => {
    const accept = vi.fn();
    registration.pending = { accept };

    render(<Harness />);

    expect(screen.getByRole("status").textContent).toContain(TEXT);
    expect(accept).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(accept).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it("is shown as a plain reload when another tab had already taken the update", () => {
    registration.pending = {};

    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("shows nothing when no offer has been made", () => {
    render(<Harness />);
    tick(10_000);
    expect(screen.queryByText(TEXT)).toBeNull();
  });

  it("gives way to an offer made after it", () => {
    const early = vi.fn();
    const later = vi.fn();
    registration.pending = { accept: early };
    render(<Harness />);

    act(() => {
      window.dispatchEvent(
        new CustomEvent("sw-update-available", { detail: { accept: later } }),
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));

    expect(later).toHaveBeenCalledTimes(1);
    expect(early).not.toHaveBeenCalled();
  });

  it("is held back like any other while a text field has focus", () => {
    const field = document.createElement("textarea");
    document.body.appendChild(field);
    field.focus();
    registration.pending = { accept: vi.fn() };

    render(<Harness />);
    expect(screen.queryByText(TEXT)).toBeNull();
    field.blur();
    tick(2000);

    expect(screen.getByText(TEXT)).toBeTruthy();
  });

  it("stays dismissed once dismissed, and never reloads by itself", () => {
    registration.pending = { accept: vi.fn() };
    render(<Harness />);

    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss update notice" }),
    );
    tick(10 * 60 * 1000);

    expect(screen.queryByText(TEXT)).toBeNull();
    expect(registration.pending.accept).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});
