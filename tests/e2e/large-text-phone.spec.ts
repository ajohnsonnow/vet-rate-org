import { mkdirSync, writeFileSync } from "node:fs";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { bootForSweep, describeFindings, sweep } from "./sweep";

/**
 * A phone with its text size turned to 200% (the browser or phone setting,
 * which scales the root font size). On every tool, and on every tab inside
 * each tool, at 390x844 and at 320x640:
 *
 *  - the page and the tool's dialog do not scroll sideways, and no scrolling
 *    pane inside it does;
 *  - no button, link or field sits past the left or right edge;
 *  - no heading is cut off at its edge;
 *  - a scrolling pane that holds more than it shows is at least a third of
 *    the dialog tall, so that it can be read and scrolled with a finger (at
 *    200% text on the smaller phone that is about three lines);
 *  - a Close button is on screen with nothing painted over it, both with the
 *    tool scrolled to the top and scrolled to the end.
 *
 * The measurements for every screen are written to
 * test-results/sweeps/large-text-phone-<width>.json for a person to read.
 */

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  reducedMotion: "reduce",
});

type Measurement = {
  screen: string;
  pageOverflow: number;
  dialogOverflow: number;
  paneOverflow: number;
  closeAtTop: string;
  closeAtEnd: string;
};

type Inspection = {
  measurement: Omit<Measurement, "screen">;
  problems: string[];
};

