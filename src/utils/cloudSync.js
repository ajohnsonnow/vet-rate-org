/**
 * Vet-Rate.org - The Off-Site Bunker (Cloud Sync Utility)
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * "Bring Your Own Cloud" - Client-side Google Drive backup integration
 *
 * UPDATED: Uses new Google Identity Services (GIS) library
 * The old gapi.auth2 is deprecated as of 2023
 *
 * The Problem: localStorage is risky. If their computer dies, their claim dies.
 * But we don't want to host medical data (liability nightmare).
 *
 * The Solution: Veterans connect THEIR Google Drive. We encrypt and upload to THEIR cloud.
 * We hold zero data. They have 100% redundancy. No server costs. No HIPAA compliance headaches.
 */

import {
  decryptFromCloud,
  getLocalKey,
  isEncryptedBackup,
  listBackupKeyIds,
} from "./cloudEncryption";
import {
  confirmDeletion,
  damagedFile,
  lockedByOlderVersion,
} from "./cloudMessages";

/**
 * Google Drive API Configuration
 */
const GDRIVE_CONFIG = {
  clientId: import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID || "",
  scopes: "https://www.googleapis.com/auth/drive.file",
  discoveryDocs: ["https://www.googleapis.com/discovery/v1/apis/drive/v3/rest"],
  folderName: "Vet-Rate-Backups",
  filePrefix: "vetrate_backup_",
};

// Store access token and user info
let accessToken = null;
let currentUser = null;
let tokenClient = null;
let onSignInFailed = null;

/**
 * RT8-7: Lazy-load the Google API scripts on first cloud-sync interaction
 * instead of loading them for every page visitor via index.html <head>.
 * Both scripts are idempotent - safe to call multiple times.
 */
let _gapiScriptLoaded = false;
let _gisScriptLoaded = false;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

async function ensureGoogleApis() {
  const loads = [];
  if (!_gapiScriptLoaded && window.gapi === undefined) {
    loads.push(
      loadScript("https://apis.google.com/js/api.js").then(() => {
        _gapiScriptLoaded = true;
      }),
    );
  }
  if (
    !_gisScriptLoaded &&
    (window.google === undefined || !window.google?.accounts)
  ) {
    loads.push(
      loadScript("https://accounts.google.com/gsi/client").then(() => {
        _gisScriptLoaded = true;
      }),
    );
  }
  if (loads.length) await Promise.all(loads);
}

/**
 * Initialize Google API client (gapi) - for Drive API calls
 */
function initializeGapiClient() {
  return new Promise((resolve, reject) => {
    if (window.gapi === undefined) {
      reject(new Error("Google API (gapi) not loaded"));
      return;
    }

    window.gapi.load("client", async () => {
      try {
        await window.gapi.client.init({
          discoveryDocs: GDRIVE_CONFIG.discoveryDocs,
        });
        // eslint-disable-next-line no-console
        console.log("✅ GAPI client initialized");
        resolve(true);
      } catch (error) {
        console.error("GAPI init error:", error);
        reject(error);
      }
    });
  });
}

/**
 * Initialize Google Identity Services (GIS) - for OAuth
 */
function initializeGisClient() {
  return new Promise((resolve, reject) => {
    if (window.google === undefined || !window.google.accounts) {
      reject(
        new Error(
          'Google Identity Services (GIS) not loaded. Add: <script src="https://accounts.google.com/gsi/client"></script>',
        ),
      );
      return;
    }

    if (!GDRIVE_CONFIG.clientId) {
      reject(new Error("Missing VITE_GOOGLE_DRIVE_CLIENT_ID"));
      return;
    }

    try {
      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: GDRIVE_CONFIG.clientId,
        scope: GDRIVE_CONFIG.scopes,
        callback: (response) => {
          if (response.error) {
            console.error("Token error:", response);
            return;
          }
          accessToken = response.access_token;
          // eslint-disable-next-line no-console
          console.log("✅ Access token received");
        },
        error_callback: (error) => onSignInFailed?.(error),
      });

      // eslint-disable-next-line no-console
      console.log("✅ GIS client initialized");
      resolve(true);
    } catch (error) {
      console.error("GIS init error:", error);
      reject(error);
    }
  });
}

/**
 * Initialize Google Drive API (both GAPI and GIS)
 */
