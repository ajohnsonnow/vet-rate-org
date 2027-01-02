/**
 * The Quick Exit button the pre-boot puts on the page while the app is still
 * loading (createQuickExitButton in safetyRedirect.js). It has to work with no
 * app module loaded, meet the touch-target and contrast rules, and go away
 * once the app's own QuickExitButton has mounted, so there are never two.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createQuickExitButton,
  removeQuickExitButton,
} from "../../utils/safetyRedirect";

const BUTTON_ID = "vetrate-quick-exit";
const STYLE_ID = "vetrate-quick-exit-style";
const SAFE_URL = "https://www.weather.com";

let replace;

beforeEach(() => {
  replace = vi.fn();
  vi.stubGlobal("location", { replace });
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  removeQuickExitButton();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function rule(css, selector) {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) return "";
  return css.slice(start, css.indexOf("}", start));
}

function channel(value) {
  const unit = value / 255;
  return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((at) =>
    channel(Number.parseInt(hex.slice(at, at + 2), 16)),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground, background) {
  const [light, dark] = [luminance(foreground), luminance(background)].sort(
    (a, b) => b - a,
  );
  return (light + 0.05) / (dark + 0.05);
}

describe("the button", () => {
  it("is a focusable button named Quick Exit, saying the same as the app's own", () => {
    const button = createQuickExitButton();

    expect(button.tagName).toBe("BUTTON");
    expect(button.type).toBe("button");
    expect(button.id).toBe(BUTTON_ID);
    expect(button.textContent).toBe("Quick Exit");
    expect(button.getAttribute("aria-label")).toBe(
      "Quick exit - immediately leave this page",
    );
    expect(button.tabIndex).toBeGreaterThanOrEqual(0);
    expect(button.parentElement).toBe(document.body);
  });

  it("one click leaves through the panic redirect", () => {
    const fired = vi.fn();
    window.addEventListener("vetrate:panic-triggered", fired);

    createQuickExitButton().click();

    window.removeEventListener("vetrate:panic-triggered", fired);
    expect(fired).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(SAFE_URL);
  });

  it("is never added twice", () => {
    const first = createQuickExitButton();
    const second = createQuickExitButton();

    expect(second).toBe(first);
    expect(document.querySelectorAll(`#${BUTTON_ID}`)).toHaveLength(1);
    expect(document.querySelectorAll(`#${STYLE_ID}`)).toHaveLength(1);
  });
});

describe("going away", () => {
  it("goes when the app's own Quick Exit button announces itself", () => {
    createQuickExitButton();

    window.dispatchEvent(new Event("vetrate:quick-exit-mounted"));

    expect(document.getElementById(BUTTON_ID)).toBeNull();
    expect(document.getElementById(STYLE_ID)).toBeNull();
  });

  it("can be put back after it has gone", () => {
    createQuickExitButton();
    removeQuickExitButton();

    const again = createQuickExitButton();
    expect(document.getElementById(BUTTON_ID)).toBe(again);

    window.dispatchEvent(new Event("vetrate:quick-exit-mounted"));
    expect(document.getElementById(BUTTON_ID)).toBeNull();
  });

  it("an announcement with no button on the page does nothing", () => {
    expect(() =>
      window.dispatchEvent(new Event("vetrate:quick-exit-mounted")),
    ).not.toThrow();
  });
});

describe("its stylesheet", () => {
  const css = () => document.getElementById(STYLE_ID).textContent;

  it("makes the button at least 44 by 44 CSS px, and wraps its label before it leaves the screen", () => {
    createQuickExitButton();
    const base = rule(css(), `#${BUTTON_ID}`);

    expect(base).toMatch(/min-width:\s*44px/);
    expect(base).toMatch(/min-height:\s*44px/);
    expect(base).toMatch(/max-width:\s*calc\(100vw - 0\.75rem - 8px\)/);
    expect(base).toMatch(/white-space:\s*normal/);
  });

  it("puts it top-left below 640px and top-right from 640px, inside the safe area", () => {
    createQuickExitButton();
    const base = rule(css(), `#${BUTTON_ID}`);
    const wide = css().slice(css().indexOf("@media (min-width: 640px)"));

    expect(base).toMatch(/position:\s*fixed/);
    expect(base).toMatch(/top:\s*calc\(0\.75rem \+ env\(safe-area-inset-top/);
    expect(base).toMatch(/left:\s*calc\(0\.75rem \+ env\(safe-area-inset-left/);
    expect(base).not.toMatch(/right:/);
    expect(wide).toMatch(/left:\s*auto/);
    expect(wide).toMatch(
      /right:\s*calc\(0\.75rem \+ env\(safe-area-inset-right/,
    );
  });

  it("has a visible keyboard focus indicator", () => {
    createQuickExitButton();
    const focus = rule(css(), `#${BUTTON_ID}:focus-visible`);

    expect(focus).toMatch(/outline:\s*3px solid/);
    expect(focus).not.toMatch(/outline:\s*(none|0)/);
  });

  it("has text contrast of at least 4.5:1, in both colour schemes", () => {
    createQuickExitButton();
    const base = rule(css(), `#${BUTTON_ID}`);
    const text = /\bcolor:\s*(#[0-9a-f]{6})/.exec(base)[1];
    const fill = /background:\s*(#[0-9a-f]{6})/.exec(base)[1];

    expect(contrast(text, fill)).toBeGreaterThanOrEqual(4.5);
    expect(css()).not.toContain("prefers-color-scheme");
    expect(css()).not.toMatch(/opacity/);
  });
});
