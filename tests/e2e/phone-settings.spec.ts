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
    const scroller = [panel, ...panel.querySelectorAll("*")].find((el) => {
      const style = getComputedStyle(el);
      return (
        /(auto|scroll)/.test(style.overflowY) &&
        el.scrollHeight > el.clientHeight
      );
    }) as HTMLElement | undefined;
    // The app sets scroll-behavior: smooth, so assigning scrollTop animates on
    // a machine with animations on (the Linux CI runner) and the rectangles
    // read below would still be at the start of the scroll.
    if (scroller)
      scroller.scrollTo({ top: scroller.scrollHeight, behavior: "instant" });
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

// Roles that fill the panel for a person at 200% text on a small phone.
async function openPanelOnPhone(
  page: Page,
  width: number,
  textScale: number,
): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await openApp(page);
  await page.addStyleTag({
    content: `html { font-size: ${textScale * 100}% !important; }`,
  });
  await page.locator('[data-e2e-menu-trigger="mobile-drawer"]').tap();
  const drawer = page.locator('[data-e2e-menu-panel="mobile-drawer"]');
  const toggle = drawer.getByRole("button", {
    name: /accessibility settings menu/i,
  });
  await toggle.scrollIntoViewIfNeeded();
  await toggle.tap();
  await expect(page.locator(PANEL)).toBeVisible();
}

test.describe("phone menu at large text", () => {
  test.use({ isMobile: true, hasTouch: true });

  for (const width of [320, 390]) {
    test(`the Accessibility panel's Close button stays on screen at 200% text, ${width}px wide`, async ({
      page,
    }) => {
      await openPanelOnPhone(page, width, 2);
      const close = page.locator(PANEL).getByRole("button", { name: /^Close/ });
      const m = await close.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(
          r.left + r.width / 2,
          r.top + r.height / 2,
        );
        return {
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
          height: r.height,
          tappable: !!hit && (hit === el || el.contains(hit)),
          innerHeight: window.innerHeight,
          innerWidth: window.innerWidth,
        };
      });
      expect(m.top).toBeGreaterThanOrEqual(0);
      expect(m.bottom).toBeLessThanOrEqual(m.innerHeight);
      expect(m.left).toBeGreaterThanOrEqual(0);
      expect(m.right).toBeLessThanOrEqual(m.innerWidth);
      expect(m.height).toBeGreaterThanOrEqual(44);
      expect(m.tappable, "the Close button can be tapped").toBe(true);
      await close.tap();
      await expect(page.locator(PANEL)).toBeHidden();
    });
  }

  for (const textScale of [1, 2]) {
    test(`the language list stays inside the menu at 320px, ${textScale * 100}% text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 844 });
      await openApp(page);
      await page.addStyleTag({
        content: `html { font-size: ${textScale * 100}% !important; }`,
      });
      await page.locator('[data-e2e-menu-trigger="mobile-drawer"]').tap();
      const drawer = page.locator('[data-e2e-menu-panel="mobile-drawer"]');
      const toggle = drawer.getByRole("button", { name: /select language/i });
      await toggle.scrollIntoViewIfNeeded();
      await toggle.tap();
      const options = page.getByRole("button", { name: /Switch to / });
      await expect(options.first()).toBeVisible();
      const drawerBox = await drawer.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right };
      });
      const boxes = await options.evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right };
        }),
      );
      expect(boxes.length).toBeGreaterThan(1);
      for (const box of boxes) {
        expect(box.left).toBeGreaterThanOrEqual(drawerBox.left);
        expect(box.right).toBeLessThanOrEqual(drawerBox.right);
        expect(box.right).toBeLessThanOrEqual(320);
      }
    });
  }
});

test.describe("language list on a short phone", () => {
  test.use({ isMobile: true, hasTouch: true });

  test("scrolls into view when it opens at 320x568", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openApp(page);
    await page.locator('[data-e2e-menu-trigger="mobile-drawer"]').tap();
    const drawer = page.locator('[data-e2e-menu-panel="mobile-drawer"]');
    const toggle = drawer.getByRole("button", { name: /select language/i });
    await toggle.tap();
    const search = page.getByPlaceholder(/Search languages/);
    await expect(search).toBeVisible();
    await page.waitForTimeout(600);
    const m = await search.evaluate((el) => {
      const list = el.closest("div.shadow-xl") as HTMLElement;
      const r = list.getBoundingClientRect();
      const first = el.getBoundingClientRect();
      const hit = document.elementFromPoint(
        first.left + first.width / 2,
        first.top + first.height / 2,
      );
      return {
        top: r.top,
        bottom: r.bottom,
        innerHeight: window.innerHeight,
        firstTappable: !!hit && (hit === el || el.contains(hit)),
      };
    });
    expect(m.top, "list top on screen").toBeGreaterThanOrEqual(0);
    expect(m.bottom, "list bottom on screen").toBeLessThanOrEqual(
      m.innerHeight,
    );
    expect(m.firstTappable, "search box can be tapped").toBe(true);
  });
});
