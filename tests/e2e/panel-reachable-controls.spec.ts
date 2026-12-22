import { test, expect, Page } from "@playwright/test";
import { bootForSweep } from "./sweep";
import { clearProbes, probeControls } from "./reachable";

/**
 * Every tool panel scrolls to its foot: each visible button, link and input
 * inside the panel can be scrolled into view by a person (the page and boxes
 * with overflow auto or scroll, nothing else), is what is drawn at its own
 * centre once there, and passes a trial click. Found by a sweep on 2026-12-21
 * where some of these sat in a box that was cut off with no way to scroll it.
 */

test.use({ reducedMotion: "reduce" });

const TOOLS = [
  ["Body Map Selector", "openBodyMapSelector"],
  ["My Packet", "openMyPacket"],
  ["Symptom Logger", "openSymptomLogger"],
  ["Risk Assessment", "openRiskAssessment"],
  ["Forms Helper", "openFormsHelper"],
  ["TDIU Builder", "openTDIUBuilder"],
  ["VA Resources Hub", "openVAResources"],
  ["Witness Bench", "openWitnessBench"],
] as const;

const SIZES = [
  { width: 390, height: 844 },
  { width: 390, height: 568 },
  { width: 1440, height: 900 },
  { width: 844, height: 390 },
  { width: 320, height: 568 },
  { width: 320, height: 480 },
  { width: 768, height: 1024 },
] as const;

const PANEL = '[role="dialog"], [aria-modal="true"]';

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
    (route) => route.abort(),
  );
});

// Found when this sweep first ran at 200% text, and not fixed in this batch.
// Each case still runs in full. It passes only while every problem it finds is
// the known one (`cause` matches the problem text) and there is at least one:
// any other problem fails the case, and so does the known cause being gone,
// which is the cue to remove the entry. An entry marked `mayBeAbsent` is the
// one exception: its cause depends on the machine's fonts, so finding nothing
// is accepted, while anything it does find must still match `cause`.
const CLOSE_FLOATS = /Close dialog/;
const KNOWN_AT_200: Record<
  string,
  { reason: string; cause: RegExp; mayBeAbsent?: boolean }
> = {
  "My Packet 844x390": {
    reason: "F-3b: the sticky tab strip leaves a cramped scroller under it",
    // A control drawn under the sticky strip: one of its tabs, or the strip.
    cause: /is under (button "[^"]*" py-2\.5 px-3 border-b-2|nav "Tabs")/,
  },
  "My Packet 390x568": {
    reason:
      "F-6: the floating Close button of a scrolled panel covers the last tab",
    cause: CLOSE_FLOATS,
  },
  "My Packet 320x568": {
    reason:
      "F-6: the floating Close button of a scrolled panel covers the last tab",
    cause: CLOSE_FLOATS,
  },
  "My Packet 320x480": {
    reason:
      "F-6: the floating Close button of a scrolled panel covers the last tab",
    cause: CLOSE_FLOATS,
  },
  "Body Map Selector 844x390": {
    reason:
      "F-6: the floating Close button of a scrolled panel covers a body-region button (the overlap shows with Windows font metrics and not on the Linux CI runner's fonts)",
    cause: CLOSE_FLOATS,
    mayBeAbsent: true,
  },
  "Forms Helper 844x390": {
    reason: "F-6: the floating Close button of a scrolled panel is cut off",
    cause: CLOSE_FLOATS,
  },
  "Forms Helper 320x480": {
    reason:
      "F-6: at 320x480 the floating Close button sits under a paragraph, and the sticky footer (about a third of the screen) covers the form buttons a click scrolls to",
    cause: /Close dialog|modal-footer sticky bottom-0/,
  },
};

// At 200% text a tool is far taller and a tip or a sticky bar covers more of
// it, so each tool is also run with text doubled the way the in-app setting
// and a browser's text zoom do it.
async function openTool(
  page: Page,
  size: { width: number; height: number },
  event: string,
  textPercent: number,
) {
  await page.setViewportSize(size);
  if (textPercent !== 100) {
    await page.addInitScript((percent) => {
      document.addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = `html { font-size: ${percent}% !important; }`;
        document.documentElement.appendChild(style);
      });
    }, textPercent);
  }
  await bootForSweep(page);
  // A person opens a tool by clicking its launcher, so the focus the tool then
  // takes is not keyboard focus (and shows no tip). A script opening it with
  // nothing focused would look like a keyboard user's tool, tip open at rest.
  await page.evaluate(() => {
    const launcher = document.createElement("button");
    launcher.id = "cole-launcher";
    launcher.textContent = "launcher";
    launcher.style.cssText =
      "position:fixed;left:0;top:0;width:4px;height:4px;padding:0;border:0;opacity:0.01;z-index:2147483647";
    document.body.appendChild(launcher);
  });
  await page.locator("#cole-launcher").click({ force: true });
  await page.evaluate(() =>
    document.getElementById("cole-launcher")?.setAttribute("tabindex", "-1"),
  );
  await page.evaluate((n) => window.dispatchEvent(new CustomEvent(n)), event);
  await expect(page.locator(PANEL).last()).toBeVisible();
  await page.waitForTimeout(500);
}

