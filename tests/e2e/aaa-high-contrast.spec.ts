import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";

/**
 * "AAA High Contrast" promises a 7:1 contrast ratio on text. It sat on top of
 * the light theme's softer colours, so the Tactical Calculator, My Packet and
 * the home page headings showed dark grey on near-black (1.3:1 to 3:1). Every
 * text node in those three places must now reach 7:1 against the surface it
 * is painted on.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;
const FIXTURE = JSON.parse(
  readFileSync("tests/fixtures/redacted-packet.json", "utf-8"),
);

test.use({ viewport: { width: 1440, height: 900 } });

async function openAaa(page: Page): Promise<void> {
  await page.addInitScript(
    ({ version, claims }) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", version);
      localStorage.setItem("vetrate-tour-completed", "true");
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
      localStorage.setItem("vet_rate_saved_claims", JSON.stringify(claims));
      localStorage.setItem("vet-rate-theme", "aaa-high-contrast");
    },
    { version: APP_VERSION, claims: FIXTURE.data.claims },
  );
  await page.goto("/");
  await page.locator("#main-content").waitFor({ state: "attached" });
  await expect(page.locator("html")).toHaveClass(/aaa-high-contrast/);
  await page.waitForTimeout(1500);
}

type Failure = { ratio: number; text: string; fg: string; bg: string };

// Contrast of every text node under `scopeSelector` (restricted to
// `textSelector` parents). A background gradient or image behind text counts
// as a failure because its contrast cannot be computed.
async function lowContrast(
  page: Page,
  scopeSelector: string,
  textSelector: string,
): Promise<{ checked: number; failures: Failure[] }> {
  return page.evaluate(
    ({ scopeSelector, textSelector }) => {
      type Rgba = { r: number; g: number; b: number; a: number };
      const parse = (css: string): Rgba | null => {
        const m = css.match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).map(Number);
        return { r, g, b, a };
      };
      const channel = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      };
      const luminance = ({ r, g, b }: Rgba) =>
        0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
      const surface = (el: Element): Rgba | "gradient" => {
        for (let p: Element | null = el; p; p = p.parentElement) {
          const style = getComputedStyle(p);
          if (style.backgroundImage !== "none") return "gradient";
          const c = parse(style.backgroundColor);
          if (c && c.a > 0.95) return c;
        }
        return { r: 0, g: 0, b: 0, a: 1 };
      };
      const scopes = [...document.querySelectorAll(scopeSelector)];
      const scope = scopes[scopes.length - 1] as Element;
      const failures: Failure[] = [];
      let checked = 0;
      for (const el of scope.querySelectorAll(textSelector)) {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const disabled = el.closest(":disabled, [aria-disabled='true']");
        if (!rect.width || !rect.height || disabled) continue;
        if (style.visibility === "hidden" || style.opacity === "0") continue;
        for (const node of el.childNodes) {
          const text = (node.textContent || "").trim();
          if (node.nodeType !== 3 || !text) continue;
          const fg = parse(style.color);
          const bg = surface(el);
          if (!fg) continue;
          checked++;
          const L1 = luminance(fg);
          const L2 = bg === "gradient" ? 0.5 : luminance(bg);
          const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
          if (bg === "gradient" || ratio < 7)
            failures.push({
              ratio: Math.round(ratio * 100) / 100,
              text: text.slice(0, 30),
              fg: style.color,
              bg:
                bg === "gradient" ? "gradient" : `rgb(${bg.r},${bg.g},${bg.b})`,
            });
        }
      }
      return { checked, failures: failures.slice(0, 8) };
    },
    { scopeSelector, textSelector },
  );
}

test("home headings reach 7:1", async ({ page }) => {
  await openAaa(page);
  const { checked, failures } = await lowContrast(
    page,
    "main",
    "h1,h2,h3,h4,h5,h6",
  );
  expect(checked).toBeGreaterThan(10);
  expect(failures).toEqual([]);
});

for (const [name, event] of [
  ["Tactical Calculator", "openTacticalCalculator"],
  ["My Packet", "openMyPacket"],
] as const) {
  test(`${name} text reaches 7:1`, async ({ page }) => {
    await openAaa(page);
    await page.evaluate((e) => window.dispatchEvent(new CustomEvent(e)), event);
    await expect(page.locator('[role="dialog"]').first()).toBeVisible();
    await page.waitForTimeout(1200);
    const { checked, failures } = await lowContrast(
      page,
      '[role="dialog"]',
      "*",
    );
    expect(checked).toBeGreaterThan(30);
    expect(failures).toEqual([]);
  });
}
