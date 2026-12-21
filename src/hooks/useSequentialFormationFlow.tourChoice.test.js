/**
 * Muster Call's Verify & Save: a service period in the document that matches
 * a saved one is written only as the veteran chose in the review. Without a
 * choice the save stops with a plain message and nothing is written. All
 * people and dates are invented.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeIndexedDB } from "../__tests__/helpers/fakeIndexedDB";

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};

vi.stubGlobal("indexedDB", createFakeIndexedDB().indexedDB);

vi.mock("../utils/musterCallProcessor", async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    autoPopulateProfile: vi.fn(original.autoPopulateProfile),
  };
});

const { autoPopulateProfile } = await import("../utils/musterCallProcessor");
const { persistVerifiedDocument } =
  await import("./useSequentialFormationFlow");
const { addServicePeriod, getServicePeriods, updateServicePeriod } =
  await import("../utils/veteranProfile");

const extractionResult = (over = {}) => ({
  filename: "army-dd214.pdf",
  size: 2048,
  text: "",
  pageCount: 1,
  classification: { type: "service_record", confidence: 90 },
  extractedData: {
    type: "service_record",
    formType: "DD214",
    branch: "Army",
    serviceStartDate: "2004-04-12",
    serviceEndDate: "2008-04-11",
    ...over,
  },
});

const payload = (over = {}) => ({
  verifiedData: {},
  saveToVKB: true,
  updateProfile: false,
  ...over,
});

const saveHandEditedTour = () => {
  const id = addServicePeriod({
    serviceStartDate: "2004-04-12",
    serviceEndDate: "2007-01-01",
    branch: "Army",
  });
  updateServicePeriod(id, { serviceEndDate: "2007-01-02" });
  return id;
};

const saved = (id) => getServicePeriods().find((p) => p.id === id);

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("persistVerifiedDocument and a saved tour that starts the same day", () => {
  it("stops with a plain message, and writes nothing, until the veteran has chosen", async () => {
    const id = saveHandEditedTour();

    await expect(
      persistVerifiedDocument(extractionResult(), payload()),
    ).rejects.toThrow(/Choose what to do with this service period/);

    expect(getServicePeriods()).toHaveLength(1);
    expect(saved(id).serviceEndDate).toBe("2007-01-02");
  });

  it("updates the saved tour the veteran chose and says so", async () => {
    const id = saveHandEditedTour();

    const done = await persistVerifiedDocument(
      extractionResult(),
      payload({ tourChoices: { primary: { action: "update", periodId: id } } }),
    );

    expect(getServicePeriods()).toHaveLength(1);
    expect(saved(id).serviceEndDate).toBe("2008-04-11");
    expect(done.tourNotices).toHaveLength(1);
    expect(done.tourNotices[0]).toMatch(/The saved service period was updated/);
  });

  it("adds a separate tour and leaves the saved one alone when the veteran chose to add", async () => {
    const id = saveHandEditedTour();

    await persistVerifiedDocument(
      extractionResult(),
      payload({ tourChoices: { primary: { action: "add" } } }),
    );

    expect(getServicePeriods()).toHaveLength(2);
    expect(saved(id).serviceEndDate).toBe("2007-01-02");
  });

  it("rejects a choice naming a tour that is not one of the matches", async () => {
    saveHandEditedTour();

    await expect(
      persistVerifiedDocument(
        extractionResult(),
        payload({
          tourChoices: { primary: { action: "update", periodId: "gone" } },
        }),
      ),
    ).rejects.toThrow(/no longer there/);
    expect(getServicePeriods()).toHaveLength(1);
  });

  it("uses the dates the veteran corrected in the review, not only the ones read", async () => {
    const id = saveHandEditedTour();

    await persistVerifiedDocument(
      extractionResult(),
      payload({
        verifiedData: { serviceEndDate: "2009-09-09" },
        tourChoices: { primary: { action: "update", periodId: id } },
      }),
    );

    expect(saved(id).serviceEndDate).toBe("2009-09-09");
  });

  it("adds a tour nothing resembles without asking", async () => {
    const done = await persistVerifiedDocument(extractionResult(), payload());

    expect(getServicePeriods()).toHaveLength(1);
    expect(done.tourNotices).toEqual([]);
  });
});

describe("persistVerifiedDocument when a later step fails", () => {
  it("still carries the notices of the tours already written", async () => {
    saveHandEditedTour();
    autoPopulateProfile.mockRejectedValueOnce(new Error("profile stalled"));

    const failure = await persistVerifiedDocument(
      extractionResult(),
      payload({
        updateProfile: true,
        tourChoices: { primary: { action: "add" } },
      }),
    ).catch((err) => err);

    expect(failure.message).toBe("profile stalled");
    expect(getServicePeriods()).toHaveLength(2);
    expect(failure.tourNotices).toEqual([
      expect.stringMatching(/A new service period was added/),
    ]);
  });
});
