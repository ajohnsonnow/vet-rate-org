import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { dismissDisclaimer } from "./helpers";

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

const SHARD_FILE = /\/(?:dkb-index|legal-index)\/.+\.(?:jsonl|bin)$/;
const SWITCH_NAME = "Search VA's full source library";

// Same arrangement as shard-warmup.spec.ts: no page.route (it would switch off
// the HTTP cache the warm-up checks), and the embedder's host is refused by
// the browser's resolver so no model is downloaded.
test.use({
  launchOptions: {
    args: ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"],
  },
});

function recordShardRequests(page: Page): string[] {
  const requests: string[] = [];
  page.on("requestfinished", (request) => {
    if (SHARD_FILE.test(request.url())) {
      requests.push(new URL(request.url()).pathname);
    }
  });
  return requests;
}

async function boot(page: Page, theme = "light") {
  await page.addInitScript(
    ({ version, themeName }) => {
      // Seeded only on the first load of this page, so a reload keeps what the
      // veteran chose in between.
      if (sessionStorage.getItem("e2e-seeded")) return;
      sessionStorage.setItem("e2e-seeded", "1");
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", version);
      localStorage.setItem("vetrate-tour-completed", "true");
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
      localStorage.setItem("vet-rate-theme", themeName);
    },
    { version: APP_VERSION, themeName: theme },
  );
  await page.goto("/");
  await dismissDisclaimer(page);
}

async function openSettings(page: Page) {
  if (page.viewportSize()!.width < 768) {
    await page.locator('[data-e2e-menu-trigger="mobile-drawer"]').click();
  }
  const settingsButton = page
    .getByRole("button", { name: /Accessibility settings menu/i })
    .filter({ visible: true });
  await settingsButton.scrollIntoViewIfNeeded();
  await settingsButton.click();
  const toggle = page.getByRole("switch", { name: SWITCH_NAME });
  await toggle.scrollIntoViewIfNeeded();
  await expect(toggle).toBeVisible();
  return toggle;
}

async function openAssistant(page: Page) {
  await page.getByRole("button", { name: /Open AI Navigator/i }).click();
  await page.locator("textarea").last().waitFor({ state: "visible" });
}

test.describe("Search VA's full source library, in Settings", () => {
  test("off by default; on, then opening the assistant requests the shard files; off and reload, none", async ({
    page,
  }) => {
    const shardRequests = recordShardRequests(page);
    await boot(page);

    let toggle = await openSettings(page);
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(
      page.evaluate(() =>
        localStorage.getItem("vet_rate_experimental_full_dkb"),
      ),
    ).resolves.toBeNull();

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(shardRequests).toEqual([]);

    await page.keyboard.press("Escape");
    await openAssistant(page);
    await expect
      .poll(() => shardRequests.length, { timeout: 30_000 })
      .toBeGreaterThanOrEqual(2);
    expect(shardRequests.slice(0, 2).sort()).toEqual([
      "/dkb-index/m21_5/chunks.part0.jsonl",
      "/dkb-index/m21_5/vectors.part0.bin",
    ]);

    toggle = await openSettings(page);
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(
      page.evaluate(() =>
        localStorage.getItem("vet_rate_experimental_full_dkb"),
      ),
    ).resolves.toBeNull();

    shardRequests.length = 0;
    await page.reload();
    await dismissDisclaimer(page);
    await openAssistant(page);
    await page.waitForTimeout(3000);
    expect(shardRequests).toEqual([]);

    toggle = await openSettings(page);
    await expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  test("works from the keyboard and its description is tied to it", async ({
    page,
  }) => {
    await boot(page);
    const toggle = await openSettings(page);

    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-checked", "false");

    await expect(toggle).toHaveAccessibleDescription(/downloads about \d+ MB/);
    const box = await toggle.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });

  for (const width of [320, 390, 1024, 1280, 3840]) {
    test(`no sideways scroll at ${width}px, at 200 percent text too`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await boot(page);
      await openSettings(page);

      const overflow = () =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
      expect(await overflow()).toBeLessThanOrEqual(0);

      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      expect(await overflow()).toBeLessThanOrEqual(0);
      const menu = page.locator('[aria-labelledby="accessibility-menu"]');
      const box = await menu.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    });
  }

  for (const theme of ["light", "dark", "tbi-comfort", "aaa-high-contrast"]) {
    test(`text and the switch meet contrast in the ${theme} theme`, async ({
      page,
    }) => {
      await boot(page, theme);
      const toggle = await openSettings(page);
      await toggle.click();
      await toggle.focus();

      const results = await new AxeBuilder({ page })
        .include('[data-testid="full-knowledge-switch"]')
        .withRules(["color-contrast"])
        .analyze();
      expect(
        results.violations.flatMap((v) => v.nodes.map((n) => n.html)),
      ).toEqual([]);
    });
  }
});
