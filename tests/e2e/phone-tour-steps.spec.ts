import { test, expect, Page } from "@playwright/test";

/**
 * On a phone the header's Help, Missions, My Packet and Tools buttons are
 * hidden and live in the menu drawer. Every step of the guided tour points at
 * something on screen: on a phone, the steps for those four buttons open the
 * menu and point at its entries; on a wide screen they point at the header
 * buttons, as before.
 */

test.use({ reducedMotion: "reduce" });

const dialog = (page: Page, id: string) =>
  page.locator(`[aria-labelledby="${id}"]`);

async function reachTour(page: Page): Promise<void> {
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
  await dialog(page, "affiliation-prompt-title")
    .getByRole("button", { name: /Skip/ })
    .click();
  await dialog(page, "affiliation-prompt-title").waitFor({ state: "detached" });
  await dialog(page, "whats-new-title")
    .getByRole("button", { name: /^Close/ })
    .click();
  await page.locator(".driver-popover").waitFor({ timeout: 20_000 });
}

type Seen = {
  title: string;
  progress: string;
  targetId: string | null;
  inMenu: boolean;
  visible: boolean;
  inViewport: boolean;
  underPopover: boolean; // over half the target is under the popover
  popoverOnScreen: boolean;
};

// What the veteran sees on the current step: whether the element the tour
// points at is drawn, inside the screen, and not painted over by the popover.
async function seeStep(page: Page): Promise<Seen> {
  return page.evaluate(() => {
    const popover = document.querySelector(".driver-popover") as HTMLElement;
    const p = popover.getBoundingClientRect();
    const target = document.querySelector(
      ".driver-active-element",
    ) as HTMLElement | null;
    const base = {
      title: popover.querySelector(".driver-popover-title")?.textContent ?? "",
      progress:
        popover.querySelector(".driver-popover-progress-text")?.textContent ??
        "",
      popoverOnScreen:
        p.left >= 0 &&
        p.top >= 0 &&
        p.right <= window.innerWidth &&
        p.bottom <= window.innerHeight,
    };
    if (!target || target.id === "driver-dummy-element") {
      return {
        ...base,
        targetId: null,
        inMenu: false,
        visible: true,
        inViewport: true,
        underPopover: false,
      };
    }
    const r = target.getBoundingClientRect();
    const overlap =
      Math.max(0, Math.min(r.right, p.right) - Math.max(r.left, p.left)) *
      Math.max(0, Math.min(r.bottom, p.bottom) - Math.max(r.top, p.top));
    return {
      ...base,
      targetId: target.id,
      inMenu: !!target.closest("[data-vetrate-nav-menu]"),
      visible: target.checkVisibility() && r.width > 0 && r.height > 0,
      inViewport:
        r.left >= 0 &&
        r.top >= 0 &&
        r.right <= window.innerWidth &&
        r.bottom <= window.innerHeight,
      underPopover: overlap / (r.width * r.height) > 0.5,
    };
  });
}

const TOTAL = 9;

async function waitForStep(page: Page, n: number): Promise<Seen> {
  await expect
    .poll(async () => (await seeStep(page)).progress, { timeout: 10_000 })
    .toMatch(new RegExp(`^${n}\\s+of\\s+${TOTAL}$`));
  // Scrolling to the target settles.
  await expect
    .poll(
      async () => {
        const s = await seeStep(page);
        return s.visible && s.inViewport && !s.underPopover
          ? "on screen"
          : JSON.stringify(s);
      },
      { timeout: 10_000, message: `step ${n}` },
    )
    .toBe("on screen");
  return seeStep(page);
}

// Steps that point at a header button on a wide screen and at a menu entry on
// a phone, by position in the tour.
const HEADER_STEPS: Record<number, { wide: string; phone: string }> = {
  4: { wide: "tour-my-packet-btn", phone: "tour-phone-my-packet-btn" },
  5: { wide: "tour-workflow-guide-btn", phone: "tour-phone-workflow-btn" },
  6: { wide: "tour-tools-dropdown", phone: "tour-phone-tools" },
  8: { wide: "tour-help-btn", phone: "tour-phone-help-btn" },
};

async function walk(page: Page, phone: boolean): Promise<void> {
  const next = page.locator(".driver-popover-next-btn");
  const back = page.locator(".driver-popover-prev-btn");
  const problems: string[] = [];

  const check = async (n: number) => {
    const seen = await waitForStep(page, n);
    const header = HEADER_STEPS[n];
    if (header) {
      const want = phone ? header.phone : header.wide;
      if (seen.targetId !== want) {
        problems.push(`step ${n}: points at ${seen.targetId}, wanted ${want}`);
      }
      if (seen.inMenu !== phone) {
        problems.push(`step ${n}: inside the menu is ${seen.inMenu}`);
      }
    } else if (seen.inMenu) {
      problems.push(`step ${n}: menu still open`);
    }
    if (!seen.popoverOnScreen) problems.push(`step ${n}: popover off screen`);
    const drawer = await page.locator("[data-vetrate-nav-menu]").count();
    if (drawer > 0 !== (phone && n in HEADER_STEPS)) {
      problems.push(`step ${n}: menu drawer count ${drawer}`);
    }
  };

  for (let n = 1; n <= TOTAL; n += 1) {
    await check(n);
    if (n < TOTAL) await next.click();
  }
  for (let n = TOTAL - 1; n >= 1; n -= 1) {
    await back.click();
    await check(n);
  }
  expect(problems).toEqual([]);
}

test("390x844 phone: every step points at something on screen, and the menu entries stand in for the hidden buttons", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reachTour(page);
  await walk(page, true);
});

test("1440x900: every step points at the header, as before", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await reachTour(page);
  await walk(page, false);
});

// The tour and the header share one breakpoint: the widest phone and the
// narrowest wide screen.
for (const [width, phone] of [
  [767, true],
  [768, false],
] as const) {
  test(`${width}px wide: the tour uses the ${phone ? "phone menu" : "header buttons"}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await reachTour(page);
    for (let n = 1; n < 4; n += 1) {
      await page.locator(".driver-popover-next-btn").click();
    }
    const seen = await waitForStep(page, 4);
    expect(seen.targetId).toBe(
      phone ? "tour-phone-my-packet-btn" : "tour-my-packet-btn",
    );
  });
}

test("rotating or resizing across the breakpoint with the tour open re-points the step", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reachTour(page);
  for (let n = 1; n < 6; n += 1) {
    await page.locator(".driver-popover-next-btn").click();
  }
  expect((await waitForStep(page, 6)).targetId).toBe("tour-phone-tools");

  await page.setViewportSize({ width: 1280, height: 800 });
  const wide = await waitForStep(page, 6);
  expect(wide.targetId).toBe("tour-tools-dropdown");
  await expect(page.locator("[data-vetrate-nav-menu]")).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  const phone = await waitForStep(page, 6);
  expect(phone.targetId).toBe("tour-phone-tools");
  expect(phone.inMenu).toBe(true);
});

test("ending the tour on a menu step closes the menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await reachTour(page);
  for (let n = 1; n < 4; n += 1) {
    await page.locator(".driver-popover-next-btn").click();
  }
  await waitForStep(page, 4);
  await expect(page.locator("[data-vetrate-nav-menu]")).toHaveCount(1);
  await page.locator(".driver-popover-close-btn").click();
  await expect(page.locator(".driver-popover")).toHaveCount(0);
  await expect(page.locator("[data-vetrate-nav-menu]")).toHaveCount(0);
});
