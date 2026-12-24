import { readFileSync } from "node:fs";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { dismissDisclaimer, openTool } from "./helpers";

/**
 * In every display and colour vision mode, chosen in the settings menu, Quick
 * Exit stays on the screen however far the page is scrolled, and so does the
 * call link of a raised 988 notice, with or without a dialog open. A filter,
 * blur or transform on the page's own box would carry both away with it.
 * Focus mode (restorable from a backup) dims parts of the page, and an opacity
 * on a box around Quick Exit would trap it under any dialog's backdrop.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

// Below 768px the document itself scrolls.
const PHONE = { width: 390, height: 844 };
const SCROLLED = 1500;

const DISPLAY_MODES = [
  { name: "Light Mode", value: "light" },
  { name: "Dark Mode", value: "dark" },
  { name: "TBI Comfort", value: "tbi-comfort" },
  { name: "AAA High Contrast", value: "aaa-high-contrast" },
];
const COLOUR_MODES = [
  "protanopia",
  "deuteranopia",
  "tritanopia",
  "high-contrast",
];

type Choice = {
  label: string;
  rootClass: string;
  pick: (menu: Locator) => Promise<void>;
};

const CHOICES: Choice[] = [
  ...DISPLAY_MODES.map(({ name, value }) => ({
    label: name,
    rootClass: value,
    pick: (menu: Locator) =>
      menu.getByRole("button", { name: new RegExp(`^${name}:`) }).click(),
  })),
  ...COLOUR_MODES.map((value) => ({
    label: `colour vision ${value}`,
    rootClass: `cb-${value}`,
    // The radio itself is visually hidden; its label is what gets pressed.
    pick: (menu: Locator) =>
      menu.locator(`label:has(input[value="${value}"])`).click(),
  })),
];

const asReturningVeteran = (version: string) => {
  localStorage.setItem("vet-rate-tos-accepted", "true");
  localStorage.setItem("vet_rate_last_seen_version", version);
  localStorage.setItem("vetrate-tour-completed", "true");
  localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
  localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
};

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => !["127.0.0.1", "localhost"].includes(url.hostname),
    (route) => route.abort(),
  );
});

async function openApp(page: Page): Promise<void> {
  await page.goto("/");
  await dismissDisclaimer(page);
}

async function chooseInSettings(page: Page, choice: Choice): Promise<void> {
  await page.getByLabel("Toggle menu").click();
  await page
    .locator('[data-e2e-menu-panel="mobile-drawer"]')
    .getByRole("button", { name: "Accessibility settings menu" })
    .click();
  await choice.pick(
    page.locator('section[aria-labelledby="accessibility-menu"]'),
  );
  await expect(page.locator("html")).toHaveClass(
    new RegExp(`(^| )${choice.rootClass}( |$)`),
  );
}

async function expectOnScreenAndPressable(
  target: Locator,
  label: string,
): Promise<void> {
  await expect(target, `${label} is on the screen`).toBeInViewport({
    ratio: 0.99,
  });
  await target.click({ trial: true, timeout: 4_000 });
}

const quickExit = (page: Page) =>
  page.getByRole("button", { name: /^Quick exit/ });

async function raiseNotice(page: Page): Promise<Locator> {
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("vetrate:crisis-resources")),
  );
  const notice = page.getByRole("region", { name: "Veterans Crisis Line" });
  await expect(notice).toBeVisible();
  return notice.locator('a[href^="tel:"]');
}

async function scrollDown(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate((to) => {
        window.scrollTo(0, to);
        return window.scrollY;
      }, SCROLLED),
    )
    .toBe(SCROLLED);
}

for (const choice of CHOICES) {
  test.describe(choice.label, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize(PHONE);
      await page.addInitScript(asReturningVeteran, APP_VERSION);
      await openApp(page);
      await chooseInSettings(page, choice);
      await openApp(page);
      await scrollDown(page);
    });

    test("Quick Exit and the 988 call link stay on screen when scrolled", async ({
      page,
    }) => {
      await expectOnScreenAndPressable(quickExit(page), "Quick Exit");

      const call = await raiseNotice(page);
      await expectOnScreenAndPressable(call, "the call link");
      await expectOnScreenAndPressable(quickExit(page), "Quick Exit");
    });

    test("a dialog opened after scrolling keeps them on screen", async ({
      page,
    }) => {
      await openTool(page, "openTacticalCalculator");
      await expect(page.locator('[aria-modal="true"]').last()).toBeInViewport();
      await expectOnScreenAndPressable(quickExit(page), "Quick Exit");

      const call = await raiseNotice(page);
      await expectOnScreenAndPressable(call, "the call link");
    });
  });
}

// How strongly the element is drawn: its opacity and that of every box around it.
const opacityOf = (target: Locator) =>
  target.evaluate((el) => {
    let shown = 1;
    for (let node: Element | null = el; node; node = node.parentElement) {
      shown *= Number(getComputedStyle(node).opacity);
    }
    return shown;
  });

test.describe("focus mode", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.addInitScript(asReturningVeteran, APP_VERSION);
    await page.addInitScript(() =>
      localStorage.setItem("vetrate-focus-mode", "true"),
    );
    await openApp(page);
    await expect(page.locator("body")).toHaveClass(/(^| )focus-mode( |$)/);
  });

  test("secondary parts of the page are still dimmed", async ({ page }) => {
    const dimmed = () =>
      page.evaluate(
        () =>
          [...document.querySelectorAll(".bg-gray-50, .text-gray-500")].filter(
            (el) => getComputedStyle(el).opacity === "0.4",
          ).length,
      );
    await expect.poll(dimmed).toBeGreaterThan(0);
  });

  test("Quick Exit is drawn in full and can be pressed", async ({ page }) => {
    await expectOnScreenAndPressable(quickExit(page), "Quick Exit");
    await expect.poll(() => opacityOf(quickExit(page))).toBe(1);
  });

  test("Quick Exit is drawn in full and can be pressed over a dialog", async ({
    page,
  }) => {
    await openTool(page, "openTacticalCalculator");
    await expect(page.locator('[aria-modal="true"]').last()).toBeInViewport();
    await expectOnScreenAndPressable(quickExit(page), "Quick Exit");
    await expect.poll(() => opacityOf(quickExit(page))).toBe(1);
  });

  for (const overDialog of [false, true]) {
    test(`every 988 notice link is drawn in full and can be pressed${overDialog ? " over a dialog" : ""}`, async ({
      page,
    }) => {
      if (overDialog) {
        await openTool(page, "openTacticalCalculator");
        await expect(
          page.locator('[aria-modal="true"]').last(),
        ).toBeInViewport();
      }
      await raiseNotice(page);
      const links = page
        .getByRole("region", { name: "Veterans Crisis Line" })
        .getByRole("link");
      await expect(links).toHaveCount(3);
      for (const link of await links.all()) {
        const name = (await link.textContent())?.trim() || "a 988 link";
        await expectOnScreenAndPressable(link, name);
        await expect.poll(() => opacityOf(link), `${name} opacity`).toBe(1);
      }
    });
  }

  test("phone links in VA Resources are drawn in full", async ({ page }) => {
    await openTool(page, "openVAResources");
    const dialog = page.locator('[aria-modal="true"]').last();
    await expect(dialog).toBeInViewport();
    const phones = dialog.locator('a[href^="tel:"]');
    await expect.poll(() => phones.count()).toBeGreaterThan(1);
    for (const phone of await phones.all()) {
      await expect.poll(() => opacityOf(phone)).toBe(1);
    }
  });
});
