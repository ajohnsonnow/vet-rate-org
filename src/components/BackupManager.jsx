/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Unauthorized copying, use, or distribution is strictly prohibited.
 * See src/COPYRIGHT.js for full license terms.
 *
 * Backup Manager - "The Bunker"
 * Complete data export/import system with drag-and-drop
 * Prevents catastrophic data loss from cache clearing
 */

import { useState, useRef, useEffect } from "react";
import ResponsiveModal from "./common/ResponsiveModal";
import {
  createFullBackup,
  downloadBackup,
  normalizeBackup,
  olderCopyLabels,
  parseBackupFile,
  validateBackup,
  getStorageStats,
  getRestorePoint,
} from "../utils/dataBackup";
import { getDataHash, markBackupCreated } from "../utils/dataPersistence";
import { downloadDossier, previewDossier } from "../utils/dossierExport";
import AutomaticCopiesSection from "./AutomaticCopiesSection";
import CloudSyncManager from "./CloudSyncManager";
import {
  BackupStatus,
  ImportModeSelector,
  LastBackupLine,
  RestoreBackupDialog,
  closeBackupScreen,
  undoLastRestore,
} from "./RestoreBackupDialog";
import AtomicWipe, {
  performFullDataWipe,
  FULL_DATA_DELETE_CONFIRM_TEXT,
} from "./AtomicWipe";
import DbqBrowser from "./DbqBrowser";
import { getCacheStats } from "../utils/dbqOfflineStorage";
import { canOpenDatabases } from "../utils/backupStores";
import { isRestoreRunning } from "../utils/restorePoint";
import useCloseLabel from "../hooks/useCloseLabel";
import { useOptionalLanguage } from "../contexts/LanguageContext";

// Handle export
async function handleExport(setStatus) {
  try {
    setStatus({ type: "info", message: "Preparing backup..." });

    const hash = getDataHash();
    const backup = await createFullBackup();
    downloadBackup(backup);

    // Mark that a backup was created to stop pulse animation
    markBackupCreated(hash);

    setStatus({
      type: "success",
      message:
        "✅ Backup downloaded. The file stays on this device and is not encrypted, so keep it somewhere private.",
      details: {
        items: backup.metadata.totalKeys,
        documents: backup.metadata.documents,
        date: new Date().toLocaleDateString(),
      },
      lists: [
        {
          title: "Also in the file, from an older copy on this device",
          items: olderCopyLabels(backup),
        },
      ],
    });
  } catch (error) {
    setStatus({
      type: "error",
      message: "❌ Export failed: " + error.message,
    });
  }
}

// Handle file selection - validate, then ask for confirmation before importing
async function handleFileSelect(file, setStatus, setPendingImport) {
  try {
    setStatus({ type: "info", message: "Reading backup file..." });

    const backup = await parseBackupFile(file);
    const validation = validateBackup(backup);

    if (!validation.success) {
      setStatus({
        type: "error",
        message: "❌ " + validation.message,
      });
      return;
    }

    setStatus(null);
    setPendingImport(normalizeBackup(backup));
  } catch (error) {
    setStatus({
      type: "error",
      message: "❌ Import failed: " + error.message,
    });
  }
}

// Drag and drop handlers
function handleDragOver(e, setIsDragging) {
  e.preventDefault();
  e.stopPropagation();
  setIsDragging(true);
}

function handleDragLeave(e, setIsDragging) {
  e.preventDefault();
  e.stopPropagation();
  setIsDragging(false);
}

function handleDrop(e, setIsDragging, onFileSelect, setStatus) {
  e.preventDefault();
  e.stopPropagation();
  setIsDragging(false);

  const files = e.dataTransfer.files;
  if (files.length > 0) {
    const file = files[0];
    if (file.type === "application/json" || file.name.endsWith(".json")) {
      onFileSelect(file);
    } else {
      setStatus({
        type: "error",
        message: "❌ Please drop in a valid JSON backup file.",
      });
    }
  }
}

