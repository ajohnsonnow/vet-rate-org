import { readFileSync } from "node:fs";
import { test, expect, Locator, Page } from "@playwright/test";

/**
 * The home screen on a wide screen, used with a keyboard and no mouse:
 * the scroll keys move the page before anything has been clicked, the
 * Mission Readiness card opens the Commander's Checklist, and the guided
 * tour's own buttons show which one has focus.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

test.use({ viewport: { width: 1360, height: 900 } });
test.skip(({ isMobile }) => !!isMobile, "wide-screen layout only");

async function openHome(
  page: Page,
  { tourSeen = true, theme = "" } = {},
): Promise<void> {
  await page.addInitScript(
    ({ version, seen, themeName }) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", version);
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
      if (seen) localStorage.setItem("vetrate-tour-completed", "true");
      if (themeName) localStorage.setItem("vet-rate-theme", themeName);
    },
    { version: APP_VERSION, seen: tourSeen, themeName: theme },
  );
  await page.goto("/");
  await page.locator("#main-content").waitFor({ state: "attached" });
}

// Tab alone, from the top of the page, until the control has focus.
async function tabTo(page: Page, control: Locator): Promise<void> {
  await expect(async () => {
    await page.keyboard.press("Tab");
    await expect(control).toBeFocused({ timeout: 100 });
  }).toPass({ timeout: 20_000 });
}

// Read with expect.poll where the color matters: these controls fade their
// outline in.
const focusMark = (control: Locator) =>
  control.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      keyboard: el.matches(":focus-visible"),
      style: style.outlineStyle,
      width: parseFloat(style.outlineWidth),
      color: style.outlineColor,
    };
  });

// Where the page heading sits in the window: it moves up as the page scrolls,
// whichever element does the scrolling.
const headingTop = (page: Page) =>
  page.evaluate(() =>
    Math.round(
      document.querySelector("#main-content h1")!.getBoundingClientRect().top,
    ),
  );

test.describe("home screen by keyboard", () => {
  test("scroll keys move the page before anything is clicked or focused", async ({
    page,
  }) => {
    await openHome(page);
    await expect(page.locator("body")).toBeFocused();
    const start = await headingTop(page);

    await page.keyboard.press("PageDown");
    await expect.poll(() => headingTop(page)).toBeLessThan(start - 400);

    await page.keyboard.press("End");
    await expect(page.locator("footer").last()).toBeInViewport();

    await page.keyboard.press("Home");
    await expect.poll(() => headingTop(page)).toBe(start);

    await page.keyboard.press("Space");
    await expect.poll(() => headingTop(page)).toBeLessThan(start - 400);
    await page.keyboard.press("Shift+Space");
    await expect.poll(() => headingTop(page)).toBe(start);

    // A held arrow key: each repeat is a full line, not the start of one.
    await page.keyboard.down("ArrowDown");
    for (let i = 0; i < 9; i++) await page.keyboard.down("ArrowDown");
    await page.keyboard.up("ArrowDown");
    await expect.poll(() => headingTop(page)).toBeLessThan(start - 300);
  });

  test("Mission Readiness opens the checklist from the keyboard and takes focus back", async ({
    page,
  }) => {
    await openHome(page);
    const card = page.getByRole("button", { name: /^Mission Readiness: / });
    const checklist = page.getByRole("dialog", {
      name: /Commander's Checklist/,
    });

    await tabTo(page, card);
    const mark = await focusMark(card);
    expect(mark.style).not.toBe("none");
    expect(mark.width).toBeGreaterThanOrEqual(2);

    await page.keyboard.press("Enter");
    await expect(checklist).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(checklist).toBeHidden();
    await expect(card).toBeFocused();

    await page.keyboard.press("Space");
    await expect(checklist).toBeVisible();
  });

  test("in AAA High Contrast the card's focus mark is that theme's own", async ({
    page,
  }) => {
    await openHome(page, { theme: "aaa-high-contrast" });
    const card = page.getByRole("button", { name: /^Mission Readiness: / });
    await tabTo(page, card);
    await expect
      .poll(() => focusMark(card))
      .toEqual({
        keyboard: true,
        style: "solid",
        width: 3,
        color: "rgb(0, 255, 255)",
      });
  });

  // The popover is dark in every theme, so the mark is white in every theme
  // but AAA High Contrast, which keeps its own.
  for (const theme of ["dark", "light"]) {
    test(`the tour's Close and Next buttons show keyboard focus, ${theme} theme`, async ({
      page,
    }) => {
      await openHome(page, { tourSeen: false, theme });
      const popover = page.locator(".driver-popover");
      await popover.waitFor({ timeout: 20_000 });
      const close = popover.locator(".driver-popover-close-btn");
      const next = popover.locator(".driver-popover-next-btn");
      const white = {
        keyboard: true,
        style: "solid",
        width: 3,
        color: "rgb(255, 255, 255)",
      };

      await next.focus();
      await page.keyboard.press("Shift+Tab");
      await expect(close).toBeFocused();
      await expect.poll(() => focusMark(close)).toEqual(white);

      await page.keyboard.press("Tab");
      await expect(next).toBeFocused();
      await expect.poll(() => focusMark(next)).toEqual(white);
    });
  }
});