export async function initializeGoogleDrive() {
  try {
    // eslint-disable-next-line no-console
    console.log("🔄 Initializing Google Drive...");

    // RT8-7: Lazy-load Google API scripts on first use instead of eager
    // index.html loading (saves ~90 KB on every page load for non-sync users).
    await ensureGoogleApis();

    // Initialize both clients
    await initializeGapiClient();
    await initializeGisClient();

    // Check for stored token
    const storedToken = sessionStorage.getItem("gdrive_token");
    if (storedToken) {
      accessToken = storedToken;
      window.gapi.client.setToken({ access_token: accessToken });
    }

    // eslint-disable-next-line no-console
    console.log("✅ Google Drive API ready");
    return true;
  } catch (error) {
    console.error("Google Drive initialization error:", error);
    throw error;
  }
}

/**
 * Sign in to Google Drive
 * Opens OAuth consent popup using new GIS library
 */
export async function signInToGoogleDrive() {
  return new Promise((resolve, reject) => {
    if (!tokenClient) {
      reject(new Error("Google Identity Services not initialized"));
      return;
    }

    // A blocked or closed pop-up never reaches the callback below.
    onSignInFailed = () =>
      reject(
        new Error(
          "The Google sign-in window was blocked or closed. Allow pop-ups for this site, then try again.",
        ),
      );

    // Update callback to resolve promise
    tokenClient.callback = async (response) => {
      if (response.error) {
        reject(new Error(response.error_description || response.error));
        return;
      }

      accessToken = response.access_token;
      sessionStorage.setItem("gdrive_token", accessToken);

      // Set token for gapi client
      window.gapi.client.setToken({ access_token: accessToken });

      // Get user info
      try {
        const userInfo = await fetchUserInfo(accessToken);
        currentUser = userInfo;
        resolve(userInfo);
      } catch {
        // Even if we can't get user info, we're still signed in
        resolve({ email: "Google User", name: "Google User" });
      }
    };

    // Request access token
    if (accessToken) {
      // Already have token, just get user info
      fetchUserInfo(accessToken)
        .then(resolve)
        .catch(() => {
          // Token might be expired, request new one
          tokenClient.requestAccessToken({ prompt: "" });
        });
    } else {
      // No token, request with consent
      tokenClient.requestAccessToken({ prompt: "consent" });
    }
  });
}

/**
 * Fetch user info from Google
 */
async function fetchUserInfo(token) {
  const response = await fetch(
    "https://www.googleapis.com/oauth2/v2/userinfo",
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );

  if (!response.ok) {
    throw new Error("Failed to fetch user info");
  }

  const data = await response.json();
  return {
    email: data.email,
    name: data.name,
    imageUrl: data.picture,
  };
}

/**
 * Sign out of Google Drive
 */
export async function signOutOfGoogleDrive() {
  if (accessToken) {
    // Revoke token
    window.google.accounts.oauth2.revoke(accessToken, () => {
      // eslint-disable-next-line no-console
      console.log("✅ Token revoked");
    });
  }

  accessToken = null;
  currentUser = null;
  sessionStorage.removeItem("gdrive_token");
  window.gapi.client.setToken(null);

  // eslint-disable-next-line no-console
  console.log("✅ Signed out of Google Drive");
}

/**
 * Check if user is signed in
 */
export function isSignedInToGoogleDrive() {
  return !!accessToken;
}

/**
 * Get current user info
 */
export function getCurrentUser() {
  return currentUser;
}

/**
 * Find or create the backup folder
 */
