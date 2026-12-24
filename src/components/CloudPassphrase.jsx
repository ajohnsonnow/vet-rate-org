/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Passphrase fields shared by both cloud backup screens.
 */

import { useEffect, useId, useRef } from "react";
import ResponsiveModal from "./common/ResponsiveModal";
import { MIN_PASSPHRASE_LENGTH } from "../utils/cloudSync";

const FIELD_CLASS =
  "mt-1 w-full rounded border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white";

// No text colour of its own: one of its screens is dark in the light theme too.
export const NewPassphraseFields = ({
  passphrase,
  setPassphrase,
  confirmPassphrase,
  setConfirmPassphrase,
}) => (
  <div className="space-y-3 text-sm">
    <label className="block">
      Backup passphrase (at least {MIN_PASSPHRASE_LENGTH} characters)
      <input
        type="password"
        autoComplete="new-password"
        value={passphrase}
        onChange={(e) => setPassphrase(e.target.value)}
        className={FIELD_CLASS}
      />
    </label>
    <label className="block">
      Type it again
      <input
        type="password"
        autoComplete="new-password"
        value={confirmPassphrase}
        onChange={(e) => setConfirmPassphrase(e.target.value)}
        className={FIELD_CLASS}
      />
    </label>
    <p>
      Write it down and keep it somewhere safe. Without it, nobody can open this
      backup, including us.
    </p>
  </div>
);

export const PassphraseRestoreModal = ({
  isOpen,
  restorePassphrase,
  setRestorePassphrase,
  onCancel,
  onSubmit,
}) => {
  const formId = useId();
  const box = useRef(null);
  // Runs after the dialog has put focus on its first button.
  useEffect(() => {
    if (isOpen) box.current?.focus();
  }, [isOpen]);

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={onCancel}
      title="🔑 Enter Passphrase"
      size="sm"
      zIndex={70}
      footer={
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-lg bg-gray-200 py-2 text-gray-800 hover:bg-gray-300 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600"
          >
            Cancel
          </button>
          <button
            type="submit"
            form={formId}
            disabled={!restorePassphrase}
            className="flex-1 rounded-lg bg-cyan-600 py-2 font-medium text-white hover:bg-cyan-500 disabled:bg-gray-300 disabled:text-gray-800 dark:disabled:bg-gray-600 dark:disabled:text-white"
          >
            Open Backup
          </button>
        </div>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          if (restorePassphrase) onSubmit();
        }}
      >
        <p className="mb-4 text-sm text-gray-700 dark:text-gray-300">
          This backup is protected with a passphrase. Enter it to restore. If
          you made it on Google Drive without setting a passphrase, enter the
          email address of that Google account instead.
        </p>
        <input
          ref={box}
          type="password"
          aria-label="Backup passphrase"
          value={restorePassphrase}
          onChange={(e) => setRestorePassphrase(e.target.value)}
          placeholder="Enter backup passphrase"
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
        />
      </form>
    </ResponsiveModal>
  );
};
