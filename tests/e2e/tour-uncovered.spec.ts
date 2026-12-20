import { test, expect, Page } from "@playwright/test";

/**
 * On every step of the guided tour the close X, Back and Next can be tapped,
 * and nothing is painted over Quick Exit or the 988 link: five points inside
 * each (near the corners and the centre) hit the control itself. The tour sits
 * below the Quick Exit and 988 row, so a tap meant for the X never starts a
 * call.
 */

const dialog = (page: Page, id: string) =>
  page.locator(`[aria-labelledby="${id}"]`);

async function reachTour(page: Page, textScale: number): Promise<void> {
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
  await page.waitForTimeout(800);
}

type Probe = { name: string; problem: string | null };

// For each control: on screen, and five inner points hit the control itself.
async function probe(page: Page): Promise<Probe[]> {
  return page.evaluate(() => {
    const controls: [string, string][] = [
      ["close X", ".driver-popover-close-btn"],
      ["Next", ".driver-popover-next-btn"],
      ["Back", ".driver-popover-prev-btn"],
      ["Quick Exit", 'button[aria-label^="Quick exit"]'],
      ["988 link", '[data-testid="first-run-crisis-link"]'],
    ];
    return controls.flatMap(([name, selector]) => {
      const el = document.querySelector(selector);
      if (!el || getComputedStyle(el).display === "none") {
        return name === "Back" ? [] : [{ name, problem: "missing" }];
      }
      const r = el.getBoundingClientRect();
      if (
        r.left < 0 ||
        r.top < 0 ||
        r.right > window.innerWidth ||
        r.bottom > window.innerHeight
      ) {
        return [
          {
            name,
            problem: `off screen (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`,
          },
        ];
      }
      const points = [
        [0.15, 0.25],
        [0.85, 0.25],
        [0.15, 0.75],
        [0.85, 0.75],
        [0.5, 0.5],
      ];
      for (const [fx, fy] of points) {
        const hit = document.elementFromPoint(
          r.left + r.width * fx,
          r.top + r.height * fy,
        );
        if (!hit || !(hit === el || el.contains(hit))) {
          const what = hit
            ? `${hit.tagName}.${String(hit.className).slice(0, 30)}`
            : "nothing";
          return [{ name, problem: `covered at ${fx},${fy} by ${what}` }];
        }
      }
      return [{ name, problem: null }];
    });
  });
}

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 320, height: 844 },
  { width: 390, height: 844 },
  { width: 1280, height: 844 },
];

for (const viewport of VIEWPORTS) {
  for (const textScale of [1, 2]) {
    test(`${viewport.width}x${viewport.height} at ${textScale * 100}% text: close, Back, Next, Quick Exit and 988 are uncovered on every step`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await reachTour(page, textScale);

      const problems: string[] = [];
      for (let step = 1; step <= 12; step += 1) {
        const results = await probe(page);
        for (const r of results) {
          if (r.problem) problems.push(`step ${step}: ${r.name} ${r.problem}`);
        }
        const progress = await page
          .locator(".driver-popover-progress-text")
          .innerText();
        const [, at, total] = /(\d+)\s+of\s+(\d+)/.exec(progress) ?? [];
        if (!at || at === total) break;
        await page
          .locator(".driver-popover-next-btn")
          .evaluate((el) => (el as HTMLElement).click());
        await page.waitForTimeout(700);
      }
      expect(problems).toEqual([]);
    });
  }
}
