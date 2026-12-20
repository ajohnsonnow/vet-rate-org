import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

/**
 * In a right-to-left layout the home page's decorative circles, placed with
 * `right-0` plus a translate, stretched the page to twice the screen width
 * on a phone, cutting the cards off. The right-to-left languages are not
 * offered at the moment, so the page is put into dir="rtl" directly (and held
 * there against the language provider) to keep the layout right for when they
 * are.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});

test("home page is no wider than the screen in a right-to-left layout", async ({
  page,
}) => {
  await page.addInitScript((appVersion) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vet_rate_last_seen_version", appVersion);
    localStorage.setItem("vetrate-tour-completed", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
    // The root element does not exist yet when this script runs, so watch
    // the document itself.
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
  }, APP_VERSION);
  await page.goto("/");
  await page.locator("#main-content").waitFor({ state: "attached" });
  await page.waitForTimeout(1500);

  const widths = await page.evaluate(() => ({
    dir: document.documentElement.dir,
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(widths.dir).toBe("rtl");
  expect(widths.scrollWidth).toBeLessThanOrEqual(widths.clientWidth);
  expect(widths.innerWidth).toBeLessThanOrEqual(390);
});
