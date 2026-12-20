/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Shown instead of the app when the last restore was cut off, for example
 * because the tab was closed. What is on the device can then be part old and
 * part restored, so the veteran chooses before anything reads or saves it.
 */

import { useState } from "react";
import QuickExitButton from "../../components/QuickExitButton";
import { clearBeforeUnloadWarning } from "../../utils/beforeUnloadGuard";

const BUTTON =
  "min-h-11 w-full rounded-lg px-4 py-3 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60";
const SECONDARY = `${BUTTON} border border-gray-400 text-white hover:bg-gray-700`;

const loadBackupTools = () => import("../../utils/dataBackup");

async function putBack() {
  const result = await (await loadBackupTools()).restoreFromRestorePoint();
  if (!result.success) throw new Error(result.message);
}

const keepCurrent = async () =>
  (await loadBackupTools()).keepInterruptedRestore();

async function downloadEarlierData() {
  const { downloadBackup, getRestorePoint } = await loadBackupTools();
  const point = await getRestorePoint();
  if (!point) throw new Error("The earlier copy could not be read.");
  downloadBackup(point.backup);
}

function useChoice() {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState(null);

  const run = async (action, { thenReload }) => {
    setIsBusy(true);
    setError(null);
    try {
      await action();
      if (!thenReload) return;
      clearBeforeUnloadWarning();
      window.location.reload();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setIsBusy(false);
    }
  };
  return { isBusy, error, run };
}

export default function UnfinishedRestoreScreen({ savedAt }) {
  const { isBusy, error, run } = useChoice();

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-900 p-4">
      <div className="w-full max-w-lg space-y-4 rounded-lg border border-gray-600 bg-gray-800 p-6 text-gray-100">
        <h1 className="text-2xl font-bold text-white">
          A restore did not finish
        </h1>
        <p>
          The page was closed or reloaded while a backup was being put back, so
          this device may now hold a mix of your earlier data and the backup.
        </p>
        <p>
          A full copy of your earlier data was saved on{" "}
          {new Date(savedAt).toLocaleString()}, right before the restore
          started. Putting it back also removes anything you added after the
          restore.
        </p>
        {error && (
          <p role="alert" className="rounded bg-red-900 p-3 text-red-100">
            {error} Your earlier data is still saved on this device. Close other
            Vet-Rate tabs and try again, or download it.
          </p>
        )}
        <button
          type="button"
          disabled={isBusy}
          onClick={() => run(putBack, { thenReload: true })}
          className={`${BUTTON} bg-green-700 text-white hover:bg-green-800`}
        >
          {isBusy ? "Working..." : "Put my earlier data back"}
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => run(keepCurrent, { thenReload: true })}
          className={SECONDARY}
        >
          Keep what is here now
        </button>
        <p className="text-sm text-gray-300">
          If you keep what is here now, you can still go back later: open The
          Bunker and choose Restore Previous Data.
        </p>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => run(downloadEarlierData, { thenReload: false })}
          className={SECONDARY}
        >
          Download my earlier data
        </button>
        <p className="text-sm text-gray-300">
          The downloaded file is not encrypted. Anyone who can open it can read
          it.
        </p>
      </div>
      <QuickExitButton position="top-right" variant="subtle" />
    </main>
  );
}
