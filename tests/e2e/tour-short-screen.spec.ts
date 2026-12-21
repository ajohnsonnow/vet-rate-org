import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";
import { probeControls } from "./reachable";

/**
 * A phone held sideways (844x390, 568x320) with text at 200% leaves the
 * tour's popover little room. Its Close, Back and Next buttons must still be
 * reachable by scrolling the popover, and must take a press, on every step.
 */

test.use({ reducedMotion: "reduce" });

const BUTTONS =
  ".driver-popover-close-btn, .driver-popover-prev-btn, .driver-popover-next-btn";

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

// Returns with the tour open. The first-run dialogs are skipped here: at this
// size and text size some of their own buttons are covered, and this spec is
// about the tour.
async function reachTour(page: Page): Promise<void> {
  await page.addInitScript((version) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vet_rate_last_seen_version", version);
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "html { font-size: 200% !important; }";
      document.documentElement.appendChild(style);
    });
  }, APP_VERSION);
  await page.goto("/");
  await page.locator(".driver-popover").waitFor({ timeout: 30_000 });
}

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
    (route) => route.abort(),
  );
});

for (const size of [
  { width: 844, height: 390 },
  { width: 568, height: 320 },
]) {
  test(`${size.width}x${size.height} at 200% text: Close, Back and Next can be reached and pressed on every step`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await reachTour(page);
    await page.waitForTimeout(600);

    const problems: string[] = [];
    for (let step = 1; step <= 9; step += 1) {
      await expect(page.locator(".driver-popover-progress-text")).toHaveText(
        new RegExp(`^${step}\\s+of\\s+9$`),
      );
      await page.waitForTimeout(700);

      const probes = await probeControls(page, ".driver-popover", BUTTONS);
      const seen = probes.map((p) => p.name);
      const wanted = step === 1 ? 2 : 3;
      if (probes.length !== wanted) {
        problems.push(`step ${step}: ${wanted} buttons wanted, saw ${seen}`);
      }
      for (const probe of probes) {
        if (probe.problem) {
          problems.push(`step ${step}: ${probe.name} ${probe.problem}`);
          continue;
        }
        await page
          .locator(`[data-reach-probe="${probe.index}"]`)
          .click({ trial: true, timeout: 3_000 })
          .catch((error: Error) =>
            problems.push(
              `step ${step}: ${probe.name} trial click: ${error.message.split("\n")[0]}`,
            ),
          );
      }
      if (step < 9) {
        // A press that cannot land is already in the problems; the arrow key
        // moves on so every step is reported, not only the first.
        await page
          .locator(".driver-popover-next-btn")
          .click({ timeout: 3_000 })
          .catch(() => page.keyboard.press("ArrowRight"));
      }
    }
    expect(problems).toEqual([]);

    await page.locator(".driver-popover-close-btn").click();
    await expect(page.locator(".driver-popover")).toHaveCount(0);
  });
}