// File input change handler
function handleFileInputChange(e, onFileSelect) {
  const file = e.target.files[0];
  // Otherwise choosing the same file again does nothing.
  e.target.value = "";
  if (file) {
    onFileSelect(file);
  }
}

// Decision B: same scope as the app's full "delete my data" (Atomic Wipe /
// VKBViewer's "Clear All Data") - performFullDataWipe() reuses that shared
// wipe rather than a Bunker-only subset, broadcasts to every open tab (both
// before clearing and after, to narrow the window another open tab could
// write through - see performFullDataWipe's own doc comment), and reloads
// instead of redirecting (Quick Exit already owns the decoy-redirect job).
async function handleClearData(setShowConfirmClear) {
  setShowConfirmClear(false);
  await performFullDataWipe(null, () => {
    // alert(), not a status message: the reload performFullDataWipe
    // triggers would carry any status state away before a veteran could
    // ever read it, and a silent reload here would look identical to a
    // real success.
    alert(
      "Some data may not have been fully deleted and could return after this reload. If this device is shared, clearing your browser's site data for this page is the more thorough option.",
    );
  });
}

function BunkerHeader({ onClose }) {
  const closeLabel = useCloseLabel();
  return (
    <div className="bg-gradient-to-r from-blue-600 to-blue-800 text-white p-6">
      <div className="flex justify-between items-start">
        <div>
          <h2 id="backup-manager-title" className="text-3xl font-bold mb-2">
            🏰 The Bunker{" "}
            <span className="px-1.5 py-0.5 bg-amber-700 text-white text-[10px] font-bold rounded align-middle">
              BETA
            </span>
          </h2>
          <p className="text-white">Your data is YOURS. Never lose it again.</p>
        </div>
        <button
          onClick={onClose}
          className="text-white hover:text-gray-200 text-2xl font-bold"
          aria-label={closeLabel}
          data-header-close
        >
          ×
        </button>
      </div>
    </div>
  );
}

function CloudSyncSection({ onOpenCloudSync }) {
  return (
    <div className="border-2 border-blue-400 dark:border-blue-600 rounded-lg p-6 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:justify-between mb-4">
        <div>
          <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-2">
            ☁️ Google Drive Sync
          </h3>
          <p className="text-gray-600 dark:text-gray-300">
            <strong>Encrypted backup to YOUR Google Drive.</strong> We never see
            your data.
          </p>
        </div>
        <button
          onClick={onOpenCloudSync}
          className="shrink-0 whitespace-nowrap bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-semibold transition-colors shadow-lg flex items-center gap-2"
        >
          <span>☁️</span> Connect Drive
        </button>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-lg p-4 mt-4">
        <h4 className="font-semibold text-gray-800 dark:text-white mb-2">
          Why Cloud Sync?
        </h4>
        <ul className="space-y-1 text-sm text-gray-600 dark:text-gray-300">
          <li>
            🔐 <strong>Your Cloud, Your Keys:</strong> Data goes to YOUR Google
            Drive, not ours
          </li>
          <li>
            🔑 <strong>Your Passphrase:</strong> Each backup is locked with a
            passphrase you choose. Nothing is uploaded until you press the
            backup button
          </li>
          <li>
            📱 <strong>Cross-Device:</strong> Start on desktop, continue on
            mobile
          </li>
          <li>
            🏠 <strong>Always Available:</strong> Access your claims from
            anywhere
          </li>
          <li>
            🆓 <strong>Free Storage:</strong> 15GB free with every Google
            account
          </li>
        </ul>
      </div>
    </div>
  );
}

