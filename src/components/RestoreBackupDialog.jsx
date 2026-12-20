/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The restore step shared by The Bunker and both cloud backup screens.
 */

import { useState, useEffect, useRef } from "react";
import ResponsiveModal from "./common/ResponsiveModal";
import { olderCopyLabels, restoreBackup } from "../utils/dataBackup";
import {
  describeLastBackup,
  removeBeforeUnloadWarning,
} from "../utils/dataPersistence";

const COUNTED_KEYS = [
  { key: "vet_rate_saved_claims", label: "Claims" },
  { key: "vet_rate_saved_forms", label: "Forms" },
  { key: "vet_rate_my_ratings", label: "Ratings" },
];

export const countItems = (getValue) => {
  const lengthOf = (key) => {
    try {
      const raw = getValue(key);
      if (!raw) return 0;
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v.length : 0;
    } catch {
      return 0;
    }
  };
  return COUNTED_KEYS.map(({ key, label }) => ({
    label,
    count: lengthOf(key),
  }));
};

const STATUS_STYLES = {
  success: "bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-200",
  error: "bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200",
};
const DEFAULT_STATUS_STYLE =
  "bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200";

// The veteran chose this reload, so the browser must not ask about leaving.
export function reloadWithRestoredData() {
  removeBeforeUnloadWarning();
  window.location.reload();
}

export function LastBackupLine() {
  return (
    <p className="text-sm text-gray-700 dark:text-gray-300">
      🗓️ {describeLastBackup()}
    </p>
  );
}

// Run the import after the user confirms. restoreBackup saves a restore point
// first, so the previous data can always be brought back.
async function handleConfirmImport(
  pendingImport,
  options,
  setStatus,
  setPendingImport,
) {
  setPendingImport(null);
  setStatus({
    type: "info",
    message: "Saving a restore point, then importing...",
  });
  const result = await restoreBackup(pendingImport, options);
  if (!result.success) {
    setStatus({ type: "error", message: "❌ " + result.message });
    return;
  }

  // Nothing to read means nothing to wait for.
  const needsReading = result.kept.length > 0 || result.skipped.length > 0;
  setStatus({
    type: "success",
    message: "✅ Backup imported and checked.",
    details: {
      "made on": result.exportDate
        ? new Date(result.exportDate).toLocaleDateString()
        : "unknown date",
    },
    lists: [
      { title: "Added or updated", items: result.added },
      { title: "Your own version was kept", items: result.kept },
      { title: "Skipped", items: result.skipped },
    ],
    reload: needsReading,
  });
  if (!needsReading) setTimeout(reloadWithRestoredData, 2000);
}

