import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";

/**
 * Tab belongs to the dialog painted on top, of whatever kind, and focus never
 * goes to a dialog underneath. The first-run dialogs put Quick Exit and the
 * 988 link into their Tab order; they must not take Tab away from quick
 * search, the bug reporter, a tool, the crisis page or the 988 notice opened
 * over them.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

type Under = "What's New" | "branch picker";
type Above =
  "quick search" | "bug reporter" | "tool" | "crisis page" | "988 notice";

const UNDER: Under[] = ["What's New", "branch picker"];
const ABOVE: Above[] = [
  "quick search",
  "bug reporter",
  "tool",
  "crisis page",
  "988 notice",
];

const DIALOGS = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]';
const dialog = (page: Page, id: string) =>
  page.locator(`[aria-labelledby="${id}"]`);

async function openWhatsNew(page: Page): Promise<void> {
  await page.addInitScript((version) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vetrate-tour-completed", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
    localStorage.setItem("vet_rate_last_seen_version", "0.0.1");
    void version;
  }, APP_VERSION);
  await page.goto("/");
  await dialog(page, "whats-new-title").waitFor({ timeout: 20_000 });
}

async function openBranchPicker(page: Page): Promise<void> {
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
  await dialog(page, "whats-new-title").waitFor();
}

// Marks the dialog painted on top (outermost z-index, later in the document on
// a tie) and returns how many dialogs there are.
async function markTopDialog(page: Page): Promise<number> {
  return page.evaluate((selector) => {
    const layerOf = (el: Element) => {
      let layer = 0;
      for (let n: Element | null = el; n; n = n.parentElement) {
        const own = Number.parseInt(getComputedStyle(n).zIndex, 10);
        if (!Number.isNaN(own)) layer = own;
      }
      return layer;
    };
    const all = [...document.querySelectorAll(selector)];
    document
      .querySelectorAll("[data-test-top]")
      .forEach((el) => el.removeAttribute("data-test-top"));
    let top: Element | null = null;
    let best = -Infinity;
    for (const el of all) {
      const layer = layerOf(el);
      if (layer >= best) [top, best] = [el, layer];
    }
    top?.setAttribute("data-test-top", "");
    return all.length;
  }, DIALOGS);
}

async function openAbove(page: Page, above: Above): Promise<void> {
  const before = await markTopDialog(page);
  if (above === "quick search") {
    await page.keyboard.press("Control+k");
  } else if (above === "bug reporter") {
    await page.keyboard.press("Control+Shift+B");
  } else if (above === "tool") {
    await page.keyboard.press("Control+k");
    await page.keyboard.type("Symptom Logger");
    await page.waitForTimeout(400);
    await page.keyboard.press("Enter");
  } else if (above === "crisis page") {
    await page.evaluate(() =>
      window.dispatchEvent(
        new CustomEvent("vetrate:crisis", { detail: { severity: "high" } }),
      ),
    );
  } else {
    await page.evaluate(() =>
      window.dispatchEvent(new CustomEvent("vetrate:crisis-resources")),
    );
  }
  if (above === "988 notice") {
    await page.getByLabel(/dismiss crisis resources/i).waitFor();
    await markTopDialog(page);
    return;
  }
  await expect
    .poll(() => markTopDialog(page), { timeout: 10_000 })
    .toBeGreaterThan(before);
  await page.waitForTimeout(500);
}

// Where focus is: inside the dialog painted on top (a first-run dialog's Tab
// order includes Quick Exit and the 988 link), or somewhere else.
async function focusPlace(page: Page): Promise<string> {
  return page.evaluate((selector) => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "body";
    const owner = el.closest(selector);
    if (owner?.hasAttribute("data-test-top")) return "top";
    const firstRun = [
      "splash-title",
      "tos-title",
      "affiliation-prompt-title",
      "whats-new-title",
    ];
    const top = document.querySelector("[data-test-top]");
    if (
      el.hasAttribute("data-safety-control") &&
      firstRun.includes(top?.getAttribute("aria-labelledby") ?? "")
    ) {
      return "top";
    }
    const label = (el.getAttribute("aria-label") || el.textContent || "")
      .trim()
      .slice(0, 30);
    return owner
      ? `dialog underneath: ${label}`
      : `outside every dialog: ${label}`;
  }, DIALOGS);
}

for (const under of UNDER) {
  test.describe(`over ${under}`, () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    for (const above of ABOVE) {
      test(`Tab stays in the ${above}`, async ({ page }) => {
        if (under === "What's New") await openWhatsNew(page);
        else await openBranchPicker(page);
        await openAbove(page, above);

        const places: string[] = [];
        for (const key of ["Tab", "Shift+Tab"]) {
          for (let i = 0; i < 5; i += 1) {
            await page.keyboard.press(key);
            places.push(`${key} ${i + 1}: ${await focusPlace(page)}`);
          }
        }
        const strays = places.filter((p) => !p.endsWith(": top"));
        expect(strays).toEqual([]);
      });
    }
  });
}
