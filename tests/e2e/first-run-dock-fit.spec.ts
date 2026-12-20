import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";

/**
 * Quick Exit, the 988 link and What's New's close button share the top of a
 * phone. None may cover another, at 320 and 390 px wide, up to 200% text.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

async function openWhatsNew(page: Page, textScale: number): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vetrate-tour-completed", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
    localStorage.setItem("vet_rate_last_seen_version", "0.0.1");
  });
  await page.goto("/");
  await page
    .locator('[aria-labelledby="whats-new-title"]')
    .waitFor({ timeout: 20_000 });
  await page.addStyleTag({
    content: `html { font-size: ${textScale * 100}% !important; }`,
  });
  await page.waitForTimeout(500);
  void APP_VERSION;
}

type Box = { x: number; y: number; w: number; h: number; tappable: boolean };

async function boxOf(page: Page, selector: string): Promise<Box> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`no element for ${sel}`);
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2,
    );
    return {
      x: r.left,
      y: r.top,
      w: r.width,
      h: r.height,
      tappable: !!hit && (hit === el || el.contains(hit)),
    };
  }, selector);
}

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

for (const width of [320, 390]) {
  for (const textScale of [1, 1.5, 2]) {
    test(`${width}px wide at ${textScale * 100}% text: nothing covers the close button`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await openWhatsNew(page, textScale);

      const dialogClose =
        '[aria-labelledby="whats-new-title"] button[aria-label^="Close"]';
      const exit = await boxOf(page, 'button[aria-label^="Quick exit"]');
      const call = await boxOf(page, '[data-testid="first-run-crisis-link"]');
      const close = await boxOf(page, dialogClose);

      expect(close.tappable, "the close button can be tapped").toBe(true);
      expect(exit.tappable, "Quick Exit can be tapped").toBe(true);
      expect(call.tappable, "the 988 link can be tapped").toBe(true);
      expect(overlap(call, close), "988 link over close").toBe(false);
      expect(overlap(exit, close), "Quick Exit over close").toBe(false);
      expect(overlap(exit, call), "Quick Exit over 988 link").toBe(false);
      expect(call.x + call.w, "988 link inside the screen").toBeLessThanOrEqual(
        width,
      );
      expect(call.h, "988 link is tall enough to tap").toBeGreaterThanOrEqual(
        44,
      );
    });
  }
}

test.describe("with a notch and side insets", () => {
  for (const textScale of [1, 2]) {
    test(`Quick Exit, the 988 link and the close button stay on screen at ${textScale * 100}% text`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openWhatsNew(page, textScale);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send(
        "Emulation.setSafeAreaInsetsOverride" as never,
        {
          insets: { top: 47, left: 44, bottom: 34, right: 44 },
        } as never,
      );
      await page.waitForTimeout(500);

      const dialogClose =
        '[aria-labelledby="whats-new-title"] button[aria-label^="Close"]';
      const exit = await boxOf(page, 'button[aria-label^="Quick exit"]');
      const call = await boxOf(page, '[data-testid="first-run-crisis-link"]');
      const close = await boxOf(page, dialogClose);

      expect(exit.y, "Quick Exit below the notch").toBeGreaterThanOrEqual(47);
      expect(call.y, "988 link below the notch").toBeGreaterThanOrEqual(47);
      expect(
        exit.x,
        "Quick Exit clear of the left edge",
      ).toBeGreaterThanOrEqual(44);
      expect(
        call.x + call.w,
        "988 link clear of the right edge",
      ).toBeLessThanOrEqual(390 - 44);
      expect(overlap(exit, call), "Quick Exit over 988 link").toBe(false);
      expect(overlap(call, close), "988 link over close").toBe(false);
      expect(overlap(exit, close), "Quick Exit over close").toBe(false);
      expect(close.tappable, "the close button can be tapped").toBe(true);
    });
  }
});
