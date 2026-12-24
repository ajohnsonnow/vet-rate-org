import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";

/**
 * Tool dialogs kept a tall gradient header pinned above the content, so on a
 * small phone, a 320px screen or with text at 200% the scrolling area was a
 * sliver (12% of the dialog for Symptom Logger at 200%). Below, the area that
 * is left for content after scrolling must be at least half the dialog, and
 * the Bug and Export buttons must stay on screen and clickable at the top.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;
const FIXTURE = JSON.parse(
  readFileSync("tests/fixtures/redacted-packet.json", "utf-8"),
);

const TOOLS = {
  "Symptom Logger": "openSymptomLogger",
  "Tactical Calculator": "openTacticalCalculator",
  "My Packet": "openMyPacket",
  "Forms Helper": "openFormsHelper",
  "Million Dollar Dashboard": "openMillionDollarDashboard",
  "Nexus Builder": "openNexusBuilder",
} as const;

const MODES = [
  { name: "390x844", width: 390, height: 844, mobile: true, text200: false },
  { name: "320x640", width: 320, height: 640, mobile: true, text200: false },
  { name: "text 200%", width: 1280, height: 720, mobile: false, text200: true },
];

async function openTool(
  page: Page,
  event: string,
  text200: boolean,
): Promise<void> {
  await page.addInitScript(
    ({ version, claims }) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", version);
      localStorage.setItem("vetrate-tour-completed", "true");
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
      localStorage.setItem("vet_rate_saved_claims", JSON.stringify(claims));
    },
    { version: APP_VERSION, claims: FIXTURE.data.claims },
  );
  if (text200) {
    await page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = "html{font-size:200% !important}";
        document.head.appendChild(style);
      });
    });
  }
  await page.goto("/");
  await page.locator("#main-content").waitFor({ state: "attached" });
  const dialog = page.locator('[role="dialog"]').first();
  await expect(async () => {
    await page.evaluate(
      (name) => window.dispatchEvent(new CustomEvent(name)),
      event,
    );
    await expect(dialog).toBeVisible({ timeout: 2500 });
  }).toPass({ timeout: 20_000 });
}

// Scrolls the dialog body to its end, then returns how much of the dialog is
// left for content: the body's height minus any part of the header that is
// still pinned over it.
async function contentShareAfterScroll(page: Page) {
  return page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')];
    const dialog = dialogs[dialogs.length - 1] as HTMLElement;
    const body = [...dialog.children].find((child) =>
      /(auto|scroll)/.test(getComputedStyle(child).overflowY),
    ) as HTMLElement;
    // Instant, because the app sets scroll-behavior: smooth and a plain
    // scrollTop assignment would still be animating when the header is read.
    body.scrollTo({ top: body.scrollHeight, behavior: "instant" });
    const dialogHeight = dialog.getBoundingClientRect().height;
    const bodyRect = body.getBoundingClientRect();
    const header = dialog.querySelector(".modal-header") as HTMLElement | null;
    let pinned = 0;
    if (header) {
      const rect = header.getBoundingClientRect();
      pinned = Math.max(
        0,
        Math.min(rect.bottom, bodyRect.bottom) -
          Math.max(rect.top, bodyRect.top),
      );
    }
    return {
      dialogHeight: Math.round(dialogHeight),
      contentHeight: Math.round(body.clientHeight - pinned),
    };
  });
}

// "ok" when the button is fully on screen with nothing painted over it.
async function reachability(page: Page, label: RegExp) {
  return page.evaluate((source) => {
    const re = new RegExp(source, "i");
    const dialogs = [...document.querySelectorAll('[role="dialog"]')];
    const dialog = dialogs[dialogs.length - 1] as HTMLElement;
    const button = [...dialog.querySelectorAll("button,a")].find(
      (el) =>
        re.test(`${el.getAttribute("aria-label") || ""} ${el.textContent}`) &&
        el.getBoundingClientRect().width > 0,
    ) as HTMLElement | undefined;
    if (!button) return "missing";
    button.scrollIntoView({ block: "nearest", behavior: "instant" });
    const r = button.getBoundingClientRect();
    const hit = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2,
    );
    const onScreen =
      r.top >= 0 &&
      r.bottom <= window.innerHeight &&
      r.left >= 0 &&
      r.right <= window.innerWidth;
    return onScreen && hit && (button.contains(hit) || hit.contains(button))
      ? "ok"
      : "blocked";
  }, label.source);
}

for (const mode of MODES) {
  test.describe(`tool dialog headers at ${mode.name}`, () => {
    test.use({
      viewport: { width: mode.width, height: mode.height },
      isMobile: mode.mobile,
      hasTouch: mode.mobile,
    });

    for (const [name, event] of Object.entries(TOOLS)) {
      test(`${name}: content keeps at least half the dialog`, async ({
        page,
      }) => {
        await openTool(page, event, mode.text200);
        const { dialogHeight, contentHeight } =
          await contentShareAfterScroll(page);
        expect(contentHeight).toBeGreaterThanOrEqual(dialogHeight * 0.5);
      });
    }

    test("Bug and Export buttons stay reachable", async ({ page }) => {
      await openTool(page, TOOLS["Tactical Calculator"], mode.text200);
      expect(await reachability(page, /bug/)).toBe("ok");
      expect(await reachability(page, /reddit|share/)).toBe("ok");
    });
  });
}

test.describe("My Packet tabs never overlap", () => {
  for (const mode of MODES.slice(1)) {
    test(`at ${mode.name}`, async ({ page }) => {
      await page.setViewportSize({ width: mode.width, height: mode.height });
      await openTool(page, TOOLS["My Packet"], mode.text200);
      const overlaps = await page.evaluate(() => {
        const tabs = [
          ...document.querySelectorAll('[role="dialog"] [role="tab"]'),
        ]
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0);
        const found: string[] = [];
        tabs.forEach((a, i) =>
          tabs.slice(i + 1).forEach((b, j) => {
            const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (x > 2 && y > 2) found.push(`${i} overlaps ${i + 1 + j}`);
          }),
        );
        return { count: tabs.length, found };
      });
      expect(overlaps.count).toBeGreaterThan(0);
      expect(overlaps.found).toEqual([]);
    });
  }
});

// A header that has scrolled away takes its close X with it. A tool whose
// footer has no Close button gets one in a row of its own above the scrolling
// content; a tool with a footer Close does not need it.
// Told apart by its mark: it is named "Close", as a header's own can be.
const PINNED_CLOSE = '[role="dialog"] button[data-pinned-close]';

async function scrollBodyToEnd(page: Page): Promise<void> {
  await page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')];
    const dialog = dialogs[dialogs.length - 1] as HTMLElement;
    const body = [...dialog.children].find((child) =>
      /(auto|scroll)/.test(getComputedStyle(child).overflowY),
    ) as HTMLElement;
    body.scrollTo({ top: body.scrollHeight, behavior: "instant" });
  });
}

test.describe("close button after the header scrolls away", () => {
  test.use({
    viewport: { width: 1280, height: 720 },
    isMobile: false,
    hasTouch: false,
  });

  test("a tool with no footer Close keeps one in reach and it closes the tool", async ({
    page,
  }) => {
    await openTool(page, TOOLS["Tactical Calculator"], true);
    const close = page.locator(PINNED_CLOSE);
    await expect(close).toBeVisible();
    // The header's own close goes at once, not after a transition.
    const headerClose = page.locator(
      '[role="dialog"] [data-modal-header] button[aria-label^="Close"]',
    );
    await expect(headerClose).toBeHidden();
    await expect(headerClose).toHaveCSS("transition-property", "none");
    await scrollBodyToEnd(page);
    await expect(close).toBeVisible();
    const box = await close.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await close.click();
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  });

  test("a tool with a footer Close does not get a second one", async ({
    page,
  }) => {
    await openTool(page, TOOLS["Symptom Logger"], true);
    await scrollBodyToEnd(page);
    await expect(page.locator(PINNED_CLOSE)).toHaveCount(0);
    await expect(
      page
        .locator('[role="dialog"] footer')
        .getByRole("button", { name: /close/i }),
    ).toBeVisible();
  });

  test("the Close never lies over the scrolling content", async ({ page }) => {
    await openTool(page, TOOLS["Tactical Calculator"], true);
    const close = page.locator(PINNED_CLOSE);
    // Area the button shares with the scrolling content's box.
    const sharedArea = () =>
      close.evaluate((button) => {
        const dialog = button.closest('[role="dialog"]') as HTMLElement;
        const body = [...dialog.children].find((child) =>
          /(auto|scroll)/.test(getComputedStyle(child).overflowY),
        ) as HTMLElement;
        const a = button.getBoundingClientRect();
        const style = getComputedStyle(body);
        const b = body.getBoundingClientRect();
        const width =
          Math.min(a.right, b.right - parseFloat(style.paddingRight)) -
          Math.max(a.left, b.left);
        const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        return Math.max(0, width) * Math.max(0, height);
      });
    expect(await sharedArea()).toBe(0);
    await scrollBodyToEnd(page);
    expect(await sharedArea()).toBe(0);
    await expect(close).toHaveCount(1);
  });
});

// The header's close can carry a translated name, so the dialog has to hide it
// by its mark and not by the English word "Close".
test.describe("a translated header close", () => {
  test.use({ viewport: { width: 320, height: 568 } });

  const expectOnlyThePinnedClose = async (page: Page) => {
    const dialog = page.locator('[role="dialog"]').first();
    await expect(page.locator(PINNED_CLOSE)).toHaveAccessibleName("Cerrar");
    // Hidden buttons have no role, so the one left is the pinned one.
    await expect(dialog.getByRole("button", { name: /^Cerrar/ })).toHaveCount(
      1,
    );
  };

  test("in the shared close slot is not shown beside the pinned one", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem("vetrate_language", "es"),
    );
    await openTool(page, "openVAResources", false);
    await expectOnlyThePinnedClose(page);
  });

  test("outside the slot is not shown beside the pinned one", async ({
    page,
  }) => {
    // What's New opens by itself for a version that has not been seen.
    await page.addInitScript(() => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", "1.0.0");
      localStorage.setItem("vetrate-tour-completed", "true");
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
      localStorage.setItem("vetrate_language", "es");
    });
    await page.goto("/");
    await expect(page.locator("[data-whats-new-modal]")).toBeAttached({
      timeout: 20_000,
    });
    await expectOnlyThePinnedClose(page);
  });
});

// The pinned Close takes a column from `sm` up, so a tool has that much less
// width on a short screen, and nothing in it may push sideways.
test.describe("beside the pinned Close at 844x390 and 200% text", () => {
  test.use({ viewport: { width: 844, height: 390 } });

  for (const [name, event] of [
    ["Forms Helper", "openFormsHelper"],
    ["Retro Pay Hunter", "openRetroPayHunter"],
  ]) {
    test(`${name} does not scroll sideways`, async ({ page }) => {
      await openTool(page, event, true);
      await expect(page.locator(PINNED_CLOSE)).toHaveCount(1);
      await page.waitForLoadState("networkidle");
      const sideways = () =>
        page
          .locator('[role="dialog"]')
          .first()
          .evaluate((dialog) => {
            const body = [...dialog.children].find((child) =>
              /(auto|scroll)/.test(getComputedStyle(child).overflowY),
            ) as HTMLElement;
            return body.scrollWidth - body.clientWidth;
          });
      await expect.poll(sideways).toBe(0);
    });
  }
});

test("768x1024: the Legislative Watchdog shows no text under 12px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await openTool(page, "openLegislativeWatchdog", false);
  const dialog = page.locator('[role="dialog"]').first();
  await expect(dialog.getByText("BETA")).toBeVisible();
  await page.waitForLoadState("networkidle");

  const small = await dialog.evaluate((root) =>
    [...root.querySelectorAll("*")]
      .filter(
        (el) =>
          [...el.childNodes].some(
            (node) => node.nodeType === 3 && node.textContent!.trim(),
          ) &&
          el.getBoundingClientRect().width > 0 &&
          parseFloat(getComputedStyle(el).fontSize) < 12,
      )
      .map(
        (el) =>
          `${getComputedStyle(el).fontSize} ${el.textContent!.trim().slice(0, 40)}`,
      ),
  );
  expect(small).toEqual([]);
});