async function getOrCreateBackupFolder() {
  try {
    // Search for existing folder
    const response = await window.gapi.client.drive.files.list({
      q: `name='${GDRIVE_CONFIG.folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
      spaces: "drive",
      fields: "files(id, name)",
    });

    const folders = response.result.files;

    if (folders && folders.length > 0) {
      return folders[0].id;
    }

    // Create new folder
    const folder = await window.gapi.client.drive.files.create({
      resource: {
        name: GDRIVE_CONFIG.folderName,
        mimeType: "application/vnd.google-apps.folder",
      },
      fields: "id",
    });

    // eslint-disable-next-line no-console
    console.log(`✅ Created backup folder: ${GDRIVE_CONFIG.folderName}`);
    return folder.result.id;
  } catch (error) {
    console.error("Error creating/finding backup folder:", error);
    throw error;
  }
}

// Versioned encryption envelope.
//   V1 (legacy): raw base64(iv || ciphertext), 12-byte IV, fixed salt
//                "vet-rate-salt-v1", PBKDF2-SHA256 100k iterations.
//   V2 (legacy): base64(magic[4] || salt[16] || iv[12] || ciphertext),
//                 PBKDF2-SHA256 600k iterations (OWASP 2023). Per-encryption
//                 random salt.
//   V3 (current): identical layout to V2 but new magic "VS3\0" and AAD-bound
//                  AES-GCM. AAD = UTF-8 "vetrate.cloud-sync.v3" - domain-
//                  separates this envelope from cloud-encryption.js V3 and
//                  prevents cross-context ciphertext reuse.
// Decrypt sniffs the magic; V1 (no magic) and V2 path still decrypt so
// existing user backups keep working. See docs/CRYPTO_AUDIT.md.

const CLOUDSYNC_V2_MAGIC = new Uint8Array([0x56, 0x53, 0x32, 0x00]); // "VS2\0"
const CLOUDSYNC_V3_MAGIC = new Uint8Array([0x56, 0x53, 0x33, 0x00]); // "VS3\0"
const CLOUDSYNC_AAD_V3 = new TextEncoder().encode("vetrate.cloud-sync.v3");
const PBKDF2_ITERS_V2 = 600_000;
const PBKDF2_ITERS_V1 = 100_000;
const V1_FIXED_SALT_TEXT = "vet-rate-salt-v1";

function _matchesMagic(bytes, magic) {
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

async function _deriveKey(password, salt, iterations, usage) {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

export async function encryptData(text, password) {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await _deriveKey(password, salt, PBKDF2_ITERS_V2, "encrypt");

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: CLOUDSYNC_AAD_V3 },
    key,
    data,
  );

  const out = new Uint8Array(
    CLOUDSYNC_V3_MAGIC.length + salt.length + iv.length + encrypted.byteLength,
  );
  let o = 0;
  out.set(CLOUDSYNC_V3_MAGIC, o);
  o += CLOUDSYNC_V3_MAGIC.length;
  out.set(salt, o);
  o += salt.length;
  out.set(iv, o);
  o += iv.length;
  out.set(new Uint8Array(encrypted), o);

  // One character at a time: spreading a large backup into one call overflows
  // the stack.
  let binary = "";
  for (const byte of out) binary += String.fromCodePoint(byte);
  return btoa(binary);
}

export async function decryptData(encryptedBase64, password) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const bytes = Uint8Array.from(atob(encryptedBase64), (c) => c.codePointAt(0));

  if (_matchesMagic(bytes, CLOUDSYNC_V3_MAGIC)) {
    let o = CLOUDSYNC_V3_MAGIC.length;
    const salt = bytes.slice(o, o + 16);
    o += 16;
    const iv = bytes.slice(o, o + 12);
    o += 12;
    const ciphertext = bytes.slice(o);
    const key = await _deriveKey(password, salt, PBKDF2_ITERS_V2, "decrypt");
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: CLOUDSYNC_AAD_V3 },
      key,
      ciphertext,
    );
    return decoder.decode(plain);
  }

  if (_matchesMagic(bytes, CLOUDSYNC_V2_MAGIC)) {
    let o = CLOUDSYNC_V2_MAGIC.length;
    const salt = bytes.slice(o, o + 16);
    o += 16;
    const iv = bytes.slice(o, o + 12);
    o += 12;
    const ciphertext = bytes.slice(o);
    const key = await _deriveKey(password, salt, PBKDF2_ITERS_V2, "decrypt");
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext,
    );
    return decoder.decode(plain);
  }

  // V1 legacy fallback - fixed salt + 100k iterations. New writes never take
  // this path; only existing user backups do.
  const iv = bytes.slice(0, 12);
  const ciphertext = bytes.slice(12);
  const key = await _deriveKey(
    password,
    encoder.encode(V1_FIXED_SALT_TEXT),
    PBKDF2_ITERS_V1,
    "decrypt",
  );
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext,
  );
  return decoder.decode(plain);
}

// Keys older versions encrypted with when no passphrase was set. Anyone can
// know or guess them, so they only ever open old backups, never make new ones.
export const LEGACY_DEFAULT_KEY = "vet-rate-default-key";
const DRIVE_KEY_PREFIX = "google_drive_";

export const MIN_PASSPHRASE_LENGTH = 8;

const COMMON_WORDS = new Set([
  "password",
  "passphrase",
  "passcode",
  "letmein",
  "welcome",
  "iloveyou",
  "changeme",
  "trustno",
  "sunshine",
  "princess",
  "football",
  "baseball",
  "superman",
  "contrasena",
  "matkhau",
  "secret",
  "admin",
  "administrator",
  "backup",
  "veteran",
  "vetrate",
  "vetrateorg",
]);
const LOOKALIKES = { 0: "o", 1: "i", 3: "e", 5: "s", "@": "a", $: "s" };
const RUNS = [
  "01234567890",
  "abcdefghijklmnopqrstuvwxyz",
  "qwertyuiopasdfghjklzxcvbnm",
].flatMap((run) => [run, [...run].reverse().join("")]);

const isLetter = (character) => /\p{L}/u.test(character);

// "abab" is "ab" twice; a text that does not repeat is its own unit.
function repeatedUnit(text) {
  for (let length = 1; length <= text.length / 2; length += 1) {
    const unit = text.slice(0, length);
    if (unit.repeat(Math.ceil(text.length / length)).startsWith(text)) {
      return unit;
    }
  }
  return text;
}

function isEmailAddress(text) {
  const [name, host, ...rest] = text.split("@");
  return Boolean(name && host?.includes(".") && rest.length === 0);
}

// The word left once "P@ssw0rd123!" loses its decorations.
function bareWord(text) {
  const characters = [...text];
  const end = characters.findLastIndex(isLetter) + 1;
  return characters
    .slice(characters.findIndex(isLetter), end)
    .map((character) => LOOKALIKES[character] ?? character)
    .filter(isLetter)
    .join("");
}

function isGuessable(passphrase) {
  const text = passphrase.toLowerCase().replace(/\s/g, "");
  const hasSpaces = /\s/.test(passphrase.trim());
  return (
    (!hasSpaces && isEmailAddress(text)) ||
    !/[^\d./-]/.test(text) ||
    repeatedUnit(text).length <= 4 ||
    RUNS.some((run) => run.includes(text)) ||
    COMMON_WORDS.has(repeatedUnit(bareWord(text)))
  );
}

/**
 * @returns {string|null} What is wrong with a new passphrase, or null
 */
export function passphraseProblem(passphrase, confirmation = passphrase) {
  if (!passphrase || passphrase.trim().length < MIN_PASSPHRASE_LENGTH) {
    return `Choose a passphrase of at least ${MIN_PASSPHRASE_LENGTH} characters. The backup is locked with it before it leaves this device.`;
  }
  if (isGuessable(passphrase)) {
    return "That passphrase is too easy to guess. Use a few words that only you would put together, not an email address, a common password, only numbers or a repeated character.";
  }
  if (passphrase !== confirmation) return "The two passphrases do not match.";
  return null;
}

// Key for a new backup: the veteran's passphrase and nothing else.
export function selectWriteKey(passphrase) {
  const problem = passphraseProblem(passphrase);
  if (problem) throw new Error(problem);
  return passphrase;
}

// Keys to try on a backup. Without a passphrase these are the ones older
// versions used: the account email, the shared default, and the file name a
// later version passed by mistake, which survives in the name of its device key.
export function restoreKeyCandidates(passphrase, user) {
  if (passphrase) return [passphrase];
  const fileNames = listBackupKeyIds()
    .filter((id) => id.startsWith(DRIVE_KEY_PREFIX))
    .map((id) => id.slice(DRIVE_KEY_PREFIX.length));
  return [user?.email, LEGACY_DEFAULT_KEY, ...fileNames].filter(Boolean);
}

// Written on every file that is locked with the passphrase and nothing else.
// Older versions wrote "Vet-Rate.org encrypted backup" whatever they did.
const PASSPHRASE_ONLY = "Vet-Rate.org backup, locked with your passphrase";

async function isLockedWithPassphraseOnly(fileId) {
  try {
    const response = await window.gapi.client.drive.files.get({
      fileId,
      fields: "description",
    });
    return response.result?.description === PASSPHRASE_ONLY;
  } catch {
    return false;
  }
}

// The shortest envelope: 12 bytes of IV and a 16-byte tag around one character.
const MIN_ENVELOPE_BYTES = 29;

function isWholeEnvelope(text) {
  try {
    return atob(text).length >= MIN_ENVELOPE_BYTES;
  } catch {
    return false;
  }
}

async function downloadFromDrive(fileId) {
  const response = await window.gapi.client.drive.files.get({
    fileId,
    alt: "media",
  });
  return response.body;
}

/**
 * Save backup to Google Drive, locked with the passphrase, then read it back.
 * @param {Object} data - The backup
 * @param {string} passphrase - Required; nothing is uploaded without one
 * @returns {Promise<{fileId: string, fileName: string}>} Only once the stored
 *   file matches what was sent
 */
export async function saveBackupToGoogleDrive(data, passphrase) {
  const encryptionKey = selectWriteKey(passphrase);
  try {
    if (!accessToken) {
      throw new Error("Not signed in to Google Drive");
    }

    const encryptedData = await encryptData(
      JSON.stringify(data),
      encryptionKey,
    );

    const folderId = await getOrCreateBackupFolder();

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const fileName = `${GDRIVE_CONFIG.filePrefix}${timestamp}.json`;

    const fileMetadata = {
      name: fileName,
      parents: [folderId],
      description: PASSPHRASE_ONLY,
    };

    const fileContent = new Blob([encryptedData], { type: "application/json" });

    const form = new FormData();
    form.append(
      "metadata",
      new Blob([JSON.stringify(fileMetadata)], { type: "application/json" }),
    );
    form.append("file", fileContent);

    const response = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form,
      },
    );
    if (!response.ok) {
      throw new Error(
        `Google Drive did not accept the backup (error ${response.status}).`,
      );
    }

    const result = await response.json();
    const stored = await downloadFromDrive(result.id).catch(() => {
      throw new Error(
        `The backup was sent, but it could not be read back to check it. Do not rely on ${fileName}.`,
      );
    });
    if (stored !== encryptedData) {
      throw new Error(
        `The backup was sent, but the copy in Google Drive does not match it. Do not rely on ${fileName}; try again.`,
      );
    }

    return { fileId: result.id, fileName };
  } catch (error) {
    console.error("Error saving backup to Google Drive:", error);
    throw error;
  }
}

/**
 * List all backups in Google Drive
 */
export async function listBackupsFromGoogleDrive() {
  try {
    const folderId = await getOrCreateBackupFolder();

    const response = await window.gapi.client.drive.files.list({
      q: `'${folderId}' in parents and trashed=false`,
      orderBy: "createdTime desc",
      fields: "files(id, name, createdTime, modifiedTime, size)",
    });

    return response.result.files || [];
  } catch (error) {
    console.error("Error listing backups:", error);
    throw error;
  }
}

async function decryptWithAny(encryptedData, candidates) {
  for (const key of candidates) {
    try {
      return { key, text: await decryptData(encryptedData, key) };
    } catch {
      // Not this key; the next one may fit.
    }
  }
  return null;
}

async function currentUserForRestore() {
  if (currentUser || !accessToken) return currentUser;
  try {
    currentUser = await fetchUserInfo(accessToken);
  } catch {
    // Only older backups need the account email, and it can be typed in.
  }
  return currentUser;
}

/**
 * Download and decrypt a backup from Google Drive. Throws the bare message
 * PASSPHRASE_REQUIRED when a passphrase is needed, and KEYSTORE_LOCKED when the
 * device keystore has to be unlocked first.
 * @returns {Promise<{data: Object, hasGuessableKey: boolean}>} hasGuessableKey
 *   when someone else could open the stored file too
 */
export async function restoreBackupFromGoogleDrive(fileId, passphrase = null) {
  const encryptedData = await downloadFromDrive(fileId);
  if (!isWholeEnvelope(encryptedData)) throw damagedFile();
  const user = passphrase ? null : await currentUserForRestore();
  const opened = await decryptWithAny(
    encryptedData,
    restoreKeyCandidates(passphrase, user),
  );
  if (!opened) {
    if (!passphrase) throw new Error("PASSPHRASE_REQUIRED");
    if (!(await isLockedWithPassphraseOnly(fileId))) {
      throw lockedByOlderVersion();
    }
    throw new Error(
      "That passphrase does not open this backup. Check it and try again. If you are sure of it, the file may be damaged: try another backup.",
    );
  }

  const data = JSON.parse(opened.text);
  if (!isEncryptedBackup(data)) {
    const hasGuessableKey =
      !passphrase || passphraseProblem(passphrase) !== null;
    return { data, hasGuessableKey };
  }
  // One older version locked the backup twice, the second time with a key kept
  // on the device under the same file name.
  const deviceKey = await getLocalKey(`${DRIVE_KEY_PREFIX}${opened.key}`);
  if (!deviceKey) {
    throw new Error(
      "The key for this older backup is only on the device that made it, so it cannot be opened here.",
    );
  }
  return {
    data: await decryptFromCloud(data, deviceKey, false),
    hasGuessableKey: false,
  };
}

/**
 * Delete a backup from Google Drive. Resolves only once Google confirms it.
 */
export const deleteBackupFromGoogleDrive = (fileId) =>
  confirmDeletion("Google Drive", async () => {
    try {
      await window.gapi.client.drive.files.delete({ fileId });
      return { ok: true };
    } catch (error) {
      // Google's client rejects with its response; anything else got no answer.
      if (!error?.status) throw error;
      const { status } = error;
      return { ok: false, status, isGone: status === 404 };
    }
  });

export default {
  initializeGoogleDrive,
  signInToGoogleDrive,
  signOutOfGoogleDrive,
  isSignedInToGoogleDrive,
  getCurrentUser,
  saveBackupToGoogleDrive,
  listBackupsFromGoogleDrive,
  restoreBackupFromGoogleDrive,
  deleteBackupFromGoogleDrive,
};
