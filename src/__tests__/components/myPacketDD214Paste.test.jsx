/**
 * Pasting a DD-214 into My Packet reads it, shows what was read, and saves
 * nothing until the veteran ticks rows and confirms. No identifier is
 * pre-ticked, and a saved value is never blanked (ADR-009). All people,
 * numbers and dates are invented.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import { VaAuthProvider } from "../../contexts/VaAuthContext.jsx";
import { getServiceHistory, saveDD214Data } from "../../utils/veteranProfile";

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};
const { default: MyPacket } = await import("../../components/MyPacket.jsx");

const PASTED = `
DD FORM 214 CERTIFICATE OF RELEASE OR DISCHARGE FROM ACTIVE DUTY
1. NAME (LAST, FIRST, MIDDLE): TESTWRIGHT, MARLOW ARTHUR
2. DEPARTMENT, COMPONENT AND BRANCH: ARMY/ACTIVE
3. SOCIAL SECURITY NUMBER: 900-12-3456
4A. GRADE, RATE OR RANK: SGT
5. DATE OF BIRTH: 19850314
11. PRIMARY SPECIALTY: 11B INFANTRYMAN
12A. DATE ENTERED ACTIVE DUTY THIS PERIOD: 20040601
12B. SEPARATION DATE THIS PERIOD: 20100531
24. CHARACTER OF SERVICE: HONORABLE
`;

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, "alert").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openReview() {
  render(
    <LanguageProvider>
      <VaAuthProvider>
        <MyPacket onClose={() => {}} />
      </VaAuthProvider>
    </LanguageProvider>,
  );
  fireEvent.click(screen.getByRole("tab", { name: /^Service/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Paste Text/ }));
  fireEvent.change(screen.getByPlaceholderText(/Paste your DD214 text/), {
    target: { value: PASTED },
  });
  fireEvent.click(screen.getByRole("button", { name: /Extract \(no AI\)/ }));
  const heading = await screen.findByText(/Review Imported Profile Data/);
  return within(heading.closest('[role="dialog"]'));
}

describe("DD-214 paste review", () => {
  it("saves nothing and ticks nothing when the review opens", async () => {
    const review = await openReview();
    expect(getServiceHistory().dd214Data).toBeNull();
    const boxes = review.getAllByRole("checkbox");
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
      expect(box.checked).toBe(false);
    }
    expect(
      review.getByRole("button", { name: /Import Selected/ }).disabled,
    ).toBe(true);
  });

  it("offers the name and date of birth unticked", async () => {
    const review = await openReview();
    expect(review.getByRole("checkbox", { name: "Full Name" }).checked).toBe(
      false,
    );
    expect(
      review.getByRole("checkbox", { name: "Date of Birth" }).checked,
    ).toBe(false);
  });

  it("cancelling leaves the saved record untouched", async () => {
    saveDD214Data({ branch: "NAVY", fullName: "SAVEDFIRST SAVEDLAST" });
    const review = await openReview();
    fireEvent.click(review.getByRole("button", { name: /Cancel/ }));
    const saved = getServiceHistory().dd214Data;
    expect(saved.branch).toBe("NAVY");
    expect(saved.fullName).toBe("SAVEDFIRST SAVEDLAST");
  });

  it("saves only the ticked row and keeps a saved name", async () => {
    saveDD214Data({ fullName: "SAVEDFIRST SAVEDLAST", mos: "92Y" });
    const review = await openReview();
    fireEvent.click(
      review.getByRole("checkbox", { name: "Branch of Service" }),
    );
    fireEvent.click(review.getByRole("button", { name: /Import Selected/ }));
    const saved = getServiceHistory().dd214Data;
    expect(saved.branch).toMatch(/army/i);
    expect(saved.fullName).toBe("SAVEDFIRST SAVEDLAST");
    expect(saved.mos).toBe("92Y");
    expect(JSON.stringify(saved)).not.toContain("TESTWRIGHT");
  });
});