export function BackupStatus({ status }) {
  const box = useRef(null);
  // The button that led here is often a long scroll away, above all on a phone.
  useEffect(() => {
    if (status) box.current?.scrollIntoView?.({ block: "nearest" });
  }, [status]);
  if (!status) return null;

  return (
    <div
      ref={box}
      role={status.type === "error" ? "alert" : "status"}
      className={`p-4 rounded-lg ${STATUS_STYLES[status.type] || DEFAULT_STATUS_STYLE}`}
    >
      <p className="font-semibold">{status.message}</p>
      {status.details && (
        <div className="mt-2 text-sm space-y-1">
          {Object.entries(status.details).map(([key, value]) => (
            <p key={key}>
              <span className="font-medium capitalize">{key}:</span> {value}
            </p>
          ))}
        </div>
      )}
      {(status.lists ?? [])
        .filter(({ items }) => items.length > 0)
        .map(({ title, items }) => (
          <div key={title} className="mt-2 text-sm">
            <p className="font-medium">{title}:</p>
            <ul className="ml-5 list-disc space-y-1 break-words">
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      {status.reload && (
        <button
          onClick={reloadWithRestoredData}
          className="mt-3 min-h-11 rounded-lg bg-green-700 px-4 py-2 font-semibold text-white hover:bg-green-800"
        >
          Reload Now
        </button>
      )}
    </div>
  );
}

export function ImportModeSelector({ importMode, setImportMode }) {
  return (
    <div className="mb-4 space-y-2">
      {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
      <label className="font-semibold text-gray-700 dark:text-gray-300">
        Import Mode:
      </label>
      <div className="flex gap-4">
        <label className="flex items-center cursor-pointer">
          <input
            type="radio"
            value="replace"
            checked={importMode === "replace"}
            onChange={(e) => setImportMode(e.target.value)}
            className="mr-2"
          />
          <span className="text-gray-700 dark:text-gray-300">
            Replace (Overwrite all existing data)
          </span>
        </label>
        <label className="flex items-center cursor-pointer">
          <input
            type="radio"
            value="merge"
            checked={importMode === "merge"}
            onChange={(e) => setImportMode(e.target.value)}
            className="mr-2"
          />
          <span className="text-gray-700 dark:text-gray-300">
            Merge (Keep existing, add new)
          </span>
        </label>
      </div>
    </div>
  );
}

function ImportComparisonGrid({ pendingImport }) {
  return (
    <div className="grid grid-cols-2 gap-4 mb-4 text-sm">
      <div>
        <p className="font-semibold text-gray-800 dark:text-white mb-1">
          Backup file
        </p>
        {countItems((k) => pendingImport.data[k]).map(({ label, count }) => (
          <p key={label} className="text-gray-600 dark:text-gray-300">
            {label}: {count}
          </p>
        ))}
        {Array.isArray(pendingImport.stores?.documents) && (
          <p className="text-gray-600 dark:text-gray-300">
            Documents: {pendingImport.stores.documents.length}
          </p>
        )}
        <p className="text-gray-600 dark:text-gray-300">
          Total items: {Object.keys(pendingImport.data).length}
        </p>
      </div>
      <div>
        <p className="font-semibold text-gray-800 dark:text-white mb-1">
          On this device
        </p>
        {countItems((k) => localStorage.getItem(k)).map(({ label, count }) => (
          <p key={label} className="text-gray-600 dark:text-gray-300">
            {label}: {count}
          </p>
        ))}
      </div>
    </div>
  );
}

function OlderCopiesChoice({ labels, checked, onChange }) {
  if (labels.length === 0) return null;
  return (
    <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1"
      />
      <span>
        Also add missing items from older copies in this backup (
        {labels.join(", ")}). These can include things you deleted.
      </span>
    </label>
  );
}

/**
 * The last step of every restore, from a file or the cloud: compare, choose
 * Merge or Replace, then restore. Pass setImportMode to show the choice here
 * when the screen behind does not already offer it.
 */
export function RestoreBackupDialog({
  pendingImport,
  importMode,
  setImportMode,
  setPendingImport,
  setStatus,
}) {
  const [withOlderCopies, setWithOlderCopies] = useState(false);
  useEffect(() => setWithOlderCopies(false), [pendingImport]);
  if (!pendingImport) return null;

  return (
    <ResponsiveModal
      isOpen
      onClose={() => setPendingImport(null)}
      size="sm"
      zIndex={70}
      labelledBy="backup-import-confirm-title"
      footer={
        <div className="flex gap-4">
          <button
            onClick={() => setPendingImport(null)}
            className="flex-1 bg-gray-200 text-gray-800 hover:bg-gray-300 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600 px-4 py-2 rounded-lg font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() =>
              handleConfirmImport(
                pendingImport,
                { merge: importMode === "merge", withOlderCopies },
                setStatus,
                setPendingImport,
              )
            }
            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-semibold transition-colors"
          >
            {importMode === "merge" ? "Merge New Items" : "Replace All"}
          </button>
        </div>
      }
    >
      <h3
        id="backup-import-confirm-title"
        className="text-xl font-bold text-gray-800 dark:text-white mb-4"
      >
        📥 Confirm Import
      </h3>
      {pendingImport.exportDate && (
        <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
          This backup was made on{" "}
          {new Date(pendingImport.exportDate).toLocaleString()}.
        </p>
      )}
      <ImportComparisonGrid pendingImport={pendingImport} />
      {setImportMode && (
        <ImportModeSelector
          importMode={importMode}
          setImportMode={setImportMode}
        />
      )}
      <p className="text-gray-700 dark:text-gray-300">
        {importMode === "merge"
          ? "Merge keeps your current data and only adds items that don't exist yet."
          : "Replace All overwrites your current data with the backup. Anything the backup does not hold stays as it is."}{" "}
        A restore point of your current data is saved first, so you can undo
        this from the Utilities section of The Bunker.
      </p>
      <OlderCopiesChoice
        labels={olderCopyLabels(pendingImport)}
        checked={withOlderCopies}
        onChange={setWithOlderCopies}
      />
    </ResponsiveModal>
  );
}
