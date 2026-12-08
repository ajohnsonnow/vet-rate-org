/**
 * What a visitor sees before the app has rendered: the loading line in
 * index.html and, on a browser too old for the app, the replacement page.
 * Both must leave room for, and carry, the Quick Exit button.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { removeQuickExitButton } from "../utils/safetyRedirect";
import { renderBrowserWarning } from "../utils/systemCapabilityCheck";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

describe("index.html's loading line", () => {
  it("names the Quick Exit button in the hidden sentence, next to the panic key", () => {
    const hint = /<p id="boot-exit-hint" hidden>([^<]*)<\/p>/.exec(html);

    expect(hint).not.toBeNull();
    expect(hint[1]).toBe(
      "To leave this site quickly, use the Quick Exit button or press the Escape key three times.",
    );
  });

  it("starts the text below the button, from 320px up to any width", () => {
    const rule = /\.boot-status \{[^}]*\}/.exec(html)[0];

    expect(rule).toMatch(
      /padding:\s*calc\(4\.5rem \+ env\(safe-area-inset-top, 0px\)\) 1\.25rem 2rem/,
    );
  });
});

describe("the page for a browser the app cannot run in", () => {
  afterEach(() => {
    removeQuickExitButton();
    vi.restoreAllMocks();
  });

  it("carries a Quick Exit button of its own, since writing the page replaces the loading one", () => {
    vi.spyOn(console, "log").mockImplementation(() => {});

    renderBrowserWarning({ failedTests: [] });

    const buttons = document.querySelectorAll("#vetrate-quick-exit");
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe("Quick Exit");
    expect(document.getElementById("vetrate-quick-exit-style")).not.toBeNull();
  });
});
