/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The restore step shared by The Bunker and both cloud backup screens.
 */

import { useState, useEffect, useRef } from "react";
import ResponsiveModal from "./common/ResponsiveModal";
import {
  countDocumentsThatStay,
  listEmptiedByReplace,
  olderCopyLabels,
  restoreBackup,
  restoreFromRestorePoint,
} from "../utils/dataBackup";
import {
  describeLastBackup,
  removeBeforeUnloadWarning,
} from "../utils/dataPersistence";
import { isPageStale } from "../utils/restoreGuard";
import { isRestoreRunning } from "../utils/restorePoint";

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

/**
 * Closing a backup screen after a restore has to reload: the app behind it
 * still shows, and would work with, the data from before. While a restore is
 * running, closing waits.
 */
export const closeBackupScreen = (onClose) => () => {
  if (isRestoreRunning()) return;
  if (isPageStale()) reloadWithRestoredData();
  else onClose();
};

/** The screen around it sets the text colour. */
export function LastBackupLine() {
  return <p className="text-sm">🗓️ {describeLastBackup()}</p>;
}

const GUESSABLE_KEY_ADVICE =
  "This older backup is locked with something other people could guess, such as your account's email address. Make a new backup with a passphrase of your own, check that it is in the list, then delete this older one.";

const failedStatus = (result) => ({
  type: "error",
  message: "❌ " + result.message,
  canUndo: result.canUndo,
  reload: isPageStale(),
});

// Run the import after the user confirms. restoreBackup saves a restore point
// first, so the previous data can be brought back.
async function handleConfirmImport(
  pendingImport,
  options,
  setStatus,
  setPendingImport,
) {
  setPendingImport(null);
  setStatus({
    type: "info",
    message:
      "Saving a copy of your current data, then importing. Please keep this page open...",
  });
  const result = await restoreBackup(pendingImport, options);
  if (!result.success) {
    setStatus(failedStatus(result));
    return;
  }

  setStatus({
    type: "success",
    message: result.changed
      ? "✅ Backup imported and checked."
      : "✅ There was nothing to add or update, so nothing changed.",
    details: {
      "made on": result.exportDate
        ? new Date(result.exportDate).toLocaleDateString()
        : "unknown date",
    },
    lists: [
      { title: "Added or updated", items: result.changed ? result.added : [] },
      {
        title: "Emptied, because the backup holds nothing there",
        items: result.changed ? result.emptied : [],
      },
      { title: "Your own version was kept", items: result.kept },
      {
        title: "Not in the backup, so still on this device",
        items: result.stayed,
      },
      { title: "Skipped", items: result.skipped },
    ],
    advice: pendingImport.hasGuessableKey ? GUESSABLE_KEY_ADVICE : null,
    canUndo: result.canUndo,
    reload: isPageStale(),
  });
}

/** Put back the data from before the last restore. */
export async function undoLastRestore(setStatus) {
  setStatus({
    type: "info",
    message: "Putting your previous data back. Please keep this page open...",
  });
  const result = await restoreFromRestorePoint();
  setStatus(
    result.success
      ? { type: "success", message: "✅ " + result.message, reload: true }
      : failedStatus(result),
  );
}

