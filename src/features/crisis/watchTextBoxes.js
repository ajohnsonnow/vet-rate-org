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

const textOf = (box) =>
  box.tagName === "TEXTAREA" || box.tagName === "INPUT"
    ? box.value
    : box.textContent;

const showNotice = () =>
  window.dispatchEvent(new CustomEvent("vetrate:crisis-resources"));

/**
 * Checks what is typed in any free-text box under `root`, once the veteran
 * stops typing. Present danger that is newly typed opens the crisis page, and
 * anything the check finds shows the 988 notice once, until the words are
 * taken out. Nothing typed is kept after the check, logged or sent.
 * @returns {() => void} stops the check
 */
export function watchTextBoxes(root) {
  const boxes = new WeakMap();
  const timers = new Set();

  const check = (state, text) => {
    const result = detectCrisisLanguage(text);
    if (result.level && !state.level) showNotice();
    if (result.danger > state.danger) {
      openCrisisPage(result.severity, "text-box");
    }
    state.danger = result.danger;
    state.level = result.level;
  };

  // Words already in the box when the veteran comes to it do not open the
  // page, as with <CrisisWatch>.
  const onFocus = ({ target }) => {
    if (boxes.has(target) || !isFreeTextBox(target)) return;
    const { danger } = detectCrisisLanguage(textOf(target));
    boxes.set(target, { timer: 0, waiting: "", danger, level: null });
  };

  // A form that was saved quickly is emptied before the wait is over: what
  // was waiting is checked now.
  const startOver = (state) => {
    clearTimeout(state.timer);
    timers.delete(state.timer);
    if (state.waiting) check(state, state.waiting);
    Object.assign(state, { waiting: "", danger: 0, level: null });
  };

  // `beforeinput` comes while the box still holds what was there before the
  // key. Empty, with no key typed since, means the tool emptied it, as a chat
  // box does on Send; what is typed next is new.
  const onBeforeInput = ({ target }) => {
    const state = boxes.get(target);
    if (state && !/\S/.test(textOf(target))) startOver(state);
  };

  const onInput = ({ target }) => {
    if (!isFreeTextBox(target)) return;
    if (!boxes.has(target)) {
      boxes.set(target, { timer: 0, waiting: "", danger: 0, level: null });
    }
    const state = boxes.get(target);
    const text = textOf(target);

    if (!text.trim()) {
      startOver(state);
      return;
    }
    clearTimeout(state.timer);
    timers.delete(state.timer);
    state.waiting = text;
    const timer = setTimeout(() => {
      timers.delete(timer);
      state.waiting = "";
      check(state, text);
    }, SETTLE_MS);
    state.timer = timer;
    timers.add(timer);
  };

  root.addEventListener("focusin", onFocus, true);
  root.addEventListener("beforeinput", onBeforeInput, true);
  root.addEventListener("input", onInput, true);
  return () => {
    root.removeEventListener("focusin", onFocus, true);
    root.removeEventListener("beforeinput", onBeforeInput, true);
    root.removeEventListener("input", onInput, true);
    timers.forEach(clearTimeout);
  };
}
