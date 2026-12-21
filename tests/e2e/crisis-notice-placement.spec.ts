import { readFileSync } from "node:fs";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { blockedNoticeControls, dismissDisclaimer, openTool } from "./helpers";

/**
 * The 988 notice stays on screen, one tap or one Tab stop from its call link,
 * and it does not cover the controls of the panel it is raised in. Every
 * control named here is scrolled to and checked for what would receive the
 * press, which is what a veteran's thumb or a click does.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

const PHONE = { width: 390, height: 844 };
const SHORT_PHONE = { width: 390, height: 568 };
const DESKTOP = { width: 1440, height: 900 };

const asReturningVeteran = (version: string) => {
  localStorage.setItem("vet-rate-tos-accepted", "true");
  localStorage.setItem("vet_rate_last_seen_version", version);
  localStorage.setItem("vetrate-tour-completed", "true");
  localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
  localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
};

// A stand-in that only makes the AI offer show up. The consent step is never
// accepted, so nothing is sent anywhere.
const withAnAIKeyOnFile = () =>
  localStorage.setItem("vetrate_gemini_key", "local-e2e-stand-in");

type Size = { width: number; height: number };

// Nothing leaves this machine: a request to any other host is stopped, and
// the test fails if it was one the AI sends to.
const outside: string[] = [];
test.beforeEach(async ({ page }) => {
  outside.length = 0;
  await page.route(
    (url) => !["127.0.0.1", "localhost"].includes(url.hostname),
    (route) => {
      outside.push(new URL(route.request().url()).hostname);
      return route.abort();
    },
  );
});
test.afterEach(() => {
  expect(
    outside.filter((host) => host.includes("googleapis")),
    "requests to Google",
  ).toEqual([]);
});

async function openApp(
  page: Page,
  size: Size,
  { aiKey = false } = {},
): Promise<void> {
  await page.setViewportSize(size);
  await page.addInitScript(asReturningVeteran, APP_VERSION);
  if (aiKey) await page.addInitScript(withAnAIKeyOnFile);
  await page.goto("/");
  await dismissDisclaimer(page);
}

const notice = (page: Page) =>
  page.getByRole("region", { name: "Veterans Crisis Line" });

async function raiseNotice(page: Page): Promise<void> {
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("vetrate:crisis-resources")),
  );
  await expect(notice(page)).toBeVisible();
}

/** What stops a press on `target`, after scrolling to it; "" when nothing. */
async function whatStopsPress(target: Locator): Promise<string> {
  try {
    await target.click({ trial: true, timeout: 4_000 });
    return "";
  } catch (error) {
    const lines = (error as Error).message.split("\n");
    return [lines[0], ...lines.slice(-6)].join(" | ");
  }
}

async function expectPressable(target: Locator, label: string): Promise<void> {
  expect(await whatStopsPress(target), label).toBe("");
}

/** The whole notice is on the screen and every control in it can be pressed. */
async function expectNoticeUsable(page: Page, label: string): Promise<void> {
  const size = page.viewportSize()!;
  await expect
    .poll(
      async () => {
        const box = await notice(page).boundingBox();
        if (!box) return "the notice is not drawn";
        const inside =
          box.y >= -0.5 &&
          box.y + box.height <= size.height + 0.5 &&
          box.x >= -0.5 &&
          box.x + box.width <= size.width + 0.5;
        return inside ? "" : `the notice is at ${JSON.stringify(box)}`;
      },
      { message: `${label}: notice on screen` },
    )
    .toBe("");
  // A floating button lifts clear of the notice over a short transition.
  await expect
    .poll(() => blockedNoticeControls(page), {
      message: `${label}: notice controls`,
    })
    .toEqual([]);
}

/** The panel ends where the notice begins: the notice lies over none of it. */
async function expectEndsAboveNotice(
  page: Page,
  panel: Locator,
  label: string,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const box = await panel.boundingBox();
        const bar = await notice(page).boundingBox();
        if (!box || !bar) return "not drawn";
        const under = box.y + box.height - bar.y;
        return under <= 1
          ? ""
          : `${Math.round(under)}px of it is under the notice`;
      },
      { message: `${label}: the panel ends above the notice` },
    )
    .toBe("");
}

