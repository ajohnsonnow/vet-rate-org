/**
 * Generate the small logo images the app shows on screen, from the 1644 px
 * source logo (2.3 MB, which stays as the social-card image).
 *
 * The header and the first-run splash show the logo at 96 CSS pixels at most,
 * so the app needs it at 96, 192 and 288 pixels (1x, 2x and 3x screens) as
 * WebP, plus one PNG for a browser that cannot show WebP. src/components/
 * common/LogoImage.jsx and the preload in index.html list these files.
 *
 * As in scripts/generate-favicon.mjs, the resampling and encoding are done by
 * the Chromium that Playwright installs: sharp is replaced in this repository
 * by a package that does nothing (packages/sharp-noop).
 *
 * Run: node scripts/generate-logo-images.mjs
 */
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(root, "public/images/Vet-Rate-org-logo-official.png");
const OUT = join(root, "public/images");
const IMAGES = [
  { size: 96, type: "image/webp", name: "Vet-Rate-org-logo-96.webp" },
  { size: 192, type: "image/webp", name: "Vet-Rate-org-logo-192.webp" },
  { size: 288, type: "image/webp", name: "Vet-Rate-org-logo-288.webp" },
  { size: 192, type: "image/png", name: "Vet-Rate-org-logo-192.png" },
];
const WEBP_QUALITY = 0.85;

// Runs in the page. Resolves one base64 image per entry: the logo fitted
// inside a transparent square and centred (it is one pixel off square).
async function drawImages({ logo, images, quality }) {
  const image = new Image();
  image.src = `data:image/png;base64,${logo}`;
  await image.decode();
  const longest = Math.max(image.naturalWidth, image.naturalHeight);
  const drawn = [];
  for (const { size, type } of images) {
    const width = Math.round((image.naturalWidth * size) / longest);
    const height = Math.round((image.naturalHeight * size) / longest);
    const bitmap = await createImageBitmap(image, {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: "high",
    });
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    canvas
      .getContext("2d")
      .drawImage(
        bitmap,
        Math.round((size - width) / 2),
        Math.round((size - height) / 2),
      );
    const url = canvas.toDataURL(type, quality);
    if (!url.startsWith(`data:${type};`)) {
      throw new Error(`This browser cannot encode ${type}`);
    }
    drawn.push(url.split(",")[1]);
  }
  return drawn;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const drawn = await page.evaluate(drawImages, {
    logo: readFileSync(SOURCE).toString("base64"),
    images: IMAGES.map(({ size, type }) => ({ size, type })),
    quality: WEBP_QUALITY,
  });
  IMAGES.forEach(({ name }, index) => {
    const bytes = Buffer.from(drawn[index], "base64");
    writeFileSync(join(OUT, name), bytes);
    process.stdout.write(
      `Generated public/images/${name}: ${bytes.length} bytes\n`,
    );
  });
} finally {
  await browser.close();
}