// A control counts as stuck only when it is still stuck 350ms later: a tool
// that is still settling (an animation, a list filling in) is not a finding.
async function stuckControls(page: Page, label: string): Promise<string[]> {
  const first = await probeControls(page, PANEL);
  await clearProbes(page);
  await page.waitForTimeout(350);
  const second = await probeControls(page, PANEL);
  await clearProbes(page);
  const again = new Set(second.filter((p) => p.problem).map((p) => p.name));
  return first
    .filter((p) => p.problem && again.has(p.name))
    .map((p) => `${label}${p.name} ${p.problem}`);
}

async function failedClicks(page: Page, label: string): Promise<string[]> {
  const probes = await probeControls(page, PANEL);
  const clicks: string[] = [];
  for (const probe of probes.filter((p) => !p.problem && !p.disabled)) {
    const control = page.locator(`[data-reach-probe="${probe.index}"]`);
    // The floating close button of a scrolled panel (a button in a sticky,
    // zero-height wrapper) exists only while the panel is scrolled, and a
    // click's own scrolling takes it away: it is checked for reach above, not
    // by clicking. The close button in the panel's header is clicked as usual.
    const floating = await control
      .evaluate(
        (el) => {
          const wrapper = el.parentElement;
          return (
            !!wrapper?.classList.contains("sticky") &&
            wrapper.classList.contains("h-0")
          );
        },
        undefined,
        { timeout: 1_000 },
      )
      .catch(() => null);
    if (floating !== false) continue;
    await control
      .click({ trial: true, timeout: 3_000 })
      .catch((error: Error) => {
        // What took the click, where Playwright says so.
        const lines = error.message.split("\n");
        const by =
          lines.find((l) => /intercepts pointer events/.test(l)) ?? lines[0];
        clicks.push(
          `${label}${probe.name}: ${by.replace(/\s+/g, " ").trim().slice(0, 400)}`,
        );
      });
  }
  await clearProbes(page);
  return clicks;
}

for (const textPercent of [100, 200]) {
  for (const size of SIZES) {
    for (const [name, event] of TOOLS) {
      test(`${name} at ${size.width}x${size.height}, ${textPercent}% text: every control can be reached, on every tab`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        const known =
          textPercent === 200
            ? KNOWN_AT_200[`${name} ${size.width}x${size.height}`]
            : undefined;
        await openTool(page, size, event, textPercent);

        const probes = await probeControls(page, PANEL);
        expect(probes.length, `${name} has controls`).toBeGreaterThan(2);
        await clearProbes(page);

        const problems = [
          ...(await stuckControls(page, "")),
          ...(await failedClicks(page, "")),
        ];

        // And again after a click on each tab the tool has.
        const tabs = page.locator(PANEL).last().getByRole("tab");
        const tabCount = await tabs.count();
        for (let i = 0; i < tabCount; i += 1) {
          const label = `after tab ${i + 1}: `;
          await tabs
            .nth(i)
            .click({ timeout: 5_000 })
            .catch((error: Error) => {
              // What took the click, where Playwright says so.
              const lines = error.message.split("\n");
              const by =
                lines.find((l) => /intercepts pointer events/.test(l)) ??
                lines[0];
              problems.push(
                `${label}the tab cannot be clicked: ${by.replace(/\s+/g, " ").trim().slice(0, 400)}`,
              );
            });
          await page.waitForTimeout(400);
          problems.push(...(await stuckControls(page, label)));
          problems.push(...(await failedClicks(page, label)));
        }
        await clearProbes(page);

        if (!known) {
          expect(problems, "controls that cannot be reached").toEqual([]);
          return;
        }
        if (!known.mayBeAbsent) {
          expect(
            problems.length,
            `${known.reason} (no longer found: remove its entry from KNOWN_AT_200)`,
          ).toBeGreaterThan(0);
        }
        expect(
          problems.filter((p) => !known.cause.test(p)),
          `problems other than the known one: ${known.reason}`,
        ).toEqual([]);
      });
    }
  }
}

// The tab strip of My Packet is a row that scrolls sideways. Its tabs were
// squeezed narrower than their own label and count, so the count of one tab
// hung over its neighbour and took the taps meant for it (768x1024, 844x390).
for (const size of SIZES) {
  test(`My Packet at ${size.width}x${size.height}: each tab is what is drawn at its own centre`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await bootForSweep(page);
    await page.evaluate(() =>
      window.dispatchEvent(new CustomEvent("openMyPacket")),
    );
    await expect(page.locator(PANEL).last()).toBeVisible();
    await page.waitForTimeout(500);

    const tabs = page.getByRole("tab");
    const count = await tabs.count();
    expect(count).toBeGreaterThan(5);
    const stuck: string[] = [];
    for (let i = 0; i < count; i += 1) {
      await tabs.nth(i).click();
      await page.waitForTimeout(400);
      const probes = await probeControls(
        page,
        '[role="tablist"]',
        '[role="tab"]',
      );
      expect(probes.length).toBe(count);
      for (const probe of probes.filter((p) => p.problem)) {
        stuck.push(`after tab ${i + 1}: ${probe.name} ${probe.problem}`);
      }
    }
    await clearProbes(page);
    expect(stuck).toEqual([]);
  });
}