async function expectNoHorizontalScroll(
  page: Page,
  label: string,
): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, `${label}: horizontal scroll`).toBeLessThanOrEqual(0);
}

/** Tab presses it takes to land on the notice's Dismiss button, or -1. */
async function tabsToDismiss(page: Page, key: string): Promise<number> {
  for (let presses = 1; presses <= 80; presses += 1) {
    await page.keyboard.press(key);
    const onDismiss = await page.evaluate(
      () =>
        document.activeElement?.getAttribute("aria-label") ===
        "Dismiss crisis resources",
    );
    if (onDismiss) return presses;
  }
  return -1;
}

const frontDialog = (page: Page) => page.locator('[aria-modal="true"]').last();

test.describe("Header phone menu drawer", () => {
  for (const size of [PHONE, SHORT_PHONE]) {
    test(`Roadmap and Ideas? can be pressed at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await openApp(page, size);
      await page.getByLabel("Toggle menu").click();
      const drawer = page.locator('[data-e2e-menu-panel="mobile-drawer"]');
      await expect(drawer).toBeVisible();
      await raiseNotice(page);

      await expectNoticeUsable(page, "drawer");
      await expectPressable(
        drawer.getByRole("button", { name: /Roadmap/ }),
        "Roadmap",
      );
      const ideas = drawer.getByRole("button", { name: /Ideas/ });
      await expectPressable(ideas, "Ideas?");
      await expectEndsAboveNotice(
        page,
        page.locator("[data-vetrate-nav-menu]"),
        "drawer",
      );
      await ideas.click();
      await expect(drawer).toHaveCount(0);
    });
  }

  test("Tab from the drawer reaches the notice's Dismiss", async ({ page }) => {
    await openApp(page, PHONE);
    await page.getByLabel("Toggle menu").click();
    await raiseNotice(page);
    expect(await tabsToDismiss(page, "Tab")).toBeGreaterThan(0);
  });
});

test.describe("Turning the phone with the menu open", () => {
  for (const turned of [
    { width: 844, height: 390 },
    { width: 1024, height: 768 },
  ]) {
    test(`the notice is still on screen at ${turned.width}x${turned.height}`, async ({
      page,
    }) => {
      await openApp(page, PHONE);
      await page.getByLabel("Toggle menu").click();
      const drawer = page.locator('[data-e2e-menu-panel="mobile-drawer"]');
      await expect(drawer).toBeVisible();
      await raiseNotice(page);

      await page.setViewportSize(turned);
      await expect(drawer).toBeHidden();
      await expectNoticeUsable(page, "turned");
      await expectPressable(
        notice(page).locator('a[href^="tel:"]'),
        "the call link",
      );

      await page.setViewportSize(PHONE);
      await expectNoticeUsable(page, "turned back");
    });
  }
});

test.describe("The phone's bottom bar", () => {
  for (const size of [PHONE, SHORT_PHONE, { width: 320, height: 480 }]) {
    test(`its four buttons can be pressed at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await openApp(page, size);
      await raiseNotice(page);
      await expectNoticeUsable(page, "bottom bar");
      const bar = page
        .locator('nav[aria-label="Main navigation"]')
        .filter({ has: page.getByRole("button", { name: /Missions/ }) });
      for (const name of ["Search", "Calculator", "My Packet", "Missions"]) {
        await expectPressable(
          bar.getByRole("button", { name: new RegExp(name) }),
          name,
        );
      }
      await expect
        .poll(
          async () => {
            const above = await notice(page).boundingBox();
            const below = await bar.boundingBox();
            return above && below && above.y + above.height <= below.y + 1;
          },
          { message: "the notice stands on the bottom bar" },
        )
        .toBe(true);
    });
  }

  test("a cover taken off the bar, with no resize, lets the notice stand on it", async ({
    page,
  }) => {
    await openApp(page, PHONE);
    await page.evaluate(() => {
      const cover = document.createElement("div");
      cover.id = "cole-cover";
      cover.style.cssText =
        "position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.4)";
      document.body.append(cover);
    });
    await raiseNotice(page);
    const bar = page
      .locator('nav[aria-label="Main navigation"]')
      .filter({ has: page.getByRole("button", { name: /Missions/ }) });
    // Let the notice's first fit settle, then take the cover away: nothing
    // is resized, so only the change to the page can tell the notice.
    await page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          ),
        ),
    );
    await page.evaluate(() => document.getElementById("cole-cover")!.remove());

    await expectPressable(
      bar.getByRole("button", { name: /My Packet/ }),
      "My Packet",
    );
    await expectNoticeUsable(page, "cover taken off");
  });

  for (const size of [PHONE, DESKTOP]) {
    test(`the floating buttons are not under the notice at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await openApp(page, size);
      await raiseNotice(page);
      await expectNoticeUsable(page, "floating buttons");
      const underTheNotice = () =>
        page.evaluate(() => {
          const bar = document
            .querySelector("[data-crisis-help]")!
            .getBoundingClientRect();
          const floating = [
            ...document.querySelectorAll(
              ".above-mobile-nav, .above-mobile-nav-stacked",
            ),
          ].filter((el) => el.getClientRects().length > 0);
          return floating.length === 0
            ? ["none drawn"]
            : floating
                .filter((el) => el.getBoundingClientRect().bottom > bar.top + 1)
                .map((el) => el.className.slice(0, 40));
        });
      await expect
        .poll(underTheNotice, { message: "floating buttons under the notice" })
        .toEqual([]);
    });
  }
});

test.describe("The docked AI Navigator", () => {
  for (const size of [PHONE, { width: 768, height: 1024 }, DESKTOP]) {
    test(`the notice is whole and its links work at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await openApp(page, size);
      await page.getByRole("button", { name: /Open AI Navigator/ }).click();
      const assistant = page.locator("[data-docked-assistant]");
      await expect(assistant).toBeVisible();
      await raiseNotice(page);

      await expectNoticeUsable(page, "AI Navigator");
      await expectEndsAboveNotice(page, assistant, "AI Navigator");
      for (const link of ["tel:", "sms:", "https:"]) {
        await expectPressable(
          notice(page).locator(`a[href^="${link}"]`),
          `the ${link} link`,
        );
      }
      await expectPressable(
        assistant.getByRole("textbox"),
        "the assistant's question box",
      );
    });
  }
});

