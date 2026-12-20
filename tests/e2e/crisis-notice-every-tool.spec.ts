import { readFileSync, readdirSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { dismissDisclaimer } from "./helpers";

/**
 * The 988 notice is placed inside the dialog in front. A dialog whose own
 * content does not give way pushes it off the screen, where nobody sees it, so
 * this opens every tool that listens for an `open*` event and checks that all
 * of the notice can be pressed at phone, tablet and desktop sizes.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

// Both mount only in a build with the VA API switched on.
const NOT_IN_THIS_BUILD = new Set([
  "openDemoDashboard",
  "openVaIntegrationDemo",
]);

function listenersIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf-8" })
    .filter((file) => /\.jsx?$/.test(file) && !/\.test\./.test(file))
    .flatMap((file) =>
      [
        ...readFileSync(`${folder}/${file}`, "utf-8").matchAll(
          /addEventListener\(\s*"(open[A-Z]\w+)"/g,
        ),
      ].map((match) => match[1]),
    );
}

const TOOLS = [...new Set(listenersIn("src"))]
  .filter((tool) => !NOT_IN_THIS_BUILD.has(tool))
  .sort();

const SIZES = [
  [390, 844],
  [390, 600],
  [844, 390],
  [768, 1024],
  [1440, 900],
];

const DIALOG = '[aria-modal="true"]';

const asReturningVeteran = (version: string) => {
  localStorage.setItem("vet-rate-tos-accepted", "true");
  localStorage.setItem("vet_rate_last_seen_version", version);
  localStorage.setItem("vetrate-tour-completed", "true");
  localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
  localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
};

// What lies over each link and button of the notice, if anything does.
async function blockedControls(page: Page): Promise<string[]> {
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

async function openTool(page: Page, event: string): Promise<void> {
  await expect(async () => {
    await page.evaluate(
      (name) => window.dispatchEvent(new CustomEvent(name)),
      event,
    );
    await expect(page.locator(DIALOG).first()).toBeVisible({ timeout: 1_500 });
  }).toPass();
}

test.describe("The 988 notice can be pressed in every tool", () => {
  for (const tool of TOOLS) {
    test(tool, async ({ page }) => {
      await page.addInitScript(asReturningVeteran, APP_VERSION);
      await page.goto("/");
      await dismissDisclaimer(page);
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await openTool(page, tool);
        await page.evaluate(() =>
          window.dispatchEvent(new CustomEvent("vetrate:crisis-resources")),
        );
        await expect
          .poll(() => blockedControls(page), {
            message: `${tool} at ${width}x${height}`,
            timeout: 3_000,
          })
          .toEqual([]);
      }
    });
  }
});

// The knowledge viewer's footer arrives once its data has loaded, so it comes
// after the notice in the page.
test("a footer that loads later does not cover the notice on a short screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.addInitScript(asReturningVeteran, APP_VERSION);
  await page.goto("/");
  await dismissDisclaimer(page);
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("vetrate:crisis-resources")),
  );
  await openTool(page, "openVKBViewer");
  await expect(
    page.getByRole("button", { name: "Show LLM Context" }),
  ).toBeVisible();
  expect(await blockedControls(page)).toEqual([]);
});

// The contents list is longer than any phone, so it has to scroll.
test("the end of the Field Manual's contents can be reached on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(asReturningVeteran, APP_VERSION);
  await page.goto("/");
  await dismissDisclaimer(page);
  const manual = page.getByRole("dialog", { name: "Field Manual" });
  await openTool(page, "openUserManual");
  await expect(manual).toBeVisible();

  const last = manual.getByRole("button", { name: /report a bug/i });
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, 20_000);
  await expect(last).toBeInViewport({ ratio: 1 });
  await last.click({ trial: true });
});
