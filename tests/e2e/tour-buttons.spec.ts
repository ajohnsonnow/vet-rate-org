import { test, expect, Page } from "@playwright/test";

/**
 * The tour's Close, Back and Next buttons are at least 44 by 44 px, so they
 * can be tapped without a miss on a phone.
 */

const dialog = (page: Page, id: string) =>
  page.locator(`[aria-labelledby="${id}"]`);

async function reachTour(page: Page): Promise<void> {
  await page.goto("/");
  await dialog(page, "splash-title").waitFor({ timeout: 20_000 });
  await dialog(page, "splash-title")
    .getByRole("button", { name: /Enter Vet-Rate/ })
    .click();
  await dialog(page, "tos-title").waitFor();
  const accept = dialog(page, "tos-title").getByRole("button", {
    name: /I Understand/,
  });
  await expect(accept).toBeEnabled({ timeout: 15_000 });
  await accept.click();
  await dialog(page, "affiliation-prompt-title").waitFor();
  await dialog(page, "affiliation-prompt-title")
    .getByRole("button", { name: /Skip/ })
    .click();
  await dialog(page, "affiliation-prompt-title").waitFor({ state: "detached" });
  await dialog(page, "whats-new-title")
    .getByRole("button", { name: /^Close/ })
    .click();
  await page.locator(".driver-popover").waitFor({ timeout: 20_000 });
}

for (const [name, viewport] of [
  ["phone", { width: 390, height: 844 }],
  ["desktop", { width: 1440, height: 900 }],
] as const) {
  test(`${name}: tour Close and Next are at least 44px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await reachTour(page);
    const sizes = await page.evaluate(() =>
      [
        ".driver-popover-close-btn",
        ".driver-popover-next-btn",
        ".driver-popover-prev-btn",
      ].flatMap((selector) => {
        const el = document.querySelector(selector);
        if (!el || getComputedStyle(el).display === "none") return [];
        const r = el.getBoundingClientRect();
        return [{ selector, width: r.width, height: r.height }];
      }),
    );
    expect(sizes.map((s) => s.selector)).toContain(".driver-popover-close-btn");
    expect(sizes.map((s) => s.selector)).toContain(".driver-popover-next-btn");
    for (const size of sizes) {
      expect(size.height, `${size.selector} height`).toBeGreaterThanOrEqual(44);
      expect(size.width, `${size.selector} width`).toBeGreaterThanOrEqual(44);
    }
  });
}