async function inspectScreen(page: Page): Promise<Inspection> {
  return page.evaluate(() => {
    const describe = (el: Element | null) => {
      if (!el) return "nothing";
      const label =
        el.getAttribute("aria-label") ||
        (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
      const cls = String((el as HTMLElement).className ?? "").slice(0, 50);
      return `<${el.tagName.toLowerCase()}${label ? ` "${label}"` : ""}${cls ? ` class="${cls}"` : ""}>`;
    };
    const drawn = (el: Element) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return (
        r.width > 1 &&
        r.height > 1 &&
        cs.visibility !== "hidden" &&
        cs.display !== "none"
      );
    };
    const problems: string[] = [];
    const root = document.documentElement;
    const width = root.clientWidth;
    const pageOverflow = Math.max(0, root.scrollWidth - width);
    if (pageOverflow > 1)
      problems.push(`page scrolls sideways by ${pageOverflow}px`);

    const dialogs = [
      ...document.querySelectorAll('[role="dialog"], [aria-modal="true"]'),
    ].filter(drawn) as HTMLElement[];
    const dialog = dialogs.at(-1);
    if (!dialog) {
      return {
        measurement: {
          pageOverflow,
          dialogOverflow: 0,
          paneOverflow: 0,
          closeAtTop: "no dialog",
          closeAtEnd: "no dialog",
        },
        problems: [...problems, "no dialog is open"],
      };
    }

    const dialogOverflow = Math.max(0, dialog.scrollWidth - dialog.clientWidth);
    if (dialogOverflow > 1)
      problems.push(`the dialog is ${dialogOverflow}px wider than it shows`);

    let paneOverflow = 0;
    for (const el of [dialog, ...dialog.querySelectorAll("*")]) {
      const cs = getComputedStyle(el);
      const scrollsDown = cs.overflowY === "auto" || cs.overflowY === "scroll";
      const extra = el.scrollWidth - el.clientWidth;
      if (scrollsDown && el.scrollHeight > el.clientHeight && extra > 1) {
        paneOverflow = Math.max(paneOverflow, extra);
        problems.push(`${describe(el)} pane scrolls sideways by ${extra}px`);
      }
    }

    const inSidewaysScroller = (el: Element) => {
      for (let p = el.parentElement; p && p !== dialog; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (
          (cs.overflowX === "auto" || cs.overflowX === "scroll") &&
          p.scrollWidth > p.clientWidth + 1
        )
          return true;
      }
      return false;
    };
    const off = new Set<string>();
    for (const el of dialog.querySelectorAll(
      'button, a[href], input, select, textarea, [role="tab"], [role="button"]',
    )) {
      if (!drawn(el)) continue;
      const r = el.getBoundingClientRect();
      if ((r.left < -1 || r.right > width + 1) && !inSidewaysScroller(el)) {
        off.add(
          `${describe(el)} is off-screen (x ${Math.round(r.left)} to ${Math.round(r.right)} of ${width})`,
        );
      }
    }
    problems.push(...[...off].slice(0, 4));

    const titleId = dialog.getAttribute("aria-labelledby");
    const title = titleId ? document.getElementById(titleId) : null;
    if (title && title.getBoundingClientRect().width < 120) {
      problems.push(
        `the title ${describe(title)} is ${Math.round(title.getBoundingClientRect().width)}px wide`,
      );
    }

    const cut = new Set<string>();
    for (const el of dialog.querySelectorAll("h1, h2, h3, [role='heading']")) {
      if (!drawn(el)) continue;
      const r = el.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth + 1 || r.right > width + 1) {
        cut.add(`heading ${describe(el)} is cut off`);
      }
    }
    problems.push(...[...cut].slice(0, 3));

    // How much of a scrolling pane a person can see: its box cut by every box
    // above it that hides what overflows, and by the screen. A pane inside
    // another scrolling pane can be scrolled into view, so there only the size
    // of that outer pane limits it.
    const shownHeight = (el: Element) => {
      let { top, bottom } = el.getBoundingClientRect();
      for (let p = el.parentElement; p && el !== dialog; p = p.parentElement) {
        const overflow = getComputedStyle(p).overflowY;
        if (/(auto|scroll)/.test(overflow))
          return Math.max(0, Math.min(bottom - top, p.clientHeight));
        if (overflow !== "visible") {
          const r = p.getBoundingClientRect();
          top = Math.max(top, r.top);
          bottom = Math.min(bottom, r.bottom);
        }
        if (p === dialog) break;
      }
      return Math.max(
        0,
        Math.min(bottom, window.innerHeight) - Math.max(top, 0),
      );
    };
    const smallest = dialog.getBoundingClientRect().height / 3;
    const short = new Set<string>();
    for (const el of [dialog, ...dialog.querySelectorAll("*")]) {
      // A field that scrolls its own text is not a pane.
      if (el.matches("textarea, select, input") || !drawn(el)) continue;
      const cs = getComputedStyle(el);
      const scrollsDown = cs.overflowY === "auto" || cs.overflowY === "scroll";
      if (!scrollsDown || el.scrollHeight <= el.clientHeight + 1) continue;
      const height = shownHeight(el);
      if (height < Math.min(smallest, el.scrollHeight)) {
        short.add(
          `${describe(el)} pane shows ${Math.round(height)}px of ${el.scrollHeight}px`,
        );
      }
    }
    problems.push(...[...short].slice(0, 3));

    return {
      measurement: {
        pageOverflow,
        dialogOverflow,
        paneOverflow,
        closeAtTop: "",
        closeAtEnd: "",
      },
      problems,
    };
  });
}

// Scrolls every scrolling pane in the dialog, the dialog included, to its top
// or its end, and waits for the dialog to settle.
async function scrollPane(page: Page, where: "top" | "end"): Promise<void> {
  await page.evaluate((to) => {
    const dialogs = [
      ...document.querySelectorAll('[role="dialog"], [aria-modal="true"]'),
    ];
    const dialog = dialogs.at(-1);
    const panes = dialog ? [dialog, ...dialog.querySelectorAll("*")] : [];
    for (const pane of panes) {
      if (!/(auto|scroll)/.test(getComputedStyle(pane).overflowY)) continue;
      pane.scrollTo({
        top: to === "end" ? pane.scrollHeight : 0,
        behavior: "instant",
      });
    }
  }, where);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(resolve, 150)),
        ),
      ),
  );
}

