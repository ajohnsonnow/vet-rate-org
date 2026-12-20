import { readFileSync, readdirSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { blockedNoticeControls, dismissDisclaimer, openTool } from "./helpers";

/**
 * The 988 notice is placed inside the dialog in front. A dialog whose own
 * content does not give way pushes it off the screen, where nobody sees it, so
 * this opens every tool that listens for an `open*` event and checks that all
 * of the notice can be pressed at phone, tablet and desktop sizes.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

// Both mount only in a build with the VA API switched on.
const NOT_IN_THIS_BUILD = new Set([
  "openDemoDashboard",
  "openVaIntegrationDemo",
]);

function listenersIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf-8" })
    .filter((file) => /\.jsx?$/.test(file) && !/\.test\./.test(file))
    .flatMap((file) =>
      [
        ...readFileSync(`${folder}/${file}`, "utf-8").matchAll(
          /addEventListener\(\s*"(open[A-Z]\w+)"/g,
        ),
      ].map((match) => match[1]),
    );
}

const TOOLS = [...new Set(listenersIn("src"))]
  .filter((tool) => !NOT_IN_THIS_BUILD.has(tool))
  .sort();

const SIZES = [
  [390, 844],
  [390, 600],
  [844, 390],
  [768, 1024],
  [1440, 900],
];

const asReturningVeteran = (version: string) => {
  localStorage.setItem("vet-rate-tos-accepted", "true");
  localStorage.setItem("vet_rate_last_seen_version", version);
  localStorage.setItem("vetrate-tour-completed", "true");
  localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
  localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
};

test.describe("The 988 notice can be pressed in every tool", () => {
  for (const tool of TOOLS) {
    test(tool, async ({ page }) => {
      await page.addInitScript(asReturningVeteran, APP_VERSION);
      await page.goto("/");
      await dismissDisclaimer(page);
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await openTool(page, tool);
        await page.evaluate(() =>
          window.dispatchEvent(new CustomEvent("vetrate:crisis-resources")),
        );
        await expect
          .poll(() => blockedNoticeControls(page), {
            message: `${tool} at ${width}x${height}`,
            timeout: 3_000,
          })
          .toEqual([]);
      }
    });
  }
});
