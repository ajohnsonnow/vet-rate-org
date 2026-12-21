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
// Each is expected to fail: the case turns red when its cause is fixed, so the
// entry is removed then.
const KNOWN_AT_200: Record<string, string> = {
  "My Packet 844x390":
    "F-3b: the sticky tab strip leaves a cramped scroller under it",
  "My Packet 390x568":
    "F-6: the floating Close button of a scrolled panel covers the last tab",
  "My Packet 320x568":
    "F-6: the floating Close button of a scrolled panel covers the last tab",
  "My Packet 320x480":
    "F-6: the floating Close button of a scrolled panel covers the last tab",
  "Body Map Selector 844x390":
    "F-6: the floating Close button of a scrolled panel covers a body-region button",
  "Forms Helper 844x390":
    "F-6: the floating Close button of a scrolled panel is cut off",
  "Forms Helper 320x480":
    "F-6: the floating Close button of a scrolled panel sits under a paragraph",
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
    // The floating close button of a scrolled panel exists only while the
    // panel is scrolled, and a click's own scrolling takes it away: it is
    // checked for reach above, not by clicking.
    if (probe.name === 'button "Close dialog"') continue;
    const control = page.locator(`[data-reach-probe="${probe.index}"]`);
    await control
      .click({ trial: true, timeout: 3_000 })
      .catch((error: Error) =>
        clicks.push(`${label}${probe.name}: ${error.message.split("\n")[0]}`),
      );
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
        const known = KNOWN_AT_200[`${name} ${size.width}x${size.height}`];
        test.fail(textPercent === 200 && !!known, known);
        await openTool(page, size, event, textPercent);

        const probes = await probeControls(page, PANEL);
        expect(probes.length, `${name} has controls`).toBeGreaterThan(2);
        await clearProbes(page);

        const stuck = await stuckControls(page, "");
        const clicks = await failedClicks(page, "");

        // And again after a click on each tab the tool has.
        const tabs = page.locator(PANEL).last().getByRole("tab");
        const tabCount = await tabs.count();
        for (let i = 0; i < tabCount; i += 1) {
          await tabs.nth(i).click({ timeout: 5_000 });
          await page.waitForTimeout(400);
          const label = `after tab ${i + 1}: `;
          stuck.push(...(await stuckControls(page, label)));
          clicks.push(...(await failedClicks(page, label)));
        }
        await clearProbes(page);

        expect(
          stuck,
          "controls that scrolling cannot bring into reach",
        ).toEqual([]);
        expect(clicks, "controls that fail a trial click").toEqual([]);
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
