/**
 * Veteran switch engine for VSO mode (docs/VSO_SILOS_SPEC.md sections 3.4 and
 * 3.5). With no veteran registry every function here is a no-op or refuses.
 *
 * A switch parks the outgoing veteran's localStorage keys in that veteran's
 * snapshot database, removes them, and reloads; the incoming veteran's keys
 * are loaded at boot, before any app module runs. A journal in localStorage
 * records how far a switch got, so a crash at any point is finished or undone
 * at the next boot without losing either veteran's data.
 *
 * Every read and write of veteran keys here goes through nativeStorage.js,
 * never through the patched localStorage methods.
 *
 * Encryption seam: park and unpark take a `{seal, open}` pair. Here it is
 * the identity; per-veteran encryption (docs/VSO_ENCRYPTION_BRIEF.md) supplies
 * the real pair from the unlock step of bootSilo.
 */

import { cancelPendingBackup, stopAutoBackup } from "./autoBackup";
import { clearBeforeUnloadWarning } from "./beforeUnloadGuard";
import { nativeLocal, nativeSession } from "./nativeStorage";
import { getLoadedScope } from "./siloDb";
import { markSiloMigrated } from "./siloKeyval";
import {
  ACTIVE_SILO_KEY,
  SILO_SWITCH_JOURNAL_KEY,
  VSO_REGISTRY_KEY,
  isDeviceKey,
} from "./siloScope";
import { readSnapshot, snapshotContext, writeSnapshot } from "./siloSnapshot";
import { addSilo, readRegistry } from "./vsoRegistry";

export const SILO_SWITCH_LOCK = "vetrate_silo_switch";
export const SILO_CHANNEL = "vetrate-silo";
export const SESSION_SILO_KEY = "vetrate_session_silo";
export const STORE_TIMEOUT_MS = 15000;
export const LOCK_WAIT_NOTICE_MS = 400;
export const UNLOAD_GRACE_MS = 10000;

export const OTHER_TAB_NOTICE =
  "Another tab is switching veterans. This tab will reload.";
export const LOCK_WAIT_NOTICE =
  "Another tab is switching veterans. This tab will continue when it has finished.";
export const BOOT_BLOCKED_NOTICE =
  "This veteran workspace could not be opened. Reload the page to try again.";

const FORMAT_VERSION = 1;
const NOTICE_ATTRIBUTE = "data-vetrate-silo-notice";

export class SiloSwitchError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SiloSwitchError";
    this.code = code;
  }
}

export const IDENTITY_CODEC = Object.freeze({
  seal: async (payload) => payload,
  open: async (sealed) => sealed,
});

const SINGLE = Object.freeze({ mode: "single" });
const RELOADING = Object.freeze({ mode: "reloading" });
const blocked = (reason) => Object.freeze({ mode: "blocked", reason });

let guardInstalled = false;
let ownsSwitch = false;
let otherTabSwitching = false;
let watching = false;
let channel = null;
let sessionCodec = IDENTITY_CODEC;
let bootState = SINGLE;
let reloadFromOtherTab = reloadPage;

function reloadPage() {
  // The unsaved-changes prompt must not be able to keep a tab alive on a
  // veteran whose storage has already been swapped out from under it.
  clearBeforeUnloadWarning();
  window.onbeforeunload = null;
  window.location.reload();
}

// For a page whose app is running: asks for the reload, then keeps the switch
// lock until the document is gone (the browser frees it on unload), so no
// other tab can load a different veteran's keys while this page's code can
// still read them. The timer only matters if the reload never happens.
async function reloadHoldingLock(reload) {
  reload();
  await new Promise((resolve) => {
    setTimeout(resolve, UNLOAD_GRACE_MS);
  });
}

function locksAvailable() {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.locks?.request === "function"
  );
}