function ExportSection({ onExport }) {
  return (
    <div className="border-2 border-green-300 dark:border-green-700 rounded-lg p-6 bg-green-50 dark:bg-green-900/20">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-2">
            📦 Export Your Data
          </h3>
          <p className="text-gray-600 dark:text-gray-300">
            Download a backup of your claims, documents, and settings.
          </p>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
            The file stays on your device until you delete it, even after you
            clear your data here, and it is not encrypted. Anyone who can open
            it can read it.
          </p>
        </div>
        <button
          onClick={onExport}
          className="bg-green-600 hover:bg-green-700 text-white px-6 py-3 rounded-lg font-semibold transition-colors shadow-lg"
        >
          Download Backup
        </button>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-lg p-4 mt-4">
        <h4 className="font-semibold text-gray-800 dark:text-white mb-2">
          What&apos;s Included:
        </h4>
        <ul className="space-y-1 text-sm text-gray-600 dark:text-gray-300">
          <li>✓ All saved claims and statements</li>
          <li>✓ Veteran profile and form data</li>
          <li>✓ Ratings and secondary conditions</li>
          <li>✓ Symptom log, pain maps, timeline and claim progress</li>
          <li>
            ✓ Documents in My Packet (the text and details read from them)
          </li>
          <li>✓ Display settings</li>
          <li>
            Not included: API keys, cloud sign-ins, and agreement to the Terms
          </li>
        </ul>
      </div>
    </div>
  );
}

async function handlePreviewDossier(setStatus) {
  const result = await previewDossier();
  if (!result.success) {
    setStatus({
      type: "error",
      message: "❌ Preview failed: " + result.error,
    });
  }
}

async function handleDownloadDossier(setStatus) {
  const result = await downloadDossier();
  if (result.success) {
    setStatus({
      type: "success",
      message: "✅ Dossier downloaded: " + result.filename,
    });
  } else {
    setStatus({
      type: "error",
      message: "❌ Export failed: " + result.error,
    });
  }
}

function DossierExportSection({ setStatus }) {
  return (
    <div className="border-2 border-purple-300 dark:border-purple-700 rounded-lg p-6 bg-purple-50 dark:bg-purple-900/20">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
        <div>
          <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-2">
            📋 Download Full Dossier (HTML)
          </h3>
          <p className="text-gray-600 dark:text-gray-300">
            Export your main records as a readable report you can open anywhere,
            forever. The file stays on your device and is not encrypted.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handlePreviewDossier(setStatus)}
            className="bg-purple-500 hover:bg-purple-600 text-white px-4 py-3 rounded-lg font-semibold transition-colors"
          >
            Preview
          </button>
          <button
            onClick={() => handleDownloadDossier(setStatus)}
            className="bg-purple-600 hover:bg-purple-700 text-white px-6 py-3 rounded-lg font-semibold transition-colors shadow-lg"
          >
            Download Dossier
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-lg p-4 mt-4">
        <h4 className="font-semibold text-gray-800 dark:text-white mb-2">
          Why Use This?
        </h4>
        <ul className="space-y-1 text-sm text-gray-600 dark:text-gray-300">
          <li>
            📄 <strong>Human Readable:</strong> Formatted report, not technical
            JSON
          </li>
          <li>
            🌐 <strong>Works Offline:</strong> Opens in any browser without
            internet
          </li>
          <li>
            🏛️ <strong>VSO Ready:</strong> Share with your Veterans Service
            Officer
          </li>
          <li>
            ♿ <strong>Printable:</strong> Print directly from your browser
          </li>
          <li>
            🔒 <strong>You Own It:</strong> Your data, independent of Vet-Rate
          </li>
        </ul>
      </div>
    </div>
  );
}

function DbqCacheStatsRow({ dbqCacheStats }) {
  if (!dbqCacheStats) return null;

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg p-4 mb-4 flex flex-wrap gap-4">
      <div className="flex items-center gap-2">
        <span className="text-2xl">💾</span>
        <div>
          <p className="text-sm font-semibold text-gray-800 dark:text-white">
            {dbqCacheStats.cachedCount} forms
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            saved offline
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-2xl">📦</span>
        <div>
          <p className="text-sm font-semibold text-gray-800 dark:text-white">
            {dbqCacheStats.totalSizeMB} MB
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            storage used
          </p>
        </div>
      </div>
    </div>
  );
}

