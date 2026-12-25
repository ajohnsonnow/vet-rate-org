import { test, expect, Browser, Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  CONTRAST_STATES,
  STATES,
  WIDTHS,
  bootForSweep,
  describeFindings,
  recordFindings,
  sweep,
  sweepStates,
} from "./sweep";
import { gradientProblems } from "./gradientContrast";

/**
 * Colour contrast on every swept screen (home, all 48 tools, every tab), in
 * the light and dark themes, at 390, 1280 and 3840px, and in the High Contrast,
 * color-blind and TBI Comfort themes at 1280px. Runs axe's
 * `color-contrast` rule (WCAG 1.4.3: 4.5:1 for text, 3:1 for large text) and
 * fails on any node it reports.
 *
 * axe marks text over gradients as "incomplete" instead of failing it, so
 * gradientContrast.ts checks that text.
 *
 * Honest limit: text over images or overlapping layers is not checked here.
 */

const ALL_STATES = [...STATES, ...CONTRAST_STATES];

const DIALOG = '[role="dialog"], [aria-modal="true"]';

// In the states sweep the whole page is scanned, so anything still painted
// around or behind a dialog (a floating badge at 3840px) is checked too.
const contrastProblemsWholePage = (page: Page) => contrastProblems(page, true);

async function contrastProblems(
  page: Page,
  wholePage = false,
): Promise<string[]> {
  // A tab that has just lost its active state can still be mid-transition;
  // wait for every running animation and transition to finish before reading
  // colours.
  // Bounded: an animation that repeats for ever would otherwise hold the sweep
  // until the test times out.
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document
          .getAnimations()
          .map((animation) =>
            animation.playState === "running"
              ? animation.finished.catch(() => undefined)
              : undefined,
          ),
      ),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]),
  );
  const inDialog = !wholePage && (await page.locator(DIALOG).count()) > 0;
  let builder = new AxeBuilder({ page }).withRules(["color-contrast"]);
  if (inDialog) builder = builder.include(DIALOG);
  const { violations } = await builder.analyze();
  const problems = new Set<string>();
  for (const violation of violations) {
    for (const node of violation.nodes) {
      const data = (node.any[0]?.data ?? {}) as {
        fgColor?: string;
        bgColor?: string;
        contrastRatio?: number;
        expectedContrastRatio?: string;
      };
      const text = node.html.replace(/\s+/g, " ").slice(0, 90);
      problems.add(
        `${data.contrastRatio ?? "?"}:1 (needs ${data.expectedContrastRatio ?? "4.5:1"}) ${data.fgColor} on ${data.bgColor} | ${String(node.target[0]).slice(0, 80)} | ${text}`,
      );
    }
  }
  for (const pale of await gradientProblems(page, wholePage))
    problems.add(pale);
  if (wholePage) {
    for (const pulsing of await pulsingText(page)) problems.add(pulsing);
  }
  return [...problems];
}

/**
 * Text inside an element that fades in and out. The sweep runs with reduced
 * motion, so axe reads such text at full strength; with motion on, its
 * contrast falls well below the minimum halfway through each pulse.
 */
async function pulsingText(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("body *")]
      .filter(
        (el) =>
          getComputedStyle(el).animationName.split(", ").includes("pulse") &&
          (el.textContent ?? "").trim() !== "" &&
          el.getBoundingClientRect().width > 1,
      )
      .map(
        (el) =>
          `text fades with a pulse animation | ${el.outerHTML.replace(/\s+/g, " ").slice(0, 110)}`,
      ),
  );
}

