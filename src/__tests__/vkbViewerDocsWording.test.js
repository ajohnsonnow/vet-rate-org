import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Decision B: Clear All Data deletes what this site saved in the browser. The
 * published page must say that it deletes (it once read as "deletes no veteran
 * data anywhere") and must not say nothing is left, because copies outside the
 * site's storage stay.
 */
const text = readFileSync(
  join(process.cwd(), "docs/resources-tools/vkb-viewer.md"),
  "utf8",
);

describe("vkb-viewer.md Clear All Data wording (decision B)", () => {
  it("never tells a veteran the wipe deletes no data", () => {
    expect(text).not.toMatch(/deletes\s+\*\*no veteran data anywhere\*\*/);
  });

  it("states what the button deletes", () => {
    expect(text).toContain(
      "it deletes what Vet-Rate.org saved in this browser",
    );
  });

  it("does not say nothing is left, and points to what stays", () => {
    expect(text).not.toMatch(/no veteran data anywhere|every store/i);
    expect(text).toContain(
      "Downloaded files (wherever your browser saved them), cloud backups, anything already sent to an outside service and browser history stay",
    );
    expect(text).toContain("](atomic-wipe.md#what-stays)");
  });
});
