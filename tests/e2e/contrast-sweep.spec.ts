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

/**
 * axe leaves out text that is scrolled out of view inside a dialog. When
 * something scrolls, this makes the window taller until it fits, then steps
 * through any list whose own height limit still hides text. The whole-page scan
 * also runs at the normal height, where floating controls sit over the page.
 */
async function contrastProblems(
  page: Page,
  wholePage = false,
): Promise<string[]> {
  const size = page.viewportSize()!;
  let hidden = await hiddenHeight(page);
  if (hidden === 0) return scan(page, wholePage);
  const problems = new Set(wholePage ? await scan(page, true) : []);

  let height = size.height;
  for (let i = 0; i < 4 && hidden > 0 && height < MAX_HEIGHT; i++) {
    height = Math.min(MAX_HEIGHT, Math.ceil(height + hidden * 1.2 + 50));
    await page.setViewportSize({ width: size.width, height });
    const before = hidden;
    hidden = await hiddenHeight(page);
    if (hidden === before) break;
  }
  for (const problem of await scan(page, wholePage)) problems.add(problem);
  if (hidden > 0) {
    for (let step = 1; step <= 40; step++) {
      if (!(await scrollLists(page, step))) break;
      for (const problem of await scan(page, wholePage)) problems.add(problem);
    }
    await scrollLists(page, 0);
  }
  await page.setViewportSize(size);
  return [...problems];
}

const MAX_HEIGHT = 16_000;

/** Marks what scrolls in the open dialog, or on the page when none is open. */
async function hiddenHeight(page: Page): Promise<number> {
  return page.evaluate((selector) => {
    document
      .querySelectorAll("[data-sweep-scrolls]")
      .forEach((el) => el.removeAttribute("data-sweep-scrolls"));
    const dialogs = [...document.querySelectorAll<HTMLElement>(selector)];
    const roots = dialogs.length > 0 ? dialogs : [document.body];
    const lists = roots
      .flatMap((root) => [
        root,
        ...root.querySelectorAll<HTMLElement>("*:not(textarea)"),
      ])
      .filter(
        (el) =>
          el !== document.body &&
          /auto|scroll/.test(getComputedStyle(el).overflowY) &&
          el.clientHeight > 0 &&
          el.scrollHeight > el.clientHeight + 1,
      );
    lists.forEach((el) => el.setAttribute("data-sweep-scrolls", ""));
    return Math.max(0, ...lists.map((el) => el.scrollHeight - el.clientHeight));
  }, DIALOG);
}

/** Moves every marked list to the given step; false once none can move. */
async function scrollLists(page: Page, step: number): Promise<boolean> {
  return page.evaluate((index) => {
    let moved = false;
    document
      .querySelectorAll<HTMLElement>("[data-sweep-scrolls]")
      .forEach((el) => {
        const before = el.scrollTop;
        el.scrollTo({
          top: index * el.clientHeight * 0.7,
          behavior: "instant",
        });
        if (el.scrollTop > before) moved = true;
      });
    return moved;
  }, step);
}

