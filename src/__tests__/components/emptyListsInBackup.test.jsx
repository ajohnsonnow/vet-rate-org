/**
 * With Replace, an empty list in a backup empties the device's list. The
 * veteran has to see that before confirming, and see it apart from a backup
 * that has no such list at all.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { RestoreBackupDialog } from "../../components/RestoreBackupDialog";
import { createFakeIndexedDB } from "../helpers/fakeIndexedDB";
import { contrastOf } from "../helpers/themeContrast";

vi.mock("idb-keyval", () => import("../helpers/fakeKeyval"));

const DEVICE = {
  vet_rate_saved_claims: '[{"id":"a"},{"id":"b"}]',
  vet_rate_saved_forms: '[{"id":"f"}]',
  vet_rate_statements: '{"a":{"text":"one"},"b":{"text":"two"}}',
  vet_rate_claim_navigator_claims: '{"version":1,"claims":[{"id":"n"}]}',
  vet_rate_service_history:
    '{"branch":"Army","awards":[{"name":"x"},{"name":"y"}],"deployments":[]}',
  vet_rate_veteran_profile: '{"fullName":"Pat Example"}',
  vet_rate_itf_date: "2026-01-02",
  vet_rate_my_ratings: "[]",
  vet_rate_estimated_rating: "70",
  vet_rate_exam_prep_complete: "true",
};

const show = (data, importMode = "replace") =>
  render(
    <RestoreBackupDialog
      pendingImport={{ schemaVersion: "1.1.0", data }}
      importMode={importMode}
      setPendingImport={() => {}}
      setStatus={() => {}}
    />,
  );

const warning = () => screen.queryByRole("group", { name: /empty list/i });
const emptied = () =>
  within(warning())
    .getAllByRole("listitem")
    .map((item) => item.textContent);

const ready = () =>
  waitFor(() =>
    expect(screen.getByRole("button", { name: "Replace All" })).toBeEnabled(),
  );

beforeEach(() => {
  window.indexedDB = createFakeIndexedDB().indexedDB;
  for (const [key, value] of Object.entries(DEVICE)) {
    localStorage.setItem(key, value);
  }
});

afterEach(() => {
  localStorage.clear();
  delete window.indexedDB;
});

describe("Replace with an empty list in the backup", () => {
  it("names each list and how many items on this device go", async () => {
    show({
      vet_rate_saved_claims: "[]",
      vet_rate_saved_forms: '[{"id":"g"}]',
      vet_rate_statements: "{}",
      vet_rate_claim_navigator_claims: '{"version":1,"claims":[]}',
      vet_rate_service_history: '{"branch":"Army","awards":[]}',
      vet_rate_veteran_profile: "{}",
      vet_rate_itf_date: "",
      vet_rate_my_ratings: "[]",
    });
    await ready();
    expect(emptied()).toEqual([
      "Saved claims: 2 items will be removed",
      "Personal statements: 2 items will be removed",
      "Claim Navigator claims: 1 item will be removed",
      "Service history: 2 items will be removed",
      "Veteran profile: will be removed",
      "Intent to File date: will be removed",
    ]);
  });

  it("looks different from a backup without that list", async () => {
    show({ vet_rate_saved_claims: "[]", vet_rate_my_ratings: '[{"id":"r"}]' });
    await ready();
    expect(screen.getByText("Claims: 0 (empty list)")).toBeInTheDocument();
    expect(screen.getByText("Forms: not in this backup")).toBeInTheDocument();
    expect(screen.getByText("Ratings: 1")).toBeInTheDocument();
    expect(emptied()).toEqual(["Saved claims: 2 items will be removed"]);
  });

  it("says nothing when no list on this device is emptied", async () => {
    show({
      vet_rate_saved_claims: '[{"id":"c"}]',
      vet_rate_my_ratings: "[]",
      vet_rate_estimated_rating: "0",
      vet_rate_exam_prep_complete: "false",
    });
    await ready();
    expect(warning()).toBeNull();
  });

  it("comes before the longer text, so a phone shows it first", async () => {
    show({ vet_rate_saved_claims: "[]" });
    await ready();
    const explanation = screen.getByText(/^Replace All uses the backup/);
    expect(
      warning().compareDocumentPosition(explanation) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("says nothing with Merge, which removes nothing", () => {
    show({ vet_rate_saved_claims: "[]" }, "merge");
    expect(warning()).toBeNull();
  });

  it.each(["light", "dark"])("can be read in the %s theme", async (theme) => {
    show({ vet_rate_saved_claims: "[]" });
    await ready();
    expect(contrastOf(warning(), theme)).toBeGreaterThanOrEqual(4.5);
  });
});

it("Merge says that a service history already here gets nothing added", () => {
  show({ vet_rate_service_history: '{"branch":"Navy"}' }, "merge");
  expect(
    screen.getByText(/service history.*nothing from the backup is added/),
  ).toBeInTheDocument();
});