function withTimeout(promise) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new SiloSwitchError(
            "STORAGE_TIMEOUT",
            "Workspace storage did not respond in time.",
          ),
        ),
      STORE_TIMEOUT_MS,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function showNotice(text) {
  if (typeof document === "undefined" || !document.body) return null;
  const notice = document.createElement("div");
  notice.setAttribute("role", "alert");
  notice.setAttribute(NOTICE_ATTRIBUTE, "");
  notice.textContent = text;
  // Below the Quick Exit button's own layer (z-index 9999), so the notice can
  // never cover it.
  Object.assign(notice.style, {
    position: "fixed",
    inset: "0",
    zIndex: "9998",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "24px",
    textAlign: "center",
    font: "600 1.125rem/1.5 system-ui, sans-serif",
    color: "#ffffff",
    background: "#0f172a",
  });
  document.body.appendChild(notice);
  return notice;
}

// ---------------------------------------------------------------------------
// Journal and veteran keys
// ---------------------------------------------------------------------------

function isId(value) {
  return typeof value === "string" && value.length > 0;
}

// The journal has exactly the shapes spec 3.4 gives it:
// {phase:"begin"|"parked", from, to} and {phase:"unparking", silo}.
function isJournal(value) {
  if (value?.phase === "begin" || value?.phase === "parked") {
    return isId(value.from) && isId(value.to);
  }
  return value?.phase === "unparking" && isId(value.silo);
}

function readJournal() {
  const raw = nativeLocal.getItem(SILO_SWITCH_JOURNAL_KEY);
  if (raw === null) return { state: "none", journal: null };
  try {
    const journal = JSON.parse(raw);
    if (isJournal(journal)) return { state: "ok", journal };
  } catch {
    // Reported as invalid below.
  }
  return { state: "invalid", journal: null };
}

function writeJournal(journal) {
  nativeLocal.setItem(SILO_SWITCH_JOURNAL_KEY, JSON.stringify(journal));
}

function clearJournal() {
  nativeLocal.removeItem(SILO_SWITCH_JOURNAL_KEY);
}

function veteranKeys() {
  return nativeLocal.keys().filter((key) => !isDeviceKey(key));
}

function removeVeteranKeys() {
  for (const key of veteranKeys()) nativeLocal.removeItem(key);
}

function findSilo(registry, id) {
  return registry.silos.find((entry) => entry.id === id);
}

// ---------------------------------------------------------------------------
// Park and unpark
// ---------------------------------------------------------------------------

function capturePayload() {
  return {
    v: FORMAT_VERSION,
    entries: veteranKeys().map((key) => [key, nativeLocal.getItem(key)]),
  };
}

function isPayload(value) {
  return (
    value?.v === FORMAT_VERSION &&
    Array.isArray(value.entries) &&
    value.entries.every(
      (entry) =>
        Array.isArray(entry) &&
        entry.length === 2 &&
        typeof entry[0] === "string" &&
        typeof entry[1] === "string",
    )
  );
}

function samePayload(a, b) {
  return (
    isPayload(a) &&
    a.entries.length === b.entries.length &&
    a.entries.every(
      ([key, value], index) =>
        key === b.entries[index][0] && value === b.entries[index][1],
    )
  );
}

async function parkSilo(silo, codec) {
  const payload = capturePayload();
  const context = snapshotContext(silo);
  await writeSnapshot(silo, await codec.seal(payload, context));

  const stored = await readSnapshot(silo);
  const readBack =
    stored === undefined ? null : await codec.open(stored, context);
  if (!samePayload(readBack, payload)) {
    throw new SiloSwitchError(
      "PARK_VERIFY_FAILED",
      "The parked workspace did not read back as written.",
    );
  }
}

// Resolves the veteran's parked keys, or null if the veteran was never parked.
async function readParked(silo, codec) {
  const stored = await readSnapshot(silo);
  if (stored === undefined) return null;

  const payload = await codec.open(stored, snapshotContext(silo));
  if (!isPayload(payload)) {
    throw new SiloSwitchError(
      "SNAPSHOT_UNREADABLE",
      "The parked workspace could not be read.",
    );
  }
  return payload;
}

function restoreParked(payload) {
  for (const [key, value] of payload.entries) {
    if (!isDeviceKey(key)) nativeLocal.setItem(key, value);
  }
}

