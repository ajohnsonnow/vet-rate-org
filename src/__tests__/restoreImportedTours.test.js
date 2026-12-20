/**
 * Tours and DD-214 details saved by the import review come back with a
 * restore, field for field, and the app reads them as before.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFakeIndexedDB } from "./helpers/fakeIndexedDB";

vi.mock("idb-keyval", () => import("./helpers/fakeKeyval"));

const HISTORY = "vet_rate_service_history";
let app;

const openApp = async () => {
  vi.resetModules();
  app = {
    ...(await import("../utils/dataBackup")),
    ...(await import("../utils/veteranProfile")),
    ...(await import("../utils/servicePeriodImport")),
  };
};

const tour = (serviceStartDate, serviceEndDate, rest) => ({
  serviceStartDate,
  serviceEndDate,
  branch: "Army",
  formType: "DD214",
  ...rest,
});

function saveTwoTours() {
  const options = { sourceDocument: "first.pdf", confidence: 60 };
  const id = app.addImportedServicePeriod(
    tour("2001-01-02", "2005-01-01"),
    options,
  );
  app.addImportedServicePeriod(
    tour("2008-03-04", "2012-05-06", { rank: "SSG" }),
    { ...options, sourceDocument: "second.pdf" },
  );
  app.fillEmptyServicePeriodFields(id, {
    reentryCode: "1",
    narrativeReason: "Completion of service",
  });
  app.saveDD214Data({
    fullName: "Pat Example",
    entryDate: "2001-01-02",
    separationDate: "2005-01-01",
  });
}

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  localStorage.clear();
  const idb = createFakeIndexedDB();
  window.indexedDB = idb.indexedDB;
  await openApp();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
});

it.each([
  ["Replace over another tour", false],
  ["Merge on an empty device", true],
])("%s", async (_name, merge) => {
  saveTwoTours();
  const saved = localStorage.getItem(HISTORY);
  const before = app.getServiceHistory();
  expect(before.servicePeriods).toHaveLength(2);
  expect(before.servicePeriods[0]).toMatchObject({ reentryCode: "1" });
  const backup = JSON.parse(JSON.stringify(await app.createFullBackup()));

  localStorage.clear();
  if (!merge) {
    app.addImportedServicePeriod(tour("1990-01-02", "1994-01-01"), {});
  }
  expect((await app.restoreBackup(backup, { merge })).success).toBe(true);
  expect(JSON.parse(localStorage.getItem(HISTORY))).toEqual(JSON.parse(saved));

  await openApp();
  expect(app.getServiceHistory()).toEqual(before);
  app.saveDD214Data({ fullName: "", rank: "SSG" });
  expect(app.getServiceHistory().dd214Data).toMatchObject({
    fullName: "Pat Example",
    rank: "SSG",
  });
  expect(app.getServiceHistory().servicePeriods).toHaveLength(2);
});
