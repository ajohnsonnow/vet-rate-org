/**
 * Generate public/favicon.ico from the logo: one .ico file holding the logo
 * at 16, 32 and 48 pixels, each as a PNG image.
 *
 * The file is asked for by every page and fetched afresh by the service
 * worker every time it installs, so it has to be small. It is a committed
 * binary asset; this script exists so it can be regenerated.
 *
 * scripts/generate-pwa-icons.mjs draws the larger PNG icons with sharp. sharp
 * is replaced in this repository by a package that does nothing
 * (packages/sharp-noop), so here the resampling is done by the Chromium that
 * Playwright installs, which the test suite needs anyway.
 *
 * Run: node scripts/generate-favicon.mjs
 */
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(root, "public/images/Vet-Rate-org-logo-official.png");
const OUT = join(root, "public/favicon.ico");
const SIZES = [16, 32, 48];

// Runs in the page. Resolves one base64 PNG per size: the logo fitted inside
// a transparent square and centred (it is one pixel off square).
async function drawSizes({ logo, sizes }) {
  const image = new Image();
  image.src = `data:image/png;base64,${logo}`;
  await image.decode();
  const longest = Math.max(image.naturalWidth, image.naturalHeight);
  const drawn = [];
  for (const size of sizes) {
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
    drawn.push(canvas.toDataURL("image/png").split(",")[1]);
  }
  return drawn;
}

// An .ico file is a 6-byte header, a 16-byte directory entry per image, then
// the images. Each image here is a whole PNG file, which every current
// browser and Windows since Vista reads.
function iconFile(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length + 16 * pngs.length;
  const directory = pngs.map((png, index) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(SIZES[index], 0);
    entry.writeUInt8(SIZES[index], 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...directory, ...pngs]);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const drawn = await page.evaluate(drawSizes, {
    logo: readFileSync(SOURCE).toString("base64"),
    sizes: SIZES,
  });
  const icon = iconFile(drawn.map((png) => Buffer.from(png, "base64")));
  writeFileSync(OUT, icon);
  process.stdout.write(
    `Generated public/favicon.ico: ${SIZES.join(", ")} px, ${icon.length} bytes\n`,
  );
} finally {
  await browser.close();
}
