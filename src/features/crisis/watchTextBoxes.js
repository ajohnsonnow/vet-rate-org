/**
 * Vet-Rate.org - Crisis check for every text box
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { detectCrisisLanguage } from "../../utils/crisisInterceptor";
import { openCrisisPage, SETTLE_MS } from "../../utils/crisisWatch";

// Inputs of every other type cannot hold a sentence: password, email, tel,
// url, number, date, month, week, time, datetime-local, color, range, file,
// checkbox, radio, hidden and the buttons. An input with an unknown or missing
// type is a text input, and its `type` says "text".
const FREE_TEXT_INPUTS = new Set(["text", "search"]);

const EDITABLE = new Set(["", "true", "plaintext-only"]);

const BOXES = "textarea, input, [contenteditable]";

const VOICE_TEXT = "vetrate:voice-text";

// As scanLongDocumentForCrisis reads a C-File: a long box is read a piece at a
// time, with a little overlap so that no statement is cut in two.
const SLICE = 50_000;
const OVERLAP = 500;

// The detector reads a run of spaces, line breaks or marks as one space, so a
// statement can be far longer as typed than as read. The overlap is counted
// as the detector reads: each letter or digit, and each run of anything else,
// counts once. It never reaches further than one more piece.
const ONE = /[\p{L}\p{N}]|[^\p{L}\p{N}]+/uy;
function overlapEnd(text, from) {
  const furthest = Math.min(text.length, from + SLICE);
  let end = from;
  for (let n = 0; n < OVERLAP && end < furthest; n++) {
    ONE.lastIndex = end;
    ONE.exec(text);
    end = ONE.lastIndex;
  }
  return Math.min(end, furthest);
}

/**
 * A box the veteran can write sentences in. `data-crisis-check` on a box
 * leaves it out: "own" for a box with <CrisisWatch> beside it, which shows
 * the 988 card itself, and "secret" for a password or key that can be shown
 * as text.
 */
export function isFreeTextBox(el) {
  if (!el?.tagName || el.hasAttribute("data-crisis-check")) return false;
  if (el.tagName === "TEXTAREA") return true;
  if (el.tagName === "INPUT") return FREE_TEXT_INPUTS.has(el.type);
  return EDITABLE.has(el.getAttribute("contenteditable"));
}

/**
 * Call just before speech is put into a box. Speech is set by the tool, not
 * typed, so the box sends no input event; this tells the check to read every
 * box once the words are in. It carries nothing that was said.
 */
export function announceVoiceText() {
  window.dispatchEvent(new CustomEvent(VOICE_TEXT));
}

const textOf = (box) =>
  box.tagName === "TEXTAREA" || box.tagName === "INPUT"
    ? box.value
    : box.textContent;

const isBlank = (text) => !/\S/.test(text);

const showNotice = () =>
  window.dispatchEvent(new CustomEvent("vetrate:crisis-resources"));

/** setTimeout, with the timers kept so that all of them can be stopped. */
function timerSet() {
  const timers = new Set();
  return {
    later(run, ms) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        run();
      }, ms);
      timers.add(timer);
      return timer;
    },
    cancel(timer) {
      clearTimeout(timer);
      timers.delete(timer);
    },
    stopAll: () => timers.forEach(clearTimeout),
  };
}

function addUp(total, part) {
  total.danger += part.danger;
  if (part.level === "page" ? total.level !== "page" : !total.level) {
    total.level = part.level;
    total.severity = part.severity;
  }
}

const RANK = { page: 2, card: 1 };
const rank = ({ level }) => RANK[level] ?? 0;

function stronger(one, other) {
  const higher = rank(other) > rank(one) ? other : one;
  return {
    level: higher.level,
    severity: higher.severity,
    danger: Math.max(one.danger, other.danger),
  };
}

// How far each piece of a long box reaches into the next: by letters and
// gaps, and by characters. A piece cut at a different place can read the end
// of a statement differently, so the box is read both ways and the stronger
// reading counts.
const REACHES = [
  (text, from) => overlapEnd(text, from),
  (text, from) => Math.min(text.length, from + OVERLAP),
];

