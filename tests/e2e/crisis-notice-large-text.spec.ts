import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { dismissDisclaimer, openTool } from "./helpers";

/**
 * With reduced motion on, at every text size up to 200%, the raised 988 notice
 * shows its call and text links whole on the screen, ready to press without
 * scrolling, and leaves Quick Exit above it. The same holds on a very short
 * screen with the app's small text setting, where 3rem is less than Quick Exit
 * is tall. Checked with no dialog open and inside three dialogs. Once shown, the notice stays put: it is not fitted to
 * the screen over and over.
 */

test.use({ reducedMotion: "reduce" });

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

const SIZES = [
  { width: 390, height: 844 },
  { width: 360, height: 780 },
  { width: 375, height: 667 },
  { width: 320, height: 640 },
  { width: 844, height: 390 },
];
const TEXT_SIZES = [100, 150, 175, 200];
const DIALOGS = [
  "",
  "openTacticalCalculator",
  "openFormsHelper",
  "openMyPacket",
];

const asReturningVeteran = ({
  version,
  text,
}: {
  version: string;
  text: number | null;
}) => {
  localStorage.setItem("vet-rate-tos-accepted", "true");
  localStorage.setItem("vet_rate_last_seen_version", version);
  localStorage.setItem("vetrate-tour-completed", "true");
  localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
  localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
  if (text === null) return;
  document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = `html { font-size: ${text}% !important; }`;
    document.head.append(style);
  });
};

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => !["127.0.0.1", "localhost"].includes(url.hostname),
    (route) => route.abort(),
  );
});

/**
 * Waits half a second and says whether the notice held still: where it is, and
 * how often anything set its attributes. A first good moment is not enough, as
 * a later fit can carry the notice off the screen.
 */
function stillness(page: Page): Promise<{ moved: boolean; changes: number }> {
  return page.evaluate(
    () =>
      new Promise<{ moved: boolean; changes: number }>((done) => {
        const notice = document.querySelector("section[data-crisis-help]")!;
        const where = () => JSON.stringify(notice.getBoundingClientRect());
        const before = where();
        let changes = 0;
        const watcher = new MutationObserver((seen) => {
          changes += seen.length;
        });
        watcher.observe(notice, { attributes: true });
        setTimeout(() => {
          watcher.disconnect();
          done({ moved: where() !== before, changes });
        }, 500);
      }),
  );
}

/** What keeps the call link, the text link or Quick Exit from being pressed. */
function problemsWithTheNotice(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const notice = document.querySelector("section[data-crisis-help]");
    const quickExit = document.querySelector<HTMLElement>(
      'button[aria-label^="Quick exit"]',
    );
    const call = notice?.querySelector<HTMLElement>('a[href^="tel:"]');
    const text = notice?.querySelector<HTMLElement>('a[href^="sms:"]');
    if (!notice || !quickExit || !call || !text) return ["not drawn"];
    const problems: string[] = [];
    for (const [name, el] of [
      ["call link", call],
      ["text link", text],
      ["Quick Exit", quickExit],
    ] as const) {
      const box = el.getBoundingClientRect();
      const inside =
        box.top >= -0.5 &&
        box.left >= -0.5 &&
        box.bottom <= window.innerHeight + 0.5 &&
        box.right <= window.innerWidth + 0.5;
      if (!inside) {
        problems.push(
          `${name} is off the screen (top ${Math.round(box.top)}, bottom ${Math.round(box.bottom)} of ${window.innerHeight})`,
        );
        continue;
      }
      const onTop = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      if (!onTop || !el.contains(onTop)) {
        problems.push(`${name} is under ${onTop?.outerHTML.slice(0, 100)}`);
      }
    }
    const under =
      quickExit.getBoundingClientRect().bottom -
      notice.getBoundingClientRect().top;
    if (under > 0.5) {
      problems.push(
        `the notice reaches ${Math.round(under)}px into Quick Exit's row`,
      );
    }
    return problems;
  });
}

async function expectNoticeClearOfQuickExit(
  page: Page,
  dialog: string,
): Promise<void> {
  await page.goto("/");
  await dismissDisclaimer(page);
  if (dialog) await openTool(page, dialog);
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("vetrate:crisis-resources")),
  );
  await expect(
    page.getByRole("region", { name: "Veterans Crisis Line" }),
  ).toBeVisible();

  await expect
    .poll(() => stillness(page))
    .toEqual({ moved: false, changes: 0 });
  expect(await problemsWithTheNotice(page)).toEqual([]);

  await page.waitForTimeout(1500);
  expect(await stillness(page)).toEqual({ moved: false, changes: 0 });
  expect(await problemsWithTheNotice(page)).toEqual([]);
}

for (const size of SIZES) {
  for (const text of TEXT_SIZES) {
    for (const dialog of DIALOGS) {
      test(`${size.width}x${size.height}, text ${text}%, ${dialog || "no dialog"}`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        await page.addInitScript(asReturningVeteran, {
          version: APP_VERSION,
          text,
        });
        await expectNoticeClearOfQuickExit(page, dialog);
      });
    }
  }
}

const SHORT_SIZES = [
  { width: 320, height: 256 },
  { width: 320, height: 225 },
];

for (const size of SHORT_SIZES) {
  for (const dialog of DIALOGS) {
    test(`${size.width}x${size.height}, the small text setting, ${dialog || "no dialog"}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await page.addInitScript(asReturningVeteran, {
        version: APP_VERSION,
        text: null,
      });
      await page.addInitScript(() =>
        localStorage.setItem("vet-rate-font-size", "small"),
      );
      await expectNoticeClearOfQuickExit(page, dialog);
      expect(
        await page.evaluate(
          () => getComputedStyle(document.documentElement).fontSize,
        ),
      ).toBe("14px");
    });
  }
}
