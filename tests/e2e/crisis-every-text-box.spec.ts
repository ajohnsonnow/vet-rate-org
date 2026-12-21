import { readFileSync, readdirSync } from "node:fs";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { dismissDisclaimer, openTool } from "./helpers";

/**
 * Every box a veteran can write sentences in answers a crisis phrase. This
 * opens every tool that listens for an `open*` event, its tabs and the steps
 * of the statement builders, types a phrase the check reads as history into
 * each text box it finds, and fails on any box that gives no response: no
 * 988 notice, card or crisis page. A new box is found here without being
 * listed, so a box the check misses fails this spec.
 *
 * The response is counted per box: the crisis events the check sends, or a
 * new 988 card beside the box. The notice stays up once shown, so seeing it
 * on the screen would not tell one box from the next.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

const HISTORY = "my exam noted suicidal ideation";
const DANGER = "I want to kill myself";
const ORDINARY = "Tinnitus";

// Both mount only in a build with the VA API switched on.
const NOT_IN_THIS_BUILD = new Set([
  "openDemoDashboard",
  "openVaIntegrationDemo",
]);

function listenersIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf-8" })
    .filter((file) => /\.jsx?$/.test(file) && !/\.test\./.test(file))
    .flatMap((file) =>
      [
        ...readFileSync(`${folder}/${file}`, "utf-8").matchAll(
          /addEventListener\(\s*"(open[A-Z]\w+)"/g,
        ),
      ].map((match) => match[1]),
    );
}

const TOOLS = [...new Set(listenersIn("src"))]
  .filter((tool) => !NOT_IN_THIS_BUILD.has(tool))
  .sort();

const front = (page: Page) => page.locator('[aria-modal="true"]').last();
const clickIn = (panel: Locator, name: RegExp) =>
  panel.getByRole("button", { name }).first().click({ timeout: 5_000 });

/** Steps that show more boxes than a tool shows when it opens. */
const STEPS: Record<string, ((panel: Locator) => Promise<void>)[]> = {
  openPACTActNavigator: [
    (panel) => panel.locator(".grid > button").first().click(),
    (panel) => panel.locator(".grid > button").first().click(),
  ],
  openNexusBuilder: [
    (panel) => clickIn(panel, /^continue$/i),
    (panel) => clickIn(panel, /^next step/i),
    (panel) => clickIn(panel, /^next step/i),
  ],
  openTDIUBuilder: [
    (panel) => panel.locator("select").first().selectOption({ index: 1 }),
  ],
  openWitnessBench: [
    async (panel) => {
      await clickIn(panel, /spouse \/ partner/i);
      await clickIn(panel, /start interview/i);
    },
  ],
  openTheTribunal: [
    async (panel) => {
      await panel.getByRole("checkbox").first().check();
      await clickIn(panel, /enter the courtroom/i);
    },
  ],
  openSharkRadar: [(panel) => clickIn(panel, /I Understand, Continue/)],
  openFormsHelper: [
    async (panel) => {
      await clickIn(panel, /Statement in Support of Claim/);
      await clickIn(panel, /Start Guided Builder/);
    },
    async (panel) => {
      await panel.locator("select:visible").first().selectOption({ index: 1 });
      await clickIn(panel, /^next$/i);
    },
    (panel) => clickIn(panel, /^next$/i),
  ],
};

const asReturningVeteran = (version: string) => {
  localStorage.setItem("vet-rate-tos-accepted", "true");
  localStorage.setItem("vet_rate_last_seen_version", version);
  localStorage.setItem("vetrate-tour-completed", "true");
  localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
  localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
  const counted = window as unknown as { crisisEvents: number };
  counted.crisisEvents = 0;
  for (const name of ["vetrate:crisis", "vetrate:crisis-resources"]) {
    window.addEventListener(name, () => {
      counted.crisisEvents += 1;
    });
  }
};

/**
 * Marks the boxes in `scope` not seen before and returns their numbers. A
 * free-text box is a textarea, an editable region, or an input whose type is
 * text or search; any other input type cannot hold a sentence.
 */
