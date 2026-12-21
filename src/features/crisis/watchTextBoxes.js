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

// Calls `done` with the detector's reading of `text`: at once for a box of
// ordinary length, and piece by piece for a long one. A sentence inside the
// overlap is in two pieces, so the overlap's own danger is taken off once,
// but never more than either piece found: the total is never below a piece.
function read(text, done, later) {
  if (text.length <= SLICE) {
    done(detectCrisisLanguage(text));
    return;
  }
  const total = { danger: 0, level: null, severity: null };
  const readFrom = (start, last, lastEnd) => {
    const end = overlapEnd(text, start + SLICE);
    const piece = detectCrisisLanguage(text.slice(start, end));
    addUp(total, piece);
    if (last) {
      const shared = detectCrisisLanguage(text.slice(start, lastEnd));
      total.danger -= Math.min(shared.danger, last.danger, piece.danger);
    }
    if (start + SLICE < text.length) {
      later(() => readFrom(start + SLICE, piece, end), 0);
    } else done(total);
  };
  readFrom(0, null, 0);
}

const fresh = () => ({
  timer: 0,
  waiting: "",
  danger: 0,
  level: null,
  reading: null,
});

/** What the check knows of each box: no words, only what it found. */
function boxChecks({ later, cancel }) {
  const boxes = new WeakMap();

  // A reading that comes back after newer words were typed is out of date,
  // and only says something when `always`: words a form took away unread.
  const check = (state, text, always = false) => {
    const reading = { always };
    state.reading = reading;
    const before = { danger: state.danger, level: state.level };
    read(
      text,
      (result) => {
        const current = state.reading === reading;
        if (!current && !reading.always) return;
        if (result.level && !before.level) showNotice();
        if (result.danger > before.danger) {
          openCrisisPage(result.severity, "text-box");
        }
        if (current) {
          Object.assign(state, { danger: result.danger, level: result.level });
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
        state.danger = result.danger;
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
    if (state.waiting) check(state, state.waiting, true);
    Object.assign(state, {
      waiting: "",
      danger: 0,
      level: null,
      reading: null,
    });
  };

  return { boxes, check, baseline, startOver };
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
  const { boxes, check, baseline, startOver } = boxChecks({ later, cancel });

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

  let voiceTimer = 0;
  // How long each box was when the speech began, to find the box it went
  // into: the microphone button has the focus, not the box.
  let lengths = new Map();
  const everyBox = () =>
    [...root.querySelectorAll(BOXES)].filter(isFreeTextBox);
  const spokenInto = (box) =>
    lengths.get(box) !== textOf(box).length || box === document.activeElement;
  // Read before the words are put in, so that words already there, in a box
  // the veteran never touched, do not open the page.
  const onVoice = () => {
    for (const box of everyBox()) {
      const state = boxes.get(box);
      if (!state) baseline(box, true);
      else if (isBlank(textOf(box))) startOver(state);
      if (!lengths.has(box)) lengths.set(box, textOf(box).length);
    }
    cancel(voiceTimer);
    voiceTimer = later(() => {
      for (const box of everyBox()) {
        const state = boxes.get(box);
        if (state && !state.waiting && spokenInto(box)) {
          check(state, textOf(box));
        }
      }
      lengths = new Map();
    }, SETTLE_MS);
  };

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