async function scan(page: Page, wholePage: boolean): Promise<string[]> {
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
  let builder = new AxeBuilder({ page })
    .options({ resultTypes: ["violations"] })
    .withRules(["color-contrast"]);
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

type Look = {
  name: string;
  theme: "light" | "dark" | "tbi-comfort";
  mode: string;
  width: number;
  height: number;
};

const widthLooks = (theme: "light" | "dark"): Look[] =>
  WIDTHS.map(({ name, width, height }) => ({
    name: `${theme} ${width}px (${name})`,
    theme,
    mode: "none",
    width,
    height,
  }));

const accessibilityLooks = (base: "light" | "dark"): Look[] =>
  LOOKS[base].map(([theme, mode]) => ({
    name: `${theme} ${mode}`,
    theme,
    mode,
    width: 1280,
    height: 900,
  }));

// CI runs one test at a time and this job is near its time limit, so the looks
// run side by side, each in its own browser context. Reduced motion zeroes the
// app's transitions (index.css), so axe never reads a colour halfway through a
// fade or a tab's colour change.
async function sweepLooks(
  browser: Browser,
  looks: Look[],
  run: (page: Page) => ReturnType<typeof sweep>,
  record: string,
): Promise<{ screens: number[]; findings: string }> {
  const results = await Promise.all(
    looks.map(async ({ name, theme, mode, width, height }) => {
      const context = await browser.newContext({
        viewport: { width, height },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      await bootForSweep(page, theme, mode);
      await expect(page.locator("html")).toHaveClass(
        new RegExp(mode === "none" ? theme : `cb-${mode}`),
      );
      const result = await run(page);
      await context.close();
      recordFindings(`${record}-${theme}-${mode}`, width, "chromium", result);
      return {
        screens: result.screens,
        findings: result.findings.map((f) => ({
          ...f,
          screen: `${name}: ${f.screen}`,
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
  for (const [group, looks] of [
    ["at every width", widthLooks(theme)],
    ["with each accessibility look", accessibilityLooks(theme)],
  ] as const) {
    test.describe(`contrast sweep, ${theme} theme ${group}`, () => {
      test("no colour-contrast failure on any tool or tab", async ({
        browser,
      }) => {
        test.setTimeout(1_800_000);
        const { screens, findings } = await sweepLooks(
          browser,
          looks,
          (page) => sweep(page, (p) => contrastProblems(p)),
          "contrast",
        );
        expect(Math.min(...screens)).toBeGreaterThan(48);
        expect(findings).toBe("");
      });

      test("no colour-contrast failure in the states behind input", async ({
        browser,
      }) => {
        test.setTimeout(1_800_000);
        const { findings } = await sweepLooks(
          browser,
          looks,
          (page) => sweepStates(page, contrastProblemsWholePage, ALL_STATES),
          "contrast-states",
        );
        expect(findings).toBe("");
      });
    });
  }
}

/**
 * The sweeps above boot a returning user, so they never see the screens a new
 * visitor meets first. This walks a new visitor through all of them, then opens
 * the full Terms page.
 */
const FIRST_VISIT_LOOKS = [
  ["light", "none"],
  ["dark", "none"],
  ["aaa-high-contrast", "none"],
  ...LOOKS.light,
  ...LOOKS.dark,
] as const;

async function firstVisitProblems(page: Page): Promise<string[]> {
  const found: string[] = [];
  const check = async (screen: string) => {
    for (const problem of await contrastProblems(page))
      found.push(`${screen}: ${problem}`);
  };
  const layer = (id: string) => page.locator(`[aria-labelledby="${id}"]`);

  await page.goto("/");
  await layer("splash-title").waitFor({ timeout: 30_000 });
  await check("Welcome");
  await layer("splash-title")
    .getByRole("button", { name: /Enter Vet-Rate/ })
    .click();

  const accept = layer("tos-title").getByRole("button", {
    name: /I Understand/,
  });
  await expect(accept).toBeEnabled({ timeout: 30_000 });
  // The button changes color as it turns on.
  await expect
    .poll(() => accept.evaluate((button) => button.getAnimations().length))
    .toBe(0);
  await check("Terms");
  await accept.click();

  await layer("affiliation-prompt-title").waitFor();
  await check("Branch picker");
  await layer("affiliation-prompt-title")
    .getByRole("button", { name: /Skip/ })
    .click();
  await layer("affiliation-prompt-title").waitFor({ state: "detached" });

  await layer("whats-new-title").waitFor();
  await check("What's New");
  await layer("whats-new-title")
    .getByRole("button", { name: /^Close/ })
    .click();

  await page.locator(".driver-popover").waitFor({ timeout: 30_000 });
  await check("Tour");

  await page.locator(".driver-popover-close-btn").click();
  await page.locator(".driver-popover").waitFor({ state: "detached" });
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("openTermsOfService")),
  );
  await page
    .getByRole("heading", { name: /Data Storage, Volatility/ })
    .waitFor({ timeout: 30_000 });
  await check("Terms page");
  return found;
}

test.describe("contrast on a first visit", () => {
  for (const [theme, mode] of FIRST_VISIT_LOOKS) {
    test(`every first-visit screen is readable, ${theme} ${mode}`, async ({
      browser,
    }) => {
      test.setTimeout(180_000);
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      await page.addInitScript(
        ([themeName, colorMode]) => {
          localStorage.setItem("vet-rate-theme", themeName);
          localStorage.setItem("vet-rate-color-blind-mode", colorMode);
        },
        [theme, mode],
      );
      page.setDefaultTimeout(15_000);
      const found = await firstVisitProblems(page);
      await context.close();
      expect(found.join("\n")).toBe("");
    });
  }
});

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
      for (const problem of await scan(page, false)) problems.add(problem);
    }
    expect([...problems]).toEqual([]);
  });
});