for (const theme of ["light", "dark"] as const) {
  for (const viewport of WIDTHS) {
    test.describe(`contrast sweep, ${theme} theme, ${viewport.width}px (${viewport.name})`, () => {
      // Reduced motion zeroes the app's transitions (index.css), so axe never
      // reads a colour halfway through a fade or a tab's colour change.
      test.use({
        viewport: { width: viewport.width, height: viewport.height },
        contextOptions: { reducedMotion: "reduce" },
      });

      test("no colour-contrast failure on any tool or tab", async ({
        page,
      }, testInfo) => {
        test.setTimeout(1_800_000);
        await bootForSweep(page, theme);
        const result = await sweep(page, (p) => contrastProblems(p));
        recordFindings(
          `contrast-${theme}`,
          viewport.width,
          testInfo.project.name,
          result,
        );
        expect(result.screens).toBeGreaterThan(48);
        expect(describeFindings(result.findings)).toBe("");
      });

      test("no colour-contrast failure in the states behind input", async ({
        page,
      }, testInfo) => {
        test.setTimeout(1_800_000);
        await bootForSweep(page, theme);
        const result = await sweepStates(
          page,
          contrastProblemsWholePage,
          ALL_STATES,
        );
        recordFindings(
          `contrast-states-${theme}`,
          viewport.width,
          testInfo.project.name,
          result,
        );
        expect(describeFindings(result.findings)).toBe("");
      });
    });
  }
}

const COLOR_MODES = [
  "protanopia",
  "deuteranopia",
  "tritanopia",
  "high-contrast",
];

const LOOKS = {
  light: COLOR_MODES.map((mode) => ["light", mode] as const),
  dark: [
    ...COLOR_MODES.map((mode) => ["dark", mode] as const),
    ["tbi-comfort", "none"] as const,
  ],
};

// CI runs one test at a time and this job is near its time limit, so the looks
// run side by side, each in its own browser context.
async function sweepLooks(
  browser: Browser,
  base: "light" | "dark",
  run: (page: Page) => ReturnType<typeof sweep>,
): Promise<{ screens: number[]; findings: string }> {
  const results = await Promise.all(
    LOOKS[base].map(async ([theme, mode]) => {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      await bootForSweep(page, theme, mode);
      await expect(page.locator("html")).toHaveClass(
        new RegExp(mode === "none" ? theme : `cb-${mode}`),
      );
      const { screens, findings } = await run(page);
      await context.close();
      return {
        screens,
        findings: findings.map((f) => ({
          ...f,
          screen: `${theme} ${mode}: ${f.screen}`,
        })),
      };
    }),
  );
  return {
    screens: results.map(({ screens }) => screens),
    findings: describeFindings(results.flatMap(({ findings }) => findings)),
  };
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`contrast sweep, ${theme} theme with each accessibility look`, () => {
    test("no colour-contrast failure on any tool or tab", async ({
      browser,
    }) => {
      test.setTimeout(1_800_000);
      const { screens, findings } = await sweepLooks(browser, theme, (page) =>
        sweep(page, (p) => contrastProblems(p)),
      );
      expect(Math.min(...screens)).toBeGreaterThan(48);
      expect(findings).toBe("");
    });

    test("no colour-contrast failure in the states behind input", async ({
      browser,
    }) => {
      test.setTimeout(1_800_000);
      const { findings } = await sweepLooks(browser, theme, (page) =>
        sweepStates(page, contrastProblemsWholePage, ALL_STATES),
      );
      expect(findings).toBe("");
    });
  });
}

/**
 * The sweeps above read a card's hover colours only when the mouse happens to
 * be left over it, so this puts the pointer on every card in turn.
 */
test.describe("contrast under the pointer, dark theme", () => {
  test.use({
    viewport: { width: 1280, height: 800 },
    contextOptions: { reducedMotion: "reduce" },
  });

  test("every VA Resources card stays readable with the pointer on it", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await bootForSweep(page, "dark");
    await page.evaluate(() =>
      window.dispatchEvent(new CustomEvent("openVAResources")),
    );
    const dialog = page.getByRole("dialog").first();
    const sections = dialog.locator("button:has(h3)");
    await sections.first().waitFor();
    for (const section of await sections.all()) {
      const shown = await dialog.locator("h4").count();
      await section.click();
      // That closed a section which was already open, so open it again.
      if ((await dialog.locator("h4").count()) < shown) await section.click();
    }
    const cards = dialog.locator(".grid > *");
    const count = await cards.count();
    expect(count).toBeGreaterThan(40);

    const problems = new Set<string>();
    for (let i = 0; i < count; i++) {
      await cards.nth(i).hover();
      for (const problem of await contrastProblems(page)) problems.add(problem);
    }
    expect([...problems]).toEqual([]);
  });
});