function DbqLibrarySection({ dbqCacheStats, onOpenDbqBrowser }) {
  return (
    <div className="border-2 border-indigo-300 dark:border-indigo-700 rounded-lg p-6 bg-indigo-50 dark:bg-indigo-900/20">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
        <div>
          <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-2">
            📋 DBQ Library (Offline Forms)
          </h3>
          <p className="text-gray-600 dark:text-gray-300">
            Download Disability Benefits Questionnaires for offline access.
            Pre-fill your information before doctor visits.
          </p>
        </div>
        <button
          onClick={onOpenDbqBrowser}
          className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-lg font-semibold transition-colors shadow-lg flex items-center gap-2"
        >
          <span>📋</span> Open Library
        </button>
      </div>

      {/* DBQ Cache Stats */}
      <DbqCacheStatsRow dbqCacheStats={dbqCacheStats} />

      <div className="bg-white dark:bg-gray-800 rounded-lg p-4">
        <h4 className="font-semibold text-gray-800 dark:text-white mb-2">
          Features:
        </h4>
        <ul className="space-y-1 text-sm text-gray-600 dark:text-gray-300">
          <li>
            📱 <strong>Works Offline:</strong> Access forms without internet
          </li>
          <li>
            ✏️ <strong>Pre-Fill Drafts:</strong> Enter subjective info before
            appointments
          </li>
          <li>
            🔐 <strong>Secure Sharing:</strong> Download, encrypt, or AirDrop to
            doctor
          </li>
          <li>
            📋 <strong>69+ DBQs:</strong> All official VA questionnaires
            available
          </li>
          <li>
            ⚠️ <strong>Draft Watermarks:</strong> All pre-filled docs clearly
            marked
          </li>
        </ul>
      </div>
    </div>
  );
}

function ImportDropZone({
  isDragging,
  setIsDragging,
  onFileSelect,
  setStatus,
  fileInputRef,
}) {
  return (
    <div>
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => handleDragOver(e, setIsDragging)}
        onDragLeave={(e) => handleDragLeave(e, setIsDragging)}
        onDrop={(e) => handleDrop(e, setIsDragging, onFileSelect, setStatus)}
        className={`w-full border-4 border-dashed rounded-lg p-8 text-center transition-all ${
          isDragging
            ? "border-blue-600 bg-blue-100 dark:bg-blue-900/40"
            : "border-gray-300 dark:border-gray-600 hover:border-blue-400 dark:hover:border-blue-500"
        }`}
      >
        <span aria-hidden="true" className="block text-5xl mb-3">
          📂
        </span>
        <span className="block text-lg font-semibold text-gray-700 dark:text-gray-300 mb-2">
          {isDragging
            ? "Drop your backup file here!"
            : "Drag & Drop backup file here"}
        </span>
        <span className="block text-sm text-gray-600 dark:text-gray-300">
          or press to choose one (.json files only)
        </span>
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={(e) => handleFileInputChange(e, onFileSelect)}
        className="hidden"
      />
    </div>
  );
}

function ImportSection({
  importMode,
  setImportMode,
  isDragging,
  setIsDragging,
  onFileSelect,
  setStatus,
  fileInputRef,
}) {
  return (
    <div className="border-2 border-blue-300 dark:border-blue-700 rounded-lg p-6 bg-blue-50 dark:bg-blue-900/20">
      <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-2">
        📥 Import Backup
      </h3>
      <p className="text-gray-600 dark:text-gray-300 mb-4">
        Restore your data from a backup file (works on any device).
      </p>

      <ImportModeSelector
        importMode={importMode}
        setImportMode={setImportMode}
      />

      <ImportDropZone
        isDragging={isDragging}
        setIsDragging={setIsDragging}
        onFileSelect={onFileSelect}
        setStatus={setStatus}
        fileInputRef={fileInputRef}
      />
    </div>
  );
}

