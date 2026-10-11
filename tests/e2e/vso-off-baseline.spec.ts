import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";
import { dismissDisclaimer } from "./helpers";

/**
 * VSO silos spec AC1: with VSO mode off (no veteran registry), the IndexedDB
 * database names and the localStorage key set the app produces are identical
 * to the baseline taken before the silo wiring existed.
 *
 * The baseline in tests/fixtures/vso-off-storage-baseline.json was recorded by
 * running this same session against `main`. Each per-veteran database is
 * opened through its own module's real API, so a database that came out under
 * a different name would show up here.
 *
 * To re-record after a deliberate change to what the app stores:
 *   VSO_BASELINE_WRITE=1 npx playwright test tests/e2e/vso-off-baseline.spec.ts --project=chromium
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

const BASELINE_PATH = "tests/fixtures/vso-off-storage-baseline.json";
const WRITE_BASELINE = process.env.VSO_BASELINE_WRITE === "1";
const STABLE_FOR_MS = 2500;
const SETTLE_TIMEOUT_MS = 60_000;

interface StorageNames {
  localStorage: string[];
  sessionStorage: string[];
  indexedDB: string[];
}

// The same returning-user seed the other specs use, so the first-run dialogs
// (terms, tour, affiliation picker, What's New) do not sit over the session.
async function seedReturningUser(page: Page): Promise<void> {
  await page.addInitScript((appVersion) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vet_rate_last_seen_version", appVersion);
    localStorage.setItem("vetrate-tour-completed", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
  }, APP_VERSION);
}

async function readStorageNames(page: Page): Promise<StorageNames> {
  return page.evaluate(async () => ({
    localStorage: Object.keys(localStorage).sort(),
    sessionStorage: Object.keys(sessionStorage).sort(),
    indexedDB: (await indexedDB.databases()).map((db) => db.name ?? "").sort(),
  }));
}

// Boot keeps writing for a while after first paint (auto-backup, schema
// version, hardware probes), so the names are read only once they have stopped
// changing.
async function readSettledStorageNames(page: Page): Promise<StorageNames> {
  const deadline = Date.now() + SETTLE_TIMEOUT_MS;
  let last = JSON.stringify(await readStorageNames(page));
  let unchangedSince = Date.now();
  while (Date.now() < deadline) {
    await page.waitForTimeout(250);
    const now = JSON.stringify(await readStorageNames(page));
    if (now !== last) {
      last = now;
      unchangedSince = Date.now();
    } else if (Date.now() - unchangedSince >= STABLE_FOR_MS) {
      return JSON.parse(now) as StorageNames;
    }
  }
  throw new Error("Storage names never settled");
}

// Opens every per-veteran database, and the two shared ones, through the
// module that owns it. Read-only calls, except the bogus PDF: processLargePDF
// opens its database before it looks at the file.
async function touchEveryStorageModule(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const failures: string[] = [];
    const run = async (label: string, fn: () => Promise<unknown>) => {
      try {
        await fn();
      } catch (error) {
        failures.push(`${label}: ${String(error)}`);
      }
    };
    const load = (path: string) => import(/* @vite-ignore */ path);

    await run("autoBackup", async () =>
      (await load("/src/utils/autoBackup.js")).getAllBackups(),
    );
    await run("bugReportStorage", async () =>
      (await load("/src/utils/bugReportStorage.js")).getAllBugReports(),
    );
    await run("featureRequestStorage", async () =>
      (
        await load("/src/utils/featureRequestStorage.js")
      ).getAllFeatureRequests(),
    );
    await run("myPacketManager", async () =>
      (await load("/src/utils/myPacketManager.js")).getPacketIndex(),
    );
    await run("userDocSemanticIndex", async () =>
      (await load("/src/utils/userDocSemanticIndex.js")).createIdbStore(),
    );
    await run("veteranKnowledgeBase", async () =>
      (await load("/src/utils/veteranKnowledgeBase.js")).loadVKB(),
    );
    await run("storage", async () =>
      (await load("/src/utils/storage.js")).storage.getAllKeys(),
    );
    await run("aiAuditLog", async () =>
      (await load("/src/utils/aiAuditLog.js")).getLogCount(),
    );
    await run("logger", async () =>
      (await load("/src/utils/logger.js")).getPersistedLogs(),
    );
    await run("dbqOfflineStorage", async () =>
      (await load("/src/utils/dbqOfflineStorage.js")).getCacheStats(),
    );

    // Expected to reject (not a PDF); the database is opened first.
    const pdfExtractor = await load("/src/utils/pdfExtractor.js");
    await pdfExtractor
      .processLargePDF(
        new File(["not a pdf"], "baseline.pdf", { type: "application/pdf" }),
      )
      .catch(() => undefined);

    return failures;
  });
}

test.describe("VSO mode off: storage names match the pre-silo baseline (AC1)", () => {
  test("localStorage keys and IndexedDB database names are unchanged", async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "chromium",
      "The baseline is recorded for desktop Chromium only",
    );
    test.setTimeout(180_000);

    await seedReturningUser(page);
    await page.goto("/");
    await dismissDisclaimer(page);
    await readSettledStorageNames(page);

    const failures = await touchEveryStorageModule(page);
    expect(failures, "every storage module call succeeds").toEqual([]);

    await page.evaluate(() =>
      window.dispatchEvent(new CustomEvent("openAboutUs")),
    );
    const aboutUs = page.locator(
      '[role="dialog"][aria-labelledby="about-us-title"]',
    );
    await aboutUs.waitFor({ state: "visible", timeout: 15_000 });
    await page.keyboard.press("Escape");
    await aboutUs.waitFor({ state: "hidden", timeout: 15_000 });

    const names = await readSettledStorageNames(page);

    expect(names.localStorage).not.toContain("vetrate_vso_registry");

    if (WRITE_BASELINE) {
      writeFileSync(
        BASELINE_PATH,
        `${JSON.stringify({ chromium: names }, null, 2)}\n`,
      );
      return;
    }

    expect(
      existsSync(BASELINE_PATH),
      `${BASELINE_PATH} is missing; record it with VSO_BASELINE_WRITE=1`,
    ).toBe(true);
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf-8")) as {
      chromium: StorageNames;
    };

    expect(names.indexedDB).toEqual(baseline.chromium.indexedDB);
    expect(names.localStorage).toEqual(baseline.chromium.localStorage);
    expect(names.sessionStorage).toEqual(baseline.chromium.sessionStorage);
  });
});