// Steps 3 and 4 of a switch. Safe to repeat: boot recovery runs it again for a
// journal left at "parked". The journal moves on to "unparking" rather than
// being deleted, so the write guard keeps dropping in every tab, and boot
// clears any stray key, until the incoming veteran's snapshot is in place.
function finishSwitch(toId) {
  // The registry has gone: a full data wipe ran in another tab. Write nothing.
  if (nativeLocal.getItem(VSO_REGISTRY_KEY) === null) return;
  cancelPendingBackup();
  removeVeteranKeys();
  writeJournal({ phase: "unparking", silo: toId });
  nativeLocal.setItem(ACTIVE_SILO_KEY, toId);
  nativeSession?.clear();
}

// ---------------------------------------------------------------------------
// Write guard (spec 3.5)
// ---------------------------------------------------------------------------

// A page that loaded with no registry uses the unsuffixed database names and
// the live keys, which is exactly the legacy veteran's workspace.
function tabMatchesLive() {
  const loaded = getLoadedScope();
  if (loaded.status === "unresolved") return false;

  const activeId = nativeLocal.getItem(ACTIVE_SILO_KEY);
  if (loaded.status === "silo") return loaded.silo.id === activeId;

  const state = readRegistry();
  return (
    state.state === "ok" && findSilo(state.registry, activeId)?.legacy === true
  );
}

function shouldDropWrite(key) {
  if (isDeviceKey(key)) return false;
  if (nativeLocal.getItem(VSO_REGISTRY_KEY) === null) return false;
  if (otherTabSwitching) return true;
  if (nativeLocal.getItem(SILO_SWITCH_JOURNAL_KEY) !== null) return true;
  return !tabMatchesLive();
}

function dropsVeteranWrite(key) {
  try {
    if (!shouldDropWrite(key)) return false;
  } catch {
    // Storage that cannot be read cannot be guarded; the write itself will
    // fail the same way.
    return false;
  }
  if (!ownsSwitch) noteOtherTabSwitch();
  return true;
}

function guarded(original) {
  const { storage } = nativeLocal;
  return function (...args) {
    if (this === storage && args.length > 0) {
      args[0] = String(args[0]);
      if (dropsVeteranWrite(args[0])) return undefined;
    }
    return original.apply(this, args);
  };
}

/**
 * Wraps localStorage.setItem and removeItem so that a veteran key is dropped,
 * not written, while a switch journal exists or once another tab has made a
 * different veteran active. Device keys always pass, and with no registry
 * everything passes.
 *
 * clear() is deliberately left alone: its only caller is the full data wipe
 * (AtomicWipe.jsx), which must never be droppable.
 */
export function installWriteGuard() {
  if (guardInstalled || !nativeLocal) return guardInstalled;
  const { owner, methods } = nativeLocal;
  for (const name of ["setItem", "removeItem"]) {
    Object.defineProperty(owner, name, {
      ...Object.getOwnPropertyDescriptor(owner, name),
      value: guarded(methods[name]),
    });
  }
  guardInstalled = true;
  return true;
}

// ---------------------------------------------------------------------------
// Other tabs
// ---------------------------------------------------------------------------

function getChannel() {
  if (channel || typeof BroadcastChannel !== "function") return channel;
  try {
    channel = new BroadcastChannel(SILO_CHANNEL);
  } catch {
    // Some browsers refuse a channel when site storage is blocked. The
    // storage-event path below still works without one.
    channel = null;
  }
  return channel;
}

// Another tab is switching. From here this tab's veteran writes are dropped
// whatever storage says, and it reloads as soon as the switch lock is free:
// that is when the other tab has finished, or died.
function noteOtherTabSwitch() {
  if (ownsSwitch || otherTabSwitching) return;
  otherTabSwitching = true;
  stopAutoBackup();
  showNotice(OTHER_TAB_NOTICE);
  if (!locksAvailable()) {
    reloadFromOtherTab();
    return;
  }
  navigator.locks
    .request(SILO_SWITCH_LOCK, () => reloadHoldingLock(reloadFromOtherTab))
    .catch(() => reloadFromOtherTab());
}