function StorageStatsPanel({ showStats, setShowStats }) {
  const closeStatsLabel = useCloseLabel("closeStats", "Close Stats");
  if (!showStats) return null;

  return (
    <div className="mt-4 bg-gray-100 dark:bg-gray-900 rounded-lg p-4">
      <h4 className="font-semibold text-gray-800 dark:text-white mb-3">
        Storage Statistics:
      </h4>
      <div className="grid grid-cols-2 gap-4 mb-4">
        <div>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Total Keys:
          </p>
          <p className="text-lg font-bold text-gray-800 dark:text-white">
            {showStats.totalKeys}
          </p>
        </div>
        <div>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Total Size:
          </p>
          <p className="text-lg font-bold text-gray-800 dark:text-white">
            {showStats.totalSizeKB} KB
          </p>
        </div>
      </div>

      <div className="max-h-48 overflow-y-auto">
        <h5 className="font-semibold text-sm text-gray-700 dark:text-gray-300 mb-2">
          Breakdown by Key:
        </h5>
        <div className="space-y-1">
          {showStats.keys.map((item) => (
            <div
              key={item.key}
              className="flex justify-between text-xs text-gray-600 dark:text-gray-400"
            >
              <span className="truncate flex-1">{item.key}</span>
              <span className="font-mono ml-2">{item.sizeKB} KB</span>
            </div>
          ))}
        </div>
      </div>

      <button
        onClick={() => setShowStats(false)}
        className="mt-4 text-sm text-blue-600 dark:text-blue-400 hover:underline"
      >
        {closeStatsLabel}
      </button>
    </div>
  );
}

const FILES_MAY_STAY =
  "Downloaded reference files and model files may stay in the browser until you clear this site's data and your browser's cached files in your browser settings.";

const PRIVATE_WINDOW_NOTE =
  "In Chrome and Edge, a private window throws away what the site saved there when you close all private windows; in Safari, when you close the tab. Download a backup first if you want to keep your work.";

function UtilitiesSection({
  restorePoint,
  showStats,
  setShowStats,
  setShowConfirmRestore,
  setShowConfirmClear,
}) {
  const t = useOptionalLanguage()?.t;
  return (
    <div className="border-2 border-gray-300 dark:border-gray-600 rounded-lg p-6">
      <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-4">
        🔧 Utilities
      </h3>

      <div className="flex gap-4 flex-wrap">
        <button
          onClick={() => setShowStats(getStorageStats())}
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition-colors"
        >
          {t?.("common", "viewStorageStats") ?? "View Storage Stats"}
        </button>

        {restorePoint && (
          <button
            onClick={() => setShowConfirmRestore(true)}
            className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg transition-colors"
          >
            Restore Previous Data
          </button>
        )}

        <button
          onClick={() => setShowConfirmClear(true)}
          className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg transition-colors"
        >
          Clear All Data
        </button>

        <AtomicWipe compact />
      </div>

      <div
        data-testid="leaving-and-erasing"
        className="mt-3 space-y-2 text-sm text-gray-600 dark:text-gray-400"
      >
        <p>
          Quick Exit leaves this site fast, but it does not erase your saved
          information or downloaded files, or clear your browser history. Other
          tabs open on this site stay open.
        </p>
        <p>
          Clear All Data erases what this site saved in this browser.{" "}
          {FILES_MAY_STAY} Downloaded files stay wherever your browser saved
          them.
        </p>
        <p>{PRIVATE_WINDOW_NOTE}</p>
      </div>

      {restorePoint && (
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
          A restore point from before your last import is available (saved{" "}
          {new Date(restorePoint.savedAt).toLocaleString()}).
        </p>
      )}

      {/* Storage Stats Display */}
      <StorageStatsPanel showStats={showStats} setShowStats={setShowStats} />
    </div>
  );
}

