import { test, expect, Page } from "@playwright/test";

/**
 * A new visitor meets five blocking layers before the first tool: the
 * welcome splash, the Terms, the branch picker (opens over What's New), What's
 * New, and the tour. At every one of them the two safety exits must work: the
 * Quick Exit button can be tapped, three Escapes leave the site, and a 988
 * link can be tapped. Nothing here seeds first-run state: this is the
 * brand-new visitor.
 */

type Step = "splash" | "terms" | "branch" | "whatsnew" | "tour";
const STEPS: Step[] = ["splash", "terms", "branch", "whatsnew", "tour"];

const PROFILES = [
  {
    name: "phone",
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  },
  {
    name: "desktop",
    viewport: { width: 1440, height: 900 },
    isMobile: false,
    hasTouch: false,
  },
];

const dialog = (page: Page, id: string) =>
  page.locator(`[aria-labelledby="${id}"]`);

async function reachStep(page: Page, step: Step): Promise<void> {
  await page.goto("/");
  await dialog(page, "splash-title").waitFor({ timeout: 20_000 });
  // The splash button is the last control; it can sit under the fold, so
  // click it through the DOM like helpers.ts does.
  if (step === "splash") return;

  await dialog(page, "splash-title")
    .getByRole("button", { name: /Enter Vet-Rate/ })
    .click();
  await dialog(page, "tos-title").waitFor();
  if (step === "terms") return;

  const accept = dialog(page, "tos-title").getByRole("button", {
    name: /I Understand/,
  });
  await expect(accept).toBeEnabled({ timeout: 15_000 });
  await accept.click();
  await dialog(page, "whats-new-title").waitFor();
  await dialog(page, "affiliation-prompt-title").waitFor();
  if (step === "branch") return;

  await dialog(page, "affiliation-prompt-title")
    .getByRole("button", { name: /Skip/ })
    .click();
  await dialog(page, "affiliation-prompt-title").waitFor({ state: "detached" });
  if (step === "whatsnew") return;

  await dialog(page, "whats-new-title")
    .getByRole("button", { name: /^Close/ })
    .click();
  await page.locator(".driver-popover").waitFor({ timeout: 20_000 });
}

// True when the element at a control's centre is the control itself (or
// inside it), so a tap there reaches it. One entry per matching control.
async function tappable(
  page: Page,
  selector: string,
  textPattern: string,
): Promise<boolean[]> {
  return page.evaluate(
    ([sel, pattern]) => {
      const text = new RegExp(pattern);
      return [...document.querySelectorAll(sel)]
        .filter((el) => text.test(el.textContent || ""))
        .map((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight)
            return false;
          const top = document.elementFromPoint(x, y);
          return !!top && (top === el || el.contains(top));
        });
    },
    [selector, textPattern],
  );
}

for (const profile of PROFILES) {
  test.describe(`first run on a ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      isMobile: profile.isMobile,
      hasTouch: profile.hasTouch,
    });

    for (const step of STEPS) {
      test(`${step}: Quick Exit and a 988 link can be tapped`, async ({
        page,
      }) => {
        await reachStep(page, step);

        const quickExit = await tappable(
          page,
          'button[aria-label^="Quick exit"]',
          "",
        );
        expect(quickExit.length, "Quick Exit button exists").toBeGreaterThan(0);
        expect(quickExit, "Quick Exit button hit-test").toContain(true);

        const crisis = await tappable(page, "a[href]", "\\b988\\b");
        expect(crisis.length, "a 988 link exists").toBeGreaterThan(0);
        expect(crisis, "a 988 link is not blocked or blurred").toContain(true);
      });

      test(`${step}: three Escapes leave the site`, async ({ page }) => {
        await page.route("https://www.weather.com/**", (route) =>
          route.fulfill({
            status: 200,
            contentType: "text/html",
            body: "<html><body>stub</body></html>",
          }),
        );
        await reachStep(page, step);
        for (let i = 0; i < 3; i += 1) {
          await page.keyboard.press("Escape");
          await page.waitForTimeout(40);
        }
        await page.waitForURL(/weather\.com/, { timeout: 5_000 });
      });
    }
  });
}

// Walks the Tab order and reports which safety controls and which dialog
// the focus visited. `leaked` lists anything else outside the open dialog.
async function walkTabOrder(
  page: Page,
  key: "Tab" | "Shift+Tab",
  dialogId: string | null,
) {
  const seen = { quickExit: false, crisisLink: false, leaked: [] as string[] };
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press(key);
    const where = await page.evaluate((id) => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return "body";
      if (el.matches('button[aria-label^="Quick exit"]')) return "quickExit";
      if (el.matches('[data-testid="first-run-crisis-link"]'))
        return "crisisLink";
      if (id && el.closest(`[aria-labelledby="${id}"]`)) return "dialog";
      return `other:${el.tagName}.${String(el.className).slice(0, 30)}`;
    }, dialogId);
    if (where === "quickExit") seen.quickExit = true;
    else if (where === "crisisLink") seen.crisisLink = true;
    else if (where !== "dialog" && dialogId) seen.leaked.push(where);
  }
  return seen;
}

const TRAPPED: { step: Step; id: string }[] = [
  { step: "splash", id: "splash-title" },
  { step: "terms", id: "tos-title" },
  { step: "branch", id: "affiliation-prompt-title" },
  { step: "whatsnew", id: "whats-new-title" },
];

test.describe("first run by keyboard", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const { step, id } of TRAPPED) {
    test(`${step}: Tab and Shift+Tab reach Quick Exit and the 988 link`, async ({
      page,
    }) => {
      await reachStep(page, step);
      for (const key of ["Tab", "Shift+Tab"] as const) {
        const seen = await walkTabOrder(page, key, id);
        expect(seen.quickExit, `${key} reaches Quick Exit`).toBe(true);
        expect(seen.crisisLink, `${key} reaches the 988 link`).toBe(true);
        expect(seen.leaked, `${key} stays in the dialog`).toEqual([]);
      }
    });
  }

  test("tour: Tab and Shift+Tab reach Quick Exit and the 988 link", async ({
    page,
  }) => {
    await reachStep(page, "tour");
    for (const key of ["Tab", "Shift+Tab"] as const) {
      const seen = await walkTabOrder(page, key, null);
      expect(seen.quickExit, `${key} reaches Quick Exit`).toBe(true);
      expect(seen.crisisLink, `${key} reaches the 988 link`).toBe(true);
    }
  });

  test("Quick Exit leaves the site from the keyboard", async ({ page }) => {
    await page.route("https://www.weather.com/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<html><body>stub</body></html>",
      }),
    );
    await reachStep(page, "terms");
    await page.locator('button[aria-label^="Quick exit"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(/weather\.com/, { timeout: 5_000 });
  });

  test("closing a dialog after visiting the dock still returns focus to the page", async ({
    page,
  }) => {
    await reachStep(page, "whatsnew");
    await walkTabOrder(page, "Tab", "whats-new-title");
    await dialog(page, "whats-new-title")
      .getByRole("button", { name: /^Close/ })
      .click();
    await page.locator(".driver-popover").waitFor({ timeout: 20_000 });
    const focusIsLive = await page.evaluate(() => {
      const el = document.activeElement;
      return !!el && el !== document.body && document.contains(el);
    });
    expect(focusIsLive).toBe(true);
  });
});
