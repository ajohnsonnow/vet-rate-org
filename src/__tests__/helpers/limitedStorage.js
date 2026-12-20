/**
 * localStorage with the size limit browsers give it: about 5.2 million
 * characters, keys included. A write that does not fit throws and leaves the
 * old value in place.
 */
import { vi } from "vitest";

export const LIMIT = 5_242_880;

export function usedCharacters() {
  let used = 0;
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    used += key.length + localStorage.getItem(key).length;
  }
  return used;
}

/** @param {(key: string) => void} [onWrite] - May throw to fail one write */
export function limitStorage({ limit = LIMIT, onWrite } = {}) {
  const realSetItem = localStorage.setItem;
  return vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
    onWrite?.(key);
    const current = localStorage.getItem(key);
    const before = current === null ? 0 : key.length + current.length;
    if (usedCharacters() - before + key.length + String(value).length > limit) {
      throw new DOMException("full", "QuotaExceededError");
    }
    realSetItem(key, value);
  });
}

/** A list of one record whose stored text is exactly `length` characters. */
export function listOfLength(length, id = "x") {
  const empty = JSON.stringify([{ id, text: "" }]).length;
  return JSON.stringify([{ id, text: "a".repeat(length - empty) }]);
}
