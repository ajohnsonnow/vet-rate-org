import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";

/**
 * Two cards on the home screen. The Mission Readiness card previews its first
 * five objectives as chips: each chip names its objective and shows a check
 * mark once that objective is done. The Muster Call and C-File AI Analyzer
 * cards hold still: nothing on them is in progress, and an animation there
 * would run for as long as the home screen stays open.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

async function openHome(page: Page, saved: Record<string, string> = {}) {
  await page.addInitScript(
    ({ version, extra }) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", version);
      localStorage.setItem("vetrate-tour-completed", "true");
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
      for (const [key, value] of Object.entries(extra))
        localStorage.setItem(key, value);
    },
    { version: APP_VERSION, extra: saved },
  );
  await page.goto("/");
  await page.locator("#main-content").waitFor({ state: "attached" });
}

const chip = (page: Page, text: string) =>
  page.locator("#main-content").getByText(text, { exact: true });

test.describe("home screen cards", () => {
  test("Mission Readiness names the objectives it previews", async ({
    page,
  }) => {
    await openHome(page);
    for (const text of [
      "○ Intent to File",
      "○ Profile",
      "○ Diagnosis",
      "○ Secondary Conditions",
      "○ Medical Records",
    ])
      await expect(chip(page, text)).toBeVisible();
  });

  test("Mission Readiness checks off an objective that is done", async ({
    page,
  }) => {
    await openHome(page, { vet_rate_itf_status: "filed" });
    await expect(chip(page, "✓ Intent to File")).toBeVisible();
    await expect(chip(page, "○ Profile")).toBeVisible();
  });

  for (const name of ["Muster Call", "C-File AI Analyzer"]) {
    test(`the ${name} card holds still`, async ({ page }) => {
      await openHome(page);
      const heading = page
        .locator("#main-content")
        .getByRole("heading", { level: 3, name: new RegExp(`^${name}`) });
      await heading.scrollIntoViewIfNeeded();
      const running = await heading.evaluate((element) => {
        const card = element.closest(".rounded-xl");
        if (!card) throw new Error("card not found");
        return card
          .getAnimations({ subtree: true })
          .map((animation) => (animation as CSSAnimation).animationName);
      });
      expect(running).toEqual([]);
    });
  }
});
