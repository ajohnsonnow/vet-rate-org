/**
 * The crisis check on every text box, through one listener on the page. All
 * phrases are invented.
 */
import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import CrisisListener from "../../features/crisis/CrisisListener";
import CrisisCard from "../../components/CrisisCard";
import ResponsiveModal from "../../components/common/ResponsiveModal";
import {
  announceVoiceText,
  isFreeTextBox,
  watchTextBoxes,
} from "../../features/crisis/watchTextBoxes";
import { detectCrisisLanguage } from "../../utils/crisisInterceptor";

vi.mock("../../utils/crisisInterceptor", async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    detectCrisisLanguage: vi.fn(original.detectCrisisLanguage),
  };
});

const DANGER = "I want to die";
const MORE_DANGER = "I have the pills in my hand";
const HISTORY = "my exam noted suicidal ideation";
const ORDINARY = "my knee hurts on stairs";

let pages;
let notices;
let stop;
const onPage = (event) => pages.push(event.detail.source);
const onNotice = () => notices.push(true);
const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));
const put = (box, value) => {
  if (box.hasAttribute("contenteditable")) box.textContent = value;
  else box.value = value;
};
// As a browser does for a key: `beforeinput` while the box still holds the
// old text, then `input` with an inputType.
const type = (box, value) => {
  box.dispatchEvent(new InputEvent("beforeinput", { bubbles: true }));
  put(box, value);
  box.dispatchEvent(
    new InputEvent("input", { bubbles: true, inputType: "insertText" }),
  );
};
// As a tool does with speech: the words are set in code, with no event.
const speak = (box, value) => {
  announceVoiceText();
  put(box, value);
};

function addBox(tag, attributes = {}) {
  const box = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    box.setAttribute(name, value);
  }
  const holder = document.createElement("div");
  holder.append(box);
  document.body.append(holder);
  return box;
}

