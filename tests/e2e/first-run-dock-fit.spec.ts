import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";

/**
 * Quick Exit, the 988 link and What's New's close button share the top of a
 * phone. None may cover another, at 320 and 390 px wide, up to 200% text.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

async function openWhatsNew(
  page: Page,
  textScale: number,
  rtl = false,
): Promise<void> {
  await page.addInitScript((forceRtl) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vetrate-tour-completed", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
    localStorage.setItem("vet_rate_last_seen_version", "0.0.1");
    if (!forceRtl) return;
    const hold = () => {
      const root = document.documentElement;
      if (root && root.dir !== "rtl") root.dir = "rtl";
    };
    new MutationObserver(hold).observe(document, {
      attributes: true,
      attributeFilter: ["dir"],
      childList: true,
      subtree: true,
    });
    hold();
  }, rtl);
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

// Five points on Quick Exit (near each corner, inside its rounded shape, and
// the centre): each must hit Quick Exit itself, so nothing is painted over any
// part of it.
async function hitsOn(page: Page, selector: string): Promise<boolean[]> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`no element for ${sel}`);
    const r = el.getBoundingClientRect();
    const points = [
      [r.left + r.width * 0.15, r.top + r.height * 0.25],
      [r.left + r.width * 0.85, r.top + r.height * 0.25],
      [r.left + r.width * 0.15, r.top + r.height * 0.75],
      [r.left + r.width * 0.85, r.top + r.height * 0.75],
      [r.left + r.width / 2, r.top + r.height / 2],
    ];
    return points.map(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return !!hit && (hit === el || el.contains(hit));
    });
  }, selector);
}

const quickExitHits = (page: Page) =>
  hitsOn(page, 'button[aria-label^="Quick exit"]');

test.describe("on a tablet or laptop, nothing covers Quick Exit", () => {
  for (const width of [640, 700, 768, 820, 900, 1280]) {
    for (const textScale of [1, 1.5, 2, 3]) {
      test(`${width}px wide at ${textScale * 100}% text`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await openWhatsNew(page, textScale);

        expect(await quickExitHits(page), "points on Quick Exit").toEqual([
          true,
          true,
          true,
          true,
          true,
        ]);
        const exit = await boxOf(page, 'button[aria-label^="Quick exit"]');
        const links = await page.evaluate(() =>
          [...document.querySelectorAll(".first-run-dock a")]
            .map((el) => {
              const r = el.getBoundingClientRect();
              const style = getComputedStyle(el);
              return {
                x: r.left,
                y: r.top,
                w: r.width,
                h: r.height,
                shown: style.display !== "none",
              };
            })
            .filter((l) => l.shown),
        );
        expect(links.length, "the call link is shown").toBeGreaterThan(0);
        for (const link of links) {
          expect(
            overlap({ ...link, tappable: true }, exit),
            "a dock link over Quick Exit",
          ).toBe(false);
        }
        const rows = new Set(links.map((l) => Math.round(l.y)));
        expect(rows.size, "the dock is one row").toBe(1);
      });
    }
  }
});

test.describe("at 300% text on a small phone the 988 link stays on screen and tappable", () => {
  for (const width of [320, 360, 390]) {
    for (const rtl of [false, true]) {
      test(`${width}px wide, ${rtl ? "right-to-left" : "left-to-right"}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 844 });
        await openWhatsNew(page, 3, rtl);

        const exit = await boxOf(page, 'button[aria-label^="Quick exit"]');
        const call = await boxOf(page, '[data-testid="first-run-crisis-link"]');
        expect(
          call.x,
          "988 link inside the screen, left",
        ).toBeGreaterThanOrEqual(0);
        expect(
          call.x + call.w,
          "988 link inside the screen, right",
        ).toBeLessThanOrEqual(width);
        expect(overlap(exit, call), "Quick Exit over 988 link").toBe(false);
        expect(
          await hitsOn(page, '[data-testid="first-run-crisis-link"]'),
          "points on the 988 link",
        ).toEqual([true, true, true, true, true]);
        expect(await quickExitHits(page), "points on Quick Exit").toEqual([
          true,
          true,
          true,
          true,
          true,
        ]);
      });
    }
  }
});
