/**
 * A statement never leaves the app with a square-bracket blank in it. The
 * veteran's name is filled in from the saved profile when there is one; any
 * other blank, or a name that is not saved, stops the copy or download with
 * a message that names what is still to fill in. All values are invented.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { saveVeteranProfile } from "./veteranProfile";

vi.mock("./sanitize", async (importOriginal) => ({
  ...(await importOriginal()),
  triggerBlobDownload: vi.fn(() => true),
}));
const { triggerBlobDownload } = await import("./sanitize");
const {
  UnfilledBlanksError,
  copyDraftText,
  exportFailureMessage,
  findUnfilledBlanks,
  readyForExport,
} = await import("./exportBlanks");
const { downloadDraft } = await import("./draftExport");

beforeEach(() => {
  localStorage.clear();
  triggerBlobDownload.mockClear();
});

describe("findUnfilledBlanks", () => {
  it("lists each distinct bracketed blank once, in order", () => {
    expect(
      findUnfilledBlanks("a [date it began] b [Veteran] c [date it began]"),
    ).toEqual(["[date it began]", "[Veteran]"]);
  });

  it("does not count a bare number such as a citation marker", () => {
    expect(findUnfilledBlanks("as shown [12] and [3]")).toEqual([]);
  });

  it("finds nothing in text without brackets or in no text", () => {
    expect(findUnfilledBlanks("Plain text.")).toEqual([]);
    expect(findUnfilledBlanks(undefined)).toEqual([]);
  });
});

describe("readyForExport", () => {
  it("fills the veteran's name from the saved profile, in every spelling", async () => {
    saveVeteranProfile({ firstName: "Jordan", lastName: "Faketon" });
    const ready = await readyForExport(
      "I know [Veteran]. Re: [Veteran Name]'s claim. About [Veteran's Name].",
    );
    expect(ready).toBe(
      "I know Jordan Faketon. Re: Jordan Faketon's claim. About Jordan Faketon.",
    );
  });

  it("stops and names the veteran blank when no name is saved", async () => {
    await expect(readyForExport("I know [Veteran].")).rejects.toMatchObject({
      name: "UnfilledBlanksError",
      blanks: ["[Veteran]"],
    });
  });

  it("stops and names every other blank, even when the name is filled", async () => {
    saveVeteranProfile({ firstName: "Jordan", lastName: "Faketon" });
    const error = await readyForExport(
      "[Veteran] first noticed it on [date the symptoms began] at [place].",
    ).catch((e) => e);
    expect(error).toBeInstanceOf(UnfilledBlanksError);
    expect(error.blanks).toEqual(["[date the symptoms began]", "[place]"]);
    expect(error.message).toContain("[date the symptoms began]");
    expect(error.message).toContain("[place]");
    expect(error.message).not.toContain("Jordan");
  });

  it("returns text with no blanks unchanged", async () => {
    expect(await readyForExport("All filled in.")).toBe("All filled in.");
  });

  it("shortens a very long list of blanks in the message", async () => {
    const text = Array.from({ length: 9 }, (_, i) => `[blank ${i + 1}]`).join(
      " ",
    );
    const error = await readyForExport(text).catch((e) => e);
    expect(error.blanks).toHaveLength(9);
    expect(error.message).toMatch(/and 4 more/);
  });
});

describe("exportFailureMessage", () => {
  it("uses the blanks message for a blanks error and the fallback otherwise", () => {
    const blanks = new UnfilledBlanksError(["[place]"]);
    expect(exportFailureMessage(blanks, "fallback")).toBe(blanks.message);
    expect(exportFailureMessage(new Error("x"), "fallback")).toBe("fallback");
  });
});

describe("downloadDraft and copyDraftText", () => {
  it("download starts no file while a blank is left", async () => {
    await expect(
      downloadDraft("I was at [place].", "Statement", "txt"),
    ).rejects.toBeInstanceOf(UnfilledBlanksError);
    expect(triggerBlobDownload).not.toHaveBeenCalled();
  });

  it("download writes the real name into the file", async () => {
    saveVeteranProfile({ firstName: "Jordan", lastName: "Faketon" });
    const { bytes } = await downloadDraft(
      "About [Veteran].",
      "Statement",
      "txt",
    );
    expect(new TextDecoder().decode(bytes)).toBe("About Jordan Faketon.");
  });

  it("copy writes nothing to the clipboard while a blank is left", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    await expect(copyDraftText("At [place].")).rejects.toBeInstanceOf(
      UnfilledBlanksError,
    );
    expect(writeText).not.toHaveBeenCalled();

    saveVeteranProfile({ firstName: "Jordan", lastName: "Faketon" });
    await copyDraftText("About [Veteran].");
    expect(writeText).toHaveBeenCalledWith("About Jordan Faketon.");
  });
});
