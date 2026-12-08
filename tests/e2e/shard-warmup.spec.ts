import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";
import { dismissDisclaimer } from "./helpers";

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

const SHARD_FILE = /\/(?:dkb-index|legal-index)\/.+\.(?:jsonl|bin)$/;
const EMBEDDER_HOST = /^https:\/\/(?:[^/]+\.)?(?:huggingface\.co|hf\.co)\//;

interface Recorder {
  shardRequests: string[];
  embedderRequests: string[];
}

// Shard files are answered with a few bytes and the embedder's host is
// refused, so the spec exercises the requests without downloading anything.
async function recordWarmup(page: Page): Promise<Recorder> {
  const recorder: Recorder = { shardRequests: [], embedderRequests: [] };
  await page.route(SHARD_FILE, async (route) => {
    recorder.shardRequests.push(new URL(route.request().url()).pathname);
    await route.fulfill({
      status: 200,
      contentType: "binary/octet-stream",
      body: Buffer.alloc(1024),
    });
  });
  await page.route(EMBEDDER_HOST, async (route) => {
    recorder.embedderRequests.push(route.request().url());
    await route.abort();
  });
  return recorder;
}

async function bootApp(page: Page, { flag }: { flag: boolean }) {
  await page.addInitScript(
    ({ version, flagOn }) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", version);
      localStorage.setItem("vetrate-tour-completed", "true");
      localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
      if (flagOn)
        localStorage.setItem("vet_rate_experimental_full_dkb", "true");
    },
    { version: APP_VERSION, flagOn: flag },
  );
  await page.goto("/");
  await dismissDisclaimer(page);
}

async function openAssistant(page: Page) {
  await page.getByRole("button", { name: /Open AI Navigator/i }).click();
  await page.locator("textarea").last().waitFor({ state: "visible" });
}

test.describe("Shard warm-up on opening the assistant", () => {
  test("flag on: opening the assistant requests the shard parts before any question is asked", async ({
    page,
  }) => {
    const recorder = await recordWarmup(page);
    await bootApp(page, { flag: true });
    expect(recorder.shardRequests).toEqual([]);

    await openAssistant(page);

    await expect
      .poll(() => recorder.shardRequests.length, { timeout: 30_000 })
      .toBe(8);
    expect([...recorder.shardRequests].sort()).toEqual(
      [
        "/dkb-index/m21_1/chunks.part0.jsonl",
        "/dkb-index/m21_1/vectors.part0.bin",
        "/dkb-index/m21_5/chunks.part0.jsonl",
        "/dkb-index/m21_5/vectors.part0.bin",
        "/dkb-index/ogc/chunks.part0.jsonl",
        "/dkb-index/ogc/vectors.part0.bin",
        "/legal-index/v0.1.0/chunks/ecfr.jsonl",
        "/legal-index/v0.1.0/vectors/ecfr.bin",
      ].sort(),
    );
    await expect
      .poll(() => recorder.embedderRequests.length, { timeout: 30_000 })
      .toBeGreaterThan(0);
  });

  test("flag off: opening the assistant requests no shard part and starts no embedder", async ({
    page,
  }) => {
    const recorder = await recordWarmup(page);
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