// Calls `done` with the detector's reading of `text`: at once for a box of
// ordinary length, and piece by piece for a long one. A sentence inside the
// overlap is in two pieces, so the overlap's own danger is taken off once,
// but never more than either piece found: the total is never below a piece.
// `reaches` holds the danger and level each reach found.
function read(text, done, later) {
  if (text.length <= SLICE) {
    const whole = detectCrisisLanguage(text);
    done({ ...whole, reaches: REACHES.map(() => whole) });
    return;
  }
  const totals = REACHES.map(() => ({
    danger: 0,
    level: null,
    severity: null,
  }));
  const readFrom = (start, lasts) => {
    const found = new Map();
    const detect = (to) => {
      if (!found.has(to)) {
        found.set(to, detectCrisisLanguage(text.slice(start, to)));
      }
      return found.get(to);
    };
    const pieces = REACHES.map((reach, way) => {
      const end = reach(text, start + SLICE);
      const piece = detect(end);
      addUp(totals[way], piece);
      const last = lasts?.[way];
      if (last) {
        const shared = detect(last.end);
        totals[way].danger -= Math.min(
          shared.danger,
          last.piece.danger,
          piece.danger,
        );
      }
      return { piece, end };
    });
    if (start + SLICE < text.length) {
      later(() => readFrom(start + SLICE, pieces), 0);
    } else done({ ...stronger(...totals), reaches: totals });
  };
  readFrom(0, null);
}

const fresh = () => ({
  timer: 0,
  waiting: "",
  level: null,
  reaches: [],
  reading: null,
});

const found = ({ reaches }) =>
  reaches.map(({ danger, level }) => ({ danger, level }));

// Each reach is held to what it found before, so that danger one reach
// already read cannot hide danger the other reads for the first time.
const moreDanger = (now, before) =>
  now.reaches.some(({ danger }, way) => danger > (before[way]?.danger ?? 0));

/** What the check knows of each box: no words, only what it found. */
function boxChecks({ later, cancel }) {
  const boxes = new WeakMap();

  // A reading that comes back after newer words were typed is out of date,
  // and only says something when `always`: words a form took away unread.
  // `unless` names a reading that says nothing new, and is not kept.
  const check = (state, text, { always = false, unless } = {}) => {
    const reading = { always };
    state.reading = reading;
    const before = { level: state.level, reaches: state.reaches };
    read(
      text,
      (result) => {
        const current = state.reading === reading;
        if (!current && !reading.always) return;
        if (unless?.(result)) return;
        if (result.level && !before.level) showNotice();
        if (moreDanger(result, before.reaches)) {
          openCrisisPage(result.severity, "text-box");
        }
        if (current) {
          Object.assign(state, { level: result.level, reaches: found(result) });
        }
      },
      later,
    );
  };

  // Words already in a box when the veteran comes to it do not open the page,
  // as with <CrisisWatch>. `level` too, for a box the veteran did not touch.
  const baseline = (box, withLevel) => {
    const state = fresh();
    const reading = { always: false };
    state.reading = reading;
    boxes.set(box, state);
    read(
      textOf(box),
      (result) => {
        if (state.reading !== reading) return;
        state.reaches = found(result);
        if (withLevel) state.level = result.level;
      },
      later,
    );
    return state;
  };

  // The box was emptied, or filled in whole, by something other than a key:
  // what is in it now is new. Words still being read are still answered, as
  // a long box is read a piece at a time, and so are words still waiting, as
  // a form that was saved quickly is emptied before the wait is over.
  const startOver = (state) => {
    cancel(state.timer);
    if (state.reading) state.reading.always = true;
    if (state.waiting) check(state, state.waiting, { always: true });
    Object.assign(state, {
      waiting: "",
      level: null,
      reaches: [],
      reading: null,
    });
  };

  return { boxes, check, baseline, startOver };
}

/**
 * Finds the box that speech went into, once the veteran stops speaking, and
 * checks it.
 * @returns {() => void} call on each `announceVoiceText()`
 */
