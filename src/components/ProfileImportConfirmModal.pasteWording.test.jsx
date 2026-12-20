/**
 * The import review keeps its file-import wording unless the caller asks for
 * the pasted-text wording. All values are invented.
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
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
