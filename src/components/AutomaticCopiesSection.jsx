/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The Bunker's list of the copies the app makes by itself.
 */

import { useEffect, useState } from "react";
import {
  deleteAutomaticCopies,
  listAutomaticCopies,
  readAutomaticCopy,
} from "../utils/autoBackup";
import { normalizeBackup } from "../utils/dataBackup";

const CONFIRM_DELETE =
  "Delete all automatic copies in this browser? What you have saved now stays. Anything you deleted earlier can no longer be brought back from these copies.";

async function chooseCopy(id, setStatus, setPendingImport) {
  try {
    const copy = normalizeBackup(await readAutomaticCopy(id));
    setStatus(null);
    setPendingImport({ ...copy, isAutomaticCopy: true });
  } catch (error) {
    console.error("Could not open an automatic copy:", error);
    setStatus({
      type: "error",
      message: "❌ This copy could not be opened. Nothing was changed.",
    });
  }
}

async function deleteCopies(setStatus, setCopies) {
  if (!window.confirm(CONFIRM_DELETE)) return;
  try {
    await deleteAutomaticCopies();
    setCopies([]);
    setStatus({
      type: "success",
      message:
        "✅ The automatic copies were deleted. The app makes a new one, of what you have then, after your next change.",
    });
  } catch (error) {
    console.error("Could not delete the automatic copies:", error);
    setStatus({
      type: "error",
      message:
        "❌ The automatic copies could not be deleted. Close other Vet-Rate tabs and try again.",
    });
  }
}

function CopyRow({ timestamp, onRestore }) {
  const date = new Date(timestamp).toLocaleString();
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span>{date}</span>
      <button
        type="button"
        onClick={onRestore}
        aria-label={`Restore the copy from ${date}`}
        className="min-h-11 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white transition-colors hover:bg-blue-700"
      >
        Restore
      </button>
    </li>
  );
}

export default function AutomaticCopiesSection({
  setStatus,
  setPendingImport,
}) {
  const [copies, setCopies] = useState(null); // null until read
  const [isUnreadable, setIsUnreadable] = useState(false);
  useEffect(() => {
    listAutomaticCopies().then(setCopies, (error) => {
      console.error("Could not list the automatic copies:", error?.name);
      setIsUnreadable(true);
    });
  }, []);

  return (
    <section
      aria-labelledby="automatic-copies-title"
      className="rounded-lg border-2 border-gray-300 p-6 dark:border-gray-600"
    >
      <h3
        id="automatic-copies-title"
        className="mb-2 text-xl font-bold text-gray-800 dark:text-white"
      >
        Automatic copies
      </h3>
      <p>
        The app keeps up to ten copies of your work in this browser, and one of
        your documents. They are not encrypted, can hold things you have since
        deleted, and go away if the browser&apos;s site data is cleared.
      </p>
      {isUnreadable && (
        <p className="mt-3 font-semibold">
          The list of copies could not be read. Close other Vet-Rate tabs, then
          open The Bunker again.
        </p>
      )}
      {copies?.length === 0 && (
        <p className="mt-3 font-semibold">There are no copies right now.</p>
      )}
      {copies?.length > 0 && (
        <>
          <ul className="mt-3 divide-y divide-gray-200 dark:divide-gray-700">
            {copies.map(({ id, timestamp }) => (
              <CopyRow
                key={id}
                timestamp={timestamp}
                onRestore={() => chooseCopy(id, setStatus, setPendingImport)}
              />
            ))}
          </ul>
          <button
            type="button"
            onClick={() => deleteCopies(setStatus, setCopies)}
            className="mt-3 min-h-11 rounded-lg bg-red-600 px-4 py-2 font-semibold text-white transition-colors hover:bg-red-700"
          >
            Delete automatic copies
          </button>
        </>
      )}
      <p className="mt-3 text-sm">
        Not in this list: the copy from before your last import, and older
        copies left by earlier versions of the app. Those, and everything else
        here, go away with Clear All Data. Files you downloaded and cloud
        backups are separate.
      </p>
    </section>
  );
}