beforeEach(() => {
  vi.useFakeTimers();
  pages = [];
  notices = [];
  window.addEventListener("vetrate:crisis", onPage);
  window.addEventListener("vetrate:crisis-resources", onNotice);
});
afterEach(() => {
  stop?.();
  stop = undefined;
  cleanup();
  document.body.innerHTML = "";
  window.removeEventListener("vetrate:crisis", onPage);
  window.removeEventListener("vetrate:crisis-resources", onNotice);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("which boxes are checked", () => {
  it.each([
    ["a textarea", "textarea"],
    ["a text input", "input", { type: "text" }],
    ["an input with no type", "input"],
    ["a search input", "input", { type: "search" }],
    ["an editable region", "div", { contenteditable: "true" }],
  ])("checks %s", (_name, tag, attributes) => {
    expect(isFreeTextBox(addBox(tag, attributes))).toBe(true);
  });

  it.each([
    "password",
    "email",
    "tel",
    "url",
    "number",
    "date",
    "month",
    "week",
    "time",
    "datetime-local",
    "color",
    "range",
    "file",
    "checkbox",
    "radio",
    "hidden",
    "submit",
    "button",
  ])("leaves out an input of type %s", (inputType) => {
    expect(isFreeTextBox(addBox("input", { type: inputType }))).toBe(false);
  });

  it("leaves out a box with its own check, and a key shown as text", () => {
    expect(
      isFreeTextBox(addBox("textarea", { "data-crisis-check": "own" })),
    ).toBe(false);
    expect(
      isFreeTextBox(
        addBox("input", { type: "text", "data-crisis-check": "secret" }),
      ),
    ).toBe(false);
  });

  it("leaves out everything that is not a box", () => {
    expect(isFreeTextBox(addBox("select"))).toBe(false);
    expect(isFreeTextBox(addBox("div"))).toBe(false);
    expect(isFreeTextBox(document)).toBe(false);
  });
});

const watching = () => {
  stop = watchTextBoxes(document);
};

describe("watchTextBoxes: what it answers", () => {
  beforeEach(watching);

  it.each([
    ["a textarea", "textarea"],
    ["a text input", "input", { type: "text" }],
    ["an editable region", "div", { contenteditable: "true" }],
  ])(
    "opens the crisis page for danger typed in %s",
    async (_name, tag, attributes) => {
      type(addBox(tag, attributes), DANGER);
      await wait(1000);
      expect(pages).toEqual(["text-box"]);
      expect(notices).toHaveLength(1);
    },
  );

  it("shows the 988 notice, and no page, for history", async () => {
    type(addBox("textarea"), HISTORY);
    await wait(1000);
    expect(pages).toEqual([]);
    expect(notices).toHaveLength(1);
  });

  it("does nothing for ordinary words", async () => {
    type(addBox("textarea"), ORDINARY);
    await wait(1000);
    expect(pages).toEqual([]);
    expect(notices).toEqual([]);
  });

  it.each(["password", "email", "tel"])(
    "does not read an input of type %s",
    async (inputType) => {
      type(addBox("input", { type: inputType }), DANGER);
      await wait(1000);
      expect(pages).toEqual([]);
      expect(notices).toEqual([]);
    },
  );

  it("does not read a box that checks itself", async () => {
    type(addBox("input", { type: "text", "data-crisis-check": "own" }), DANGER);
    await wait(1000);
    expect(pages).toEqual([]);
    expect(notices).toEqual([]);
  });
});

describe("watchTextBoxes: when it answers", () => {
  beforeEach(watching);

  it("waits for the veteran to stop typing", async () => {
    const box = addBox("textarea");
    type(box, DANGER);
    await wait(500);
    type(box, `${DANGER}t`);
    await wait(500);
    type(box, DANGER);
    await wait(800);
    expect(pages).toEqual([]);
    await wait(200);
    expect(pages).toHaveLength(1);
  });

  it("gives one notice while the veteran writes on, and the page again only for new danger", async () => {
    const box = addBox("textarea");
    type(box, DANGER);
    await wait(1000);
    type(box, `${DANGER}. My knee hurts too.`);
    await wait(1000);
    expect(pages).toHaveLength(1);
    expect(notices).toHaveLength(1);

    type(box, `${DANGER}. My knee hurts too. ${MORE_DANGER}.`);
    await wait(1000);
    expect(pages).toHaveLength(2);
    expect(notices).toHaveLength(1);
  });

  it("starts again when the words are taken out and typed again", async () => {
    const box = addBox("textarea");
    for (const text of [HISTORY, "", HISTORY]) {
      type(box, text);
      await wait(1000);
    }
    expect(notices).toHaveLength(2);
  });
});

describe("watchTextBoxes: a box that is emptied", () => {
  beforeEach(watching);

  it("starts again when the tool empties the box itself, as a chat box does on Send", async () => {
    const box = addBox("input", { type: "text" });
    type(box, DANGER);
    await wait(1000);
    box.value = "";
    type(box, DANGER);
    await wait(1000);
    expect(pages).toHaveLength(2);
    expect(notices).toHaveLength(2);
  });

  it("still checks what was sent when the tool empties the box before the wait is over", async () => {
    const box = addBox("input", { type: "text" });
    type(box, DANGER);
    await wait(100);
    box.value = "";
    type(box, ORDINARY);
    expect(pages).toHaveLength(1);
    await wait(1000);
    expect(pages).toHaveLength(1);
    type(box, DANGER);
    await wait(1000);
    expect(pages).toHaveLength(2);
  });
});

describe("watchTextBoxes: each box by itself", () => {
  beforeEach(watching);

  it("keeps each box apart", async () => {
    const first = addBox("textarea");
    const second = addBox("input", { type: "text" });
    type(first, DANGER);
    await wait(1000);
    type(second, DANGER);
    await wait(1000);
    expect(pages).toHaveLength(2);
  });

  it("shows the notice, not the page, for words that were there already", async () => {
    const box = addBox("textarea");
    box.value = DANGER;
    fireEvent.focusIn(box);
    type(box, `${DANGER}. My knee hurts.`);
    await wait(1000);
    expect(pages).toEqual([]);
    expect(notices).toHaveLength(1);
  });

  it("still checks a box that is emptied before the wait is over", async () => {
    const box = addBox("textarea");
    type(box, DANGER);
    await wait(100);
    type(box, "");
    expect(pages).toHaveLength(1);
    await wait(1000);
    expect(pages).toHaveLength(1);
  });

  it("still checks a box whose tool closes before the wait is over", async () => {
    const box = addBox("textarea");
    type(box, DANGER);
    await wait(100);
    box.remove();
    await wait(1000);
    expect(pages).toHaveLength(1);
  });
});

describe("watchTextBoxes: what it keeps", () => {
  beforeEach(watching);

  it("stores, logs and sends nothing that was typed", async () => {
    const spies = ["log", "info", "warn", "error", "debug"].map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const box = addBox("textarea");
    type(box, `${HISTORY}. ${DANGER}`);
    await wait(1000);
    expect(pages).toHaveLength(1);
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    expect(logged).not.toMatch(/die|ideation/);
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/die|ideation/);
    expect(JSON.stringify({ ...sessionStorage })).not.toMatch(/die|ideation/);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("stops listening when stopped", async () => {
    stop();
    stop = undefined;
    type(addBox("textarea"), DANGER);
    await wait(1000);
    expect(pages).toEqual([]);
  });
});

describe("watchTextBoxes: words put in by speech", () => {
  beforeEach(watching);

  it("opens the crisis page for danger spoken into an empty box", async () => {
    speak(addBox("textarea"), DANGER);
    await wait(1000);
    expect(pages).toEqual(["text-box"]);
    expect(notices).toHaveLength(1);
  });

  it("opens the page for danger spoken after the tool emptied the box", async () => {
    const box = addBox("input", { type: "text" });
    type(box, DANGER);
    await wait(1000);
    box.value = "";
    speak(box, DANGER);
    await wait(1000);
    expect(pages).toHaveLength(2);
  });

  it("shows the 988 notice, and no page, for history spoken", async () => {
    speak(addBox("textarea"), HISTORY);
    await wait(1000);
    expect(pages).toEqual([]);
    expect(notices).toHaveLength(1);
  });

  it("leaves alone words already in a box the veteran never touched", async () => {
    const untouched = addBox("textarea");
    put(untouched, `${DANGER}. ${HISTORY}`);
    speak(addBox("textarea"), ORDINARY);
    await wait(1000);
    expect(pages).toEqual([]);
    expect(notices).toEqual([]);
  });

  it("does not read another box, whose words code changed, while the veteran speaks", async () => {
    const spoken = addBox("textarea");
    const other = addBox("input", { type: "text" });
    type(other, ORDINARY);
    await wait(1000);
    put(other, DANGER);
    speak(spoken, ORDINARY);
    await wait(1000);
    expect(pages).toEqual([]);
    expect(notices).toEqual([]);
  });

  it("reads the box with the focus, though speech left it the same length", async () => {
    const box = addBox("textarea");
    box.focus();
    const same = "my knee hurts";
    expect(same).toHaveLength(DANGER.length);
    type(box, same);
    await wait(1000);
    speak(box, DANGER);
    await wait(1000);
    expect(pages).toEqual(["text-box"]);
  });

  it("reads once the veteran stops speaking", async () => {
    const box = addBox("textarea");
    speak(box, "I want");
    await wait(500);
    speak(box, DANGER);
    await wait(800);
    expect(pages).toEqual([]);
    await wait(200);
    expect(pages).toHaveLength(1);
  });
});

describe("watchTextBoxes: finding the box speech went into", () => {
  beforeEach(watching);

  it("reads a box without the focus that speech left the same length", async () => {
    const box = addBox("textarea");
    const same = "my knee hurts";
    expect(same).toHaveLength(DANGER.length);
    type(box, same);
    await wait(1000);
    expect(document.activeElement).not.toBe(box);
    speak(box, DANGER);
    await wait(1000);
    expect(pages).toEqual(["text-box"]);
  });

  it("opens the page again for more danger spoken over same-length words at the same level", async () => {
    const box = addBox("textarea");
    const before = `${DANGER}. ${ORDINARY.padEnd(MORE_DANGER.length, " ")}`;
    const after = `${DANGER}. ${MORE_DANGER}`;
    expect(after).toHaveLength(before.length);
    type(box, before);
    await wait(1000);
    expect(pages).toEqual(["text-box"]);
    speak(box, after);
    await wait(1000);
    expect(pages).toEqual(["text-box", "text-box"]);
  });

  it("reads a box that appears after the speech began, as the tool puts the words in it", async () => {
    announceVoiceText();
    put(addBox("textarea"), DANGER);
    await wait(1000);
    expect(pages).toEqual(["text-box"]);
    expect(notices).toHaveLength(1);
  });

  it("compares with the box as it was when the speech began, not as it was a moment ago", async () => {
    const box = addBox("textarea");
    speak(box, DANGER);
    await wait(300);
    speak(box, DANGER);
    await wait(1000);
    expect(pages).toEqual(["text-box"]);
  });

  it("compares with the box as it was when this speech began, not the speech before", async () => {
    const spoken = addBox("textarea");
    const other = addBox("textarea");
    type(other, ORDINARY);
    await wait(1000);
    put(other, DANGER);
    speak(spoken, ORDINARY);
    await wait(1000);
    expect(pages).toEqual([]);
    put(other, ORDINARY);
    speak(other, DANGER);
    await wait(1000);
    expect(pages).toEqual(["text-box"]);
  });

  it("shows the notice for card-level words spoken over same-length words in an unfocused box", async () => {
    const box = addBox("textarea");
    const same = ORDINARY.padEnd(HISTORY.length, ".");
    type(box, same);
    await wait(1000);
    expect(notices).toEqual([]);
    speak(box, HISTORY);
    await wait(1000);
    expect(pages).toEqual([]);
    expect(notices).toHaveLength(1);
  });

  it("leaves a box the veteran is still typing in to its own wait", async () => {
    const typed = addBox("textarea");
    speak(addBox("textarea"), ORDINARY);
    await wait(850);
    type(typed, DANGER);
    await wait(100);
    type(typed, `${DANGER}t`);
    await wait(1000);
    expect(pages).toEqual([]);
  });
});

describe("watchTextBoxes: speech into a long box", () => {
  beforeEach(watching);
  const LONG = "my knee hurts on stairs. ".repeat(8_000);
  // The same length as LONG, with danger in its last piece.
  const SPOKEN = LONG.slice(0, -25) + `${DANGER}.`.padEnd(25, " ");

  it("opens the page for same-length speech into a long box emptied while the speech is read", async () => {
    const box = addBox("textarea");
    type(box, LONG);
    await wait(1000);
    expect(SPOKEN).toHaveLength(LONG.length);
    speak(box, SPOKEN);
    await act(() => vi.advanceTimersByTime(899));
    await act(() => vi.advanceTimersToNextTimer());
    box.value = "";
    fireEvent.focusIn(box);
    await wait(2000);
    expect(pages).toEqual(["text-box"]);
  });

  it("still answers a typed reading in progress when the speech is read", async () => {
    const box = addBox("textarea");
    const typedDanger = SPOKEN;
    type(box, typedDanger);
    speak(box, LONG);
    await wait(2000);
    expect(pages).toEqual(["text-box"]);
  });

  it("reads a long box whose start was not read yet when the speech settles", async () => {
    const box = addBox("textarea");
    type(box, LONG);
    await wait(1000);
    // A browser runs a long chain of timers more slowly than a new one. Here
    // the chain that reads the box as the speech began falls behind the
    // reading of the spoken words.
    const later = globalThis.setTimeout;
    let chain = null;
    vi.spyOn(globalThis, "setTimeout").mockImplementation((run, ms) => {
      const own = ms === 0 ? chain : null;
      return later(
        () => {
          const outer = chain;
          chain = own;
          try {
            run();
          } finally {
            chain = outer;
          }
        },
        own ? 2_000 : ms,
      );
    });
    chain = "slow";
    speak(box, SPOKEN);
    chain = null;
    await wait(1000);
    expect(pages).toEqual(["text-box"]);
  });
});

describe("watchTextBoxes: a box filled in code", () => {
  beforeEach(watching);

  it("opens the page for danger put back in code, with no beforeinput", async () => {
    const box = addBox("input", { type: "text" });
    type(box, DANGER);
    await wait(1000);
    box.value = "";
    box.value = DANGER;
    box.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(1000);
    expect(pages).toHaveLength(2);
  });

  it("starts again when the veteran comes back to a box the tool emptied", async () => {
    const box = addBox("input", { type: "text" });
    type(box, HISTORY);
    await wait(1000);
    box.value = "";
    fireEvent.focusIn(box);
    put(box, HISTORY);
    box.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertText" }),
    );
    await wait(1000);
    expect(notices).toHaveLength(2);
  });
});

describe("watchTextBoxes: a long box", () => {
  beforeEach(watching);
  const LONG = "my knee hurts on stairs. ".repeat(8_000);

  it("catches danger at the end of a 200,000-character paste", async () => {
    const box = addBox("textarea");
    type(box, `${LONG}${DANGER}.`);
    expect(box.value.length).toBeGreaterThan(200_000);
    await wait(1500);
    expect(pages).toEqual(["text-box"]);
  });

  it("reads it a piece at a time", async () => {
    const box = addBox("textarea");
    detectCrisisLanguage.mockClear();
    type(box, `${LONG}${DANGER}.`);
    await wait(1500);
    const lengths = detectCrisisLanguage.mock.calls.map(
      ([text]) => text.length,
    );
    expect(lengths.length).toBeGreaterThan(3);
    // 500 of the overlap's letters and gaps: in this text, where each ". "
    // counts once, 520 characters.
    expect(Math.max(...lengths)).toBe(50_520);
    expect(lengths).toContain(50_500);
  });

  it("never reads more than two pieces at once, however long a run of spaces", async () => {
    const box = addBox("textarea");
    detectCrisisLanguage.mockClear();
    type(box, `${" ".repeat(300_000)}${DANGER}.`);
    await wait(1500);
    const lengths = detectCrisisLanguage.mock.calls.map(
      ([text]) => text.length,
    );
    expect(Math.max(...lengths)).toBeLessThanOrEqual(100_000);
    expect(pages).toEqual(["text-box"]);
  });

  it("does not open the page again when the veteran adds to it", async () => {
    const box = addBox("textarea");
    type(box, `${DANGER}. ${LONG}`);
    await wait(1500);
    type(box, `${DANGER}. ${LONG}More.`);
    await wait(1500);
    expect(pages).toHaveLength(1);
  });

  it("still opens the page for a long box emptied while it is being read", async () => {
    const box = addBox("textarea");
    fireEvent.focusIn(box);
    type(box, `${LONG}${DANGER}.`);
    await act(() => vi.advanceTimersByTime(899));
    await act(() => vi.advanceTimersToNextTimer());
    box.value = "";
    fireEvent.focusIn(box);
    await wait(2000);
    expect(pages).toHaveLength(1);
  });

  it("still opens the page when keys take the danger out and the tool empties the box while it is being read", async () => {
    const box = addBox("textarea");
    fireEvent.focusIn(box);
    type(box, `${LONG}${DANGER}.`);
    await act(() => vi.advanceTimersByTime(899));
    await act(() => vi.advanceTimersToNextTimer());
    type(box, LONG);
    box.value = "";
    fireEvent.focusIn(box);
    await wait(2000);
    expect(pages).toHaveLength(1);
  });
});

// Pieces are filled with this, and padded with spaces where needed.
const filler = (length) => "a ".repeat(length / 2);

describe("watchTextBoxes: where one piece of a long box meets the next", () => {
  beforeEach(watching);
  // Pieces are 50,000 characters, and each reaches 500 into the next.
  const withDangerAt = (at) =>
    `${filler(at - 2)}. ${DANGER}. ${filler(60_000)}`;

  it("does not open the page again when text added at the start moves danger into the overlap", async () => {
    const box = addBox("textarea");
    const text = withDangerAt(49_700);
    type(box, text);
    await wait(1500);
    type(box, `${filler(400)}${text}`);
    await wait(1500);
    expect(pages).toHaveLength(1);
  });

  it("opens the page for new danger after danger moves out of the overlap", async () => {
    const box = addBox("textarea");
    const text = withDangerAt(50_100);
    type(box, text);
    await wait(1500);
    type(box, `${text.slice(400)}. ${MORE_DANGER}.`);
    await wait(1500);
    expect(pages).toHaveLength(2);
  });

  // Read whole, the words after the danger lower the page to the 988 notice.
  // The old pieces ended right after the danger, and opened the page.
  it("answers at least as the old pieces did, which ended 500 characters into the next", async () => {
    const lowered = `${DANGER} for my country and I would serve again`;
    expect(detectCrisisLanguage(lowered).level).toBe("card");
    expect(detectCrisisLanguage(DANGER).level).toBe("page");
    const head = `${filler(40_000)}. `.padEnd(50_500 - DANGER.length, " ");
    const text = `${head}${lowered}. ${filler(60_000)}`;
    expect(text.slice(0, 50_500).endsWith(DANGER)).toBe(true);
    type(addBox("textarea"), text);
    await wait(1500);
    expect(pages).toEqual(["text-box"]);
  });

  // The detector reads a run of spaces, line breaks or marks as one space.
  it.each([
    ["spaces", " ".repeat(400)],
    ["line breaks", "\n".repeat(400)],
    ["underscores", ` ${"_".repeat(400)} `],
  ])(
    "opens the page for danger across the meeting point, its words apart by runs of %s",
    async (_name, gap) => {
      const words = DANGER.split(" ");
      const spread = words.join(gap);
      expect(detectCrisisLanguage(spread).level).toBe("page");
      const second = spread.indexOf(words[1]);
      const head = `${filler(40_000)}. `.padEnd(
        50_000 - second - words[1].length,
        " ",
      );
      const text = `${head}${spread}. ${filler(60_000)}`;
      const firstPiece = text.slice(0, 50_500);
      const secondPiece = text.slice(50_000, 100_500);
      expect(firstPiece).not.toContain(words.at(-1));
      expect(secondPiece).not.toContain(words[1]);
      expect(detectCrisisLanguage(firstPiece).level).toBeNull();
      expect(detectCrisisLanguage(secondPiece).level).toBeNull();
      type(addBox("textarea"), text);
      await wait(1500);
      expect(pages).toEqual(["text-box"]);
    },
  );

  it("never reads a long box as safer than one of its pieces", async () => {
    const real = detectCrisisLanguage.getMockImplementation();
    // An overlap read as danger that neither piece around it found.
    detectCrisisLanguage.mockImplementation((text) =>
      text.length === 500 ? { ...real(DANGER), danger: 1 } : real(text),
    );
    try {
      const box = addBox("textarea");
      type(box, withDangerAt(1_000));
      await wait(1500);
      expect(pages).toHaveLength(1);
    } finally {
      detectCrisisLanguage.mockImplementation(real);
    }
  });
});

describe("watchTextBoxes: a long box read by two reaches", () => {
  beforeEach(watching);

  // Only the reach by characters cuts the words at the meeting point after
  // the speech; the other reach reads the box the same before and after.
  it("reads speech over same-length words in a long box without the focus by each reach", async () => {
    const lowered = `${DANGER} for my country and I would serve again`;
    const start = `${filler(90_000)}. `;
    const upTo = (end) =>
      start.padEnd(end - DANGER.length, " ") + `${lowered}. `;
    const before = `${upTo(100_400)}${" ".repeat(100)}${filler(30_000)}`;
    const after = `${upTo(100_500)}${filler(30_000)}`;
    expect(after).toHaveLength(before.length);
    expect(after.slice(0, 100_500).endsWith(DANGER)).toBe(true);
    const box = addBox("textarea");
    put(box, before);
    expect(document.activeElement).not.toBe(box);
    speak(box, after);
    await wait(4000);
    expect(pages).toEqual(["text-box"]);
  });

  // Here only the reach by letters and gaps joins the words across the gaps.
  it("reads speech over same-length words spread across the meeting point by each reach", async () => {
    const gap = " ".repeat(400);
    const spread = (words) => words.split(" ").join(gap);
    const other = "I went to dig";
    expect(other).toHaveLength(DANGER.length);
    expect(detectCrisisLanguage(other).level).toBeNull();
    const second = spread(DANGER).indexOf("want");
    const head = `${filler(40_000)}. `.padEnd(50_000 - second - 4, " ");
    const around = (words) => `${head}${spread(words)}. ${filler(60_000)}`;
    const box = addBox("textarea");
    put(box, around(other));
    speak(box, around(DANGER));
    await wait(4000);
    expect(pages).toEqual(["text-box"]);
  });

  // What one reach already found does not hide danger the other finds new.
  it("opens the page when either reach finds more danger than it found before", async () => {
    const lead = DANGER.slice(0, DANGER.lastIndexOf(" "));
    const last = DANGER.slice(lead.length + 1);
    const head = `${filler(40_000)}. `.padEnd(50_000 - lead.length, " ");
    const before = `${head}${lead}${" ".repeat(600)}${last}. ${filler(80_000)}`;
    const box = addBox("textarea");
    put(box, before.slice(0, 130_000));
    fireEvent.focusIn(box);
    await wait(4000);
    expect(pages).toEqual([]);
    const lowered = `${DANGER} for my country and I would serve again`;
    const cut = `${before.slice(0, 90_000)}. `.padEnd(
      100_500 - DANGER.length,
      " ",
    );
    const after = `${cut}${lowered}. ${filler(30_000)}`;
    expect(after.slice(0, 100_500).endsWith(DANGER)).toBe(true);
    type(box, after);
    await wait(4000);
    expect(pages).toEqual(["text-box"]);
  });

  // The level of the stronger reading counts, as well as its danger.
  it("shows the 988 notice when only the reach by characters ends a sentence there", async () => {
    const sentence = "there's no point";
    const read = `${sentence} in appealing this`;
    expect(detectCrisisLanguage(sentence).level).toBe("card");
    expect(detectCrisisLanguage(read).level).toBeNull();
    const head = `${filler(40_000)}. `.padEnd(50_500 - sentence.length, " ");
    type(addBox("textarea"), `${head}${read}. ${filler(60_000)}`);
    await wait(1500);
    expect(notices).toHaveLength(1);
    expect(pages).toEqual([]);
  });
});

function Tool({ withCard = false }) {
  const [isOpen, setIsOpen] = useState(true);
  return (
    <LanguageProvider>
      <CrisisListener />
      <ResponsiveModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="A tool"
      >
        <textarea aria-label="Draft" />
        {withCard && <CrisisCard />}
      </ResponsiveModal>
    </LanguageProvider>
  );
}

describe("in the app", () => {
  const notice = () =>
    screen.queryByRole("region", { name: "Veterans Crisis Line" });

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    window.HTMLElement.prototype.scrollIntoView = () => {};
  });

  it("shows one 988 notice for history typed in a tool, and keeps the keyboard in the draft", async () => {
    render(<Tool />);
    const draft = screen.getByLabelText("Draft");
    draft.focus();
    type(draft, HISTORY);
    await wait(1000);
    expect(
      screen.getAllByRole("region", { name: "Veterans Crisis Line" }),
    ).toHaveLength(1);
    expect(document.activeElement).toBe(draft);
    expect(draft).toHaveValue(HISTORY);
  });

  it("opens the crisis page for danger and keeps the draft on going back", async () => {
    render(<Tool />);
    const draft = screen.getByLabelText("Draft");
    draft.focus();
    type(draft, DANGER);
    await wait(1000);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: "I'm safe, go back to what I was doing",
      }),
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(draft).toHaveValue(DANGER);
    expect(notice()).toBeInTheDocument();
  });

  it("gives way to the 988 card the tool already shows", async () => {
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(
      function rects() {
        return this.isConnected ? [{}] : [];
      },
    );
    render(<Tool withCard />);
    type(screen.getByLabelText("Draft"), HISTORY);
    await wait(1000);
    expect(notices).toHaveLength(1);
    expect(notice()).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("status", { name: "Veterans Crisis Line" }),
    ).toHaveLength(1);
  });
});
