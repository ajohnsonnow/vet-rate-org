/**
 * The urgent badge is white text on red-600 (4.83:1). Pulsing its opacity makes
 * axe-core 4.14 score a blended mid-pulse colour (3.63:1), which fails the 4.5:1
 * floor on every run, so the badge must stay steady.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import LegislativeWatchdog from "../../components/LegislativeWatchdog";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        generatedAt: new Date().toISOString(),
        alerts: [
          {
            id: "2099-00001",
            title: "A made-up urgent rule",
            type: "final_rule",
            status: "active",
            publicationDate: "2026-12-01",
            commentDeadline: null,
            summary: "A made-up summary.",
            link: "https://www.federalregister.gov/d/2099-00001",
            source: "Federal Register",
            urgency: "high",
          },
        ],
      }),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Legislative Watchdog urgent badge", () => {
  it("shows URGENT without an animation class", async () => {
    render(<LegislativeWatchdog onClose={() => {}} />);
    const badges = await screen.findAllByText(/URGENT/);
    expect(badges.length).toBeGreaterThan(0);
    badges.forEach((badge) => {
      expect(badge.className).toContain("bg-red-600");
      expect(badge.className).not.toMatch(/\banimate-/);
    });
  });
});