function onStorage(event) {
  const journalWritten =
    event.key === SILO_SWITCH_JOURNAL_KEY && event.newValue !== null;
  if (journalWritten || event.key === ACTIVE_SILO_KEY) noteOtherTabSwitch();
}

/**
 * Starts listening for a switch begun in another tab: the `switch-begin`
 * broadcast, and the journal and active-veteran storage events as the fallback
 * for a browser without BroadcastChannel.
 */
export function watchOtherTabs({ reload = reloadPage } = {}) {
  reloadFromOtherTab = reload;
  if (watching || typeof window === "undefined") return;
  watching = true;
  getChannel()?.addEventListener("message", (event) => {
    if (event.data?.type === "switch-begin") noteOtherTabSwitch();
  });
  window.addEventListener("storage", onStorage);
}

// ---------------------------------------------------------------------------
// Boot (spec 3.4 steps 5 to 8)
// ---------------------------------------------------------------------------

async function withBootLock(run) {
  if (!locksAvailable()) return run();
  let notice = null;
  const timer = setTimeout(() => {
    notice = showNotice(LOCK_WAIT_NOTICE);
  }, LOCK_WAIT_NOTICE_MS);
  const settle = () => {
    clearTimeout(timer);
    notice?.remove();
  };
  try {
    return await navigator.locks.request(SILO_SWITCH_LOCK, () => {
      settle();
      return run();
    });
  } finally {
    settle();
  }
}

function recoverBegin(registry, journal, activeId) {
  if (activeId !== journal.from || !findSilo(registry, journal.from)) {
    return blocked("journal-inconsistent");
  }
  clearJournal();
  return null;
}

function recoverParked(registry, journal, activeId, reload) {
  const known = [journal.from, journal.to].includes(activeId);
  if (!known || !findSilo(registry, journal.to)) {
    return blocked("journal-inconsistent");
  }
  finishSwitch(journal.to);
  reload();
  return RELOADING;
}

function recoverUnparking(registry, journal, activeId, reload) {
  if (!findSilo(registry, journal.silo)) return blocked("journal-inconsistent");
  removeVeteranKeys();
  if (activeId === journal.silo) return null;

  nativeLocal.setItem(ACTIVE_SILO_KEY, journal.silo);
  nativeSession?.clear();
  reload();
  return RELOADING;
}

// Step 5. Resolves null when boot may carry on, or the state to stop with.
function recoverJournal(reload) {
  const state = readRegistry();
  if (state.state === "absent") return SINGLE;
  if (state.state === "corrupt") return blocked("registry-unreadable");

  const { state: journalState, journal } = readJournal();
  if (journalState === "none") return null;
  if (journalState === "invalid") return blocked("journal-unreadable");

  const activeId = nativeLocal.getItem(ACTIVE_SILO_KEY);
  const recover = {
    begin: recoverBegin,
    parked: recoverParked,
    unparking: recoverUnparking,
  }[journal.phase];
  return recover(state.registry, journal, activeId, reload);
}

// Step 8. Resolves "restart" when another tab changed the active veteran, or
// began a switch, while this one was waiting.
async function unparkActive(siloId, codec) {
  const state = readRegistry();
  const silo = state.state === "ok" && findSilo(state.registry, siloId);
  if (!silo || nativeLocal.getItem(ACTIVE_SILO_KEY) !== siloId) {
    return "restart";
  }

  const { state: journalState, journal } = readJournal();
  if (journalState === "invalid") return blocked("journal-unreadable");
  const unparking = journal?.phase === "unparking" && journal.silo === siloId;
  if (journal && !unparking) return "restart";

  // No journal and keys present: the last session closed without parking.
  // Those keys are newer than the snapshot, so they stay.
  const liveKeysKept = { unparked: false, lastSessionUnlocked: true };
  if (!journal && veteranKeys().length > 0) return liveKeysKept;

  const payload = await withTimeout(readParked(silo, codec));
  if (!journal) {
    // A workspace that was never parked has nothing to load, and gets no
    // journal: a journal tells every other tab on this veteran that a switch
    // has begun, and two tabs opening a new workspace would reload each other.
    if (payload === null) {
      return { unparked: false, lastSessionUnlocked: false };
    }
    // Another tab on this veteran wrote while the snapshot was being read.
    if (veteranKeys().length > 0) return liveKeysKept;
  }

  writeJournal({ phase: "unparking", silo: siloId });
  removeVeteranKeys();
  if (payload) restoreParked(payload);
  clearJournal();
  return { unparked: payload !== null, lastSessionUnlocked: false };
}