function NoCopiesNotice() {
  return (
    <div
      role="status"
      className="rounded-lg border-2 border-amber-600 bg-amber-50 p-4 text-amber-900 dark:border-amber-500 dark:bg-amber-900/30 dark:text-amber-100"
    >
      <p className="font-semibold">
        This browser does not let the app keep documents or safety copies.
      </p>
      <p className="mt-2 text-sm">
        This happens in some private windows and in browsers built into other
        apps. Nothing here can be undone, so importing a backup does not work
        here. Open Vet-Rate in a normal window of your usual browser to import a
        backup or to see your automatic copies.
      </p>
    </div>
  );
}

function BunkerInfoBox() {
  return (
    <div className="bg-yellow-50 dark:bg-yellow-900/20 border-l-4 border-yellow-400 p-4 rounded">
      <h4 className="font-bold text-yellow-800 dark:text-yellow-300 mb-2">
        💡 Pro Tips:
      </h4>
      <ul className="space-y-1 text-sm text-yellow-700 dark:text-yellow-300">
        <li>• Export your data regularly (weekly recommended)</li>
        <li>
          • For a copy in the cloud, use Google Drive Sync above. It locks the
          backup with your passphrase; a downloaded file is not encrypted
        </li>
        <li>• You can transfer backups between computers and browsers</li>
        <li>
          • Your backup file is plain JSON - you can inspect it in any text
          editor, and so can anyone else who gets the file
        </li>
      </ul>
    </div>
  );
}

function ConfirmRestoreDialog({
  showConfirmRestore,
  restorePoint,
  setShowConfirmRestore,
  setStatus,
}) {
  if (!showConfirmRestore || !restorePoint) return null;
  const savedAt = new Date(restorePoint.savedAt).toLocaleString();

  return (
    <ResponsiveModal
      isOpen
      onClose={() => setShowConfirmRestore(false)}
      size="sm"
      zIndex={70}
      labelledBy="backup-restore-confirm-title"
      footer={
        <div className="flex gap-4">
          <button
            onClick={() => setShowConfirmRestore(false)}
            className="flex-1 bg-gray-200 text-gray-800 hover:bg-gray-300 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600 px-4 py-2 rounded-lg font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              setShowConfirmRestore(false);
              undoLastRestore(setStatus);
            }}
            className="flex-1 bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg font-semibold transition-colors"
          >
            Restore Previous Data
          </button>
        </div>
      }
    >
      <h3
        id="backup-restore-confirm-title"
        className="text-xl font-bold text-gray-800 dark:text-white mb-4"
      >
        ↩️ Restore Previous Data?
      </h3>
      <p className="text-gray-700 dark:text-gray-300 mb-4">
        This puts your data back the way it was on {savedAt}, right before your
        last import.
      </p>
      <p className="text-gray-700 dark:text-gray-300 font-semibold">
        Anything you added or changed after {savedAt} is removed, not only what
        that import brought in. To keep a copy of it, download a backup first.
      </p>
    </ResponsiveModal>
  );
}

function ConfirmClearDialog({ showConfirmClear, setShowConfirmClear }) {
  if (!showConfirmClear) return null;

  return (
    <ResponsiveModal
      isOpen
      onClose={() => setShowConfirmClear(false)}
      size="sm"
      zIndex={70}
      labelledBy="backup-clear-title"
      footer={
        <div className="flex gap-4">
          <button
            onClick={() => setShowConfirmClear(false)}
            className="flex-1 bg-gray-200 text-gray-800 hover:bg-gray-300 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600 px-4 py-2 rounded-lg font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => handleClearData(setShowConfirmClear)}
            className="flex-1 bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg font-semibold transition-colors"
          >
            Yes, Clear All Data
          </button>
        </div>
      }
    >
      <h3
        id="backup-clear-title"
        className="text-xl font-bold text-red-600 dark:text-red-400 mb-4"
      >
        ⚠️ Clear All Data?
      </h3>
      <p className="text-gray-700 dark:text-gray-300 mb-4">
        {FULL_DATA_DELETE_CONFIRM_TEXT}
      </p>
      <p className="text-gray-700 dark:text-gray-300 font-semibold">
        Export a backup first if you may want this data again.
      </p>
    </ResponsiveModal>
  );
}

