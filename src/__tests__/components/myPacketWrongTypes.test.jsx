/**
 * A backup edited by hand can hold the right kind of container with the wrong
 * kind of value inside: a claim named by a number, a statement that is text, a
 * rating whose name is a record. Import keeps what it can read, and My Packet
 * has to open and list the rest. All values are invented.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import { VaAuthProvider } from "../../contexts/VaAuthContext.jsx";
import { restoreBackup } from "../../utils/dataBackup";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";

vi.mock("idb-keyval", () => import("../helpers/fakeKeyval"));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));

globalThis.DOMMatrix ??= class DOMMatrix {};
globalThis.Path2D ??= class Path2D {};
globalThis.ImageData ??= class ImageData {};
const { default: MyPacket } = await import("../../components/MyPacket.jsx");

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

const restore = async (data) => {
  const result = await restoreBackup({
    schemaVersion: "1.1.0",
    exportDate: "2026-12-01T00:00:00.000Z",
    data,
  });
  expect(result.success).toBe(true);
  return result;
};

const openTab = async (id) => {
  render(
    <LanguageProvider>
      <VaAuthProvider>
        <MyPacket onClose={() => {}} />
      </VaAuthProvider>
    </LanguageProvider>,
  );
  fireEvent.click(
    await screen.findByRole("tab", { name: new RegExp(`^${id}`, "i") }),
  );
};

const CLAIMS = [
  { id: "c1", conditionName: 5, status: { a: 1 }, parentCondition: { b: 2 } },
  { id: "c2", conditionName: ["x"], diagnosticCode: { c: 3 } },
  { id: "c3", conditionName: "Tinnitus", status: "Drafting" },
  { id: "c4", conditionName: "Migraines", parentCondition: 7 },
];

describe("My Packet after a backup whose records hold wrong-typed values", () => {
  it("opens the claims tab and lists the readable claim", async () => {
    const result = await restore({
      vet_rate_saved_claims: JSON.stringify(CLAIMS),
    });
    expect(result.skipped).toEqual([
      "3 damaged entries that could not be read",
    ]);
    await openTab("claims");
    expect((await screen.findAllByText("Tinnitus")).length).toBeGreaterThan(0);
  });

  it("opens the claims tab when the statements are not records", async () => {
    const result = await restore({
      vet_rate_saved_claims: JSON.stringify(CLAIMS),
      vet_rate_statements: JSON.stringify({
        c3: "just text",
        c4: { statement: { a: 1 }, doctorNote: 5 },
        c1: null,
        c2: { statement: "Kept text", doctorNote: "Kept note" },
      }),
    });
    expect(result.skipped.join(" ")).toContain("6 damaged entries");
    expect(
      Object.keys(JSON.parse(localStorage.getItem("vet_rate_statements"))),
    ).toEqual(["c2"]);
    await openTab("claims");
    expect((await screen.findAllByText("Tinnitus")).length).toBeGreaterThan(0);
  });

  it("opens the claims tab when the statements are a list", async () => {
    await restore({
      vet_rate_saved_claims: JSON.stringify(CLAIMS),
      vet_rate_statements: JSON.stringify([{ statement: "x" }]),
    });
    await openTab("claims");
    expect((await screen.findAllByText("Tinnitus")).length).toBeGreaterThan(0);
  });

  it("opens the ratings tab and lists the readable rating", async () => {
    await restore({
      vet_rate_my_ratings: JSON.stringify([
        { id: "r1", name: { a: 1 }, rating: "abc", side: 4 },
        { id: "r2", name: ["x"], rating: { z: 1 }, bodyPart: 9 },
        { id: "r3", name: "Tinnitus", rating: 10 },
      ]),
    });
    await openTab("ratings");
    expect((await screen.findAllByText("Tinnitus")).length).toBeGreaterThan(0);
  });
});
