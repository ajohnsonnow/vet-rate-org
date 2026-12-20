/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * First-run dialogs (splash, Terms, branch picker, What's New) and the tour
 * cover or blur the crisis banner. While any of them is open, one crisis-line
 * link is shown above all of them (FirstRunCrisisLink). Each dialog registers
 * here; the link shows while at least one is registered.
 */

import { useEffect, useSyncExternalStore } from "react";

let holders = 0;
const listeners = new Set();

const emit = () => listeners.forEach((listener) => listener());

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useFirstRunSafetyBar(active) {
  useEffect(() => {
    if (!active) return undefined;
    holders += 1;
    emit();
    return () => {
      holders -= 1;
      emit();
    };
  }, [active]);
}

export function useFirstRunSafetyBarVisible() {
  return useSyncExternalStore(
    subscribe,
    () => holders > 0,
    () => false,
  );
}
