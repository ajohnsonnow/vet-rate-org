import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";

/**
 * With text at 200% the header's second row (Accessibility, language, Roadmap
 * and the rest) is wider than a 768 to 1000px window and ran off the right
 * edge, with no way to scroll to it. Where the row does not fit, the header
 * offers the menu drawer instead: nothing in the header may reach past the
 * screen, the page may not scroll sideways, and the drawer must open and hold
 * the Accessibility button.
 */

test.use({ reducedMotion: "reduce" });

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

async function openHome(
  page: Page,
  width: number,
  height = 900,
  textPercent = 200,
) {
  await page.setViewportSize({ width, height });
  await page.route(
    (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
    (route) => route.abort(),
  );
  await page.addInitScript(
    ([version, percent]) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", version);
      localStorage.setItem("vetrate-tour-completed", "true");
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      // Normal text is the app's own setting, left alone so it can be changed.
      if (percent === 100) return;
      document.addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = `html { font-size: ${percent}% !important; }`;
        document.documentElement.appendChild(style);
      });
    },
    [APP_VERSION, textPercent] as const,
  );
  await page.goto("/");
  await page.locator("header").first().waitFor();
  await page.waitForTimeout(800);
}

// Everything in the header that is drawn and sits past either side of the
// screen, and any sideways scroll of the page.
function pastTheScreen(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const found: string[] = [];
    for (const el of document.querySelectorAll("header *")) {
      if (!(el as HTMLElement).checkVisibility({ checkVisibilityCSS: true }))
        continue;
      if (el.closest(".sr-only, .skip-link")) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (r.right > width + 1 || r.left < -1) {
        const label = (
          el.getAttribute("aria-label") ||
          el.textContent ||
          el.tagName
        )
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 30);
        found.push(
          `${el.tagName.toLowerCase()} "${label}" spans ${Math.round(r.left)} to ${Math.round(r.right)} of ${width}`,
        );
      }
    }
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth + 1) {
      found.push(`page scrolls sideways by ${root.scrollWidth - width}px`);
    }
    return found.slice(0, 8);
  });
}

for (const width of [768, 800, 900]) {
  test(`${width}px wide at 200% text: nothing in the header runs off the screen, and the drawer holds Accessibility`, async ({
    page,
  }) => {
    await openHome(page, width);
    expect(await pastTheScreen(page)).toEqual([]);

    const toggle = page.getByRole("button", { name: "Toggle menu" });
    await expect(toggle).toBeVisible();
    await toggle.click();
    const drawer = page.locator("[data-vetrate-nav-menu]");
    await expect(drawer).toBeVisible();
    await expect(
      drawer.getByRole("button", { name: /Accessibility/i }).first(),
    ).toBeVisible();
    // Quick Exit sits top-right at this width: the drawer's own close button
    // must be clear of it, and take a press.
    const close = drawer.getByRole("button", { name: "Close", exact: true });
    await close.click({ trial: true, timeout: 3_000 });
    await close.click({ timeout: 3_000 });
    await expect(drawer).toHaveCount(0);
  });
}

test("1280px wide at 200% text: the header stays on screen", async ({
  page,
}) => {
  await openHome(page, 1280, 900);
  expect(await pastTheScreen(page)).toEqual([]);
});

for (const width of [390, 768, 1024, 1280, 3840]) {
  test(`${width}px wide at normal text: nothing runs off the screen, and where the row fits it stays`, async ({
    page,
  }) => {
    await openHome(page, width, width > 1000 ? 1000 : 844, 100);
    expect(await pastTheScreen(page)).toEqual([]);
    if (width >= 1024) {
      await expect(
        page.getByRole("button", { name: "Toggle menu" }),
      ).toBeHidden();
      await expect(
        page.getByRole("button", { name: /Accessibility settings menu/ }),
      ).toBeVisible();
    }
  });
}

// True while the drawer's button stands in for the second row: it is drawn at
// a width where, with room for the row, it would be hidden.
function drawerStandsIn(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const toggle = document.querySelector(
      '[data-e2e-menu-trigger="mobile-drawer"]',
    ) as HTMLElement | null;
    return (
      !!toggle &&
      window.innerWidth >= 768 &&
      toggle.checkVisibility({ checkVisibilityCSS: true })
    );
  });
}

