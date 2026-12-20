import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";

/**
 * Settings a person needs most are the hardest to reach on a phone: text size,
 * contrast, language, theme and helper mode lived in a header row that is
 * hidden below 768px, and the Accessibility panel ran past the bottom of a
 * laptop screen so its last controls could not be scrolled to.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

async function openApp(page: Page): Promise<void> {
  await page.addInitScript((appVersion) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vet_rate_last_seen_version", appVersion);
    localStorage.setItem("vetrate-tour-completed", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
  }, APP_VERSION);
  await page.goto("/");
  await page.locator("#main-content").waitFor({ state: "attached" });
}

const PANEL = 'section[aria-labelledby="accessibility-menu"]';

// After scrolling the panel's own scroller to its end, the last control (Reset
// to defaults) and the panel's bottom edge are both on screen.
async function lastControlOnScreen(page: Page) {
  return page.evaluate((panelSelector) => {
    const panel = document.querySelector(panelSelector) as HTMLElement;
    const scroller = [...panel.querySelectorAll("*")].find((el) => {
      const style = getComputedStyle(el);
      return (
        /(auto|scroll)/.test(style.overflowY) &&
        el.scrollHeight > el.clientHeight
      );
    }) as HTMLElement | undefined;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
    const reset = [...panel.querySelectorAll("button")].find((b) =>
      /reset to defaults/i.test(b.textContent || ""),
    ) as HTMLElement;
    const r = reset.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    return {
      innerHeight: window.innerHeight,
      resetTop: Math.round(r.top),
      resetBottom: Math.round(r.bottom),
      panelTop: Math.round(p.top),
      panelBottom: Math.round(p.bottom),
    };
  }, PANEL);
}

test.describe("phone menu at 390px", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("gives access to accessibility settings, theme, language and helper mode", async ({
    page,
  }) => {
    await openApp(page);
    await page.locator('[data-e2e-menu-trigger="mobile-drawer"]').tap();
    const drawer = page.locator('[data-e2e-menu-panel="mobile-drawer"]');
    await expect(drawer).toBeVisible();

    const theme = drawer.getByRole("button", {
      name: /switch to (dark|light)/i,
    });
    const language = drawer.getByRole("button", { name: /select language/i });
    const accessibility = drawer.getByRole("button", {
      name: /accessibility settings menu/i,
    });
    const helper = drawer.getByRole("button", {
      name: /helping caregiver|helper on/i,
    });
    for (const control of [theme, language, accessibility, helper]) {
      await control.scrollIntoViewIfNeeded();
      await expect(control).toBeVisible();
    }

    // Each does what it says.
    const html = page.locator("html");
    const wasDark = await html.evaluate((el) => el.classList.contains("dark"));
    await theme.tap();
    await expect
      .poll(() => html.evaluate((el) => el.classList.contains("dark")))
      .toBe(!wasDark);

    await language.tap();
    await expect(
      page.getByRole("button", { name: /Switch to Spanish/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Switch to Spanish/ }).tap();
    await expect(html).toHaveAttribute("lang", "es");

    await helper.tap();
    await expect(
      page
        .getByRole("dialog")
        .filter({ hasText: /helper|caregiver/i })
        .first(),
    ).toBeVisible();
  });

  test("the Accessibility panel fits the screen down to Reset to defaults", async ({
    page,
  }) => {
    await openApp(page);
    await page.locator('[data-e2e-menu-trigger="mobile-drawer"]').tap();
    const drawer = page.locator('[data-e2e-menu-panel="mobile-drawer"]');
    const toggle = drawer.getByRole("button", {
      name: /accessibility settings menu/i,
    });
    await toggle.scrollIntoViewIfNeeded();
    await toggle.tap();
    await expect(page.locator(PANEL)).toBeVisible();

    const m = await lastControlOnScreen(page);
    expect(m.panelTop).toBeGreaterThanOrEqual(0);
    expect(m.panelBottom).toBeLessThanOrEqual(m.innerHeight);
    expect(m.resetBottom).toBeLessThanOrEqual(m.innerHeight);
    expect(m.resetTop).toBeGreaterThanOrEqual(0);
  });
});

test.describe("Accessibility panel on a laptop", () => {
  for (const height of [768, 900]) {
    test(`fits a 1440x${height} screen down to Reset to defaults`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height });
      await openApp(page);
      await page
        .getByRole("button", { name: /accessibility settings menu/i })
        .click();
      await expect(page.locator(PANEL)).toBeVisible();

      const m = await lastControlOnScreen(page);
      expect(m.panelBottom).toBeLessThanOrEqual(m.innerHeight);
      expect(m.resetBottom).toBeLessThanOrEqual(m.innerHeight);
    });
  }
});
