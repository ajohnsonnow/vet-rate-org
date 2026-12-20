/**
 * A backup made by an old version, or edited by hand, can hold records with
 * parts missing. My Packet has to open with them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import { VaAuthProvider } from "../../contexts/VaAuthContext.jsx";
import { restoreBackup } from "../../utils/dataBackup";
import { getServiceHistory } from "../../utils/veteranProfile";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";

vi.mock("idb-keyval", () => import("../helpers/fakeKeyval"));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};
const { default: MyPacket } = await import("../../components/MyPacket.jsx");

const KEY = "vet_rate_service_history";

beforeEach(() => {
  localStorage.clear();
  window.indexedDB = createFakeIndexedDB().indexedDB;
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  delete window.indexedDB;
});

const openServiceTab = async () => {
  render(
    <LanguageProvider>
      <VaAuthProvider>
        <MyPacket onClose={() => {}} />
      </VaAuthProvider>
    </LanguageProvider>,
  );
  fireEvent.click(await screen.findByRole("tab", { name: /^service/i }));
};

const SPARSE = [
  ["no lists at all", { schemaVersion: 2 }],
  ["no awards", { deployments: [{ id: "d1", location: "Example Base" }] }],
  ["lists that are not lists", { awards: "none", deployments: 3 }],
  [
    "empty rows",
    { awards: [null], deployments: [null], servicePeriods: [null] },
  ],
];

describe.each(SPARSE)("a service history with %s", (_name, history) => {
  it("that is already stored opens in My Packet", async () => {
    localStorage.setItem(KEY, JSON.stringify(history));
    await openServiceTab();
    expect(screen.getAllByText(/deployments/i)[0]).toBeVisible();
  });

  it("from a backup is read without losing what it does hold", async () => {
    const result = await restoreBackup({
      schemaVersion: "1.1.0",
      exportDate: "2026-12-01T00:00:00.000Z",
      data: { [KEY]: JSON.stringify(history) },
    });
    expect(result.success).toBe(true);
    const read = getServiceHistory({ strict: true });
    expect(read.awards).toEqual([]);
    expect(read.deployments).toEqual(
      Array.isArray(history.deployments)
        ? history.deployments.filter(Boolean)
        : [],
    );
  });
});

it("tells the veteran about damaged rows in a service history", async () => {
  const result = await restoreBackup({
    schemaVersion: "1.1.0",
    exportDate: "2026-12-01T00:00:00.000Z",
    data: {
      [KEY]: '{"awards":[null,{"name":"Example Medal"}],"deployments":3}',
    },
  });
  expect(result.skipped).toEqual(["2 damaged entries that could not be read"]);
  expect(JSON.parse(localStorage.getItem(KEY))).toEqual({
    awards: [{ name: "Example Medal" }],
  });
});