// Two animation frames and the resize and mutation callbacks between them.
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(resolve, 60)),
        ),
      ),
  );

test("860px wide: choosing Extra Large in the Accessibility menu gives the row's place to the drawer when the menu closes", async ({
  page,
}) => {
  await openHome(page, 860, 900, 100);
  const accessibility = page.getByRole("button", {
    name: /Accessibility settings menu/,
  });
  await expect(accessibility).toBeVisible();
  await expect(page.getByRole("button", { name: "Toggle menu" })).toBeHidden();
  expect(await pastTheScreen(page)).toEqual([]);

  await accessibility.click();
  await page
    .getByRole("button", { name: /Extra Large/i })
    .first()
    .click();
  // The menu is open, and the row stays under the veteran's hand.
  await expect(accessibility).toBeVisible();
  await expect(accessibility).toHaveAttribute("aria-expanded", "true");

  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Toggle menu" })).toBeVisible();
  await expect(accessibility).toBeHidden();
  await settle(page);
  expect(await pastTheScreen(page)).toEqual([]);
  // Focus was in the row; it moves to the button that took the row's place.
  await expect(page.getByRole("button", { name: "Toggle menu" })).toBeFocused();
});

for (const [textPercent, from, to] of [
  [100, 700, 860],
  [200, 1300, 1440],
] as const) {
  test(`dragging the window from ${from} to ${to}px at ${textPercent}% text: nothing is ever cut off, the row changes once and the result holds`, async ({
    page,
  }) => {
    await openHome(page, from, 900, textPercent);
    const states: boolean[] = [];
    const cut: string[] = [];
    const record = async (width: number) => {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      // Below 768px the row is not drawn at all, and the drawer is just the menu.
      if (width >= 768) states.push(await drawerStandsIn(page));
      for (const found of await pastTheScreen(page)) {
        cut.push(`at ${width}px: ${found}`);
      }
    };

    for (let width = from; width <= to; width += 4) await record(width);
    const changes = states.filter((s, i) => i > 0 && s !== states[i - 1]);
    expect(cut).toEqual([]);
    expect(changes.length).toBeLessThanOrEqual(1);

    const last = states.at(-1);
    await page.waitForTimeout(2_000);
    expect(await drawerStandsIn(page)).toBe(last);
    expect(await pastTheScreen(page)).toEqual([]);

    // And back the other way.
    states.length = 0;
    for (let width = to; width >= from; width -= 4) await record(width);
    const backChanges = states.filter((s, i) => i > 0 && s !== states[i - 1]);
    expect(cut).toEqual([]);
    expect(backChanges.length).toBeLessThanOrEqual(1);
  });
}

test("768px wide at normal text: the drawer that stands in for the row holds the version changelog", async ({
  page,
}) => {
  await openHome(page, 768, 900, 100);
  await page.getByRole("button", { name: "Toggle menu" }).click();
  const drawer = page.locator("[data-vetrate-nav-menu]");
  const changelog = drawer.getByRole("button", {
    name: /View version changelog/,
  });
  await changelog.scrollIntoViewIfNeeded();
  await expect(changelog).toBeVisible();
  await expect(changelog).toHaveAttribute("aria-expanded", "false");
  await changelog.click();
  await expect(changelog).toHaveAttribute("aria-expanded", "true");
  const heading = drawer.getByRole("heading", { name: "What's New" });
  await expect(heading).toBeVisible();
  const box = await heading.boundingBox();
  const panel = await drawer.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(panel!.x);
  expect(box!.x + box!.width).toBeLessThanOrEqual(panel!.x + panel!.width + 1);
});

test("the drawer closes when the window gets wide enough for the row, and focus lands on a control, not the page", async ({
  page,
}) => {
  await openHome(page, 1300, 900, 200);
  await page.getByRole("button", { name: "Toggle menu" }).click();
  await expect(page.locator("[data-vetrate-nav-menu]")).toBeVisible();

  await page.setViewportSize({ width: 1500, height: 900 });
  await expect(page.locator("[data-vetrate-nav-menu]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Toggle menu" })).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const active = document.activeElement;
        return !!active && !!active.closest("#header-desktop-nav");
      }),
    )
    .toBe(true);
});
