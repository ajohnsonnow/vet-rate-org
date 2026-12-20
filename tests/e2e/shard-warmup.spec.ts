import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";
import { dismissDisclaimer } from "./helpers";

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

const SHARD_FILE = /\/(?:dkb-index|legal-index)\/.+\.(?:jsonl|bin)$/;
const EMBEDDER_HOST = /^https:\/\/(?:[^/]+\.)?(?:huggingface\.co|hf\.co)\//;
// Any stored key that is not a placeholder makes the cloud backend count as
// ready (isCloudAIAvailable); nothing contacts Google until a question is sent.
const CLOUD_KEY = "AIzaSyE2EFAKEKEY00000000000000000000";

interface Recorder {
  shardRequests: string[];
  embedderRequests: string[];
}

// Nothing is routed. A page.route handler switches off the browser's HTTP
// cache for the whole page, and the warm-up's check that the cache kept a file
// would then always fail. The embedder's host is refused by the browser's
// resolver instead, so the spec starts the embedder without downloading a
// model. Only shard requests that finish are counted: the warm-up's cache
// check is a request the page cancels.
test.use({
  launchOptions: {
    args: ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"],
  },
});

function recordWarmup(page: Page): Recorder {
  const recorder: Recorder = { shardRequests: [], embedderRequests: [] };
  page.on("requestfinished", (request) => {
    if (SHARD_FILE.test(request.url())) {
      recorder.shardRequests.push(new URL(request.url()).pathname);
    }
  });
  page.on("request", (request) => {
    if (EMBEDDER_HOST.test(request.url())) {
      recorder.embedderRequests.push(request.url());
    }
  });
  return recorder;
}

async function bootApp(
  page: Page,
  { flag, cloudKey = false }: { flag: boolean; cloudKey?: boolean },
) {
  await page.addInitScript(
    ({ version, flagOn, key }) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", version);
      localStorage.setItem("vetrate-tour-completed", "true");
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
      if (flagOn)
        localStorage.setItem("vet_rate_experimental_full_dkb", "true");
      if (key) localStorage.setItem("vetrate_gemini_key", key);
    },
    { version: APP_VERSION, flagOn: flag, key: cloudKey ? CLOUD_KEY : "" },
  );
  await page.goto("/");
  await dismissDisclaimer(page);
}

async function openAssistant(page: Page) {
  await page.getByRole("button", { name: /Open AI Navigator/i }).click();
  await page.locator("textarea").last().waitFor({ state: "visible" });
}

test.describe("Shard warm-up on opening the assistant", () => {
  test("flag on: opening the assistant requests the smallest shard parts first, before any question is asked", async ({
    page,
  }) => {
    const recorder = recordWarmup(page);
    await bootApp(page, { flag: true });
    expect(recorder.shardRequests).toEqual([]);

    await openAssistant(page);

    await expect
      .poll(() => recorder.shardRequests.length, { timeout: 30_000 })
      .toBeGreaterThanOrEqual(2);
    expect(recorder.shardRequests.slice(0, 2).sort()).toEqual([
      "/dkb-index/m21_5/chunks.part0.jsonl",
      "/dkb-index/m21_5/vectors.part0.bin",
    ]);
    await expect
      .poll(() => recorder.embedderRequests.length, { timeout: 30_000 })
      .toBeGreaterThan(0);
  });

  test("flag on with a cloud backend ready, a browser that does not keep the large files: the warm-up stops before the court shards and asks for no file twice", async ({
    page,
  }) => {
    const recorder = recordWarmup(page);
    await bootApp(page, { flag: true, cloudKey: true });

    await openAssistant(page);
    await expect
      .poll(() => recorder.shardRequests.length, { timeout: 30_000 })
      .toBeGreaterThanOrEqual(2);
    await page.waitForTimeout(8000);

    const asked = recorder.shardRequests;
    expect(new Set(asked).size).toBe(asked.length);
    expect(asked).toEqual(
      expect.arrayContaining([
        "/dkb-index/m21_5/chunks.part0.jsonl",
        "/legal-index/v0.1.0/chunks/ecfr.jsonl",
      ]),
    );
    expect(asked.some((path) => /\/(?:cavc|fedcir)\//.test(path))).toBe(false);
  });

  test("flag off: opening the assistant requests no shard part and starts no embedder", async ({
    page,
  }) => {
    const recorder = recordWarmup(page);
    const registryRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/dkb-index/registry.json")) {
        registryRequests.push(request.url());
      }
    });
    await bootApp(page, { flag: false });

    await openAssistant(page);
    await page.waitForTimeout(2000);

    expect(recorder.shardRequests).toEqual([]);
    expect(recorder.embedderRequests).toEqual([]);
    expect(registryRequests).toEqual([]);
  });
});
