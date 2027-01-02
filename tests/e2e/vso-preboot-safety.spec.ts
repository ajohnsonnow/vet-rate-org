import { test, expect, Page, Route } from "@playwright/test";

/**
 * main.jsx loads the app graph with a dynamic import() after the pre-boot
 * (src/vsoPreboot.js). The panic key and the cross-tab data wipe must not
 * wait for that import: they are installed by the pre-boot's own static
 * graph. These tests hold the app back and show both already work, then show
 * boot still completes, and fails visibly, around the dynamic import.
 *
 * No veteran registry is involved: this is the single-user app.
 */

const APP_ROOT = "**/src/appRoot.jsx*";

async function stubWeatherRedirect(page: Page): Promise<void> {
  await page.route("https://www.weather.com/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<html><body>stub</body></html>",
    }),
  );
}

interface HeldAppRoot {
  /** Resolves once the page has asked for the app root. */
  requested: Promise<void>;
  release: () => Promise<void>;
}

// Holds the request for the app root open until release() is called.
async function holdAppRoot(page: Page): Promise<HeldAppRoot> {
  let held: Route | null = null;
  let seen: () => void = () => {};
  const requested = new Promise<void>((resolve) => {
    seen = resolve;
  });
  await page.route(APP_ROOT, (route) => {
    held = route;
    seen();
  });
  return {
    requested,
    release: async () => {
      await requested;
      await held?.continue();
    },
  };
}

// Firefox does not fire `load` while the held import is outstanding, so the
// navigation is only waited for up to the point the document has committed.
async function gotoWithAppHeld(
  page: Page,
  appRoot: HeldAppRoot,
): Promise<void> {
  await page.goto("/", { waitUntil: "commit" });
  await appRoot.requested;
}

// Marks the current document, so a later reload can be told from it. The app
// root stays held across the reload, so `load` is not something to wait for.
async function markDocument(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __before: boolean }).__before = true;
  });
}

async function expectReloaded(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page
          .evaluate(
            () =>
              (window as unknown as { __before?: boolean }).__before ===
              undefined,
          )
          .catch(() => false),
      { timeout: 20_000 },
    )
    .toBe(true);
}

async function pressEscapeThreeTimes(page: Page): Promise<void> {
  for (let press = 0; press < 3; press += 1) {
    await page.keyboard.press("Escape");
  }
}

// The browser or phone text setting, which scales the root font size. The dev
// server's app stylesheet eases size changes, so transitions are switched off:
// a measurement must not be taken part of the way to the new size.
async function setTextSize(page: Page, percent: number): Promise<void> {
  await page.addStyleTag({
    content: `html { font-size: ${percent}% !important; }
      *, *::before, *::after { transition: none !important; }`,
  });
  await expect(page.locator("html")).toHaveCSS(
    "font-size",
    `${percent * 0.16}px`,
  );
}

const fallbackButtonShape = (page: Page) =>
  page.locator("#vetrate-quick-exit").evaluate((el) => {
    const box = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    return {
      offScreen:
        box.left < 0 ||
        box.top < 0 ||
        box.right > document.documentElement.clientWidth + 0.5 ||
        box.bottom > window.innerHeight + 0.5,
      clipped: el.scrollWidth > el.clientWidth,
      lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top)))
        .size,
      bigEnough: box.width >= 43.5 && box.height >= 43.5,
    };
  });

// Measures the drawn text as well as its box: a word too long for the line
// runs out of a paragraph whose own box still fits.
const loadingTextShape = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const button = document
      .getElementById("vetrate-quick-exit")!
      .getBoundingClientRect();
    const boxes = ["boot-status-text", "boot-exit-hint"].flatMap((id) => {
      const el = document.getElementById(id)!;
      const range = document.createRange();
      range.selectNodeContents(el);
      return [el.getBoundingClientRect(), ...range.getClientRects()];
    });
    return {
      offScreen: boxes.some(
        (b) => b.left < 0 || b.top < 0 || b.right > root.clientWidth + 0.5,
      ),
      sidewaysScroll: root.scrollWidth > root.clientWidth,
      underButton: boxes.some(
        (b) =>
          b.left < button.right &&
          b.right > button.left &&
          b.top < button.bottom &&
          b.bottom > button.top,
      ),
    };
  });

