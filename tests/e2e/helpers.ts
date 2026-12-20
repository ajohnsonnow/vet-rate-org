import { expect, type Page } from "@playwright/test";

/**
 * Dismiss the DisclaimerSplash modal if it appears.
 *
 * The splash renders on first visit and has a single acknowledge button
 * with translated text (key: 'enterVetRate'). We use the dialog role
 * as the anchor to find and click whatever button is inside it.
 *
 * The interactive tree (and the splash inside it) only mounts once
 * useBootSequence's boot gate resolves (src/features/boot/useBootSequence.js),
 * so this waits for boot to settle - via #main-content attaching, which is
 * part of the same gated tree - before deciding whether the splash is even
 * there to dismiss. `isVisible({ timeout })` does not wait (Playwright
 * ignores that option on isVisible), so checking it right after goto() used
 * to race the boot gate and silently no-op every time.
 *
 * The #main-content wait is intentionally uncaught: every caller navigates
 * to the real app root, where #main-content always mounts once boot settles
 * (maintenanceMode only short-circuits to <MaintenancePage> from a resolved
 * live check, which no spec here resolves "on"). A previous version
 * swallowed this timeout, so a hung/never-booting app let every caller
 * proceed as if dismissal succeeded - a vacuous pass instead of a loud
 * failure. Do not re-add a `.catch()` here.
 */
export async function dismissDisclaimer(page: Page): Promise<void> {
  await page
    .locator("#main-content")
    .waitFor({ state: "attached", timeout: 15000 });

  const dialog = page.locator(
    '[role="dialog"][aria-labelledby="splash-title"]',
  );
  const isVisible = await dialog.isVisible().catch(() => false);
  if (!isVisible) return;

  // On mobile viewports the dialog scrolls; use JS click to bypass pointer intercepts
  await page.evaluate(() => {
    const dialog = document.querySelector(
      '[role="dialog"][aria-labelledby="splash-title"]',
    );
    if (!dialog) return;
    const buttons = dialog.querySelectorAll("button");
    const lastBtn = buttons[buttons.length - 1] as HTMLElement;
    lastBtn?.click();
  });

  // Wait for the dialog to disappear
  await dialog.waitFor({ state: "hidden", timeout: 8000 });
}

/** What lies over each link and button of the 988 notice, if anything does. */
export async function blockedNoticeControls(page: Page): Promise<string[]> {
  const notice = page.getByRole("region", { name: "Veterans Crisis Line" });
  const controls = await notice.locator("a, button").evaluateAll((all) =>
    all.map((el) => {
      const box = el.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const onTop = document.elementFromPoint(x, y);
      if (onTop && el.contains(onTop)) return "";
      const place = `"${el.textContent}" at ${Math.round(x)},${Math.round(y)}`;
      return onTop
        ? `${place} is under ${onTop.outerHTML.slice(0, 160)}`
        : `${place} is off the screen`;
    }),
  );
  return controls.length === 4
    ? controls.filter(Boolean)
    : [`the notice has ${controls.length} of its 4 controls`];
}

/** Opens a tool by its `open*` event, however late its listener mounts. */
export async function openTool(page: Page, event: string): Promise<void> {
  await expect(async () => {
    await page.evaluate(
      (name) => window.dispatchEvent(new CustomEvent(name)),
      event,
    );
    await expect(page.locator('[aria-modal="true"]').first()).toBeVisible({
      timeout: 1_500,
    });
  }).toPass();
}
