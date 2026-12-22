import { readFileSync } from "node:fs";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { dismissDisclaimer, openTool } from "./helpers";

/**
 * In the Appeals Lane Advisor a selected answer must look different from an
 * unselected one in every theme, by more than colour. The dark theme once
 * mapped the selected blue onto the same gray as the unselected button, so
 * the veteran could not see which time answer they had picked.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

type Look = {
  background: string;
  border: string;
  borderWidth: number;
  text: string;
};

async function openAdvisor(page: Page, theme: string): Promise<Locator> {
  await page.addInitScript(
    ({ version, mode }) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", version);
      localStorage.setItem("vetrate-tour-completed", "true");
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      localStorage.setItem("vet-rate-theme", mode);
    },
    { version: APP_VERSION, mode: theme },
  );
  await page.goto("/");
  await dismissDisclaimer(page);
  await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
  await openTool(page, "openAppealsLaneAdvisor");
  const dialog = page.getByRole("dialog", { name: /Appeals Lane Advisor/ });
  await expect(dialog).toBeVisible();
  return dialog;
}

// Colours are read after the button's colour transition has finished, so the
// check sees what the veteran sees and not a frame on the way there.
const look = (button: Locator): Promise<Look> =>
  button.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished));
    const style = getComputedStyle(el);
    return {
      background: style.backgroundColor,
      border: style.borderTopColor,
      borderWidth: parseFloat(style.borderTopWidth),
      text: el.textContent ?? "",
    };
  });

const channels = (css: string): number[] =>
  (css.match(/rgba?\(([^)]+)\)/)?.[1] ?? "")
    .split(/[ ,/]+/)
    .map(Number)
    .slice(0, 3);

const luminance = ([r, g, b]: number[]): number => {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

const contrast = (a: number[], b: number[]): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const GROUPS: [string, string[], string[]][] = [
  ["New evidence", ["Yes, I have new evidence", "No new evidence yet"], []],
  [
    "Type of new evidence",
    [
      "Private nexus letter/IMO",
      "New medical records",
      "Buddy statements",
      "Records but no nexus letter",
    ],
    ["Yes, I have new evidence"],
  ],
  [
    "Decision wrong",
    ["Yes, clear error", "Yes, I just disagree", "Not sure it was wrong"],
    ["No new evidence yet"],
  ],
  [
    "Time since denial",
    ["Under 1 year", "Over 1 year"],
    ["Yes, I have new evidence"],
  ],
];

for (const theme of ["dark", "light"]) {
  test.describe(`${theme} theme`, () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    for (const [group, options, setup] of GROUPS) {
      test(`${group}: a selected answer differs from an unselected one`, async ({
        page,
      }) => {
        const dialog = await openAdvisor(page, theme);
        for (const name of setup) {
          await dialog.getByRole("button", { name: new RegExp(name) }).click();
        }
        const buttons = dialog
          .getByRole("group", { name: group })
          .getByRole("button");
        expect(await buttons.count()).toBe(options.length);

        for (let i = 0; i < options.length; i++) {
          await buttons.nth(i).click();
          await expect(buttons.nth(i)).toHaveAttribute("aria-pressed", "true");
          const selected = await look(buttons.nth(i));

          // Not colour alone: a solid border and the word "Selected".
          expect(selected.borderWidth).toBeGreaterThanOrEqual(2);
          expect(selected.text).toContain("Selected");

          for (let j = 0; j < options.length; j++) {
            if (j === i) continue;
            const unselected = await look(buttons.nth(j));
            expect(unselected.text).not.toContain("Selected");
            const differs =
              selected.background !== unselected.background ||
              selected.border !== unselected.border;
            expect(differs, `${options[i]} vs ${options[j]}`).toBe(true);
            // WCAG 1.4.11: the selected border is 3:1 against the unselected
            // button it sits beside, and the fill alone already differs.
            expect(
              contrast(
                channels(selected.border),
                channels(unselected.background),
              ),
            ).toBeGreaterThanOrEqual(3);
          }
        }
      });
    }

    test("a selected answer's fill also differs from the unselected fill", async ({
      page,
    }) => {
      const dialog = await openAdvisor(page, theme);
      await dialog
        .getByRole("button", { name: /Yes, I have new evidence/ })
        .click();
      const time = dialog
        .getByRole("group", { name: "Time since denial" })
        .getByRole("button");
      await time.nth(1).click();
      const over = await look(time.nth(1));
      const under = await look(time.nth(0));
      expect(over.background).not.toBe(under.background);
    });
  });
}