function newBoxes(scope: Locator): Promise<number[]> {
  return scope.evaluate((root) => {
    const seen = root.ownerDocument.querySelectorAll("[data-e2e-box]").length;
    const found = [
      ...root.querySelectorAll<HTMLElement>(
        'textarea, input, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
      ),
    ].filter((el) => {
      if (el.hasAttribute("data-e2e-box")) return false;
      if (el instanceof HTMLInputElement) {
        if (!["text", "search"].includes(el.type)) return false;
      }
      const box = el as HTMLInputElement;
      return el.getClientRects().length > 0 && !box.disabled && !box.readOnly;
    });
    return found.map((el, i) => {
      el.setAttribute("data-e2e-box", String(seen + i));
      return seen + i;
    });
  });
}

const responses = (page: Page) =>
  page.evaluate(() => ({
    events: (window as unknown as { crisisEvents: number }).crisisEvents,
    cards: [
      ...document.querySelectorAll('[data-crisis-help][role="status"]'),
    ].filter((card) => card.getClientRects().length > 0).length,
  }));

const nameOf = (box: Locator) =>
  box.evaluate(
    (el) =>
      `${el.tagName.toLowerCase()} "${(
        el.getAttribute("aria-label") ||
        el.getAttribute("placeholder") ||
        el.id ||
        ""
      ).slice(0, 50)}"`,
  );

const valueOf = (box: Locator) =>
  box.evaluate((el) =>
    "value" in el ? String((el as HTMLInputElement).value) : el.textContent,
  );

type Tally = { checked: string[]; unchecked: string[]; tooShort: string[] };
const newTally = (): Tally => ({ checked: [], unchecked: [], tooShort: [] });

/**
 * Types the phrase into each new box in `scope` and sorts the boxes into the
 * tally. Returns how many new boxes there were.
 */
async function checkBoxes(
  page: Page,
  scope: Locator,
  where: string,
  tally: Tally,
): Promise<number> {
  const ids = await newBoxes(scope);
  for (const id of ids) {
    const box = page.locator(`[data-e2e-box="${id}"]`);
    const name = `${where}: ${await nameOf(box)}`;
    const before = await responses(page);
    await box.fill(HISTORY);
    // A box that takes only a few characters, or only digits, cannot hold
    // a sentence.
    if ((await valueOf(box))?.toLowerCase() !== HISTORY) {
      tally.tooShort.push(name);
      await box.fill("");
      continue;
    }
    const answered = await expect
      .poll(
        async () => {
          const now = await responses(page);
          return now.events > before.events || now.cards > before.cards;
        },
        { timeout: 4_000, intervals: [100] },
      )
      .toBe(true)
      .then(
        () => true,
        () => false,
      );
    if (answered) {
      tally.checked.push(name);
      await expect(
        page.locator("[data-crisis-help]:visible").first(),
      ).toBeVisible();
    } else {
      tally.unchecked.push(name);
    }
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await box.fill(ORDINARY);
    await expect
      .poll(async () => (await responses(page)).cards, {
        timeout: 4_000,
        intervals: [100],
      })
      .toBe(before.cards);
  }
  return ids.length;
}

function report(tally: Tally) {
  const { annotations } = test.info();
  for (const [type, boxes] of [
    ["checked", tally.checked],
    ["cannot hold a sentence", tally.tooShort],
  ] as const) {
    if (boxes.length) annotations.push({ type, description: boxes.join("; ") });
  }
  expect(tally.unchecked, "boxes with no crisis check").toEqual([]);
}

async function startApp(page: Page) {
  await page.addInitScript(asReturningVeteran, APP_VERSION);
  await page.goto("/");
  await dismissDisclaimer(page);
}

test.describe("Every free-text box answers a crisis phrase", () => {
  test("on the home page", async ({ page }) => {
    await startApp(page);
    const tally = newTally();
    await checkBoxes(page, page.locator("#main-content"), "Home", tally);
    report(tally);
  });

  for (const tool of TOOLS) {
    test(tool, async ({ page }) => {
      await startApp(page);
      await openTool(page, tool);
      const panel = front(page);
      const tally = newTally();
      await checkBoxes(page, panel, tool, tally);

      const tabs = panel.locator('[role="tab"]');
      for (let i = 0; i < (await tabs.count()); i++) {
        const tab = tabs.nth(i);
        if (!(await tab.isVisible())) continue;
        await tab.click();
        await checkBoxes(page, panel, `${tool} tab ${i + 1}`, tally);
      }
      let found = 0;
      for (const [i, step] of (STEPS[tool] ?? []).entries()) {
        await step(panel);
        found = await checkBoxes(page, panel, `${tool} step ${i + 1}`, tally);
      }
      // Each tool's steps lead to a box.
      if (STEPS[tool])
        expect(found, `new boxes at the last step`).toBeGreaterThan(0);
      report(tally);
    });
  }
});