function BunkerModalBody({
  status,
  dbqCacheStats,
  onOpenCloudSync,
  onExport,
  setStatus,
  onOpenDbqBrowser,
  importMode,
  setImportMode,
  isDragging,
  setIsDragging,
  onFileSelect,
  fileInputRef,
  setPendingImport,
  canSaveCopies,
  restorePoint,
  showStats,
  setShowStats,
  setShowConfirmRestore,
  setShowConfirmClear,
}) {
  return (
    <div className="space-y-6 text-gray-700 dark:text-gray-300">
      <BackupStatus status={status} setStatus={setStatus} />
      <LastBackupLine />
      {canSaveCopies === false && <NoCopiesNotice />}

      {/* Cloud Sync Section - "The Off-Site Bunker" */}
      <CloudSyncSection onOpenCloudSync={onOpenCloudSync} />

      {/* Export Section */}
      <ExportSection onExport={onExport} />

      {/* Dossier Export Section - "The Bus Factor" */}
      <DossierExportSection setStatus={setStatus} />

      {/* DBQ Library Section - Offline Forms */}
      <DbqLibrarySection
        dbqCacheStats={dbqCacheStats}
        onOpenDbqBrowser={onOpenDbqBrowser}
      />

      {/* Import Section */}
      <ImportSection
        importMode={importMode}
        setImportMode={setImportMode}
        isDragging={isDragging}
        setIsDragging={setIsDragging}
        onFileSelect={onFileSelect}
        setStatus={setStatus}
        fileInputRef={fileInputRef}
      />

      {canSaveCopies && (
        <AutomaticCopiesSection
          setStatus={setStatus}
          setPendingImport={setPendingImport}
        />
      )}

      {/* Utilities Section */}
      <UtilitiesSection
        restorePoint={restorePoint}
        showStats={showStats}
        setShowStats={setShowStats}
        setShowConfirmRestore={setShowConfirmRestore}
        setShowConfirmClear={setShowConfirmClear}
      />

      {/* Info Box */}
      <BunkerInfoBox />
    </div>
  );
}

async function handleCloseDbqBrowser(setShowDbqBrowser, setDbqCacheStats) {
  setShowDbqBrowser(false);
  // Refresh DBQ cache stats when closing
  try {
    const stats = await getCacheStats();
    setDbqCacheStats(stats);
  } catch (e) {
    console.error("Error refreshing DBQ stats:", e);
  }
}

function BunkerDialogs({
  pendingImport,
  importMode,
  setImportMode,
  offerMode,
  setPendingImport,
  setStatus,
  showConfirmRestore,
  restorePoint,
  setShowConfirmRestore,
  showConfirmClear,
  setShowConfirmClear,
  showCloudSync,
  setShowCloudSync,
  showDbqBrowser,
  setShowDbqBrowser,
  setDbqCacheStats,
}) {
  return (
    <>
      {/* Confirm Import Dialog */}
      <RestoreBackupDialog
        pendingImport={pendingImport}
        importMode={importMode}
        setImportMode={offerMode ? setImportMode : null}
        setPendingImport={setPendingImport}
        setStatus={setStatus}
      />

      {/* Confirm Restore Previous Data Dialog */}
      <ConfirmRestoreDialog
        showConfirmRestore={showConfirmRestore}
        restorePoint={restorePoint}
        setShowConfirmRestore={setShowConfirmRestore}
        setStatus={setStatus}
      />

      {/* Confirm Clear Dialog */}
      <ConfirmClearDialog
        showConfirmClear={showConfirmClear}
        setShowConfirmClear={setShowConfirmClear}
      />

      {/* Cloud Sync Modal */}
      {showCloudSync && (
        <CloudSyncManager onClose={() => setShowCloudSync(false)} />
      )}

      {/* DBQ Browser Modal */}
      {showDbqBrowser && (
        <DbqBrowser
          onClose={() =>
            handleCloseDbqBrowser(setShowDbqBrowser, setDbqCacheStats)
          }
        />
      )}
    </>
  );
}