test.describe("Quick search", () => {
  for (const size of [PHONE, SHORT_PHONE, DESKTOP]) {
    test(`results and hints sit above the notice at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await openApp(page, size);
      await page.keyboard.press("Control+k");
      const search = page.getByRole("dialog", { name: "Quick search" });
      await expect(search).toBeVisible();
      await page.getByLabel("Search query").fill("a");
      await expect(search.getByRole("button").nth(5)).toBeVisible();
      await raiseNotice(page);

      await expectNoticeUsable(page, "search");
      await expectEndsAboveNotice(page, search, "search");
      await expectPressable(
        page.getByText("Powered by Local Search"),
        "the hints footer",
      );
      await expectPressable(
        search.getByRole("button").first(),
        "the first result",
      );
      await expectPressable(
        search.getByRole("button").last(),
        "the last result",
      );
      expect(await tabsToDismiss(page, "Tab")).toBeGreaterThan(0);
    });
  }
});

/** Witness Bench, as far as the question about an edit that is not saved. */
async function askAboutUnsavedEdit(page: Page): Promise<Locator> {
  await openTool(page, "openWitnessBench");
  const bench = frontDialog(page);
  await bench.getByRole("button", { name: /Spouse/ }).click();
  await bench.locator("input[type=text]").nth(0).fill("tinnitus");
  await bench.locator("input[type=text]").nth(1).fill("Pat Lee");
  await bench.getByRole("button", { name: /Start Interview/ }).click();
  const generate = bench.getByRole("button", { name: /Generate Statement/ });
  while (!(await generate.isVisible())) {
    await bench.locator("textarea").first().fill("The days at work are long.");
    await bench.getByRole("button", { name: /Next →/ }).click();
  }
  await generate.click();
  await page.locator("#witness-bench-statement").fill("A few plain words.");
  await bench.getByRole("button", { name: "Close", exact: true }).click();
  const question = page.getByRole("alertdialog");
  await expect(question).toBeVisible();
  return question;
}

test.describe("Choice dialog", () => {
  for (const size of [PHONE, SHORT_PHONE]) {
    test(`Tab goes round to the notice's Dismiss, both ways, at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await openApp(page, size);
      const question = await askAboutUnsavedEdit(page);
      const whole = (await question.boundingBox())!.height;
      await raiseNotice(page);
      await expectNoticeUsable(page, "choice dialog");
      await expectEndsAboveNotice(page, question, "choice dialog");
      // The strip comes off the layer behind the dialog, so the dialog keeps
      // its own size where the screen has room for it.
      await expect
        .poll(async () => (await question.boundingBox())!.height)
        .toBeGreaterThanOrEqual(whole - 1);

      const keep = question.getByRole("button", { name: /Stay and keep/ });
      const lose = question.getByRole("button", { name: /Close and lose/ });
      await expectPressable(keep, "the keeping choice");
      await expectPressable(lose, "the other choice");

      await keep.focus();
      expect(await tabsToDismiss(page, "Tab"), "Tab").toBeGreaterThan(0);
      await keep.focus();
      expect(
        await tabsToDismiss(page, "Shift+Tab"),
        "Shift+Tab",
      ).toBeGreaterThan(0);

      // Dismissing hands focus back inside the dialog, and Tab still goes
      // round the two choices.
      await page.keyboard.press("Enter");
      await expect(notice(page)).toHaveCount(0);
      await expect(question.locator(":focus")).toHaveCount(1);
      await page.keyboard.press("Tab");
      await expect(question.locator(":focus")).toHaveCount(1);
    });
  }
});

