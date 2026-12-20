import { test, expect, Page } from "@playwright/test";

/**
 * The tour's Close, Back and Next buttons are at least 44 by 44 px, so they
 * can be tapped without a miss on a phone.
 */

const dialog = (page: Page, id: string) =>
  page.locator(`[aria-labelledby="${id}"]`);

async function reachTour(page: Page, textScale = 1): Promise<void> {
  await page.goto("/");
  if (textScale !== 1) {
    await page.addStyleTag({
      content: `html { font-size: ${textScale * 100}% !important; }`,
    });
  }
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

for (const [name, viewport] of [
  ["phone", { width: 390, height: 844 }],
  ["desktop", { width: 1440, height: 900 }],
] as const) {
  test(`${name}: tour Close and Next are at least 44px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await reachTour(page);
    const sizes = await page.evaluate(() =>
      [
        ".driver-popover-close-btn",
        ".driver-popover-next-btn",
        ".driver-popover-prev-btn",
      ].flatMap((selector) => {
        const el = document.querySelector(selector);
        if (!el || getComputedStyle(el).display === "none") return [];
        const r = el.getBoundingClientRect();
        return [{ selector, width: r.width, height: r.height }];
      }),
    );
    expect(sizes.map((s) => s.selector)).toContain(".driver-popover-close-btn");
    expect(sizes.map((s) => s.selector)).toContain(".driver-popover-next-btn");
    for (const size of sizes) {
      expect(size.height, `${size.selector} height`).toBeGreaterThanOrEqual(44);
      expect(size.width, `${size.selector} width`).toBeGreaterThanOrEqual(44);
    }
  });
}

// At 200% text the popover is no taller than the screen, its text scrolls, and
// Back and Next stay on screen where they can be tapped.
for (const width of [320, 390, 1280]) {
  test(`${width}px wide at 200% text: Back and Next stay on screen on every step`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width > 600 ? 800 : 700 });
    await reachTour(page, 2);
    await page.waitForTimeout(600);

    for (let step = 0; step < 9; step += 1) {
      const m = await page.evaluate(() => {
        const popover = document.querySelector(".driver-popover");
        const next = document.querySelector(
          ".driver-popover-next-btn",
        ) as HTMLElement | null;
        if (!popover || !next) return null;
        const hits = (el: Element) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(
            r.left + r.width / 2,
            r.top + r.height / 2,
          );
          return !!hit && (hit === el || el.contains(hit));
        };
        const box = (el: Element) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
        };
        const prev = document.querySelector(".driver-popover-prev-btn");
        const prevShown = !!prev && getComputedStyle(prev).display !== "none";
        return {
          popover: box(popover),
          next: box(next),
          nextHit: hits(next),
          prevHit: prevShown ? hits(prev!) : true,
          innerHeight: window.innerHeight,
          innerWidth: window.innerWidth,
          label: next.textContent,
        };
      });
      if (!m) break;
      const where = `step ${step + 1}`;
      expect(m.popover.top, `${where}: popover top`).toBeGreaterThanOrEqual(-1);
      expect(m.popover.bottom, `${where}: popover bottom`).toBeLessThanOrEqual(
        m.innerHeight + 1,
      );
      expect(m.next.bottom, `${where}: Next on screen`).toBeLessThanOrEqual(
        m.innerHeight,
      );
      expect(
        m.next.right,
        `${where}: Next inside the width`,
      ).toBeLessThanOrEqual(m.innerWidth);
      expect(m.nextHit, `${where}: Next can be tapped`).toBe(true);
      expect(m.prevHit, `${where}: Back can be tapped`).toBe(true);
      if (/done|finish|let|start/i.test(m.label ?? "")) break;
      await page.locator(".driver-popover-next-btn").click();
      await page.waitForTimeout(500);
    }
  });
}
