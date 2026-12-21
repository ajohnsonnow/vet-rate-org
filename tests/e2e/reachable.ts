import { Page } from "@playwright/test";

/**
 * Shared check for "can a person reach this control by scrolling?". Not a spec
 * file: Playwright refuses to collect a spec that imports another spec.
 *
 * Playwright's own scrollIntoViewIfNeeded also scrolls boxes a person cannot
 * scroll (overflow:hidden), so a trial click alone passes on a control that is
 * cut off. This scrolls only what a finger or wheel can scroll (the page and
 * boxes with overflow auto or scroll), centres the control in each, and then
 * asks the browser what is drawn at the control's centre. A control passes
 * when it, something inside it, or the label it sits in is what is there: a
 * box that clips it, a fixed bar over it, a box around it that is drawn over
 * it (an ancestor is not the control), or a spot off the screen all fail.
 *
 * A control counts as visible the way Playwright counts it: it has a box and
 * is not visibility:hidden. A button hidden with .sr-only still has a box, so
 * it must be the thing under its own centre like any other; it is the cue that
 * a visible stand-in for it does nothing when clicked.
 */

export const CONTROLS =
  'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="tab"], [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], [role="option"]';

export type Probe = {
  /** Index into the tagged controls, used for the trial click. */
  index: number;
  name: string;
  problem: string | null;
  disabled: boolean;
};

/**
 * Tags every visible control inside `root` with data-reach-probe=<index>,
 * scrolls each into view the way a person would, and says what stands in the
 * way where something does. `root` is a CSS selector for the last visible
 * match.
 */