function markSession(siloId) {
  if (!nativeSession) return;
  if (nativeSession.getItem(SESSION_SILO_KEY) === siloId) return;
  nativeSession.clear();
  nativeSession.setItem(SESSION_SILO_KEY, siloId);
}

function resolveActiveSilo() {
  const state = readRegistry();
  if (state.state !== "ok") return null;
  return findSilo(state.registry, nativeLocal.getItem(ACTIVE_SILO_KEY)) ?? null;
}

async function bootVso({ unlock, reload }) {
  if (!guardInstalled) return blocked("guard-unavailable");

  const stopped = await withBootLock(() => recoverJournal(reload));
  if (stopped) return stopped;

  const silo = resolveActiveSilo();
  if (!silo) return blocked("no-active-veteran");

  // The database names were fixed when siloDb.js loaded. If that was for a
  // different veteran than the one now active, only a reload can correct it.
  const loaded = getLoadedScope();
  if (loaded.silo?.id !== silo.id) {
    reload();
    return RELOADING;
  }

  markSession(silo.id);
  sessionCodec = await unlock(silo);

  const outcome = await withBootLock(() => unparkActive(silo.id, sessionCodec));
  if (outcome === "restart") {
    reload();
    return RELOADING;
  }
  if (outcome.mode === "blocked") return outcome;

  await withTimeout(markSiloMigrated(silo));
  return Object.freeze({ mode: "vso", siloId: silo.id, ...outcome });
}

function registryPresent() {
  try {
    return nativeLocal !== null && readRegistry().state !== "absent";
  } catch {
    return false;
  }
}

/**
 * Runs before any app module loads. Resolves one of:
 * - `{mode:"single"}`: no registry, nothing was touched;
 * - `{mode:"vso", siloId, unparked, lastSessionUnlocked}`: the active
 *   veteran's keys are in localStorage and the app may load;
 * - `{mode:"blocked", reason}`: the workspace could not be opened, a notice is
 *   showing, and the app must not load;
 * - `{mode:"reloading"}`: the page is reloading.
 *
 * `unlock(silo)` is step 7. It resolves the `{seal, open}` pair for the
 * veteran; per-veteran encryption puts its unlock screen behind it.
 */
export async function bootSilo({
  unlock = async () => IDENTITY_CODEC,
  reload = reloadPage,
} = {}) {
  if (!registryPresent()) {
    bootState = SINGLE;
    return bootState;
  }
  try {
    bootState = await bootVso({ unlock, reload });
  } catch {
    // Never fall back to loading the app on an empty or half-loaded workspace:
    // its next park would overwrite the snapshot that could not be read.
    bootState = blocked("workspace-unreadable");
  }
  if (bootState.mode === "blocked") {
    showNotice(`${BOOT_BLOCKED_NOTICE} (${bootState.reason})`);
  }
  return bootState;
}

export function getSiloBootState() {
  return bootState;
}

// ---------------------------------------------------------------------------
// Switch, lock and create
// ---------------------------------------------------------------------------

function requireEngine() {
  if (!nativeLocal || !guardInstalled) {
    throw new SiloSwitchError(
      "ENGINE_UNAVAILABLE",
      "Veteran switching is not available on this page.",
    );
  }
  if (!locksAvailable()) {
    throw new SiloSwitchError(
      "LOCKS_UNAVAILABLE",
      "This browser cannot switch veterans safely.",
    );
  }
}

