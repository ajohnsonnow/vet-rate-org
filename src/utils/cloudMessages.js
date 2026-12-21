/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * What the cloud backup screens tell the veteran when a provider or a stored
 * file lets them down.
 */

const namedError = (name, message) =>
  Object.assign(new Error(message), { name });

export const damagedFile = () =>
  namedError(
    "DamagedBackupError",
    "This backup file is cut off or damaged, so it cannot be opened. Nothing was changed. Try another backup.",
  );

export const keyOnOtherDevice = () =>
  new Error(
    "This backup was made without a passphrase, so its key is only on the device that made it. Open it on that device. To use a backup on more than one device, make one with a passphrase.",
  );

/** An older file that a typed passphrase did not open. */
export const lockedByOlderVersion = () =>
  new Error(
    "This backup did not open, and your passphrase may be right. An older version of this app locked some Google Drive backups with a key it did not keep, or kept only on the device that made the backup. No passphrase opens those here. On the device that has your data, make a new backup and check that it opens.",
  );

const ANSWER_LIMIT_MS = 30_000;

async function answerInTime(send) {
  let timer;
  const limit = new Promise((_resolve, reject) => {
    timer = setTimeout(
      () => reject(namedError("NoAnswerError", "no answer")),
      ANSWER_LIMIT_MS,
    );
  });
  try {
    return await Promise.race([send(), limit]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ask a provider for its list of backups. Waits 30 seconds for an answer, like
 * a delete does, so a request that never comes back ends in a message and not
 * in a screen that stays busy. Any other failure passes through unchanged.
 * @param {string} provider - Name for the veteran
 * @param {() => Promise<Array>} send
 */
export async function listInTime(provider, send) {
  try {
    return await answerInTime(send);
  } catch (error) {
    if (error?.name !== "NoAnswerError") throw error;
    throw new Error(
      `${provider} did not answer, so the list of backups may be out of date. Check your connection and press Refresh.`,
    );
  }
}

/**
 * Ask a provider to delete a file. Resolves only when the provider confirms it,
 * or says that the file is already gone. Waits 30 seconds for an answer.
 * @param {string} provider - Name for the veteran
 * @param {() => Promise<{ok: boolean, status: number, isGone?: boolean}>} send
 */
export async function confirmDeletion(provider, send) {
  let answer;
  try {
    answer = await answerInTime(send);
  } catch {
    throw new Error(
      `${provider} did not answer, so the file can still be there. Check your connection and try again.`,
    );
  }
  if (answer.ok || answer.isGone) return;
  throw new Error(
    `${provider} did not delete it (error ${answer.status}). The file is still in ${provider}. Disconnect, connect again and retry, or delete it on the ${provider} website.`,
  );
}

// What the provider does with a deleted file.
export const AFTER_DELETION = {
  google_drive: "Deleted from Google Drive.",
  dropbox:
    "Deleted from Dropbox. Dropbox can keep deleted files for a while: to remove it for good, open Deleted files on the Dropbox website.",
  onedrive:
    "Deleted from OneDrive. OneDrive moves deleted files to its recycle bin: to remove it for good, empty the recycle bin on the OneDrive website.",
};