test.describe("Choice dialog, after a click on its words", () => {
  test("Tab stays in the dialog and Escape still keeps the words", async ({
    page,
  }) => {
    await openApp(page, PHONE);
    const question = await askAboutUnsavedEdit(page);
    await question.getByRole("heading").click();
    await page.keyboard.press("Tab");
    await expect(question.locator(":focus")).toHaveCount(1);
    await question.getByRole("heading").click();
    await page.keyboard.press("Escape");
    await expect(question).toHaveCount(0);
  });
});

test.describe("A short screen", () => {
  test("the AI consent buttons can be pressed", async ({ page }) => {
    await openApp(page, SHORT_PHONE, { aiKey: true });
    await openTool(page, "openNexusBuilder");
    const nexus = frontDialog(page);
    await nexus.locator("input[type=text]").first().fill("Tinnitus");
    await nexus.getByRole("button", { name: "Continue", exact: true }).click();
    const next = nexus.getByRole("button", { name: "Next Step" });
    while (await next.isVisible()) {
      const text = nexus.locator("textarea:visible, input[type=text]:visible");
      for (let i = 0; i < (await text.count()); i += 1) {
        await text.nth(i).fill("Plain details about the days at work.");
      }
      const choice = nexus.locator("input[type=radio]:visible");
      if (await choice.count()) await choice.first().check({ force: true });
      await next.click();
    }
    await nexus.getByRole("button", { name: /Enhance with AI/ }).click();
    const consent = page.locator('[aria-labelledby="ai-consent-title"]');
    await expect(consent).toBeVisible();
    await raiseNotice(page);

    await expectNoticeUsable(page, "AI consent");
    await expectEndsAboveNotice(page, consent, "AI consent");
    await expectPressable(
      consent.getByRole("button", { name: /No Thanks/ }),
      "No Thanks",
    );
    await expectPressable(
      consent.getByRole("button", { name: /I Understand/ }),
      "I Understand",
    );
  });

  test("Nexus Builder's Continue and Next Step can be pressed", async ({
    page,
  }) => {
    await openApp(page, SHORT_PHONE);
    await openTool(page, "openNexusBuilder");
    const nexus = frontDialog(page);
    await raiseNotice(page);
    await nexus.locator("input[type=text]").first().fill("Tinnitus");
    await expectNoticeUsable(page, "Nexus Builder, first step");
    await expectPressable(
      nexus.getByRole("button", { name: "Continue", exact: true }),
      "Continue",
    );
    await nexus.getByRole("button", { name: "Continue", exact: true }).click();
    await expectNoticeUsable(page, "Nexus Builder, second step");
    await expectPressable(
      nexus.getByRole("button", { name: "Next Step" }),
      "Next Step",
    );
  });

  // Tools whose Close button is in the footer of the panel.
  for (const tool of [
    "openCommunityRoadmap",
    "openLegislativeWatchdog",
    "openRedTeam",
    "openVsoHelp",
    "openWorkflowGuide",
    "openStateBenefitHunter",
  ]) {
    test(`${tool}: the footer Close button can be pressed`, async ({
      page,
    }) => {
      await openApp(page, SHORT_PHONE);
      await openTool(page, tool);
      await raiseNotice(page);
      await expectNoticeUsable(page, tool);
      await expectEndsAboveNotice(page, frontDialog(page), tool);
      await expectPressable(
        frontDialog(page)
          .getByRole("button", { name: "Close", exact: true })
          .last(),
        `${tool} Close`,
      );
    });
  }

  test("the Field Manual's last entries can be pressed", async ({ page }) => {
    await openApp(page, SHORT_PHONE);
    await openTool(page, "openUserManual");
    await raiseNotice(page);
    await expectNoticeUsable(page, "Field Manual");
    await expectEndsAboveNotice(page, frontDialog(page), "Field Manual");
    const manual = frontDialog(page);
    await expectPressable(
      manual.getByRole("button", { name: /Start Interactive Tour/ }),
      "Start Interactive Tour",
    );
    await expectPressable(
      manual.getByRole("button", { name: /Report a Bug/ }),
      "Report a Bug",
    );
  });
});