// "ok" when a Close button is fully on screen with nothing painted over it;
// otherwise what is wrong with the last one looked at.
function closeState(page: Page): Promise<string> {
  return page.evaluate(() => {
    const describe = (el: Element | null) => {
      if (!el) return "nothing";
      const label =
        el.getAttribute("aria-label") ||
        (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
      const cls = String((el as HTMLElement).className ?? "").slice(0, 50);
      return `<${el.tagName.toLowerCase()}${label ? ` "${label}"` : ""}${cls ? ` class="${cls}"` : ""}>`;
    };
    const dialogs = [
      ...document.querySelectorAll('[role="dialog"], [aria-modal="true"]'),
    ];
    const dialog = dialogs.at(-1);
    if (!dialog) return "no dialog";
    const width = document.documentElement.clientWidth;
    const candidates = [...dialog.querySelectorAll("button, a")].filter(
      (el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width > 1 &&
          r.height > 1 &&
          getComputedStyle(el).visibility !== "hidden" &&
          /^close\b/i.test(
            (el.getAttribute("aria-label") || el.textContent || "").trim(),
          )
        );
      },
    );
    if (candidates.length === 0) return "no Close button";
    let why = "";
    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      const inside =
        r.top >= 0 &&
        r.left >= 0 &&
        r.bottom <= window.innerHeight &&
        r.right <= width + 1;
      if (!inside) {
        why = `${describe(el)} is off the screen (y ${Math.round(r.top)} to ${Math.round(r.bottom)})`;
        continue;
      }
      const hit = document.elementFromPoint(
        r.left + r.width / 2,
        r.top + r.height / 2,
      );
      if (hit && (el.contains(hit) || hit.contains(el))) return "ok";
      why = `${describe(el)} is covered by ${describe(hit)}`;
    }
    return why;
  });
}

async function textAt200(page: Page): Promise<void> {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "html{font-size:200% !important}";
      document.head.appendChild(style);
    });
  });
}

async function sweepAt200(
  page: Page,
  size: { width: number; height: number },
): Promise<void> {
  await page.setViewportSize(size);
  await textAt200(page);
  await bootForSweep(page);
  expect(
    await page.evaluate(
      () => getComputedStyle(document.documentElement).fontSize,
    ),
  ).toBe("32px");

  const measurements: Measurement[] = [];
  const result = await sweep(page, async (p, screen) => {
    if (screen === "Home") {
      return p.evaluate(() => {
        const root = document.documentElement;
        const extra = root.scrollWidth - root.clientWidth;
        return extra > 1 ? [`page scrolls sideways by ${extra}px`] : [];
      });
    }
    const { measurement, problems } = await inspectScreen(p);
    await scrollPane(p, "top");
    measurement.closeAtTop = await closeState(p);
    await scrollPane(p, "end");
    measurement.closeAtEnd = await closeState(p);
    await scrollPane(p, "top");
    if (measurement.closeAtTop !== "ok")
      problems.push(`at the top, ${measurement.closeAtTop}`);
    if (measurement.closeAtEnd !== "ok")
      problems.push(`at the end, ${measurement.closeAtEnd}`);
    measurements.push({ screen, ...measurement });
    return problems;
  });

  mkdirSync("test-results/sweeps", { recursive: true });
  writeFileSync(
    `test-results/sweeps/large-text-phone-${size.width}.json`,
    JSON.stringify({ measurements, findings: result.findings }, null, 2),
  );
  expect(measurements.length).toBeGreaterThan(48);
  expect(describeFindings(result.findings)).toBe("");
}

for (const size of [
  { width: 390, height: 844 },
  { width: 320, height: 640 },
]) {
  test(`${size.width}x${size.height} at 200% text: every tool and tab keeps its width, its panes and a Close within reach`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    await sweepAt200(page, size);
  });
}

