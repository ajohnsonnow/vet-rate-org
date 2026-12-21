/**
 * Muster Call's review of a document: a service period (tour) in it that
 * matches one already saved is shown with the same choice the DD-214 and My
 * Packet reviews give. Verify & Save sends nothing until the veteran has
 * chosen, and sends the choice with the rest. All people and dates are
 * invented.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import DocumentIntelligenceBriefing from "../../components/DocumentIntelligenceBriefing.jsx";
import {
  addImportedServicePeriod,
  addServicePeriod,
  getServicePeriods,
  updateServicePeriod,
} from "../../utils/veteranProfile";

vi.mock("../../utils/conflictDetector", () => ({
  detectConflicts: vi.fn().mockResolvedValue([]),
}));

vi.mock("../../utils/ocr", () => ({
  formatFileSize: (bytes) => `${bytes} bytes`,
}));

function renderBriefing(extractedData, onVerify = vi.fn()) {
  render(
    <DocumentIntelligenceBriefing
      conflicts={[]}
      extractionResult={{
        filename: "army-dd214.pdf",
        size: 1024,
        classification: { type: "service_record", confidence: 90 },
        extractedData: { type: "service_record", ...extractedData },
        pageCount: 1,
        method: "ocr",
        visionUsed: false,
        confidence: 90,
      }}
      onVerify={onVerify}
      onSkip={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  return onVerify;
}

const DOCUMENT = {
  formType: "DD214",
  branch: "Army",
  serviceStartDate: "2004-04-12",
  serviceEndDate: "2008-04-11",
};

const saveHandEditedTour = () => {
  const id = addServicePeriod({
    serviceStartDate: "2004-04-12",
    serviceEndDate: "2007-01-01",
    branch: "Army",
  });
  updateServicePeriod(id, { serviceEndDate: "2007-01-02" });
  return id;
};

async function verifyAndSave() {
  await waitFor(() => {
    expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(0);
  });
  for (const cb of screen.getAllByRole("checkbox").filter((c) => !c.checked)) {
    fireEvent.click(cb);
  }
  const button = await screen.findByRole("button", { name: /Verify & Save/ });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

beforeEach(() => {
  localStorage.clear();
});

describe("the Muster Call review of a tour that matches a saved one", () => {
  it("shows the choice, and sends nothing until the veteran has made it", async () => {
    saveHandEditedTour();
    const onVerify = renderBriefing(DOCUMENT);
    expect(await screen.findByTestId("tour-choice-panel")).toBeTruthy();

    await verifyAndSave();

    expect(await screen.findByTestId("tour-choice-problem")).toHaveTextContent(
      /Choose what to do with this service period/,
    );
    expect(onVerify).not.toHaveBeenCalled();
  });

  it("sends the choice to update the saved tour", async () => {
    const id = saveHandEditedTour();
    const onVerify = renderBriefing(DOCUMENT);
    await screen.findByTestId("tour-choice-panel");

    fireEvent.click(screen.getByLabelText(/^Update the saved tour/));
    await verifyAndSave();

    await waitFor(() => expect(onVerify).toHaveBeenCalledTimes(1));
    expect(onVerify.mock.calls[0][0].tourChoices).toEqual({
      primary: { action: "update", periodId: id },
    });
  });

  it("sends the choice to add a separate tour", async () => {
    saveHandEditedTour();
    const onVerify = renderBriefing(DOCUMENT);
    await screen.findByTestId("tour-choice-panel");

    fireEvent.click(screen.getByLabelText(/^Add as a separate tour/));
    await verifyAndSave();

    await waitFor(() => expect(onVerify).toHaveBeenCalledTimes(1));
    expect(onVerify.mock.calls[0][0].tourChoices).toEqual({
      primary: { action: "add" },
    });
  });

  it("asks nothing when no saved tour resembles the document's", async () => {
    const onVerify = renderBriefing(DOCUMENT);
    await screen.findByText(/Verify & Save/);
    expect(screen.queryByTestId("tour-choice-panel")).toBeNull();

    await verifyAndSave();

    await waitFor(() => expect(onVerify).toHaveBeenCalledTimes(1));
    expect(onVerify.mock.calls[0][0].tourChoices).toEqual({});
  });
});

describe("Verify & Save again after a save that wrote a tour", () => {
  it("asks again about a one-date tour instead of adding it a second time", async () => {
    saveHandEditedTour();
    const onVerify = vi.fn(async () => {
      addImportedServicePeriod(
        { serviceStartDate: "2004-04-12", branch: "Army" },
        { sourceDocument: "army-dd214.pdf", confidence: 0.9 },
      );
    });
    renderBriefing(
      { formType: "DD214", branch: "Army", serviceStartDate: "2004-04-12" },
      onVerify,
    );
    await screen.findByTestId("tour-choice-panel");

    fireEvent.click(screen.getByLabelText(/^Add as a separate tour/));
    await verifyAndSave();
    await waitFor(() => expect(onVerify).toHaveBeenCalledTimes(1));
    expect(getServicePeriods()).toHaveLength(2);

    await verifyAndSave();

    expect(await screen.findByTestId("tour-choice-problem")).toHaveTextContent(
      /Choose what to do with this service period/,
    );
    expect(onVerify).toHaveBeenCalledTimes(1);
  });
});

describe("Verify & Save while a save is running", () => {
  it("is disabled until the save has ended, so it cannot be sent twice", async () => {
    let finish;
    const onVerify = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    renderBriefing(DOCUMENT, onVerify);
    await verifyAndSave();
    await waitFor(() => expect(onVerify).toHaveBeenCalledTimes(1));

    const button = screen.getByRole("button", { name: "Saving, please wait" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onVerify).toHaveBeenCalledTimes(1);

    finish();
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveAccessibleName(/Verify & Save/);
  });
});

describe("Verify & Save clicked twice before the screen has updated", () => {
  it("sends the save once", async () => {
    const onVerify = vi.fn(() => new Promise(() => {}));
    renderBriefing(DOCUMENT, onVerify);
    await waitFor(() => {
      expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(0);
    });
    for (const cb of screen
      .getAllByRole("checkbox")
      .filter((c) => !c.checked)) {
      fireEvent.click(cb);
    }
    const button = await screen.findByRole("button", { name: /Verify & Save/ });
    await waitFor(() => expect(button).toBeEnabled());

    act(() => {
      button.click();
      button.click();
    });

    expect(onVerify).toHaveBeenCalledTimes(1);
  });
});

describe("the Muster Call review of a lone start date that cannot update the saved tour", () => {
  it("refuses the update beside the choice, and does not offer unticking a row, which would not change the dates", async () => {
    const id = saveHandEditedTour();
    const onVerify = renderBriefing({
      formType: "DD214",
      branch: "Army",
      serviceStartDate: "2012-01-01",
    });
    await screen.findByTestId("tour-choice-panel");

    fireEvent.click(screen.getByLabelText(/^Update the saved tour/));
    await verifyAndSave();

    const problem = await screen.findByTestId("tour-choice-problem");
    expect(problem).toHaveTextContent(/start after it ends/);
    expect(problem).toHaveTextContent(/add this as a separate tour/);
    expect(problem.textContent).not.toMatch(/untick/i);
    expect(onVerify).not.toHaveBeenCalled();
    expect(getServicePeriods().find((p) => p.id === id).serviceEndDate).toBe(
      "2007-01-02",
    );
  });
});