test.describe("Dismissing the notice", () => {
  test("gives the panel back as it was", async ({ page }) => {
    await openApp(page, SHORT_PHONE);
    await page.keyboard.press("Control+k");
    const search = page.getByRole("dialog", { name: "Quick search" });
    await expect(search).toBeVisible();
    const inlineSizes = () =>
      page.evaluate(() => {
        const box = document.querySelector('[aria-label="Quick search"]')!;
        const parent = box.parentElement!;
        return [box.getAttribute("style"), parent.getAttribute("style")].join(
          "|",
        );
      });
    const before = await inlineSizes();

    await raiseNotice(page);
    await expect.poll(inlineSizes).not.toBe(before);
    await notice(page)
      .getByRole("button", { name: "Dismiss crisis resources" })
      .click();
    await expect(notice(page)).toHaveCount(0);
    expect(await inlineSizes()).toBe(before);
  });
});

test.describe("About Us", () => {
  for (const size of [DESKTOP, { width: 1920, height: 1080 }, PHONE]) {
    test(`Close can be pressed at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await openApp(page, size);
      await openTool(page, "openAboutUs");
      await raiseNotice(page);
      await expectNoticeUsable(page, "About Us");
      await expectEndsAboveNotice(page, frontDialog(page), "About Us");
      await expectPressable(
        frontDialog(page)
          .getByRole("button", { name: "Close", exact: true })
          .last(),
        "Close",
      );
    });
  }
});

test.describe("The page behind", () => {
  for (const size of [PHONE, { width: 320, height: 480 }, DESKTOP]) {
    test(`its foot can be scrolled above the notice at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await openApp(page, size);
      await raiseNotice(page);
      await expectNoticeUsable(page, "page");
      // Whatever scrolls the page, the document or the app's own scroller.
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        for (const el of document.elementsFromPoint(
          window.innerWidth / 2,
          100,
        )) {
          el.scrollTop = el.scrollHeight;
        }
      });
      const last = page.locator("footer a:visible").last();
      await expectEndsAboveNotice(page, last, "the last footer link");
      await expectPressable(last, "the last footer link");
    });
  }
});

test.describe("The guided tour with the phone menu open", () => {
  test("the notice leaves the menu entry the step points at in view", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await page.addInitScript((version: string) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", version);
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
    }, APP_VERSION);
    await page.goto("/");
    await page.locator(".driver-popover").waitFor({ timeout: 30_000 });
    for (let step = 1; step < 4; step += 1) {
      await page.locator(".driver-popover-next-btn").click();
    }
    const target = page.locator("#tour-phone-my-packet-btn");
    await expect(target).toBeVisible();
    await raiseNotice(page);

    await expectNoticeUsable(page, "tour");
    await expect(
      page.locator(".driver-popover [data-crisis-help]"),
    ).toBeVisible();
    const covered = await page.evaluate(() => {
      const spot = document
        .querySelector("#tour-phone-my-packet-btn")!
        .getBoundingClientRect();
      const box = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect();
      const hits = (other: DOMRect) =>
        spot.left < other.right &&
        spot.right > other.left &&
        spot.top < other.bottom &&
        spot.bottom > other.top;
      return {
        offScreen: spot.top < 0 || spot.bottom > window.innerHeight,
        underStep: hits(box(".driver-popover")),
        underNotice: hits(box("[data-crisis-help]")),
      };
    });
    expect(covered).toEqual({
      offScreen: false,
      underStep: false,
      underNotice: false,
    });
  });
});

