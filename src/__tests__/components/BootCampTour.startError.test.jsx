/**
 * If the tour fails to start (driver.js throws from drive()), nothing is on
 * screen to end, so Escape must keep closing dialogs. The tour's Escape guard
 * is switched on by tourActive, which therefore may only turn on once drive()
 * has succeeded.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act } from "@testing-library/react";

const { driveMock } = vi.hoisted(() => ({ driveMock: vi.fn() }));

vi.mock("driver.js", () => ({
  driver: () => ({
    drive: driveMock,
    destroy: vi.fn(),
    setSteps: vi.fn(),
    moveTo: vi.fn(),
    getActiveIndex: () => 0,
  }),
}));
vi.mock("driver.js/dist/driver.css", () => ({}));

import BootCampTour from "../../components/BootCampTour";
import { LanguageProvider } from "../../contexts/LanguageContext";

const escapeReaches = () => {
  const seen = vi.fn();
  const listener = (e) => seen(e.key);
  document.addEventListener("keydown", listener);
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  document.removeEventListener("keydown", listener);
  return seen.mock.calls.length > 0;
};

describe("BootCampTour start failure", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    localStorage.setItem("vet-rate-tos-accepted", "true");
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("leaves Escape working for dialogs when drive() throws", () => {
    driveMock.mockImplementation(() => {
      throw new Error("driver failed to start");
    });
    render(
      <LanguageProvider>
        <BootCampTour forceShow />
      </LanguageProvider>,
    );
    act(() => {
      expect(() => vi.advanceTimersByTime(2000)).toThrow(
        "driver failed to start",
      );
    });
    expect(driveMock).toHaveBeenCalled();
    expect(escapeReaches()).toBe(true);
  });

  it("shows the page footer again when drive() throws", () => {
    driveMock.mockImplementation(() => {
      throw new Error("driver failed to start");
    });
    const footer = document.createElement("footer");
    document.body.appendChild(footer);
    try {
      render(
        <LanguageProvider>
          <BootCampTour forceShow />
        </LanguageProvider>,
      );
      act(() => {
        expect(() => vi.advanceTimersByTime(2000)).toThrow(
          "driver failed to start",
        );
      });
      expect(footer.style.display).toBe("");
    } finally {
      footer.remove();
    }
  });

  it("keeps the page footer hidden while the tour is running", () => {
    driveMock.mockImplementation(() => {});
    const footer = document.createElement("footer");
    document.body.appendChild(footer);
    try {
      render(
        <LanguageProvider>
          <BootCampTour forceShow />
        </LanguageProvider>,
      );
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(footer.style.display).toBe("none");
    } finally {
      footer.remove();
    }
  });

  it("still blocks Escape from dialogs while the tour is running", () => {
    driveMock.mockImplementation(() => {});
    render(
      <LanguageProvider>
        <BootCampTour forceShow />
      </LanguageProvider>,
    );
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(driveMock).toHaveBeenCalled();
    expect(escapeReaches()).toBe(false);
  });
});