export function BackupStatus({ status, setStatus }) {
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
      {status.advice && <p className="mt-3 text-sm">{status.advice}</p>}
      {status.reload && (
        <p className="mt-3 text-sm">
          The page has to reload before you go on. Until then it shows the data
          from before, and nothing you change is saved.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {status.reload && (
          <button
            onClick={reloadWithRestoredData}
            className="mt-3 min-h-11 rounded-lg bg-green-700 px-4 py-2 font-semibold text-white hover:bg-green-800"
          >
            Reload Now
          </button>
        )}
        {status.canUndo && (
          <button
            onClick={() => undoLastRestore(setStatus)}
            className="mt-3 min-h-11 rounded-lg border border-current px-4 py-2 font-semibold"
          >
            Undo
          </button>
        )}
      </div>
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
            Replace (Use the backup&apos;s version)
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

const describeCount = (count, value) => {
  if (value === undefined || value === null) return "not in this backup";
  return count === 0 ? "0 (empty list)" : count;
};

function ImportComparisonGrid({ pendingImport }) {
  return (
    <div className="grid grid-cols-2 gap-4 mb-4 text-sm">
      <div>
        <p className="font-semibold text-gray-800 dark:text-white mb-1">
          Backup file
        </p>
        {countItems((k) => pendingImport.data[k]).map(
          ({ label, count }, index) => (
            <p key={label} className="text-gray-600 dark:text-gray-300">
              {label}:{" "}
              {describeCount(
                count,
                pendingImport.data[COUNTED_KEYS[index].key],
              )}
            </p>
          ),
        )}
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

function useDocumentsThatStay(pendingImport) {
  const [answer, setAnswer] = useState({ counted: false, count: null });
  useEffect(() => {
    if (!pendingImport) return undefined;
    let isCurrent = true;
    setAnswer({ counted: false, count: null });
    countDocumentsThatStay(pendingImport).then((count) => {
      if (isCurrent) setAnswer({ counted: true, count });
    });
    return () => {
      isCurrent = false;
    };
  }, [pendingImport]);
  return answer;
}

function whatStays({ counted, count }) {
  if (!counted) return "Counting the documents on this device...";
  const rest = "Knowledge base entries the backup does not hold stay too.";
  if (count === null) {
    return `Documents that are only on this device stay. ${rest}`;
  }
  if (count === 0) {
    return `Documents are never removed: this backup holds every document on this device. ${rest}`;
  }
  return count === 1
    ? `1 document on this device is not in this backup. It stays. ${rest}`
    : `${count} documents on this device are not in this backup. They stay. ${rest}`;
}

const whatGoes = ({ label, count }) => {
  if (count === null) return `${label}: will be removed`;
  return `${label}: ${count} ${count === 1 ? "item" : "items"} will be removed`;
};

function WhatReplaceEmpties({ emptied }) {
  if (emptied.length === 0) return null;
  return (
    <div
      role="group"
      aria-labelledby="backup-import-emptied-title"
      className="rounded-lg border-2 border-red-600 bg-red-50 p-3 text-red-800 dark:bg-red-900 dark:text-red-100"
    >
      <p id="backup-import-emptied-title" className="font-semibold">
        This backup holds an empty list, or nothing filled in, for these.
        Replace All empties them on this device too:
      </p>
      <ul className="ml-5 mt-1 list-disc break-words">
        {emptied.map((row) => (
          <li key={row.key}>{whatGoes(row)}</li>
        ))}
      </ul>
    </div>
  );
}

function WhatReplaceDoes({ pendingImport, documentsThatStay }) {
  return (
    <>
      <WhatReplaceEmpties emptied={listEmptiedByReplace(pendingImport)} />
      <p>
        Replace All uses the backup&apos;s version of each kind of item it
        holds, such as claims, statements, forms, ratings and display settings.
        Items of those kinds that are only on this device are removed. Kinds the
        backup does not hold stay as they are.
      </p>
      <p className="font-semibold">{whatStays(documentsThatStay)}</p>
    </>
  );
}

function WhatImportDoes({ pendingImport, importMode, documentsThatStay }) {
  return (
    <div className="space-y-3 text-gray-700 dark:text-gray-300">
      {importMode === "merge" ? (
        <p>
          Merge keeps your current data and only adds items that don&apos;t
          exist yet. Your profile, service history and knowledge base each count
          as one item: if this device already has one, nothing from the backup
          is added to it. Display settings you already have here, such as theme
          and text size, stay as they are.
        </p>
      ) : (
        <WhatReplaceDoes
          pendingImport={pendingImport}
          documentsThatStay={documentsThatStay}
        />
      )}
      <p>
        A copy of your current data is saved first. If that copy cannot be
        saved, nothing is changed. You can undo the import right after it, or
        later from Utilities in The Bunker, until your next import.
      </p>
      <p>
        Other open Vet-Rate tabs will reload, so finish any typing there first.
      </p>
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

function MadeOn({ date }) {
  if (!date) return null;
  return (
    <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">
      This backup was made on {new Date(date).toLocaleString()}.
    </p>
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
  const documentsThatStay = useDocumentsThatStay(pendingImport);
  if (!pendingImport) return null;
  const isMerge = importMode === "merge";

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
            disabled={!isMerge && !documentsThatStay.counted}
            onClick={() =>
              handleConfirmImport(
                pendingImport,
                { merge: isMerge, withOlderCopies },
                setStatus,
                setPendingImport,
              )
            }
            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-semibold transition-colors disabled:cursor-wait disabled:opacity-50"
          >
            {isMerge ? "Merge New Items" : "Replace All"}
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
      <MadeOn date={pendingImport.exportDate} />
      {pendingImport.hasGuessableKey && (
        <p className="mb-4 rounded-lg border border-amber-500 p-3 text-sm text-gray-800 dark:text-gray-100">
          {GUESSABLE_KEY_ADVICE}
        </p>
      )}
      <ImportComparisonGrid pendingImport={pendingImport} />
      {setImportMode && (
        <ImportModeSelector
          importMode={importMode}
          setImportMode={setImportMode}
        />
      )}
      <WhatImportDoes
        pendingImport={pendingImport}
        importMode={importMode}
        documentsThatStay={documentsThatStay}
      />
      <OlderCopiesChoice
        labels={olderCopyLabels(pendingImport)}
        checked={withOlderCopies}
        onChange={setWithOlderCopies}
      />
    </ResponsiveModal>
  );
}