export async function probeControls(
  page: Page,
  root: string,
  controls: string = CONTROLS,
): Promise<Probe[]> {
  return page.evaluate(
    ({ root, controls }) => {
      const scopes = [...document.querySelectorAll(root)].filter(
        (el) =>
          el.getClientRects().length > 0 &&
          getComputedStyle(el).visibility !== "hidden",
      );
      const scope = scopes.at(-1);
      if (!scope) return [];

      const label = (el: Element) =>
        (
          el.getAttribute("aria-label") ||
          el.getAttribute("title") ||
          el.textContent ||
          el.getAttribute("placeholder") ||
          el.getAttribute("name") ||
          el.getAttribute("id") ||
          ""
        )
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 40);
      const describe = (el: Element) =>
        `${el.tagName.toLowerCase()}${label(el) ? ` "${label(el)}"` : ""}`;

      const userScrolls = (value: string) =>
        value === "auto" || value === "scroll" || value === "overlay";
      // What the page itself does is set by html, or by body when html leaves
      // it alone; hidden there (a modal's scroll lock) means no scrolling.
      const pageOverflow = (axis: "x" | "y") => {
        const pick = (el: Element) => {
          const cs = getComputedStyle(el);
          return axis === "y" ? cs.overflowY : cs.overflowX;
        };
        const html = pick(document.documentElement);
        return html !== "visible" ? html : pick(document.body);
      };

      const centre = (el: Element) => {
        const chain: Element[] = [];
        for (let p = el.parentElement; p; p = p.parentElement) {
          chain.push(p);
          if (getComputedStyle(p).position === "fixed") break;
        }
        for (const box of chain) {
          if (box === document.body) continue;
          const isPage = box === document.documentElement;
          const target = isPage ? document.scrollingElement : box;
          if (!target) continue;
          const canY =
            target.scrollHeight > target.clientHeight &&
            (isPage
              ? pageOverflow("y") !== "hidden" && pageOverflow("y") !== "clip"
              : userScrolls(getComputedStyle(box).overflowY));
          const canX =
            target.scrollWidth > target.clientWidth &&
            (isPage
              ? pageOverflow("x") !== "hidden" && pageOverflow("x") !== "clip"
              : userScrolls(getComputedStyle(box).overflowX));
          if (!canY && !canX) continue;
          const view = isPage
            ? {
                top: 0,
                left: 0,
                height: window.innerHeight,
                width: window.innerWidth,
              }
            : (() => {
                const r = box.getBoundingClientRect();
                return {
                  top: r.top + box.clientTop,
                  left: r.left + box.clientLeft,
                  height: box.clientHeight,
                  width: box.clientWidth,
                };
              })();
          const r = el.getBoundingClientRect();
          target.scrollBy({
            top: canY ? r.top + r.height / 2 - (view.top + view.height / 2) : 0,
            left: canX
              ? r.left + r.width / 2 - (view.left + view.width / 2)
              : 0,
            behavior: "instant",
          });
        }
      };

      const found = [...scope.querySelectorAll(controls)].filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width > 2 &&
          r.height > 2 &&
          (el as HTMLElement).checkVisibility({
            checkVisibilityCSS: true,
            checkOpacity: false,
          })
        );
      });

      const probes: Probe[] = [];
      found.forEach((el, index) => {
        el.setAttribute("data-reach-probe", String(index));
        centre(el);
        const r = el.getBoundingClientRect();
        // A link that wraps onto two lines is drawn in two boxes; the middle
        // of the one box around both can fall on something else.
        const boxes = [...el.getClientRects()].filter(
          (b) => b.width > 2 && b.height > 2,
        );
        const landed = (b: DOMRect) => {
          const hit = document.elementFromPoint(
            b.left + b.width / 2,
            b.top + b.height / 2,
          );
          const owner = el.closest("label");
          const forId = (el as HTMLInputElement).id;
          const fine =
            !!hit &&
            (el.contains(hit) ||
              (owner && owner.contains(hit)) ||
              (forId && !!hit.closest(`label[for="${CSS.escape(forId)}"]`)));
          return { hit, fine: !!fine, b };
        };
        const tries = boxes.map(landed);
        const first = tries[0] ?? landed(r);
        const ok = tries.some((t) => t.fine);
        const x = first.b.left + first.b.width / 2;
        const y = first.b.top + first.b.height / 2;
        const hit = first.hit;
        // What part of the control is drawn: the screen, cut by every box
        // above it that hides what overflows.
        let clip = {
          left: 0,
          top: 0,
          right: window.innerWidth,
          bottom: window.innerHeight,
        };
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (p === document.body || p === document.documentElement) break;
          const cs = getComputedStyle(p);
          const fixed = cs.position === "fixed";
          if (cs.overflowX === "visible" && cs.overflowY === "visible") {
            if (fixed) break;
            continue;
          }
          const b = p.getBoundingClientRect();
          clip = {
            left: Math.max(clip.left, b.left + p.clientLeft),
            top: Math.max(clip.top, b.top + p.clientTop),
            right: Math.min(clip.right, b.left + p.clientLeft + p.clientWidth),
            bottom: Math.min(clip.bottom, b.top + p.clientTop + p.clientHeight),
          };
          if (fixed) break;
        }
        const shownW =
          Math.min(r.right, clip.right) - Math.max(r.left, clip.left);
        const shownH =
          Math.min(r.bottom, clip.bottom) - Math.max(r.top, clip.top);
        const needW = 0.85 * Math.min(r.width, clip.right - clip.left);
        const needH = 0.85 * Math.min(r.height, clip.bottom - clip.top);
        let problem: string | null = null;
        if (ok && (shownW < needW || shownH < needH)) {
          problem = `is cut off: ${Math.round(Math.max(shownW, 0))}x${Math.round(Math.max(shownH, 0))} of ${Math.round(r.width)}x${Math.round(r.height)} px shows`;
        }
        if (!ok) {
          const where = `at ${Math.round(x)},${Math.round(y)} of ${window.innerWidth}x${window.innerHeight}`;
          problem = hit
            ? `${where} is under ${describe(hit)} ${(hit.getAttribute("class") ?? "").slice(0, 60)}`
            : `${where} is off the screen`;
        }
        probes.push({
          index,
          name: describe(el),
          problem,
          disabled: (el as HTMLButtonElement).disabled === true,
        });
      });
      return probes;
    },
    { root, controls },
  );
}

/** Removes the tags probeControls added. */
export async function clearProbes(page: Page): Promise<void> {
  await page.evaluate(() =>
    document
      .querySelectorAll("[data-reach-probe]")
      .forEach((el) => el.removeAttribute("data-reach-probe")),
  );
}
