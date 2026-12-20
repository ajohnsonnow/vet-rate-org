/**
 * dataPersistence.js's beforeunload guard is what shows the browser's native
 * "Leave site?" prompt when there are unsaved changes - correct in normal
 * use, but it must never be able to block the panic redirect
 * (safetyRedirect.js's triggerPanicRedirect), which needs to remove it
 * first. Also covers the consolidation with persistentStorage.js's own
 * file-handle unsaved-changes flag into this one registration (see
 * shouldWarnBeforeUnload).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { BACKUP_ENTRIES } from "./backupRegistry";
import {
  setupBeforeUnloadWarning,
  removeBeforeUnloadWarning,
  markBackupCreated,
  hasUnsavedChanges,
  getDataHash,
  describeLastBackup,
} from "./dataPersistence";
import { clearBeforeUnloadWarning } from "./beforeUnloadGuard";
import * as persistentStorage from "./persistentStorage";

function dispatchBeforeUnload() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

describe("setupBeforeUnloadWarning / removeBeforeUnloadWarning", () => {
  afterEach(() => {
    removeBeforeUnloadWarning();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("does not warn when there are no unsaved changes in either system", () => {
    vi.spyOn(persistentStorage, "checkHasUnsavedChanges").mockReturnValue(
      false,
    );
    localStorage.setItem("vet_rate_saved_claims", '[{"id":1}]');
    markBackupCreated();
    setupBeforeUnloadWarning();

    const event = dispatchBeforeUnload();

    expect(event.defaultPrevented).toBe(false);
  });

  it("warns when dataPersistence's own hash-based check has unsaved changes", () => {
    vi.spyOn(persistentStorage, "checkHasUnsavedChanges").mockReturnValue(
      false,
    );
    markBackupCreated();
    localStorage.setItem("vet_rate_saved_claims", '[{"id":1}]');
    setupBeforeUnloadWarning();

    const event = dispatchBeforeUnload();

    expect(event.defaultPrevented).toBe(true);
  });

  it("warns when only persistentStorage's file-handle flag has unsaved changes (the consolidated check)", () => {
    vi.spyOn(persistentStorage, "checkHasUnsavedChanges").mockReturnValue(true);
    setupBeforeUnloadWarning();

    const event = dispatchBeforeUnload();

    expect(event.defaultPrevented).toBe(true);
  });

  it("registering twice does not attach a second listener", () => {
    vi.spyOn(persistentStorage, "checkHasUnsavedChanges").mockReturnValue(true);
    setupBeforeUnloadWarning();
    setupBeforeUnloadWarning();

    let preventDefaultCalls = 0;
    const event = new Event("beforeunload", { cancelable: true });
    const originalPreventDefault = event.preventDefault.bind(event);
    event.preventDefault = () => {
      preventDefaultCalls++;
      originalPreventDefault();
    };
    window.dispatchEvent(event);

    expect(preventDefaultCalls).toBe(1);
  });

  it("removeBeforeUnloadWarning stops the native prompt from firing at all - the panic redirect must never be blockable", () => {
    vi.spyOn(persistentStorage, "checkHasUnsavedChanges").mockReturnValue(true);
    setupBeforeUnloadWarning();
    removeBeforeUnloadWarning();

    const event = dispatchBeforeUnload();

    expect(event.defaultPrevented).toBe(false);
  });

  it("removeBeforeUnloadWarning is safe to call when nothing was ever registered", () => {
    expect(() => removeBeforeUnloadWarning()).not.toThrow();
  });

  // safetyRedirect.js (the panic key) must never import this module directly
  // - doing so once dragged in persistentStorage -> migrationManager ->
  // version.js's bare `import packageJson from "../../package.json"`, which
  // broke Playwright's e2e test collection entirely. It calls through
  // beforeUnloadGuard.js's clearBeforeUnloadWarning() instead, which this
  // module registers its remover into.
  it("clearBeforeUnloadWarning (the leaf module the panic key imports) also stops the native prompt", () => {
    vi.spyOn(persistentStorage, "checkHasUnsavedChanges").mockReturnValue(true);
    setupBeforeUnloadWarning();
    clearBeforeUnloadWarning();

    const event = dispatchBeforeUnload();

    expect(event.defaultPrevented).toBe(false);
  });
});

describe("hasUnsavedChanges", () => {
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  const watched = BACKUP_ENTRIES.filter(
    ({ kind, rewrittenOnLoad }) => kind === "work" && !rewrittenOnLoad,
  ).map(({ key }) => key);

  it.each([...watched, "tinnitus_nexus"])(
    "notices a change to %s after a backup",
    (key) => {
      localStorage.setItem("vet_rate_saved_claims", '[{"id":1}]');
      markBackupCreated();
      expect(hasUnsavedChanges()).toBe(false);
      localStorage.setItem(key, "changed");
      expect(hasUnsavedChanges()).toBe(true);
    },
  );

  it("has nothing to warn about before any work is saved", () => {
    localStorage.setItem("vet-rate-theme", "dark");
    localStorage.setItem("vet_rate_saved_claims", "[]");
    localStorage.setItem("vetrate_knowledge_base", '{"metadata":{}}');
    expect(hasUnsavedChanges()).toBe(false);
  });

  it("warns about work that was never backed up", () => {
    localStorage.setItem("vetrate_symptom_logs", '[{"id":1}]');
    expect(hasUnsavedChanges()).toBe(true);
  });

  it("warns after everything in a backup was removed again", () => {
    localStorage.setItem("vet_rate_saved_claims", '[{"id":1}]');
    markBackupCreated();
    localStorage.setItem("vet_rate_saved_claims", "[]");
    expect(hasUnsavedChanges()).toBe(true);
  });

  it("still warns about a change made while the backup was being uploaded", () => {
    localStorage.setItem("vet_rate_saved_claims", '[{"id":1}]');
    const hash = getDataHash();
    localStorage.setItem("vet_rate_saved_claims", '[{"id":1},{"id":2}]');
    markBackupCreated(hash);
    expect(hasUnsavedChanges()).toBe(true);
  });

  it("says when the last backup was made", () => {
    expect(describeLastBackup()).toMatch(/no backup yet/i);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-02T12:00:00Z"));
    localStorage.setItem("vet_rate_saved_claims", '[{"id":1}]');
    markBackupCreated();
    expect(describeLastBackup()).toBe(
      `Last backup: ${new Date("2026-11-02T12:00:00Z").toLocaleDateString()} (today).`,
    );
    vi.setSystemTime(new Date("2026-11-12T13:00:00Z"));
    localStorage.setItem("vet_rate_saved_claims", '[{"id":2}]');
    expect(describeLastBackup()).toMatch(
      /\(10 days ago\)\. You have changed things since\.$/,
    );
  });
});
