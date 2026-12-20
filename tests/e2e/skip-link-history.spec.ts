import { test, expect } from "@playwright/test";

/**
 * "Skip to main content" moves focus and scroll without adding a history
 * entry: after Quick Exit, Back must not return to the app because of it.
 */
test("Skip to main content adds no history entry and moves focus to the main area", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vetrate-tour-completed", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
    localStorage.setItem("vet_rate_last_seen_version", "999.0.0");
  });
  await page.goto("/");
  const skip = page.locator("a.skip-link");
  await skip.waitFor({ state: "attached", timeout: 20_000 });
  await page.waitForTimeout(1500);

  const before = await page.evaluate(() => ({
    length: history.length,
    url: location.href,
  }));
  await skip.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);

  const after = await page.evaluate(() => ({
    length: history.length,
    url: location.href,
    inMain: !!document.activeElement?.closest("#main-content"),
    isMain: document.activeElement?.id === "main-content",
  }));
  expect(after.length, "history entries").toBe(before.length);
  expect(after.url, "address").toBe(before.url);
  expect(after.inMain || after.isMain, "focus is in the main area").toBe(true);
});
