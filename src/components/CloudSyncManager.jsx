/**
 * Vet-Rate.org - Cloud Sync Manager Component
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * "The Off-Site Bunker" - Google Drive backup interface
 */

import { useState, useEffect } from "react";
import ResponsiveModal from "./common/ResponsiveModal";
import HeaderCloseSlot from "./common/HeaderCloseSlot";
import ToolCardButton from "./ToolCardButton";
import {
  initializeGoogleDrive,
  signInToGoogleDrive,
  signOutOfGoogleDrive,
  isSignedInToGoogleDrive,
  saveBackupToGoogleDrive,
  listBackupsFromGoogleDrive,
  restoreBackupFromGoogleDrive,
  deleteBackupFromGoogleDrive,
  passphraseProblem,
} from "../utils/cloudSync";
import {
  createFullBackup,
  normalizeBackup,
  validateBackup,
} from "../utils/dataBackup";
import { getDataHash, markBackupCreated } from "../utils/dataPersistence";
import { NewPassphraseFields, PassphraseRestoreModal } from "./CloudPassphrase";
import {
  BackupStatus,
  LastBackupLine,
  RestoreBackupDialog,
  closeBackupScreen,
} from "./RestoreBackupDialog";
import useCloseLabel from "../hooks/useCloseLabel";

const CloudSyncHeader = ({ onClose }) => {
  const closeLabel = useCloseLabel();
  return (
    <div className="bg-gradient-to-r from-green-600 to-emerald-600 px-6 py-4">
      <HeaderCloseSlot
        close={
          <button
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center text-white hover:text-green-200 transition-colors text-2xl font-bold"
            aria-label={closeLabel}
          >
            ×
          </button>
        }
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="text-3xl">☁️</div>
          <div className="min-w-0">
            <h1 id="cloud-sync-title" className="text-xl font-bold text-white">
              The Off-Site Bunker
            </h1>
            <p className="text-green-100 text-sm">
              Secure cloud backup with YOUR Google Drive
            </p>
          </div>
        </div>
      </HeaderCloseSlot>
    </div>
  );
};

const CloudSyncExplainer = () => (
  <div className="bg-gradient-to-r from-blue-500/10 to-green-500/10 border border-blue-400/30 rounded-lg p-6 mb-6">
    <div className="flex items-start gap-4">
      <div className="text-4xl">🛡️</div>
      <div>
        <h2 className="text-xl font-bold text-blue-300 mb-2">
          Your Data, Your Cloud, Zero Liability{" "}
          <span className="px-1.5 py-0.5 bg-amber-700 text-white text-[10px] font-bold rounded align-middle">
            BETA
          </span>
        </h2>
        <ul className="space-y-2 text-gray-300 text-sm">
          <li className="flex items-start gap-2">
            <span className="text-green-400">✓</span>
            <span>
              Backups are locked with a passphrase you choose, then saved to{" "}
              <strong>YOUR</strong> Google Drive
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-green-400">✓</span>
            <span>
              We never see your data-it goes directly from your browser to your
              cloud
            </span>
          </li>
          <li className="flex items-start gap-2">
            <span className="text-green-400">✓</span>
            <span>
              If your computer dies, you can restore on another one with that
              passphrase
            </span>
          </li>
        </ul>
      </div>
    </div>
  </div>
);

const NotInitializedWarning = ({ status, error }) => (
  <div className="bg-red-500/10 border border-red-400/30 rounded-lg p-6 mb-6">
    <h3 className="text-red-300 font-bold mb-2">⚠️ Google Drive Not Ready</h3>
    <p className="text-gray-300 text-sm mb-2">
      {status || "Google Drive did not start."}
    </p>
    {error && <p className="text-red-400 text-sm mb-2">Error: {error}</p>}
    <p className="text-gray-400 text-xs mt-3">
      If this persists, try refreshing the page or check browser console for
      errors.
    </p>
  </div>
);

const SignInSection = ({ onSignIn, isLoading, error }) => (
  <div className="text-center py-8">
    <div className="text-6xl mb-4">🔐</div>
    <h3 className="text-2xl font-bold text-white mb-3">
      Connect Your Google Drive
    </h3>
    <p className="text-gray-300 mb-6">
      Sign in with Google to start backing up your claim data securely.
    </p>
    {error && (
      <p role="alert" className="text-red-300 text-sm mb-4">
        ⚠️ {error}
      </p>
    )}
    <button
      onClick={onSignIn}
      disabled={isLoading}
      className="px-6 py-3 bg-white hover:bg-gray-100 text-gray-800 font-semibold rounded-lg shadow-lg transition-colors flex items-center gap-3 mx-auto disabled:opacity-50"
    >
      <svg className="w-6 h-6" viewBox="0 0 24 24">
        <path
          fill="#4285F4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        />
        <path
          fill="#34A853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        />
        <path
          fill="#EA4335"
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        />
      </svg>
      Sign in with Google
    </button>
  </div>
);

