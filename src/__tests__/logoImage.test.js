/**
 * The logo on the first screen. It used to be the 1644 px source PNG
 * (2.3 MB): on a slow phone that one file was more than half of a first
 * visit. The app now shows the small images made by
 * scripts/generate-logo-images.mjs, and index.html preloads exactly the file
 * LogoImage.jsx will pick, so it is fetched once.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  LOGO_FALLBACK_SRC,
  LOGO_SIZES,
  LOGO_WEBP_SRCSET,
} from "../components/common/LogoImage";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const read = (file) => fs.readFileSync(path.join(ROOT, file));
const publicFile = (url) => read(path.join("public", url));
const html = read("index.html").toString();
const BIG_LOGO = "Vet-Rate-org-logo-official.png";

const candidates = LOGO_WEBP_SRCSET.split(",").map((entry) => {
  const [url, descriptor] = entry.trim().split(/\s+/);
  return { url, width: Number.parseInt(descriptor, 10) };
});

// A WebP written with a colour profile starts with a VP8X chunk, which holds
// the canvas size as two 24-bit numbers, each one less than the size.
function webpSize(file) {
  expect(file.subarray(0, 4).toString("latin1")).toBe("RIFF");
  expect(file.subarray(8, 16).toString("latin1")).toBe("WEBPVP8X");
  return [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1];
}

const pngSize = (file) => [file.readUInt32BE(16), file.readUInt32BE(20)];

describe("the first-screen logo", () => {
  it("offers 1x, 2x and 3x WebP images for its 96 px box", () => {
    expect(LOGO_SIZES).toBe("96px");
    expect(candidates.map((c) => c.width)).toEqual([96, 192, 288]);
  });

  it("has every listed image, square, at the width its descriptor says, and small", () => {
    for (const { url, width } of candidates) {
      const file = publicFile(url);
      expect(webpSize(file)).toEqual([width, width]);
      expect(file.length).toBeLessThan(32 * 1024);
    }
    const fallback = publicFile(LOGO_FALLBACK_SRC);
    expect(pngSize(fallback)).toEqual([192, 192]);
    expect(fallback.length).toBeLessThan(96 * 1024);
  });

  it("is preloaded by index.html with the same srcset and sizes the image uses", () => {
    const preload = /<link\s+rel="preload"\s+as="image"[^>]*>/s.exec(html)?.[0];
    expect(preload).toBeDefined();
    expect(preload).toContain('type="image/webp"');
    expect(preload).toContain(`imagesrcset="${LOGO_WEBP_SRCSET}"`);
    expect(preload).toContain(`imagesizes="${LOGO_SIZES}"`);
    expect(preload).not.toContain(BIG_LOGO);
  });

  it("is not the 2.3 MB source anywhere the first screen fetches", () => {
    for (const file of [
      "src/components/Header.jsx",
      "src/components/DisclaimerSplash.jsx",
    ]) {
      expect(read(file).toString()).not.toContain(BIG_LOGO);
      expect(read(file).toString()).toContain("<LogoImage");
    }
    // Only the social cards, which other sites fetch, still name it.
    const lines = html.split("\n").filter((line) => line.includes(BIG_LOGO));
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(line).toMatch(/property="og:image"|name="twitter:image"/);
    }
  });
});
