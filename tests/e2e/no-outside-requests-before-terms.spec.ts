import { test, expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * A first-time visitor's browser must not contact any host but the site
 * itself until they accept the Terms. This starts from empty storage, records
 * every request (page, workers and service worker) from the first load until
 * the Terms screen has been showing long enough for lazy loaders to fire, and
 * fails on any request that leaves the site's origin.
 *
 * Every outside host is aborted at the context, so nothing here reaches the
 * network; Playwright still reports the attempt, which is what is asserted.
 */

const SITE = new URL("http://127.0.0.1:5197").origin;
const ANALYTICS_SCRIPT = "https://gc.zgo.at/count.js";

const dialog = (page: Page, id: string) =>
  page.locator(`[aria-labelledby="${id}"]`);

function isOutside(rawUrl: string): boolean {
  const url = new URL(rawUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return url.protocol === "ws:" || url.protocol === "wss:";
  }
  return url.origin !== SITE;
}

async function recordOutsideRequests(context: BrowserContext) {
  const seen: string[] = [];
  context.on("request", (request) => {
    if (isOutside(request.url())) seen.push(request.url());
  });
  await context.route(
    (url) => isOutside(url.href),
    (route) => route.abort("blockedbyclient"),
  );
  return seen;
}

async function reachTerms(page: Page): Promise<void> {
  await page.goto("/");
  await dialog(page, "splash-title").waitFor({ timeout: 20_000 });
  await dialog(page, "splash-title")
    .getByRole("button", { name: /Enter Vet-Rate/ })
    .click();
  await dialog(page, "tos-title").waitFor();
  // The Accept button enables after a three second read countdown; waiting for
  // it is also the settle time for anything the app starts on a timer.
  await expect(
    dialog(page, "tos-title").getByRole("button", { name: /I Understand/ }),
  ).toBeEnabled({ timeout: 15_000 });
  await page.waitForLoadState("networkidle");
}

async function acceptTerms(page: Page): Promise<void> {
  await dialog(page, "tos-title")
    .getByRole("button", { name: /I Understand/ })
    .click();
  await dialog(page, "tos-title").waitFor({ state: "detached" });
}

test("no request leaves the site before the Terms are accepted", async ({
  page,
  context,
}) => {
  const outside = await recordOutsideRequests(context);
  const flagResponses: { url: string; status: number; type: string }[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/flags/")) {
      flagResponses.push({
        url: response.url(),
        status: response.status(),
        type: response.headers()["content-type"] ?? "",
      });
    }
  });
  await reachTerms(page);
  expect(
    outside,
    `outside requests before Terms:\n${outside.join("\n")}`,
  ).toEqual([]);
  // The language flag on screen is served by the site, not fetched elsewhere.
  expect(flagResponses.length).toBeGreaterThan(0);
  for (const flag of flagResponses) {
    expect(flag.status).toBe(200);
    expect(flag.type).toContain("image/svg+xml");
  }
  // The 988 link must still be there: only outside requests are removed.
  await expect(page.getByTestId("first-run-crisis-link")).toBeVisible();
});

test("analytics loads right after the Terms are accepted", async ({
  page,
  context,
}) => {
  const outside = await recordOutsideRequests(context);
  await reachTerms(page);
  expect(outside).toEqual([]);

  await acceptTerms(page);
  await expect.poll(() => outside).toContain(ANALYTICS_SCRIPT);
});

test("analytics loads on a later visit when the Terms were accepted before", async ({
  page,
  context,
}) => {
  const outside = await recordOutsideRequests(context);
  await reachTerms(page);
  await acceptTerms(page);
  await expect.poll(() => outside).toContain(ANALYTICS_SCRIPT);

  outside.length = 0;
  await page.reload();
  await expect.poll(() => outside).toContain(ANALYTICS_SCRIPT);
});

for (const [name, signal] of [
  [
    "Global Privacy Control",
    () =>
      Object.defineProperty(navigator, "globalPrivacyControl", {
        configurable: true,
        value: true,
      }),
  ],
  [
    "Do Not Track",
    () =>
      Object.defineProperty(navigator, "doNotTrack", {
        configurable: true,
        value: "1",
      }),
  ],
] as const) {
  test(`analytics never loads with ${name} on, even after acceptance`, async ({
    page,
    context,
  }) => {
    await context.addInitScript(signal);
    const outside = await recordOutsideRequests(context);
    await reachTerms(page);
    await acceptTerms(page);
    // The next screen in the first-run chain proves the acceptance went
    // through and gives a late loader time to fire.
    await dialog(page, "whats-new-title").waitFor();
    await page.waitForLoadState("networkidle");
    await page.reload();
    await page.locator("#main-content").waitFor({ state: "attached" });
    await page.waitForLoadState("networkidle");
    expect(outside.filter((u) => u.includes("zgo.at"))).toEqual([]);
    expect(outside.filter((u) => u.includes("goatcounter.com"))).toEqual([]);
  });
}