const UserInfoCard = ({ userInfo, onSignOut }) => (
  <div className="bg-gray-800 border border-gray-700 rounded-lg p-4 flex items-center justify-between">
    <div className="flex items-center gap-3">
      {userInfo.imageUrl && (
        <img
          src={userInfo.imageUrl}
          alt={userInfo.name}
          className="w-10 h-10 rounded-full"
        />
      )}
      <div>
        <p className="text-white font-semibold">{userInfo.name}</p>
        <p className="text-sm text-gray-400">{userInfo.email}</p>
      </div>
    </div>
    <button
      onClick={onSignOut}
      className="px-3 py-1 bg-gray-700 hover:bg-gray-600 text-white text-sm rounded transition-colors"
    >
      Sign Out
    </button>
  </div>
);

const BackupListItem = ({
  backup,
  isLoading,
  onRestore,
  onDelete,
  formatDate,
  formatFileSize,
}) => (
  <div className="bg-gray-900 border border-gray-700 rounded-lg p-4">
    <div className="flex items-start justify-between mb-2">
      <div className="flex-1">
        <p className="text-white font-medium text-sm mb-1">{backup.name}</p>
        <p className="text-xs text-gray-400">
          Created: {formatDate(backup.createdTime)}
        </p>
        <p className="text-xs text-gray-400">
          Size: {formatFileSize(backup.size)}
        </p>
      </div>
      <div className="flex gap-2">
        <button
          onClick={() => onRestore(backup)}
          disabled={isLoading}
          className="px-3 py-1 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-600 text-white text-xs rounded transition-colors"
        >
          Restore
        </button>
        <button
          onClick={() => onDelete(backup.id, backup.name)}
          disabled={isLoading}
          className="px-3 py-1 bg-red-600 hover:bg-red-500 disabled:bg-gray-600 text-white text-xs rounded transition-colors"
        >
          Delete
        </button>
      </div>
    </div>
  </div>
);

const BackupList = ({
  backups,
  isLoading,
  onRefresh,
  onRestore,
  onDelete,
  formatDate,
  formatFileSize,
}) => (
  <div className="bg-gray-800 border border-gray-700 rounded-lg p-6">
    <div className="flex items-center justify-between mb-4">
      <h3 className="text-lg font-bold text-white">
        Your Backups ({backups.length})
      </h3>
      <button
        onClick={onRefresh}
        disabled={isLoading}
        className="px-3 py-1 bg-gray-700 hover:bg-gray-600 text-white text-sm rounded transition-colors"
      >
        🔄 Refresh
      </button>
    </div>

    {backups.length === 0 ? (
      <p className="text-gray-400 text-center py-8">
        No backups yet. Create your first backup above.
      </p>
    ) : (
      <div className="space-y-3 max-h-96 overflow-y-auto">
        {backups.map((backup) => (
          <BackupListItem
            key={backup.id}
            backup={backup}
            isLoading={isLoading}
            onRestore={onRestore}
            onDelete={onDelete}
            formatDate={formatDate}
            formatFileSize={formatFileSize}
          />
        ))}
      </div>
    )}
  </div>
);

const SignedInPanel = ({
  userInfo,
  onSignOut,
  newPassphrase,
  restoreStatus,
  setRestoreStatus,
  onCreateBackup,
  isLoading,
  status,
  error,
  backups,
  onRefresh,
  onRestore,
  onDelete,
  formatDate,
  formatFileSize,
}) => (
  <div className="space-y-6">
    {userInfo && <UserInfoCard userInfo={userInfo} onSignOut={onSignOut} />}

    <div className="bg-gray-800 border border-gray-700 rounded-lg p-4 space-y-3 text-gray-200">
      <LastBackupLine />
      <NewPassphraseFields {...newPassphrase} />
    </div>

    <ToolCardButton
      className="w-full"
      type="button"
      onClick={onCreateBackup}
      disabled={isLoading}
    >
      <span className="text-2xl">💾</span>
      <span>{isLoading ? "Creating Backup..." : "Create New Backup Now"}</span>
    </ToolCardButton>

    {status && (
      <div
        role="status"
        className="bg-blue-500/10 border border-blue-400/30 rounded-lg p-3"
      >
        <p className="text-blue-300 text-sm">{status}</p>
      </div>
    )}

    {error && (
      <div
        role="alert"
        className="bg-red-500/10 border border-red-400/30 rounded-lg p-3"
      >
        <p className="text-red-300 text-sm">⚠️ {error}</p>
      </div>
    )}

    <BackupStatus status={restoreStatus} setStatus={setRestoreStatus} />

    <BackupList
      backups={backups}
      isLoading={isLoading}
      onRefresh={onRefresh}
      onRestore={onRestore}
      onDelete={onDelete}
      formatDate={formatDate}
      formatFileSize={formatFileSize}
    />
  </div>
);

