/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Pre-boot. main.jsx imports this module first, and loads the app graph with
 * a dynamic import() only after `prebootReady` resolves, so no app module can
 * read storage before the active veteran's keys are in place
 * (docs/VSO_SILOS_SPEC.md section 3.4).
 *
 * The order of the imports below is load-bearing:
 * 1. nativeStorage captures the browser's own Storage methods before any
 *    other module can replace them.
 * 2. safetyRedirect installs the panic key and, through dataWipeChannel, the
 *    cross-tab wipe listener. They are static imports here so they install
 *    while this small graph is evaluated, not after the app has been fetched.
 *    Nothing below waits on them and they wait on nothing below.
 *
 * index.html carries a loading line with a second sentence, hidden, about the
 * panic key and the Quick Exit button. This module shows that sentence and
 * puts the button on the page at the moment safetyRedirect installs the key,
 * so the page never describes a key or a button that is not there yet. The
 * button stays until the app's own QuickExitButton mounts, which is the only
 * way to leave on a touch screen while the app is still being fetched.
 */

import "./utils/nativeStorage";
import { createQuickExitButton } from "./utils/safetyRedirect";
import {
  bootSilo,
  installWriteGuard,
  watchOtherTabs,
} from "./utils/siloSwitch";

function showExitControls() {
  createQuickExitButton();
  document.getElementById("boot-exit-hint")?.removeAttribute("hidden");
}

// The same test safetyRedirect.js makes before it installs the panic key; its
// own DOMContentLoaded listener was added first, so it has run by then.
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", showExitControls);
} else {
  showExitControls();
}

// Step 7 of the boot sequence is bootSilo's `unlock` option. It is left at its
// default, which resolves immediately; per-veteran encryption passes the
// unlock screen here.
async function runPreboot() {
  try {
    installWriteGuard();
    watchOtherTabs();
  } catch {
    // A single-user app must still load if the guard cannot be installed.
    // With a registry present, bootSilo refuses to open a workspace without it.
  }
  const state = await bootSilo();
  if (state.mode === "single" || state.mode === "vso") return state;
  // Blocked or reloading: the app must not load on this page.
  return new Promise(() => {});
}

/**
 * Resolves with the boot state once the app may load. With no veteran
 * registry that is within a microtask or two: the pre-boot has read the
 * registry key, found none, and written nothing.
 */
export const prebootReady = runPreboot();
