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

// The first-visit prompts would cover the tools.
async function asReturningVeteran(page: Page, { withCloudKey = false } = {}) {
  await page.addInitScript(
    ({ appVersion, key }) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", appVersion);
      localStorage.setItem("vetrate-tour-completed", "true");
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      if (key) localStorage.setItem("vetrate_gemini_key", key);
    },
    {
      appVersion: APP_VERSION,
      key: withCloudKey ? `AIza${"Dummy".repeat(7)}` : "",
    },
  );
  await page.goto("/");
  await dismissDisclaimer(page);
}

test.describe("Crisis detection with no AI set up", () => {
  test.beforeEach(({ page }) => asReturningVeteran(page));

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

  test("the home search shows the card, then the crisis page, and keeps the text", async ({
    page,
  }) => {
    const search = page.getByRole("combobox").first();
    await search.fill("my exam noted suicidal ideation");
    const card = page
      .locator("#tour-search-section")
      .getByRole("status", { name: "Veterans Crisis Line" });
    await expect(card).toBeVisible();
    await expect(crisisPage(page)).toBeHidden();

    await search.fill("want to hurt myself");
    await expect(crisisPage(page)).toBeVisible();
    await crisisPage(page)
      .getByRole("button", { name: /^I'm safe, go back/ })
      .click();
    await expect(search).toHaveValue("want to hurt myself");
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

// The tip opens three seconds after a first visit, over the same corner.
test.describe("The bug report tip on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await asReturningVeteran(page);
    await expect(page.getByText(/found a bug\?/i)).toBeVisible();
  });

  test("gives way to the 988 card", async ({ page }) => {
    await page
      .getByRole("combobox")
      .first()
      .fill("my exam noted suicidal ideation");
    const card = page
      .locator("#tour-search-section")
      .getByRole("status", { name: "Veterans Crisis Line" });
    await expect(card).toBeVisible();

    expect(await page.getByText(/found a bug\?/i).isVisible()).toBe(false);
    for (const link of await card.getByRole("link").all()) {
      await link.click({ trial: true });
    }
  });

  test("gives way to the 988 notice", async ({ page }) => {
    await page.evaluate(() =>
      window.dispatchEvent(new CustomEvent("vetrate:crisis-resources")),
    );
    const notice = page.getByRole("region", { name: "Veterans Crisis Line" });
    await expect(notice).toBeVisible();

    expect(await page.getByText(/found a bug\?/i).isVisible()).toBe(false);
    for (const link of await notice.getByRole("link").all()) {
      await link.click({ trial: true });
    }
  });
});

// The Nexus Builder has no crisis card of its own, so it relies on the notice.
test.describe("The 988 notice over an open tool", () => {
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ]) {
    test(`can be read, reached by keyboard and dismissed at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await asReturningVeteran(page, { withCloudKey: true });
      await page.route(/googleapis\.com/, (route) => route.abort());
      await page.route(/weather\.com/, (route) =>
        route.fulfill({ contentType: "text/html", body: "stub" }),
      );

      const next = page.getByRole("button", { name: /next step/i });
      await expect(async () => {
        await page.evaluate(() =>
          window.dispatchEvent(
            new CustomEvent("openNexusBuilder", {
              detail: { condition: "Tinnitus" },
            }),
          ),
        );
        await expect(next).toBeVisible({ timeout: 1_000 });
      }).toPass();
      await next.click();
      await page
        .getByRole("dialog")
        .getByRole("textbox")
        .first()
        .fill("My exam noted suicidal ideation.");
      await next.click();
      const draft = page.getByRole("textbox", {
        name: "Statement in Support of Claim (VA Form 21-4138)",
      });
      const typed = await draft.inputValue();
      await page.getByRole("button", { name: /enhance with ai/i }).click();
      await page
        .getByRole("button", { name: /i understand, enhance/i })
        .click();

      const dialog = page.getByRole("dialog").filter({ has: draft });
      const notice = dialog.getByRole("region", {
        name: "Veterans Crisis Line",
      });
      await expect(notice).toBeVisible();
      await expect(notice.getByRole("status")).toContainText("988");
      // trial: fails if anything lies over the control.
      await notice
        .getByRole("link", { name: "Dial 988, then Press 1" })
        .click({ trial: true });
      await dialog
        .getByRole("button", { name: "Close" })
        .first()
        .click({ trial: true });

      const dismiss = notice.getByRole("button", {
        name: "Dismiss crisis resources",
      });
      await draft.focus();
      await expect(async () => {
        await page.keyboard.press("Tab");
        await expect(dismiss).toBeFocused({ timeout: 50 });
      }).toPass();
      await page.keyboard.press("Enter");
      await expect(notice).toHaveCount(0);
      expect(
        await dialog.evaluate((el) => el.contains(document.activeElement)),
      ).toBe(true);
      await expect(draft).toHaveValue(typed);

      await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent("vetrate:crisis-resources")),
      );
      await expect(notice).toBeVisible();
      await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent("vetrate:crisis")),
      );
      await expect(crisisPage(page)).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Veterans Crisis Line" }),
      ).toHaveCount(0);
      await crisisPage(page)
        .getByRole("button", { name: /^I'm safe, go back/ })
        .click();
      await expect(notice).toBeVisible();

      // The first Escape closes the tool; by the Quick Exit rule it is not
      // one of the three.
      for (let i = 0; i < 4; i++) await page.keyboard.press("Escape");
      await page.waitForURL(/weather\.com/);
    });
  }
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
