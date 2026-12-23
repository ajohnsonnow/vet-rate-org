/**
 * vet-rate.org receives no email, so an @vet-rate.org address shown to a
 * veteran is a message that bounces.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FEEDBACK_EMAIL } from "../utils/feedbackEmail";
import { removeQuickExitButton } from "../utils/safetyRedirect";
import { generateReportOutdatedLink } from "../utils/staleDataDetection";
import { renderBrowserWarning } from "../utils/systemCapabilityCheck";

const root = join(import.meta.dirname, "../..");
const read = (path) => readFileSync(join(root, path), "utf8");

describe("contact addresses reach a real inbox", () => {
  afterEach(() => {
    removeQuickExitButton();
    document.body.innerHTML = "";
  });

  it("the unsupported-browser page links to and shows the feedback address", () => {
    renderBrowserWarning({
      failedTests: [{ name: "x", description: "y", icon: "z" }],
    });
    const links = [...document.querySelectorAll('a[href^="mailto:"]')];

    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      `mailto:${FEEDBACK_EMAIL}`,
    ]);
    expect(links[0].textContent).toBe(FEEDBACK_EMAIL);
  });

  it("Report Outdated Info goes to the feedback address", () => {
    const href = generateReportOutdatedLink({
      conditionName: "Tinnitus",
      diagnosticCode: "6260",
    });

    expect(href.startsWith(`mailto:${FEEDBACK_EMAIL}?subject=`)).toBe(true);
  });

  it("no shipped file names an @vet-rate.org address", () => {
    const files = readdirSync(join(root, "src"), {
      recursive: true,
      withFileTypes: true,
    })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"),
      )
      .filter((path) => /\.(jsx?|tsx?|json|html)$/.test(path))
      .filter((path) => !/__tests__|\.test\./.test(path));

    expect(files.length).toBeGreaterThan(100);
    expect(
      [...files, "index.html"].filter((path) =>
        /[\w.+-]@vet-rate\.org/i.test(read(path)),
      ),
    ).toEqual([]);
  });

  it("the unsupported-browser page takes the address from a file with no other code", () => {
    // It must load in browsers that cannot parse feedbackEmail.js.
    expect(read("src/utils/systemCapabilityCheck.js")).not.toMatch(
      /from "\.\/feedbackEmail"/,
    );
    expect(read("src/config/feedbackAddress.js")).not.toMatch(/import|=>|\/u/);
  });
});
