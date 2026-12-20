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
  waitFor,
  within,
} from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import { VaAuthProvider } from "../../contexts/VaAuthContext.jsx";
import {
  getServiceHistory,
  saveDD214Data,
  saveServiceHistory,
} from "../../utils/veteranProfile";

const ai = vi.hoisted(() => ({
  status: { anyAvailable: false },
  routing: { onDeviceReady: true },
  reply: null,
  prompts: [],
}));
vi.mock("../../utils/unifiedAIService", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getAIStatus: () => ai.status,
    getDocumentAIRouting: () => ai.routing,
    generateAI: async (prompt) => {
      ai.prompts.push(prompt);
      return ai.reply;
    },
  };
});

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
  ai.status = { anyAvailable: false };
  ai.reply = null;
  ai.prompts.length = 0;
  vi.spyOn(window, "alert").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function pasteAndExtract(buttonName) {
  render(
    <LanguageProvider>
      <VaAuthProvider>
        <MyPacket onClose={() => {}} />
      </VaAuthProvider>
    </LanguageProvider>,
  );
  return (async () => {
    fireEvent.click(screen.getByRole("tab", { name: /^Service/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Paste Text/ }));
    fireEvent.change(screen.getByPlaceholderText(/Paste your DD214 text/), {
      target: { value: PASTED },
    });
    fireEvent.click(screen.getByRole("button", { name: buttonName }));
  })();
}

async function reviewDialog() {
  const heading = await screen.findByText(/Review Imported Profile Data/);
  const dialog = heading.closest('[role="dialog"]');
  // The rows are drawn after the heading.
  await within(dialog).findAllByRole("checkbox");
  return dialog;
}

async function openReviewDialog() {
  await pasteAndExtract(/Extract \(no AI\)/);
  return reviewDialog();
}

async function openReview() {
  return within(await openReviewDialog());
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

describe("DD-214 paste review wording", () => {
  it("does not say values are pre-selected, and does not alarm on clean rows", async () => {
    const text = (await openReviewDialog()).textContent;
    expect(text).not.toMatch(/pre-selected/i);
    expect(text).not.toMatch(/printed box/i);
    expect(text).toMatch(/nothing is ticked/i);
    expect(text).toMatch(/nothing is saved until/i);
  });

  it("shows the service dates in a readable form and keeps the value as typed", async () => {
    const dialog = await openReviewDialog();
    const review = within(dialog);
    expect(dialog.textContent).toContain("June 1, 2004");
    expect(dialog.textContent).toContain("May 31, 2010");
    const entry = review.getByRole("textbox", { name: /Entry Date/ });
    expect(entry.value).toBe("2004-06-01");
  });
});

describe("DD-214 paste review dates the veteran retypes", () => {
  const tickAndType = async (value) => {
    const review = await openReview();
    fireEvent.click(review.getByRole("checkbox", { name: /Entry Date/ }));
    fireEvent.change(review.getByRole("textbox", { name: /Entry Date/ }), {
      target: { value },
    });
    return review;
  };

  it("refuses an unreadable date beside the field and saves nothing", async () => {
    const review = await tickAndType("garbage");
    fireEvent.click(
      review.getByRole("checkbox", { name: "Branch of Service" }),
    );
    fireEvent.click(review.getByRole("button", { name: /Import Selected/ }));
    const problem = review.getByTestId("import-row-problem");
    expect(problem.textContent).toMatch(/not a date/i);
    expect(problem.closest("[class*='rounded-lg']").textContent).toContain(
      "Entry Date",
    );
    expect(review.getByText(/Review Imported Profile Data/)).toBeTruthy();
    expect(getServiceHistory().dd214Data).toBeNull();
    expect(getServiceHistory().servicePeriods).toHaveLength(0);
  });

  it("hides the message once the date is corrected and then saves it", async () => {
    const review = await tickAndType("garbage");
    fireEvent.click(review.getByRole("button", { name: /Import Selected/ }));
    expect(review.getByTestId("import-row-problem")).toBeTruthy();
    fireEvent.change(review.getByRole("textbox", { name: /Entry Date/ }), {
      target: { value: "20040601" },
    });
    expect(review.queryByTestId("import-row-problem")).toBeNull();
    fireEvent.click(review.getByRole("button", { name: /Import Selected/ }));
    await waitFor(() =>
      expect(screen.queryByText(/Review Imported Profile Data/)).toBeNull(),
    );
    expect(getServiceHistory().servicePeriods[0].serviceStartDate).toBe(
      "2004-06-01",
    );
  });

  it("keeps the review open and says so when the save did not take", async () => {
    const review = await tickAndType("2004-06-01");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    fireEvent.click(review.getByRole("button", { name: /Import Selected/ }));
    expect(review.getByTestId("import-footer-message").textContent).toMatch(
      /could not be saved/i,
    );
    expect(review.getByText(/Review Imported Profile Data/)).toBeTruthy();
  });
});

describe("DD-214 paste with an AI reply", () => {
  const useAi = (reply) => {
    ai.status = { anyAvailable: true };
    ai.reply = reply;
  };
  const extractWithAi = async () => {
    await pasteAndExtract(/Extract/);
    await waitFor(() => expect(ai.prompts).toHaveLength(1));
  };

  it("does not open an empty review when the reply has nothing usable, and keeps the pasted text", async () => {
    useAi({ text: JSON.stringify({ name: "Somebody", unrelated: 5 }) });
    await extractWithAi();
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(window.alert.mock.calls[0][0]).toMatch(/nothing could be read/i);
    expect(screen.queryByText(/Review Imported Profile Data/)).toBeNull();
    expect(screen.getByPlaceholderText(/Paste your DD214 text/).value).toBe(
      PASTED,
    );
  });

  it("says the same thing when the reply is not JSON", async () => {
    useAi({ text: "I could not find a DD214 in that." });
    await extractWithAi();
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(window.alert.mock.calls[0][0]).toMatch(/nothing could be read/i);
    expect(screen.queryByText(/Review Imported Profile Data/)).toBeNull();
  });

  it("accepts an entry date written YYYYMMDD", async () => {
    useAi({ text: JSON.stringify({ entryDate: "20040601", branch: "Army" }) });
    await extractWithAi();
    const dialog = within(await reviewDialog());
    expect(dialog.getByRole("textbox", { name: /Entry Date/ }).value).toBe(
      "2004-06-01",
    );
  });
});

describe("raw text saved by older versions", () => {
  it("is removed when My Packet loads, and the other saved fields stay", async () => {
    saveDD214Data({ branch: "Navy", mos: "92Y", entryDate: "2004-06-01" });
    const history = getServiceHistory();
    history.dd214Data.extractedText =
      "SSN 900-12-3456 pasted by an older version";
    saveServiceHistory(history);
    render(
      <LanguageProvider>
        <VaAuthProvider>
          <MyPacket onClose={() => {}} />
        </VaAuthProvider>
      </LanguageProvider>,
    );
    await screen.findByRole("tab", { name: /^Service/ });
    const after = getServiceHistory().dd214Data;
    expect(after.extractedText).toBe("");
    expect(after.branch).toBe("Navy");
    expect(after.mos).toBe("92Y");
    expect(after.entryDate).toBe("2004-06-01");
  });
});