const formatFileSize = (bytes) => {
  if (!bytes) return "N/A";
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(2)} MB`;
};

const formatDate = (isoString) => new Date(isoString).toLocaleString();

const KEYSTORE_LOCKED_HELP =
  "This older backup also needs the key kept on this device, and that key is locked. Unlock it in Multi-Cloud Backup, then try again.";

const createDeleteHandler =
  ({ setIsLoading, setError, setStatus, loadBackups }) =>
  async (fileId, fileName) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete this backup?\n\n"${fileName}"\n\nThis cannot be undone.`,
    );

    if (!confirmed) return;

    try {
      setIsLoading(true);
      setError(null);
      await deleteBackupFromGoogleDrive(fileId);
      setStatus(`✅ Deleted: ${fileName}`);
      await loadBackups();
    } catch (err) {
      setError("Failed to delete backup: " + err.message);
    } finally {
      setIsLoading(false);
    }
  };

// Download and open a backup, then hand it to the restore dialog.
const useOpenBackup = ({ setIsLoading, setError, setStatus }) => {
  const [lockedBackup, setLockedBackup] = useState(null);
  const [pendingImport, setPendingImport] = useState(null);

  const handleRestoreBackup = async (backup, restorePassphrase = null) => {
    try {
      setIsLoading(true);
      setError(null);
      setStatus("Downloading and opening the backup...");
      const { data, hasGuessableKey } = await restoreBackupFromGoogleDrive(
        backup.id,
        restorePassphrase,
      );
      const validation = validateBackup(data);
      if (!validation.success) throw new Error(validation.message);
      setPendingImport({ ...normalizeBackup(data), hasGuessableKey });
    } catch (err) {
      if (err.message === "PASSPHRASE_REQUIRED") {
        setLockedBackup(backup);
      } else {
        setError(
          "Failed to open backup: " +
            (err.message === "KEYSTORE_LOCKED"
              ? KEYSTORE_LOCKED_HELP
              : err.message),
        );
      }
    } finally {
      setStatus("");
      setIsLoading(false);
    }
  };

  return {
    lockedBackup,
    setLockedBackup,
    pendingImport,
    setPendingImport,
    handleRestoreBackup,
  };
};

// Mutating backup actions (create/open/delete), split out of useCloudSync
// purely to keep that hook under the line-count limit.
const useBackupActions = ({
  setIsLoading,
  setError,
  setStatus,
  loadBackups,
}) => {
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");

  const handleCreateBackup = async () => {
    const problem = passphraseProblem(passphrase, confirmPassphrase);
    if (problem) {
      setStatus("");
      setError(problem);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      setStatus("Encrypting, uploading and checking the backup...");
      const hash = getDataHash();
      const { fileName } = await saveBackupToGoogleDrive(
        await createFullBackup(),
        passphrase,
      );
      markBackupCreated(hash);
      setPassphrase("");
      setConfirmPassphrase("");
      await loadBackups();
      setStatus(
        `✅ Backup saved, and the copy in Google Drive was checked: ${fileName}`,
      );
    } catch (err) {
      setError("Failed to create backup: " + err.message);
      setStatus("");
    } finally {
      setIsLoading(false);
    }
  };

  const restore = useOpenBackup({ setIsLoading, setError, setStatus });

  const handleDeleteBackup = createDeleteHandler({
    setIsLoading,
    setError,
    setStatus,
    loadBackups,
  });

  return {
    newPassphrase: {
      passphrase,
      setPassphrase,
      confirmPassphrase,
      setConfirmPassphrase,
    },
    ...restore,
    handleCreateBackup,
    handleDeleteBackup,
  };
};