function resolveSwitch(toId) {
  const state = readRegistry();
  if (state.state !== "ok") {
    throw new SiloSwitchError(
      "REGISTRY_UNAVAILABLE",
      "There is no readable veteran registry.",
    );
  }
  if (readJournal().state !== "none") {
    throw new SiloSwitchError(
      "SWITCH_IN_PROGRESS",
      "A veteran switch is already in progress. Reload the page.",
    );
  }
  if (!tabMatchesLive()) {
    throw new SiloSwitchError(
      "STALE_TAB",
      "Another tab has changed the active veteran. Reload the page.",
    );
  }
  const from = findSilo(state.registry, nativeLocal.getItem(ACTIVE_SILO_KEY));
  const to = findSilo(state.registry, toId);
  if (!from || !to || to.deleting) {
    throw new SiloSwitchError("NOT_FOUND", "No such veteran workspace.");
  }
  return { from, to };
}

async function runSwitch(toId, codec, reload) {
  const { from, to } = resolveSwitch(toId);
  const ids = { from: from.id, to: to.id };

  ownsSwitch = true;
  try {
    getChannel()?.postMessage({ type: "switch-begin" });
    writeJournal({ phase: "begin", ...ids });
    cancelPendingBackup();
    await withTimeout(parkSilo(from, codec));
    if (nativeLocal.getItem(VSO_REGISTRY_KEY) === null) {
      throw new SiloSwitchError(
        "REGISTRY_UNAVAILABLE",
        "The veteran registry was removed during the switch.",
      );
    }
    writeJournal({ phase: "parked", ...ids });
  } catch (error) {
    // Nothing has been removed yet, so the switch is simply called off.
    clearJournal();
    ownsSwitch = false;
    if (error instanceof SiloSwitchError) throw error;
    throw new SiloSwitchError(
      "PARK_FAILED",
      "The current workspace could not be parked, so nothing was changed.",
    );
  }

  // Committed. If anything below fails, the journal is still there and the
  // next boot finishes the switch.
  try {
    finishSwitch(to.id);
  } finally {
    await reloadHoldingLock(reload);
  }
  return ids;
}

/**
 * Switches the active veteran, or locks when `toId` is the active veteran
 * (the same sequence with `to = from`). Ends in a page reload.
 */
export async function switchSilo(
  toId,
  { codec = sessionCodec, reload = reloadPage } = {},
) {
  requireEngine();
  return navigator.locks.request(SILO_SWITCH_LOCK, () =>
    runSwitch(toId, codec, reload),
  );
}

async function runCreate(fields, now) {
  const registryBefore = nativeLocal.getItem(VSO_REGISTRY_KEY);
  const first = registryBefore === null;
  if (readJournal().state !== "none") {
    throw new SiloSwitchError(
      "SWITCH_IN_PROGRESS",
      "A veteran switch is in progress. Reload the page.",
    );
  }

  // The first veteran is the owner of the data already on this device: it
  // keeps the unsuffixed database names and becomes active where it stands.
  const entry = addSilo({ ...fields, legacy: first }, now);
  if (first) nativeLocal.setItem(ACTIVE_SILO_KEY, entry.id);

  try {
    await withTimeout(markSiloMigrated(entry));
  } catch {
    if (first) {
      nativeLocal.removeItem(VSO_REGISTRY_KEY);
      nativeLocal.removeItem(ACTIVE_SILO_KEY);
    } else {
      nativeLocal.setItem(VSO_REGISTRY_KEY, registryBefore);
    }
    throw new SiloSwitchError(
      "CREATE_FAILED",
      "The new workspace's storage could not be prepared.",
    );
  }
  return entry;
}

/**
 * Adds a veteran to the registry and marks that veteran's keyval store as
 * migrated before anything can boot into it (SPEC-DEFECT-1). If the marker
 * cannot be written the registry is put back as it was.
 *
 * `fields` are addSilo's: initials, caseRef, reviewBy,
 * authorizationAcknowledged. `legacy` is not a choice: it is true for the
 * first veteran only.
 */
export async function createSilo(fields, now = new Date()) {
  requireEngine();
  return navigator.locks.request(SILO_SWITCH_LOCK, () =>
    runCreate(fields, now),
  );
}
