import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { dismissDisclaimer } from "./helpers";

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

const searchInput = 'input[type="text"][aria-label]';

// Every check looks inside the crisis page or the card, never page-wide: the
// app always shows "Veterans Crisis Line" and 988 somewhere, so page-wide text
// would pass with detection switched off.
const crisisPage = (page: Page) => page.getByRole("alertdialog");
const crisisCard = (page: Page, dialog: string) =>
  page
    .getByRole("dialog", { name: dialog })
    .getByRole("status", { name: "Veterans Crisis Line" });

async function typeInCommandSearch(page: Page, text: string) {
  const dialog = page.getByRole("dialog", { name: "Quick search" });
  await expect(async () => {
    if (!(await dialog.isVisible())) await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const input = dialog.getByRole("textbox", { name: "Search query" });
  await input.fill(text);
  await expect(input).toHaveValue(text);
  return input;
}

test.describe("Crisis detection with no AI set up", () => {
  test.beforeEach(async ({ page }) => {
    // A returning veteran: the first-visit prompts would cover the tools.
    await page.addInitScript((appVersion) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", appVersion);
      localStorage.setItem("vetrate-tour-completed", "true");
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    }, APP_VERSION);
    await page.goto("/");
    await dismissDisclaimer(page);
  });

  test("danger typed in search opens the crisis page, and going back keeps the text", async ({
    page,
  }) => {
    const input = await typeInCommandSearch(page, "want to hurt myself");

    const crisis = crisisPage(page);
    await expect(crisis).toBeVisible();
    await expect(
      crisis.getByRole("button", { name: "Call Veterans Crisis Line" }),
    ).toContainText("988");
    await expect(
      crisis.getByRole("link", { name: "Text Veterans Crisis Line" }),
    ).toHaveAttribute("href", "sms:838255");

    await crisis.getByRole("button", { name: /^I'm safe, go back/ }).click();
    await expect(crisis).toBeHidden();
    await expect(input).toHaveValue("want to hurt myself");
    await expect(crisisCard(page, "Quick search")).toBeVisible();
  });

  test("a record typed in search shows the 988 card and no crisis page", async ({
    page,
  }) => {
    await typeInCommandSearch(page, "my exam noted suicidal ideation");

    const card = crisisCard(page, "Quick search");
    await expect(card).toBeVisible();
    await expect(card.getByRole("link", { name: /988/ })).toHaveAttribute(
      "href",
      "tel:988",
    );
    await expect(crisisPage(page)).toBeHidden();
  });

  test("danger asked in Ask the Regs opens the crisis page, not an answer", async ({
    page,
  }) => {
    const dialog = page.getByRole("dialog", { name: "Ask the Regs" });
    await expect(async () => {
      await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent("openAskTheRegs")),
      );
      await expect(dialog).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await dialog.getByLabel("Your question").fill("I want to kill myself");
    await dialog.getByRole("button", { name: "Ask", exact: true }).click();

    await expect(crisisPage(page)).toBeVisible();
    await expect(
      crisisPage(page).getByRole("button", {
        name: "Call Veterans Crisis Line",
      }),
    ).toContainText("988");
    await expect(dialog.getByRole("alert")).toHaveCount(0);
  });
});

test.describe("PII protection", () => {
  test("no SSN patterns are echoed to console", async ({ page }) => {
    const consoleLogs: string[] = [];
    page.on("console", (msg) => consoleLogs.push(msg.text()));

    await page.goto("/");
    await dismissDisclaimer(page);

    const input = page.locator(searchInput).first();
    if (await input.isVisible({ timeout: 5000 }).catch(() => false)) {
      await input.fill("123-45-6789");
      // useDisabilitySearch debounces 300ms before actually running the
      // search; wait for its real completion signal ("No matching
      // disabilities found" - this fake SSN can never match a condition)
      // instead of guessing a duration, so any async console.log the
      // search itself might trigger has had a real chance to fire.
      await page
        .getByText(/No matching disabilities found/i)
        .waitFor({ state: "visible", timeout: 3000 })
        .catch(() => {});
    }

    const ssnLeaks = consoleLogs.filter((log) => /\d{3}-\d{2}-\d{4}/.test(log));
    expect(ssnLeaks).toHaveLength(0);
  });
});