// Loads Google's scripts and starts the Drive client when the screen opens.
// Split out of useCloudSync purely to keep that hook under the line-count
// limit.
const useGoogleDriveInit = ({
  setIsInitialized,
  setIsSignedIn,
  setStatus,
  setError,
  loadBackups,
}) => {
  useEffect(() => {
    const initializeDrive = async () => {
      try {
        setStatus("Initializing Google Drive...");
        await initializeGoogleDrive();
        setIsInitialized(true);
        setStatus("");
        if (isSignedInToGoogleDrive()) {
          setIsSignedIn(true);
          await loadBackups();
        }
      } catch (err) {
        setStatus("");
        setError("Failed to initialize Google Drive: " + err.message);
        console.error(err);
      }
    };

    initializeDrive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
};

// Sign in and out, split out of useCloudSync purely to keep that hook under
// the line-count limit.
const useDriveSession = ({
  setIsSignedIn,
  setBackups,
  setIsLoading,
  setError,
  setStatus,
  loadBackups,
}) => {
  const [userInfo, setUserInfo] = useState(null);

  const handleSignIn = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const user = await signInToGoogleDrive();
      setUserInfo(user);
      setIsSignedIn(true);
      setStatus("✅ Connected to Google Drive");

      // Load existing backups
      await loadBackups();
    } catch (err) {
      setError("Failed to sign in to Google Drive. " + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutOfGoogleDrive();
      setIsSignedIn(false);
      setUserInfo(null);
      setBackups([]);
      setStatus("Signed out of Google Drive");
    } catch (err) {
      setError("Failed to sign out: " + err.message);
    }
  };

  return { userInfo, handleSignIn, handleSignOut };
};

// Owns all Google Drive connection + backup state so CloudSyncManager
// itself stays a thin render layer.
const useCloudSync = () => {
  const [isInitialized, setIsInitialized] = useState(false);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [backups, setBackups] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState(null);

  const loadBackups = async () => {
    try {
      setIsLoading(true);
      const files = await listBackupsFromGoogleDrive();
      setBackups(files);
    } catch (err) {
      setError("Failed to load backups: " + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  useGoogleDriveInit({
    setIsInitialized,
    setIsSignedIn,
    setStatus,
    setError,
    loadBackups,
  });

  const session = useDriveSession({
    setIsSignedIn,
    setBackups,
    setIsLoading,
    setError,
    setStatus,
    loadBackups,
  });

  const backupActions = useBackupActions({
    setIsLoading,
    setError,
    setStatus,
    loadBackups,
  });

  return {
    isInitialized,
    isSignedIn,
    backups,
    isLoading,
    status,
    error,
    loadBackups,
    ...session,
    ...backupActions,
  };
};

const CloudRestoreSteps = ({ sync, setRestoreStatus }) => {
  const [restorePassphrase, setRestorePassphrase] = useState("");
  const [importMode, setImportMode] = useState("merge");

  const closePassphrase = () => {
    sync.setLockedBackup(null);
    setRestorePassphrase("");
  };

  return (
    <>
      <PassphraseRestoreModal
        isOpen={sync.lockedBackup !== null}
        restorePassphrase={restorePassphrase}
        setRestorePassphrase={setRestorePassphrase}
        onCancel={closePassphrase}
        onSubmit={() => {
          closePassphrase();
          sync.handleRestoreBackup(sync.lockedBackup, restorePassphrase);
        }}
      />
      <RestoreBackupDialog
        pendingImport={sync.pendingImport}
        setPendingImport={sync.setPendingImport}
        importMode={importMode}
        setImportMode={setImportMode}
        setStatus={setRestoreStatus}
      />
    </>
  );
};

const CloudSyncManager = ({ onClose }) => {
  const sync = useCloudSync();
  const [restoreStatus, setRestoreStatus] = useState(null);
  const { isInitialized, isSignedIn, isLoading, status, error } = sync;
  const close = closeBackupScreen(onClose);

  return (
    <>
      <ResponsiveModal
        isOpen
        onClose={close}
        size="xl"
        zIndex={70}
        labelledBy="cloud-sync-title"
        className="bg-gradient-to-br from-gray-900 via-gray-800 to-gray-900 border border-green-500/30"
        header={<CloudSyncHeader onClose={close} />}
      >
        <div className="-mx-4 -my-4 p-6">
          <CloudSyncExplainer />

          {!isInitialized && (
            <NotInitializedWarning status={status} error={error} />
          )}

          {isInitialized && !isSignedIn && (
            <SignInSection
              onSignIn={sync.handleSignIn}
              isLoading={isLoading}
              error={error}
            />
          )}

          {isSignedIn && (
            <SignedInPanel
              userInfo={sync.userInfo}
              onSignOut={sync.handleSignOut}
              newPassphrase={sync.newPassphrase}
              restoreStatus={restoreStatus}
              setRestoreStatus={setRestoreStatus}
              onCreateBackup={sync.handleCreateBackup}
              isLoading={isLoading}
              status={status}
              error={error}
              backups={sync.backups}
              onRefresh={sync.loadBackups}
              onRestore={sync.handleRestoreBackup}
              onDelete={sync.handleDeleteBackup}
              formatDate={formatDate}
              formatFileSize={formatFileSize}
            />
          )}
        </div>
      </ResponsiveModal>
      <CloudRestoreSteps sync={sync} setRestoreStatus={setRestoreStatus} />
    </>
  );
};

export default CloudSyncManager;