function speechChecks(
  root,
  { boxes, check, baseline, startOver },
  { later, cancel },
) {
  let voiceTimer = 0;
  // Each box as it was when the speech began, to find the box the words went
  // into: the microphone button has the focus, not the box. Only its length
  // and what the check found in it are kept.
  let atStart = new Map();
  const everyBox = () =>
    [...root.querySelectorAll(BOXES)].filter(isFreeTextBox);
  const remember = (box) => {
    const seen = { length: textOf(box).length, found: null };
    read(
      textOf(box),
      (result) => {
        seen.found = found(result);
      },
      later,
    );
    return seen;
  };
  // A box that came after the speech began is new, and so are its words.
  const spokenInto = (box, seen) =>
    !seen ||
    seen.length !== textOf(box).length ||
    box === document.activeElement;
  // Words spoken over others of the same length are found by what they say.
  const saysOther = (seen, now) =>
    !seen.found ||
    found(now).some(
      ({ danger, level }, way) =>
        danger !== seen.found[way].danger || level !== seen.found[way].level,
    );
  // Read before the words are put in, so that words already there, in a box
  // the veteran never touched, do not open the page.
  return () => {
    for (const box of everyBox()) {
      const state = boxes.get(box);
      if (!state) baseline(box, true);
      else if (isBlank(textOf(box))) startOver(state);
      if (!atStart.has(box)) atStart.set(box, remember(box));
    }
    cancel(voiceTimer);
    voiceTimer = later(() => {
      const seenAtStart = atStart;
      atStart = new Map();
      for (const box of everyBox()) {
        const state = boxes.get(box) ?? boxes.set(box, fresh()).get(box);
        if (state.waiting) continue;
        const seen = seenAtStart.get(box);
        // A reading still under way is still answered.
        if (state.reading) state.reading.always = true;
        check(
          state,
          textOf(box),
          spokenInto(box, seen)
            ? {}
            : { unless: (now) => !saysOther(seen, now) },
        );
      }
    }, SETTLE_MS);
  };
}

/**
 * Checks what is typed in any free-text box under `root`, once the veteran
 * stops typing or speaking. Present danger that is newly typed opens the
 * crisis page, and anything the check finds shows the 988 notice once, until
 * the words are taken out. Nothing typed is kept after the check, logged or
 * sent.
 * @returns {() => void} stops the check
 */
export function watchTextBoxes(root) {
  const { later, cancel, stopAll } = timerSet();
  const checks = boxChecks({ later, cancel });
  const { boxes, check, baseline, startOver } = checks;

  const onFocus = ({ target }) => {
    if (!isFreeTextBox(target)) return;
    const state = boxes.get(target);
    if (!state) baseline(target, false);
    else if (isBlank(textOf(target))) startOver(state);
  };

  // `beforeinput` comes while the box still holds what was there before the
  // key. Empty means the tool emptied it, as a chat box does on Send.
  const onBeforeInput = ({ target }) => {
    const state = boxes.get(target);
    if (state && isBlank(textOf(target))) startOver(state);
  };

  const onInput = (event) => {
    const { target } = event;
    if (!isFreeTextBox(target)) return;
    const state = boxes.get(target) ?? boxes.set(target, fresh()).get(target);
    const text = textOf(target);

    // A key, a paste or a drop has an inputType. An input event without one
    // comes from code or autofill, which may have emptied the box first.
    if (!event.inputType || isBlank(text)) startOver(state);
    if (isBlank(text)) return;
    cancel(state.timer);
    state.waiting = text;
    state.timer = later(() => {
      state.waiting = "";
      check(state, text);
    }, SETTLE_MS);
  };

  const onVoice = speechChecks(root, checks, { later, cancel });

  root.addEventListener("focusin", onFocus, true);
  root.addEventListener("beforeinput", onBeforeInput, true);
  root.addEventListener("input", onInput, true);
  window.addEventListener(VOICE_TEXT, onVoice);
  return () => {
    root.removeEventListener("focusin", onFocus, true);
    root.removeEventListener("beforeinput", onBeforeInput, true);
    root.removeEventListener("input", onInput, true);
    window.removeEventListener(VOICE_TEXT, onVoice);
    stopAll();
  };
}