const SHORT_SCREENS = [
  { width: 844, height: 390 },
  { width: 568, height: 320 },
];

// The tour starts by itself for a veteran who has not seen it.
async function openAppAtTheTour(page: Page, size: Size): Promise<void> {
  await page.setViewportSize(size);
  await page.addInitScript((version: string) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vet_rate_last_seen_version", version);
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
  }, APP_VERSION);
  await page.goto("/");
  await page.locator(".driver-popover").waitFor({ timeout: 30_000 });
}

/** Every step from `step` on: the notice whole, and every button works. */
async function walkTour(page: Page, from: number, label: string) {
  const tour = page.locator(".driver-popover");
  const next = tour.locator(".driver-popover-next-btn");
  const title = tour.locator(".driver-popover-title");
  for (let step = from; step <= 20; step += 1) {
    const at = `${label}, step ${step}`;
    await expectNoticeUsable(page, at);
    await expectPressable(next, `${at}: Next`);
    await expectPressable(
      tour.locator(".driver-popover-close-btn"),
      `${at}: X`,
    );
    if (step > 1) {
      await expectPressable(
        tour.locator(".driver-popover-prev-btn"),
        `${at}: Back`,
      );
    }
    const box = (await tour.boundingBox())!;
    const size = page.viewportSize()!;
    expect(box.y, `${at}: the step's top`).toBeGreaterThanOrEqual(-0.5);
    expect(box.y + box.height, `${at}: the step's foot`).toBeLessThanOrEqual(
      size.height + 0.5,
    );
    if (!/next/i.test(await next.innerText())) return;
    const before = await title.innerText();
    await next.click();
    await expect(title).not.toHaveText(before);
  }
}

test.describe("The guided tour on a short screen", () => {
  for (const size of SHORT_SCREENS) {
    test(`with the notice up first, every step works at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await openApp(page, size);
      await raiseNotice(page);
      await openTool(page, "openUserManual");
      await page
        .getByRole("button", { name: /Start Interactive Tour/ })
        .click();
      await page.locator(".driver-popover").waitFor({ timeout: 30_000 });
      await walkTour(page, 1, "started with the notice up");
    });

    test(`turning the phone to ${size.width}x${size.height} at step 4`, async ({
      page,
    }) => {
      await openAppAtTheTour(page, PHONE);
      for (let step = 1; step < 4; step += 1) {
        await page.locator(".driver-popover-next-btn").click();
      }
      await raiseNotice(page);
      await page.setViewportSize(size);
      await walkTour(page, 4, "turned at step 4");
    });
  }
});

test.describe("Quick Exit and the page width", () => {
  for (const size of [{ width: 320, height: 640 }, PHONE, DESKTOP]) {
    test(`Quick Exit can be pressed, in a dialog and out, at ${size.width}px`, async ({
      page,
    }) => {
      await openApp(page, size);
      const quickExit = page.getByRole("button", { name: /^Quick exit/i });
      await raiseNotice(page);
      await expect(quickExit).toBeVisible();
      await expectPressable(quickExit, "Quick Exit on the page");

      await openTool(page, "openAboutUs");
      await expect(quickExit).toBeVisible();
      await expectPressable(quickExit, "Quick Exit over a dialog");
      await expectNoticeUsable(page, "Quick Exit");
    });
  }

  for (const size of [
    { width: 390, height: 844 },
    { width: 3840, height: 2160 },
  ]) {
    test(`no horizontal scroll at ${size.width}px with the notice shown`, async ({
      page,
    }) => {
      await openApp(page, size);
      await raiseNotice(page);
      await expectNoHorizontalScroll(page, "page");
      await openTool(page, "openAboutUs");
      await expectNoHorizontalScroll(page, "dialog");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Control+k");
      await expect(
        page.getByRole("dialog", { name: "Quick search" }),
      ).toBeVisible();
      await expectNoHorizontalScroll(page, "search");
      await expectNoticeUsable(page, "wide");
    });
  }
});