// Their footers were once taller than the dialog and painted over the Close.
// Translated buttons are longer than English ones.
for (const [name, event] of [
  ["Muster Call", "openMusterCall"],
  ["Knowledge Base", "openVKBViewer"],
]) {
  test(`320x640 at 200% text in Spanish: ${name} has a Close that can be tapped`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await textAt200(page);
    await page.addInitScript(() =>
      localStorage.setItem("vetrate_language", "es"),
    );
    await bootForSweep(page);
    await page.evaluate((n) => window.dispatchEvent(new CustomEvent(n)), event);
    const dialog = page.getByRole("dialog").last();
    const close = dialog.getByRole("button", { name: /^Cerrar/ }).first();
    await expect(close).toBeInViewport({ ratio: 0.99 });
    await close.click({ timeout: 5_000 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}

test("390px wide at 100% text: the Million Dollar Dashboard total keeps a line as tall as its letters", async ({
  page,
}) => {
  await bootForSweep(page);
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("openMillionDollarDashboard")),
  );
  const total = page.getByRole("dialog").locator("h1.bg-clip-text").first();
  await total.waitFor({ state: "visible", timeout: 15000 });
  const { fontSize, lineHeight } = await total.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      fontSize: parseFloat(cs.fontSize),
      lineHeight: parseFloat(cs.lineHeight),
    };
  });
  expect(lineHeight).toBeGreaterThanOrEqual(fontSize - 0.5);
});

test("844x390 at 200% text: the Million Dollar Dashboard does not scroll sideways", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await textAt200(page);
  await bootForSweep(page);
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("openMillionDollarDashboard")),
  );
  // The cards appear once the total has counted up to its full width.
  await page
    .getByRole("dialog")
    .getByText("VA Disability Pay")
    .waitFor({ timeout: 15000 });

  const { measurement } = await inspectScreen(page);
  expect(measurement).toMatchObject({
    pageOverflow: 0,
    dialogOverflow: 0,
    paneOverflow: 0,
  });
  const total = page.getByRole("dialog").locator("h1.bg-clip-text").first();
  const box = await total.evaluate((el) => ({
    spills: el.scrollWidth - el.clientWidth,
    right: el.getBoundingClientRect().right,
  }));
  expect(box.spills).toBeLessThanOrEqual(1);
  expect(box.right).toBeLessThanOrEqual(844);
});

const MANUAL_SIDEBAR =
  'div.overflow-y-auto:has(nav[aria-label="Field Manual sections"])';

async function openFieldManual(page: Page) {
  await bootForSweep(page);
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("openUserManual")),
  );
  const sidebar = page.locator(MANUAL_SIDEBAR);
  await sidebar.waitFor({ state: "visible", timeout: 15000 });
  return sidebar;
}

/** Sidebar buttons that the search box still covers when scrolled to the top. */
const coveredSections = (sidebar: Locator) =>
  sidebar.evaluate((pane) => {
    const hidden: string[] = [];
    for (const button of pane.querySelectorAll("nav button")) {
      button.scrollIntoView({ block: "start", behavior: "instant" });
      const r = button.getBoundingClientRect();
      const hit = document.elementFromPoint(
        r.left + r.width / 2,
        r.top + Math.min(r.height / 2, 20),
      );
      if (!hit || !button.contains(hit))
        hidden.push((button.textContent ?? "").trim());
    }
    pane.scrollTop = 0;
    return hidden;
  });

test("844x390 at 200% text: the Field Manual search box and sections are both usable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await textAt200(page);
  const sidebar = await openFieldManual(page);

  await sidebar.getByRole("textbox").click({ trial: true, timeout: 4_000 });
  expect(await coveredSections(sidebar)).toEqual([]);
});

for (const size of [
  { width: 844, height: 390 },
  { width: 1280, height: 800 },
]) {
  test(`${size.width}x${size.height} at 100% text: the Field Manual search box stays at the top of the sidebar`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const sidebar = await openFieldManual(page);
    const gap = await sidebar.evaluate((pane) => {
      pane.scrollTop = 300;
      const field = pane.querySelector("input")!;
      return (
        field.getBoundingClientRect().bottom - pane.getBoundingClientRect().top
      );
    });
    expect(gap).toBeGreaterThan(40);
    await sidebar.getByRole("textbox").click({ trial: true, timeout: 4_000 });
  });
}