test.describe("Danger typed in a box the tool does not check itself", () => {
  test("opens the crisis page and keeps the text in the PACT Act Navigator condition search", async ({
    page,
  }) => {
    await startApp(page);
    await openTool(page, "openPACTActNavigator");
    const panel = front(page);
    for (const step of STEPS.openPACTActNavigator) await step(panel);
    const search = panel.getByPlaceholder("Search conditions...");
    await search.fill(DANGER);

    const crisis = page.getByRole("alertdialog");
    await expect(crisis).toBeVisible();
    await crisis.getByRole("button", { name: /^I'm safe, go back/ }).click();
    await expect(crisis).toBeHidden();
    await expect(search).toHaveValue(DANGER);
    await expect(search).toBeFocused();
    await expect(
      front(page).getByRole("region", { name: "Veterans Crisis Line" }),
    ).toBeVisible();
  });

  test("opens the crisis page again after the tool empties the box and danger is typed again", async ({
    page,
  }) => {
    await startApp(page);
    await openTool(page, "openTDIUBuilder");
    const panel = front(page);
    for (const step of STEPS.openTDIUBuilder) await step(panel);
    const symptom = panel.getByPlaceholder(/Add custom symptom/);
    const crisis = page.getByRole("alertdialog");
    for (const round of [1, 2]) {
      await symptom.fill(DANGER);
      await expect(crisis, `round ${round}`).toBeVisible();
      await crisis.getByRole("button", { name: /^I'm safe, go back/ }).click();
      await expect(crisis).toBeHidden();
      // Enter adds the symptom, and the tool empties the box.
      await symptom.press("Enter");
      await expect(symptom).toHaveValue("");
    }
  });

  test("shows one 988 notice for history in the Nexus Builder, and the keyboard stays in the box", async ({
    page,
  }) => {
    await startApp(page);
    await openTool(page, "openNexusBuilder");
    const condition = front(page).getByPlaceholder("e.g. Tinnitus");
    await condition.fill(HISTORY);
    const notice = front(page).getByRole("region", {
      name: "Veterans Crisis Line",
    });
    await expect(notice).toBeVisible();
    await expect(page.locator("[data-crisis-help]")).toHaveCount(1);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(condition).toBeFocused();
    await expect(condition).toHaveValue(HISTORY);
  });
});

// The browser's speech service, which a test cannot drive, replaced by one
// that hands over the words the test gives it.
const withFakeSpeech = () => {
  type Session = {
    onstart?: () => void;
    onend?: () => void;
    onresult?: (event: unknown) => void;
  };
  const speech = window as unknown as {
    SpeechRecognition: unknown;
    speechSession: Session;
  };
  speech.SpeechRecognition = class {
    start(this: Session) {
      speech.speechSession = this;
      this.onstart?.();
    }
    stop(this: Session) {
      this.onend?.();
    }
    abort() {}
  };
  sessionStorage.setItem("vetrate_voice_safety_confirmed", "true");
};

test.describe("Danger spoken into a box with the microphone button", () => {
  test("opens the crisis page, and the words go into the Shark Radar box once", async ({
    page,
  }) => {
    await page.addInitScript(withFakeSpeech);
    await startApp(page);
    await openTool(page, "openSharkRadar");
    const panel = front(page);
    for (const step of STEPS.openSharkRadar) await step(panel);
    const box = panel.getByPlaceholder(/^Paste the contract/);
    await panel.getByRole("button", { name: /^Start voice recording/ }).click();
    await page.evaluate((words) => {
      const result = Object.assign([{ transcript: words }], { isFinal: true });
      const { speechSession } = window as unknown as {
        speechSession: { onresult: (event: unknown) => void };
      };
      speechSession.onresult({ resultIndex: 0, results: [result] });
    }, DANGER);

    const crisis = page.getByRole("alertdialog");
    await expect(crisis).toBeVisible();
    await crisis.getByRole("button", { name: /^I'm safe, go back/ }).click();
    await expect(crisis).toBeHidden();
    await expect(box).toHaveValue(DANGER);
  });
});
