import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";

/**
 * WCAG 2.4.11: on a phone the fixed bottom bar covered the control that had
 * keyboard focus, because the browser scrolled it to the very edge of the
 * screen. Walking the home page with Tab, each focused control's centre must
 * be the topmost thing at that point.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  // The app sets scroll-behavior: smooth, so the browser's scroll to a newly
  // focused control takes a few hundred milliseconds on a machine with
  // animations on (the Linux CI runner). Reduced motion makes it instant; the
  // rule is about where the control comes to rest.
  reducedMotion: "reduce",
});

async function openHome(page: Page): Promise<void> {
  await page.addInitScript((version) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vet_rate_last_seen_version", version);
    localStorage.setItem("vetrate-tour-completed", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
    // The bug button's first-visit tip appears for five seconds and would
    // make the result depend on timing.
    sessionStorage.setItem("bugButtonTooltipSeen", "true");
  }, APP_VERSION);
  await page.goto("/");
  await page.locator("#main-content").waitFor({ state: "attached" });
  await page.waitForTimeout(1500);
}

// Describes the focused control when something else is painted over its
// centre, or null when it can be seen and tapped.
function describeIfCovered(): string | null {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return null;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const x = Math.min(Math.max(r.left + r.width / 2, 0), window.innerWidth - 1);
  const y = r.top + r.height / 2;
  const label = (el.getAttribute("aria-label") || el.textContent || el.tagName)
    .trim()
    .slice(0, 40);
  if (y < 0 || y > window.innerHeight) return `${label} (off screen)`;
  const top = document.elementFromPoint(x, y);
  if (top && (el.contains(top) || top.contains(el))) return null;
  const by = top ? `${top.tagName}.${String(top.className).slice(0, 30)}` : "?";
  return `${label} (covered by ${by})`;
}

test("no focused control hides behind the bottom bar", async ({ page }) => {
  await openHome(page);
  const covered: string[] = [];
  for (let step = 0; step < 90; step++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(40);
    const inDialog = await page.evaluate(
      () => !!document.activeElement?.closest('[role="dialog"]'),
    );
    if (inDialog) break;
    const hit = await page.evaluate(describeIfCovered);
    if (hit) covered.push(hit);
  }
  expect(covered).toEqual([]);
});

test("the page reserves room for the bottom bar when scrolling to focus", async ({
  page,
}) => {
  await openHome(page);
  const padding = await page.evaluate(() =>
    parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom),
  );
  const nav = await page.evaluate(
    () =>
      document.querySelector("nav.fixed.bottom-0")?.getBoundingClientRect()
        .height ?? 0,
  );
  expect(nav).toBeGreaterThan(0);
  expect(padding).toBeGreaterThanOrEqual(nav);
});
