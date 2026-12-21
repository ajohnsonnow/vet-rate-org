/**
 * Pasting a DD-214 into My Packet when service periods (tours) are already
 * saved. A paste may add a tour or leave a saved one alone; it changes a
 * saved tour only when the veteran chooses "Update the saved tour". Every
 * outcome is shown. All people and dates are invented.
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
  addImportedServicePeriod,
  addServicePeriod,
  getServiceHistory,
  upsertServicePeriod,
} from "../../utils/veteranProfile";

vi.mock("../../utils/unifiedAIService", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getAIStatus: () => ({ anyAvailable: false }),
    getDocumentAIRouting: () => ({ onDeviceReady: true }),
  };
});

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};
const { default: MyPacket } = await import("../../components/MyPacket.jsx");

const text = ({ branch, entry, separation }) =>
  [
    "DD FORM 214 CERTIFICATE OF RELEASE OR DISCHARGE FROM ACTIVE DUTY",
    "1. NAME (LAST, FIRST, MIDDLE): TESTWRIGHT, MARLOW ARTHUR",
    `2. DEPARTMENT, COMPONENT AND BRANCH: ${branch}/ACTIVE`,
    entry && `12A. DATE ENTERED ACTIVE DUTY THIS PERIOD: ${entry}`,
    separation && `12B. SEPARATION DATE THIS PERIOD: ${separation}`,
    "24. CHARACTER OF SERVICE: HONORABLE",
  ]
    .filter(Boolean)
    .join("\n");

const saveArmy = (over = {}) =>
  addImportedServicePeriod(
    {
      serviceStartDate: "2004-06-01",
      serviceEndDate: "2008-05-28",
      branch: "Army",
      characterOfService: "Honorable",
      formType: "DD214",
      ...over,
    },
    { sourceDocument: "army-dd214.pdf", confidence: 0.9 },
  );

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, "alert").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openReview(pasted) {
  render(
    <LanguageProvider>
      <VaAuthProvider>
        <MyPacket onClose={() => {}} />
      </VaAuthProvider>
    </LanguageProvider>,
  );
  fireEvent.click(screen.getByRole("tab", { name: /^Service/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Re-process/ }));
  fireEvent.change(screen.getByPlaceholderText(/Paste your DD214 text/), {
    target: { value: pasted },
  });
  fireEvent.click(screen.getByRole("button", { name: /Extract \(no AI\)/ }));
  const heading = await screen.findByText(/Review Imported Profile Data/);
  const dialog = within(heading.closest('[role="dialog"]'));
  // The rows are drawn after the heading.
  await dialog.findAllByRole("checkbox");
  return dialog;
}

const tick = (review, ...names) =>
  names.forEach((name) =>
    fireEvent.click(review.getByRole("checkbox", { name })),
  );
const confirm = (review) =>
  fireEvent.click(review.getByRole("button", { name: /Import Selected/ }));
const periods = () => getServiceHistory().servicePeriods;
const armyTour = () => periods().find((p) => p.branch === "Army");

describe("a paste with only one date", () => {
  const lone = () =>
    openReview(text({ branch: "NAVY", separation: "20150930" }));

  it("does not attach to the saved Army tour: it asks, and nothing changes until chosen", async () => {
    saveArmy();
    const review = await lone();
    tick(review, /Separation Date/, "Branch of Service");
    expect(review.getByTestId("tour-choice-panel")).toBeTruthy();
    for (const radio of review.getAllByRole("radio")) {
      expect(radio.checked).toBe(false);
    }
    confirm(review);
    expect(review.getByTestId("tour-choice-problem").textContent).toMatch(
      /Choose what to do/,
    );
    expect(review.getByText(/Review Imported Profile Data/)).toBeTruthy();
    expect(periods()).toHaveLength(1);
    expect(armyTour()).toMatchObject({
      serviceStartDate: "2004-06-01",
      serviceEndDate: "2008-05-28",
      branch: "Army",
    });
  });

  it("adds it as a separate, incomplete tour and leaves the Army tour exactly as it was", async () => {
    saveArmy();
    const before = JSON.stringify(armyTour());
    const review = await lone();
    tick(review, /Separation Date/, "Branch of Service");
    fireEvent.click(
      review.getByRole("radio", { name: /Add as a separate tour/ }),
    );
    confirm(review);
    await waitFor(() =>
      expect(screen.queryByText(/Review Imported Profile Data/)).toBeNull(),
    );
    expect(periods()).toHaveLength(2);
    expect(JSON.stringify(armyTour())).toBe(before);
    const navy = periods().find((p) => /navy/i.test(p.branch));
    expect(navy.serviceEndDate).toBe("2015-09-30");
    expect(navy.incomplete).toBe(true);
    expect(screen.getByTestId("dd214-paste-outcome").textContent).toMatch(
      /new service period was added.*only one date/i,
    );
  });

  it("does not turn an Army tour saved by an earlier paste into a Navy tour (the old silent merge did)", async () => {
    upsertServicePeriod(
      {
        serviceStartDate: "2004-06-01",
        serviceEndDate: "2008-05-28",
        branch: "Army",
        formType: "DD214",
      },
      { sourceDocument: "Pasted DD214 Text", confidence: 0.4 },
    );
    const review = await lone();
    tick(review, /Separation Date/, "Branch of Service");
    fireEvent.click(
      review.getByRole("radio", { name: /Add as a separate tour/ }),
    );
    confirm(review);
    await waitFor(() =>
      expect(screen.queryByText(/Review Imported Profile Data/)).toBeNull(),
    );
    expect(
      periods().map((p) => [p.branch, p.serviceStartDate, p.serviceEndDate]),
    ).toEqual([
      ["Army", "2004-06-01", "2008-05-28"],
      ["Navy", null, "2015-09-30"],
    ]);
  });
});

describe("a paste whose lone end date cannot update a saved tour", () => {
  it("refuses to update the Army tour with an end date before its start, and says so beside the choice", async () => {
    saveArmy();
    const review = await openReview(
      text({ branch: "ARMY", separation: "20030115" }),
    );
    tick(review, /Separation Date/);
    fireEvent.click(
      review.getByRole("radio", { name: /Update the saved tour: Army/ }),
    );
    confirm(review);
    const problem = review.getByTestId("tour-choice-problem");
    expect(problem.textContent).toMatch(/start after it ends/);
    expect(problem.textContent).toMatch(/or untick a row\./);
    expect(document.activeElement).toBe(problem);
    expect(armyTour().serviceEndDate).toBe("2008-05-28");
    expect(periods()).toHaveLength(1);
  });
});

describe("a paste whose tour starts on the same day as a saved one", () => {
  const corrected = (end) =>
    openReview(text({ branch: "ARMY", entry: "20040601", separation: end }));

  it.each([
    ["3 days later", "20080531", "2008-05-31"],
    ["a year later", "20090528", "2009-05-28"],
  ])(
    "ends %s: shows saved and new side by side and changes nothing until chosen",
    async (_n, end, iso) => {
      saveArmy();
      const review = await corrected(end);
      tick(review, /Entry Date/, /Separation Date/);
      const panel = within(review.getByTestId("tour-choice-panel"));
      expect(panel.getByText("Saved now")).toBeTruthy();
      expect(panel.getByText("New, from this review")).toBeTruthy();
      expect(
        panel.getByRole("radio", { name: /Update the saved tour/ }).checked,
      ).toBe(false);
      expect(
        panel.getByRole("radio", { name: /Add as a separate tour/ }).checked,
      ).toBe(false);
      confirm(review);
      expect(review.getByTestId("tour-choice-problem")).toBeTruthy();
      expect(armyTour().serviceEndDate).toBe("2008-05-28");

      fireEvent.click(
        panel.getByRole("radio", { name: /Update the saved tour/ }),
      );
      confirm(review);
      await waitFor(() =>
        expect(screen.queryByText(/Review Imported Profile Data/)).toBeNull(),
      );
      expect(periods()).toHaveLength(1);
      expect(armyTour().serviceEndDate).toBe(iso);
      expect(screen.getByTestId("dd214-paste-outcome").textContent).toMatch(
        /saved service period was updated.*May 28, 2008.*now/i,
      );
    },
  );

  it("adds a second tour when the veteran chooses that, and the saved one stays", async () => {
    saveArmy();
    const review = await corrected("20090528");
    tick(review, /Entry Date/, /Separation Date/);
    fireEvent.click(
      review.getByRole("radio", { name: /Add as a separate tour/ }),
    );
    confirm(review);
    await waitFor(() =>
      expect(screen.queryByText(/Review Imported Profile Data/)).toBeNull(),
    );
    expect(periods()).toHaveLength(2);
    expect(
      periods()
        .map((p) => p.serviceEndDate)
        .sort(),
    ).toEqual(["2008-05-28", "2009-05-28"]);
  });

  it("offers a hand-edited tour the same choice, and never changes it by itself", async () => {
    addServicePeriod({
      serviceStartDate: "2004-06-01",
      serviceEndDate: "2008-06-15",
      branch: "Army",
    });
    expect(periods()[0].userEdited).toBe(true);
    const review = await corrected("20080528");
    tick(review, /Entry Date/, /Separation Date/);
    expect(review.getByTestId("tour-choice-panel")).toBeTruthy();
    confirm(review);
    expect(review.getByTestId("tour-choice-problem")).toBeTruthy();
    expect(periods()[0].serviceEndDate).toBe("2008-06-15");
    fireEvent.click(
      review.getByRole("radio", { name: /Add as a separate tour/ }),
    );
    confirm(review);
    await waitFor(() =>
      expect(screen.queryByText(/Review Imported Profile Data/)).toBeNull(),
    );
    expect(periods()[0].serviceEndDate).toBe("2008-06-15");
    expect(periods()).toHaveLength(2);
  });
});

describe("a paste of a tour that is already saved", () => {
  it("is skipped, with a message in the review and after saving", async () => {
    saveArmy();
    const review = await openReview(
      text({ branch: "ARMY", entry: "20040601", separation: "20080528" }),
    );
    tick(review, /Entry Date/, /Separation Date/);
    expect(review.queryByTestId("tour-choice-panel")).toBeNull();
    expect(review.getByTestId("tour-already-saved").textContent).toMatch(
      /already saved, so it will not be added again/,
    );
    confirm(review);
    await waitFor(() =>
      expect(screen.queryByText(/Review Imported Profile Data/)).toBeNull(),
    );
    expect(periods()).toHaveLength(1);
    expect(screen.getByTestId("dd214-paste-outcome").textContent).toMatch(
      /already saved, so it was not added again/,
    );
  });
});

describe("a paste that does not take", () => {
  it("says it failed, keeps the review open and changes no saved tour", async () => {
    saveArmy();
    const before = JSON.stringify(periods());
    const review = await openReview(
      text({ branch: "NAVY", entry: "20150105", separation: "20190104" }),
    );
    tick(review, /Entry Date/, /Separation Date/);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    confirm(review);
    expect(review.getByTestId("import-footer-message").textContent).toMatch(
      /could not be saved/i,
    );
    expect(review.getByText(/Review Imported Profile Data/)).toBeTruthy();
    expect(screen.queryByTestId("dd214-paste-outcome")).toBeNull();
    vi.restoreAllMocks();
    expect(JSON.stringify(periods())).toBe(before);
  });
});

describe("a refused date is brought into view", () => {
  it("scrolls to the message and focuses it", async () => {
    saveArmy();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const review = await openReview(
      text({ branch: "NAVY", entry: "20150105", separation: "20190104" }),
    );
    tick(review, /Entry Date/);
    fireEvent.change(review.getByRole("textbox", { name: /Entry Date/ }), {
      target: { value: "3/4/48" },
    });
    confirm(review);
    const problem = review.getByTestId("import-row-problem");
    expect(problem.textContent).toMatch(/four digits/);
    expect(document.activeElement).toBe(problem);
    expect(scroll).toHaveBeenCalledWith({ block: "center" });
    delete Element.prototype.scrollIntoView;
  });
});
