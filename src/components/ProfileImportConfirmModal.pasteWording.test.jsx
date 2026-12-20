/**
 * The import review keeps its file-import wording unless the caller asks for
 * the pasted-text wording. All values are invented.
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ProfileImportConfirmModal from "./ProfileImportConfirmModal";
import { VALUE_SOURCE } from "../utils/dd214ValueSources";

afterEach(cleanup);

const props = {
  extractedData: { entryDate: "2004-06-01", branch: "Army" },
  fieldSources: {
    entryDate: VALUE_SOURCE.PARSER_CHECK,
    branch: VALUE_SOURCE.PARSER_CHECK,
  },
  fullLists: {},
  currentProfile: { entryDate: "2003-01-15" },
  onConfirm: () => {},
  onCancel: () => {},
};
const dialogText = () => document.body.textContent;

describe("ProfileImportConfirmModal wording", () => {
  it("keeps the file-import wording by default", () => {
    render(<ProfileImportConfirmModal {...props} />);
    expect(dialogText()).toMatch(/pre-selected/);
    expect(dialogText()).toMatch(/printed box/);
    expect(dialogText()).not.toContain("June 1, 2004");
  });

  it("uses calm paste wording and readable dates when asked", () => {
    render(<ProfileImportConfirmModal {...props} wording="paste" />);
    expect(dialogText()).not.toMatch(/pre-selected/);
    expect(dialogText()).not.toMatch(/printed box/);
    expect(dialogText()).toContain("June 1, 2004");
    expect(dialogText()).toContain("January 15, 2003");
  });

  it("does not show Changed when the saved date equals the read date", () => {
    render(
      <ProfileImportConfirmModal
        {...props}
        currentProfile={{ entryDate: "2004-06-01" }}
        wording="paste"
      />,
    );
    expect(dialogText()).not.toContain("Changed");
  });
});

describe("ProfileImportConfirmModal date row", () => {
  it("shows the readable date beside the imported value, not under the row", () => {
    render(<ProfileImportConfirmModal {...props} wording="paste" />);
    const [hint] = screen.getAllByTestId("import-readable-date");
    const box = screen.getByRole("textbox", { name: /Entry Date/ });
    expect(hint.textContent).toBe("June 1, 2004");
    expect(hint.parentElement.contains(box)).toBe(true);
  });

  it("reads a retyped compact date the way it will be saved", () => {
    render(<ProfileImportConfirmModal {...props} wording="paste" />);
    fireEvent.change(screen.getByRole("textbox", { name: /Entry Date/ }), {
      target: { value: "20040601" },
    });
    expect(screen.getAllByTestId("import-readable-date")[0].textContent).toBe(
      "June 1, 2004",
    );
  });
});

describe("ProfileImportConfirmModal two-digit years", () => {
  it("does not preview 3/4/48 as a date", () => {
    render(<ProfileImportConfirmModal {...props} wording="paste" />);
    fireEvent.change(screen.getByRole("textbox", { name: /Entry Date/ }), {
      target: { value: "3/4/48" },
    });
    expect(screen.queryByTestId("import-readable-date")).toBeNull();
  });
});

describe("ProfileImportConfirmModal problems", () => {
  it("shows a problem on its row until that row is edited, and a footer message", () => {
    render(
      <ProfileImportConfirmModal
        {...props}
        wording="paste"
        problems={{ entryDate: "Not a date." }}
        message="Could not save."
      />,
    );
    expect(screen.getByTestId("import-row-problem").textContent).toBe(
      "Not a date.",
    );
    expect(screen.getByTestId("import-footer-message").textContent).toBe(
      "Could not save.",
    );
    fireEvent.change(screen.getByRole("textbox", { name: /Entry Date/ }), {
      target: { value: "2004-06-02" },
    });
    expect(screen.queryByTestId("import-row-problem")).toBeNull();
  });
});
