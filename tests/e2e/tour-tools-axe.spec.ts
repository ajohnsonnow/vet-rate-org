import { test, expect, Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * While the guided tour points at the Tools entry (the header's Tools menu on a
 * wide screen, the Tools section of the menu drawer on a phone), that element
 * carries no ARIA attribute its role does not allow. driver.js marks the
 * element it highlights, and the element has to be one those marks are allowed on.
 */

test.use({ reducedMotion: "reduce" });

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

async function goToToolsStep(page: Page, targetId: string): Promise<void> {
  for (let n = 1; n < 6; n += 1) {
    await page.locator(".driver-popover-next-btn").click();
  }
  await expect(page.locator(".driver-popover-progress-text")).toHaveText(
    /^6\s+of\s+9$/,
  );
  await expect(
    page.locator(`#${targetId}.driver-active-element`),
  ).toBeVisible();
}

for (const [name, viewport, targetId] of [
  ["phone", { width: 390, height: 844 }, "tour-phone-tools"],
  ["desktop", { width: 1440, height: 900 }, "tour-tools-dropdown"],
] as const) {
  test(`${name}: the highlighted Tools target has no ARIA attribute its role disallows`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await reachTour(page);
    await goToToolsStep(page, targetId);

    // driver.js sets its marks as it highlights; the tour takes them off again.
    await expect
      .poll(
        () =>
          page.evaluate(
            (id) => document.getElementById(id)?.hasAttribute("aria-haspopup"),
            targetId,
          ),
        { message: "the highlight's popup marks come off the target" },
      )
      .toBe(false);

    const results = await new AxeBuilder({ page })
      .include(`#${targetId}`)
      .withRules(["aria-allowed-attr"])
      .analyze();
    expect(
      results.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.html.slice(0, 160)),
      })),
    ).toEqual([]);
  });
}