// null until the browser has answered
function useCanSaveCopies() {
  const [canSaveCopies, setCanSaveCopies] = useState(null);
  useEffect(() => {
    canOpenDatabases().then(setCanSaveCopies);
  }, []);
  return canSaveCopies;
}

function useRestorePoint(status, canSaveCopies) {
  const [restorePoint, setRestorePoint] = useState(null);
  // Not while one is running: reading the saved copy can take a while.
  useEffect(() => {
    if (canSaveCopies && !isRestoreRunning()) {
      getRestorePoint().then(setRestorePoint);
    }
  }, [status, canSaveCopies]);
  return restorePoint;
}

export default function BackupManager({ onClose, file = null }) {
  const [isDragging, setIsDragging] = useState(false);
  const [status, setStatus] = useState(null); // { type: 'success'|'error'|'info', message: '', details: {} }
  const [showStats, setShowStats] = useState(false);
  const [showConfirmClear, setShowConfirmClear] = useState(false);
  const [showDbqBrowser, setShowDbqBrowser] = useState(false);
  const [dbqCacheStats, setDbqCacheStats] = useState(null);
  const [pendingImport, setPendingImport] = useState(null); // parsed backup awaiting confirmation
  const canSaveCopies = useCanSaveCopies();
  const restorePoint = useRestorePoint(status, canSaveCopies);
  const [showConfirmRestore, setShowConfirmRestore] = useState(false);

  // Load DBQ cache stats on mount
  useEffect(() => {
    getCacheStats().then(setDbqCacheStats, (e) =>
      console.error("Error loading DBQ stats:", e),
    );
  }, []);

  const [showCloudSync, setShowCloudSync] = useState(false);
  const [importMode, setImportMode] = useState("merge"); // 'replace' or 'merge'
  const fileInputRef = useRef(null);

  const close = closeBackupScreen(onClose);

  const onFileSelect = (chosen) =>
    handleFileSelect(chosen, setStatus, setPendingImport);
  useEffect(() => {
    if (file) handleFileSelect(file, setStatus, setPendingImport);
  }, [file]);

  return (
    <>
      <ResponsiveModal
        isOpen
        onClose={close}
        size="xl"
        labelledBy="backup-manager-title"
        header={<BunkerHeader onClose={close} />}
      >
        <BunkerModalBody
          status={status}
          dbqCacheStats={dbqCacheStats}
          onOpenCloudSync={() => setShowCloudSync(true)}
          onExport={() => handleExport(setStatus)}
          setStatus={setStatus}
          onOpenDbqBrowser={() => setShowDbqBrowser(true)}
          importMode={importMode}
          setImportMode={setImportMode}
          isDragging={isDragging}
          setIsDragging={setIsDragging}
          onFileSelect={onFileSelect}
          fileInputRef={fileInputRef}
          setPendingImport={setPendingImport}
          canSaveCopies={canSaveCopies}
          restorePoint={restorePoint}
          showStats={showStats}
          setShowStats={setShowStats}
          setShowConfirmRestore={setShowConfirmRestore}
          setShowConfirmClear={setShowConfirmClear}
        />
      </ResponsiveModal>

      <BunkerDialogs
        pendingImport={pendingImport}
        importMode={importMode}
        setImportMode={setImportMode}
        offerMode={Boolean(file) || pendingImport?.isAutomaticCopy}
        setPendingImport={setPendingImport}
        setStatus={setStatus}
        showConfirmRestore={showConfirmRestore}
        restorePoint={restorePoint}
        setShowConfirmRestore={setShowConfirmRestore}
        showConfirmClear={showConfirmClear}
        setShowConfirmClear={setShowConfirmClear}
        showCloudSync={showCloudSync}
        setShowCloudSync={setShowCloudSync}
        showDbqBrowser={showDbqBrowser}
        setShowDbqBrowser={setShowDbqBrowser}
        setDbqCacheStats={setDbqCacheStats}
      />
    </>
  );
}
