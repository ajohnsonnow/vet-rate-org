import { Page } from "@playwright/test";

/**
 * Text on a colour gradient that is too pale to read (WCAG 1.4.3). axe
 * reports such text as "incomplete" instead of failing it, so the colour
 * behind each end and the middle of the text is worked out here.
 *
 * Honest limit: only linear gradients are read, and text over an image or a
 * radial gradient is skipped.
 */
export const gradientProblems = (
  page: Page,
  wholePage = false,
): Promise<string[]> =>
  page.evaluate((whole) => {
    type Color = [number, number, number, number];
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("no 2d canvas");

    const parse = (css: string): Color => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (top: Color, below: Color): Color => {
      const mix = (i: 0 | 1 | 2) => top[i] * top[3] + below[i] * (1 - top[3]);
      return [mix(0), mix(1), mix(2), 1];
    };
    const luminance = (color: Color) => {
      const [r, g, b] = color.slice(0, 3).map((value) => {
        const c = value / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (one: Color, two: Color) => {
      const [low, high] = [luminance(one), luminance(two)].sort(
        (a, b) => a - b,
      );
      return (high + 0.05) / (low + 0.05);
    };

    const angleOf = (direction: string, box: DOMRect): number => {
      if (direction.endsWith("deg")) return Number.parseFloat(direction);
      const corner = (Math.atan2(box.height, box.width) * 180) / Math.PI;
      const angles: Record<string, number> = {
        "to top": 0,
        "to right": 90,
        "to bottom": 180,
        "to left": 270,
        "to right top": corner,
        "to right bottom": 180 - corner,
        "to left bottom": 180 + corner,
        "to left top": 360 - corner,
      };
      const sorted = direction.replace(
        /to (top|bottom) (left|right)/,
        "to $2 $1",
      );
      return angles[sorted] ?? 180;
    };

    // The gradient's colour at a point, or null if this cannot read it.
    const colorAt = (image: string, box: DOMRect, x: number, y: number) => {
      const body = /^linear-gradient\((.*)\)$/.exec(image)?.[1];
      if (!body) return null;
      const parts = body.split(/,(?![^(]*\))/).map((part) => part.trim());
      const directed = /^to |deg$/.test(parts[0]);
      const angle = directed ? angleOf(parts[0], box) : 180;
      const stops = parts.slice(directed ? 1 : 0).map((part, i, all) => {
        const place = / ([\d.]+)%$/.exec(part);
        return {
          color: parse(place ? part.slice(0, place.index) : part),
          at: place ? Number(place[1]) / 100 : i / (all.length - 1),
        };
      });
      const [sin, cos] = [Math.sin, Math.cos].map((f) =>
        f((angle * Math.PI) / 180),
      );
      const length = Math.abs(box.width * sin) + Math.abs(box.height * cos);
      const dx = x - box.left - box.width / 2;
      const dy = y - box.top - box.height / 2;
      const spot = Math.min(
        1,
        Math.max(0, (dx * sin - dy * cos) / length + 0.5),
      );
      let next = stops.findIndex((stop) => stop.at >= spot);
      if (next < 0) next = stops.length - 1;
      const to = stops[next];
      const from = stops[Math.max(0, next - 1)];
      const share =
        to.at === from.at ? 1 : (spot - from.at) / (to.at - from.at);
      return to.color.map(
        (value, i) => from.color[i] + (value - from.color[i]) * share,
      ) as Color;
    };

    // Everything painted behind a point, or null when no gradient is there.
    const backgroundAt = (start: Element, x: number, y: number) => {
      const layers: Color[] = [];
      let onGradient = false;
      for (let el: Element | null = start; el; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (style.backgroundImage !== "none") {
          if (style.backgroundClip === "text") return null;
          const color = colorAt(
            style.backgroundImage,
            el.getBoundingClientRect(),
            x,
            y,
          );
          if (!color) return null;
          onGradient = true;
          layers.push(color);
        }
        layers.push(parse(style.backgroundColor));
        if (layers.some((layer) => layer[3] > 0.99)) break;
      }
      if (!onGradient) return null;
      return layers.reduceRight<Color>(
        (below, layer) => over(layer, below),
        [255, 255, 255, 1],
      );
    };

    const dialogs = [
      ...document.querySelectorAll('[role="dialog"], [aria-modal="true"]'),
    ].filter((el) => el.getBoundingClientRect().width > 0);
    const root = (whole ? undefined : dialogs.at(-1)) ?? document.body;
    const problems = new Set<string>();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = (node.textContent ?? "").trim();
      const el = node.parentElement;
      if (!el || !/[\p{L}\p{N}]/u.test(text)) continue;
      if (el.closest(".sr-only, :disabled, [aria-disabled=true]")) continue;
      const style = getComputedStyle(el);
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (style.visibility === "hidden" || box.width < 2 || box.height < 2)
        continue;
      const y = box.top + box.height / 2;
      const backgrounds = [
        box.left + 1,
        box.left + box.width / 2,
        box.right - 1,
      ].map((x) => backgroundAt(el, x, y));
      const color = parse(style.color);
      const size = Number.parseFloat(style.fontSize);
      const large =
        size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      const needed = large ? 3 : 4.5;
      const ratios = backgrounds.map((background) =>
        background ? contrast(over(color, background), background) : 21,
      );
      const worst = Math.min(...ratios);
      if (worst < needed) {
        problems.add(
          `${worst.toFixed(2)}:1 on a gradient (needs ${needed}:1) | ${el.className} | ${text.slice(0, 60)}`,
        );
      }
    }
    return [...problems];
  }, wholePage);