const WRAPPED_TEXT = {
  offScreen: false,
  sidewaysScroll: false,
  underButton: false,
};

const WHOLE_BUTTON = {
  offScreen: false,
  clipped: false,
  lines: 1,
  bigEnough: true,
};

test.describe("pre-boot: safety features do not wait for the app", () => {
  test("triple Escape redirects while the app graph has not loaded", async ({
    page,
  }) => {
    await stubWeatherRedirect(page);
    const appRoot = await holdAppRoot(page);
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));

    await gotoWithAppHeld(page, appRoot);

    // Nothing of the app is on the page, and App.jsx was never requested.
    await expect(page.locator("#main-content")).toHaveCount(0);
    expect(requests.some((url) => /\/src\/App\.jsx/.test(url))).toBe(false);
    // The panic key's module was fetched before the app root was asked for.
    const index = (pattern: RegExp) =>
      requests.findIndex((url) => pattern.test(url));
    expect(index(/\/src\/utils\/safetyRedirect\.js/)).toBeGreaterThan(-1);
    expect(index(/\/src\/utils\/safetyRedirect\.js/)).toBeLessThan(
      index(/\/src\/appRoot\.jsx/),
    );

    await pressEscapeThreeTimes(page);

    await page.waitForURL(/weather\.com/, { timeout: 15_000 });
  });

  test("a data wipe in another tab reloads a tab whose app has not loaded", async ({
    page,
    context,
  }) => {
    const appRoot = await holdAppRoot(page);
    await gotoWithAppHeld(page, appRoot);
    await markDocument(page);
    await page.evaluate(() => {
      window.name = "before-wipe";
    });

    const other = await context.newPage();
    await other.goto("/");
    await other.evaluate(() =>
      new BroadcastChannel("vetrate-data-wipe").postMessage({ type: "wipe" }),
    );

    await expectReloaded(page);
    // The same tab, reloaded: window.name survives a reload.
    expect(await page.evaluate(() => window.name)).toBe("before-wipe");
  });

  test("the storage-event form of the wipe signal gets through the write guard", async ({
    page,
    context,
  }) => {
    const appRoot = await holdAppRoot(page);
    await gotoWithAppHeld(page, appRoot);
    await markDocument(page);

    // What broadcastDataWipe() does in a browser without BroadcastChannel:
    // a write-then-remove of the signal key, through the guarded setItem.
    const other = await context.newPage();
    await other.goto("/");
    await other.evaluate(() => {
      localStorage.setItem("vetrate_data_wipe_broadcast", String(Date.now()));
      localStorage.removeItem("vetrate_data_wipe_broadcast");
    });

    await expectReloaded(page);
  });

  test("the app loads normally once the held import is released", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const appRoot = await holdAppRoot(page);

    await gotoWithAppHeld(page, appRoot);
    await expect(page.locator("#main-content")).toHaveCount(0);
    await appRoot.release();

    await page
      .locator("#main-content")
      .waitFor({ state: "attached", timeout: 30_000 });
    expect(
      errors.filter((message) => !message.includes("ResizeObserver")),
    ).toEqual([]);
  });

  test("a failed app import says so on the page, and the panic key still works", async ({
    page,
  }) => {
    await stubWeatherRedirect(page);
    await page.route(APP_ROOT, (route) => route.abort());

    await page.goto("/", { waitUntil: "commit" });

    await expect(page.locator("#boot-status-text")).toHaveText(
      "The app could not finish loading. Check your connection and reload the page.",
    );
    // The sentence about the panic key stays, and is still true.
    await expect(page.locator("#boot-exit-hint")).toBeVisible();
    await pressEscapeThreeTimes(page);
    await page.waitForURL(/weather\.com/, { timeout: 15_000 });
  });

  test("the page says it is loading, and how to leave, until the app renders", async ({
    page,
    request,
    browserName,
  }) => {
    // As served, before any script has run, the sentence about the panic key
    // is hidden: the key is not installed yet.
    const served = await (await request.get("/")).text();
    expect(served).toContain('<p id="boot-exit-hint" hidden>');

    await stubWeatherRedirect(page);
    const appRoot = await holdAppRoot(page);
    await gotoWithAppHeld(page, appRoot);

    const status = page.locator("#root > #boot-status");
    await expect(status).toBeVisible();
    await expect(status).toHaveAttribute("role", "status");
    await expect(page.locator("#boot-status-text")).toHaveText(
      "Loading. This can take a moment on a slow connection.",
    );
    await expect(page.locator("#boot-exit-hint")).toHaveText(
      "To leave this site quickly, use the Quick Exit button or press the Escape key three times.",
    );
    await expect(page.locator("#boot-exit-hint")).toBeVisible();
    // Plain text only: nothing in it comes from storage.
    expect(await status.evaluate((el) => el.querySelectorAll("*").length)).toBe(
      2,
    );

    await appRoot.release();
    await page
      .locator("#main-content")
      .waitFor({ state: "attached", timeout: 30_000 });
    await expect(page.locator("#boot-status")).toHaveCount(0);

    // Replacing the line with the app moves nothing that was already drawn.
    if (browserName === "chromium") {
      const shift = await page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            let total = 0;
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                const shiftEntry = entry as unknown as {
                  value: number;
                  hadRecentInput: boolean;
                };
                if (!shiftEntry.hadRecentInput) total += shiftEntry.value;
              }
            }).observe({ type: "layout-shift", buffered: true });
            setTimeout(() => resolve(total), 500);
          }),
      );
      expect(shift).toBeLessThanOrEqual(0.1);
    }
  });

  test("a Quick Exit button is on the page while the app has not loaded, and one click leaves", async ({
    page,
  }) => {
    await stubWeatherRedirect(page);
    const appRoot = await holdAppRoot(page);
    await gotoWithAppHeld(page, appRoot);

    const button = page.locator("#vetrate-quick-exit");
    await expect(button).toBeVisible();
    await expect(button).toHaveText("Quick Exit");
    await expect(button).toHaveAccessibleName(
      "Quick exit - immediately leave this page",
    );
    await expect(page.locator("#main-content")).toHaveCount(0);

    await button.click();

    await page.waitForURL(/weather\.com/, { timeout: 15_000 });
  });

  test("the pre-boot button is replaced, not joined, by the app's own", async ({
    page,
  }) => {
    const exitControls = page.locator('button[aria-label^="Quick exit"]');
    const appRoot = await holdAppRoot(page);
    await gotoWithAppHeld(page, appRoot);
    await expect(exitControls).toHaveCount(1);
    await expect(page.locator("#vetrate-quick-exit")).toHaveCount(1);

    await appRoot.release();

    await expect(page.locator("#vetrate-quick-exit")).toHaveCount(0);
    await expect(exitControls).toHaveCount(1);
    await page.waitForTimeout(1_000);
    await expect(exitControls).toHaveCount(1);
  });

  test("a failed app import leaves the button on the page, and it works", async ({
    page,
  }) => {
    await stubWeatherRedirect(page);
    await page.route(APP_ROOT, (route) => route.abort());

    await page.goto("/", { waitUntil: "commit" });
    await expect(page.locator("#boot-status-text")).toHaveText(
      "The app could not finish loading. Check your connection and reload the page.",
    );
    await expect(page.locator("#vetrate-quick-exit")).toBeVisible();

    await page.locator("#vetrate-quick-exit").click();

    await page.waitForURL(/weather\.com/, { timeout: 15_000 });
  });

  test("the browser-update page keeps both exits: the button, and triple Escape", async ({
    page,
  }) => {
    // Writing that page (document.open) drops every listener on the window, the
    // panic key's included; the page has to put them back.
    await page.addInitScript(() => {
      delete (Navigator.prototype as unknown as { serviceWorker?: unknown })
        .serviceWorker;
    });
    const safeUrlRequests: string[] = [];
    page.on("request", (request) => {
      if (/^https:\/\/www\.weather\.com\//.test(request.url())) {
        safeUrlRequests.push(request.url());
      }
    });
    await page.route("https://www.weather.com/**", (route) => route.abort());

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveTitle(/Browser Update Required/);
    await expect(page.locator("#vetrate-quick-exit")).toBeVisible();

    await pressEscapeThreeTimes(page);

    await expect.poll(() => safeUrlRequests.length).toBe(1);
    await page.waitForTimeout(1_000);
    expect(safeUrlRequests).toHaveLength(1);
  });

  for (const size of [
    { width: 280, height: 560 },
    { width: 320, height: 640 },
    { width: 360, height: 740 },
    { width: 390, height: 844 },
  ]) {
    for (const percent of [200, 300, 360, 400]) {
      test(`${size.width}x${size.height}, text ${percent}%: the button on the loading screen is whole`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        const appRoot = await holdAppRoot(page);
        await gotoWithAppHeld(page, appRoot);
        const button = page.locator("#vetrate-quick-exit");
        await expect(button).toBeVisible();

        await setTextSize(page, percent);

        await expect
          .poll(() => fallbackButtonShape(page))
          .toEqual(WHOLE_BUTTON);
        await button.click({ trial: true, timeout: 4_000 });
        // The label follows the text setting wherever it still fits.
        if (percent === 200 || (percent === 300 && size.width >= 360)) {
          await expect(button).toHaveCSS("font-size", `${percent * 0.16}px`);
        }
      });
    }

    for (const percent of [100, 200, 300, 400]) {
      test(`${size.width}x${size.height}, text ${percent}%: the loading sentence wraps inside the screen`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        const appRoot = await holdAppRoot(page);
        await gotoWithAppHeld(page, appRoot);
        await expect(page.locator("#vetrate-quick-exit")).toBeVisible();
        await expect(page.locator("#boot-exit-hint")).toBeVisible();

        await setTextSize(page, percent);

        await expect.poll(() => loadingTextShape(page)).toEqual(WRAPPED_TEXT);
      });
    }

    test(`${size.width}x${size.height}, text 400%, a wide font: the button on the loading screen is whole`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      const appRoot = await holdAppRoot(page);
      await gotoWithAppHeld(page, appRoot);
      await expect(page.locator("#vetrate-quick-exit")).toBeVisible();
      await page.addStyleTag({
        content: `#vetrate-quick-exit { font-family: "DejaVu Sans", Verdana, sans-serif !important; }`,
      });

      await setTextSize(page, 400);

      await expect.poll(() => fallbackButtonShape(page)).toEqual(WHOLE_BUTTON);
    });

    test(`${size.width}x${size.height}, text 100%: the button on the loading screen keeps its normal size`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      const appRoot = await holdAppRoot(page);
      await gotoWithAppHeld(page, appRoot);
      const button = page.locator("#vetrate-quick-exit");
      await expect(button).toBeVisible();

      await expect(button).toHaveCSS("font-size", "16px");
      await expect(button).toHaveCSS("padding-left", "16px");
    });

    test(`${size.width}x${size.height}, text 400%: the button on the browser-update page is whole`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await page.addInitScript(() => {
        delete (Navigator.prototype as unknown as { serviceWorker?: unknown })
          .serviceWorker;
      });
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveTitle(/Browser Update Required/);
      await expect(page.locator("#vetrate-quick-exit")).toBeVisible();

      await setTextSize(page, 400);

      await expect.poll(() => fallbackButtonShape(page)).toEqual(WHOLE_BUTTON);
    });
  }

  for (const [width, height] of [
    [390, 844],
    [1280, 800],
    [3840, 2160],
  ]) {
    test(`the button is at least 44px, on the app's side, clear of the text and of any scrollbar at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const appRoot = await holdAppRoot(page);
      await gotoWithAppHeld(page, appRoot);

      const button = page.locator("#vetrate-quick-exit");
      await expect(button).toBeVisible();
      const geometry = await page.evaluate(() => {
        const box = (id: string) => {
          const rect = document.getElementById(id)!.getBoundingClientRect();
          return {
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
          };
        };
        return {
          button: box("vetrate-quick-exit"),
          status: box("boot-status-text"),
          hint: box("boot-exit-hint"),
          width: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
        };
      });
      const { button: b, status, hint } = geometry;
      const sizeBox = (await button.boundingBox())!;

      expect(sizeBox.width).toBeGreaterThanOrEqual(44);
      expect(sizeBox.height).toBeGreaterThanOrEqual(44);
      // Top-left below 640px wide, top-right from 640px: where the app's own is.
      if (width < 640) expect(b.left).toBeLessThan(geometry.width / 2);
      else expect(b.right).toBeGreaterThan(geometry.width / 2);
      expect(b.top).toBeGreaterThanOrEqual(0);
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(geometry.width);
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width);
      // Both lines of text start below the button.
      expect(status.top).toBeGreaterThanOrEqual(b.bottom);
      expect(hint.top).toBeGreaterThanOrEqual(b.bottom);
    });
  }

  for (const scheme of ["light", "dark"] as const) {
    test(`the loading line follows a ${scheme} colour scheme`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const appRoot = await holdAppRoot(page);
      await gotoWithAppHeld(page, appRoot);

      // Playwright's Firefox does not apply an emulated dark scheme here: the
      // media query itself reports light. Nothing to check where that is so.
      const applied = await page.evaluate(
        () => matchMedia("(prefers-color-scheme: dark)").matches,
      );
      test.skip(
        applied !== (scheme === "dark"),
        "this browser does not apply the emulated colour scheme",
      );

      const colours = await page.locator("#boot-status").evaluate((el) => {
        const style = getComputedStyle(el);
        return { background: style.backgroundColor, text: style.color };
      });

      expect(colours).toEqual(
        scheme === "dark"
          ? { background: "rgb(16, 42, 67)", text: "rgb(240, 244, 248)" }
          : { background: "rgb(248, 249, 250)", text: "rgb(16, 42, 67)" },
      );
    });
  }

  test("the write guard leaves a single-user app's storage calls alone", async ({
    page,
  }) => {
    await page.goto("/");
    await page
      .locator("#main-content")
      .waitFor({ state: "attached", timeout: 30_000 });

    const result = await page.evaluate(() => {
      localStorage.setItem("e2e_guard_probe", "written");
      const written = localStorage.getItem("e2e_guard_probe");
      localStorage.removeItem("e2e_guard_probe");
      sessionStorage.setItem("e2e_guard_probe", "session");
      const ownKeys = Object.keys(localStorage);
      const inherited: string[] = [];
      for (const name in localStorage) inherited.push(name);
      return {
        written,
        removed: localStorage.getItem("e2e_guard_probe"),
        session: sessionStorage.getItem("e2e_guard_probe"),
        // No storage entry was created under a method's name, which is what a
        // patch assigned to the instance does in Firefox and WebKit.
        phantom: ownKeys.filter((key) =>
          ["setItem", "removeItem", "clear"].includes(key),
        ),
        // The methods are still enumerable on the prototype, as natively.
        methodsEnumerable: ["removeItem", "clear", "getItem"].every((name) =>
          inherited.includes(name),
        ),
        registry: localStorage.getItem("vetrate_vso_registry"),
      };
    });

    expect(result).toEqual({
      written: "written",
      removed: null,
      session: "session",
      phantom: [],
      methodsEnumerable: true,
      registry: null,
    });
  });
});
