import { test, expect } from "@playwright/test";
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

for (const size of SIZES) {
  for (const [name, event] of TOOLS) {
    test(`${name} at ${size.width}x${size.height}: every control can be reached`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await bootForSweep(page);
      await page.evaluate(
        (n) => window.dispatchEvent(new CustomEvent(n)),
        event,
      );
      await expect(page.locator(PANEL).last()).toBeVisible();
      await page.waitForTimeout(500);

      const probes = await probeControls(page, PANEL);
      expect(probes.length, `${name} has controls`).toBeGreaterThan(2);

      const stuck = probes
        .filter((p) => p.problem)
        .map((p) => `${p.name} ${p.problem}`);
      const clicks: string[] = [];
      for (const probe of probes.filter((p) => !p.problem && !p.disabled)) {
        await page
          .locator(`[data-reach-probe="${probe.index}"]`)
          .click({ trial: true, timeout: 3_000 })
          .catch((error: Error) =>
            clicks.push(`${probe.name}: ${error.message.split("\n")[0]}`),
          );
      }
      await clearProbes(page);

      expect(stuck, "controls that scrolling cannot bring into reach").toEqual(
        [],
      );
      expect(clicks, "controls that fail a trial click").toEqual([]);
    });
  }
}
