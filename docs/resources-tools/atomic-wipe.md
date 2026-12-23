# Atomic Wipe

Atomic Wipe - "The Panic Button" - is a control that, after one confirmation, **permanently erases what Vet-Rate.org saved in this browser**: saved claims, statements, symptom logs, and app preferences. It lives inside [Backup Manager](backup-manager.md)'s Utilities section. Some things stay: see [What Stays](#what-stays).

!!! danger "This Cannot Be Undone"
Atomic Wipe clears localStorage, sessionStorage, cookies, IndexedDB (including local AI models and vector databases kept there), the site's offline caches, and unregisters service workers - then force-reloads the app without that data. There is **no recovery** after confirming, unless you downloaded a backup beforehand.

!!! warning "Downloaded Files Stay"
Files you downloaded from the app, such as backups, the dossier and letters, are not deleted. They stay on your device and are not encrypted, so delete them yourself.

---

## Screenshots

![Atomic Wipe confirmation dialog listing the kinds of data that will be permanently deleted](../assets/images/screenshots/atomic-wipe/confirmation.png)
_The Atomic Wipe confirmation screen - it lists the main kinds of data that will be deleted and reminds you to export a backup first. This screen requires an explicit click to proceed; nothing is deleted by opening it._

---

## What Gets Deleted

- Saved conditions and claims data
- Documents in My Packet and the knowledge base
- Your profile and service history
- Your timeline
- Local AI models and vector databases, apart from model files your browser keeps (see [What Stays](#what-stays))
- Preferences and settings
- The site's offline caches
- The app's automatic copies and the copy saved before your last import

---

## What Stays

- Files you downloaded, saved or printed, such as backups, the dossier and letters. They stay wherever your browser saved them. They are not encrypted, so delete them yourself
- Backups in your own cloud storage, such as Google Drive
- Anything you already sent to an outside service
- Your browser's history and saved form entries
- Downloaded reference files and model files may stay in the browser until you clear this site's data and your browser's cached files in your browser settings.

---

## When to Use It

Atomic Wipe exists for privacy-sensitive situations:

- You're using a **shared or public computer** and want to remove what the site saved there before you leave. Downloaded files, browser history, and some cached and model files have to be removed separately (see [What Stays](#what-stays))
- You want a clean slate and are certain you don't need the current data
- You're troubleshooting and want to rule out corrupted local storage

Backup Manager's **"Clear All Data"** deletes the same data, after its own confirmation. Neither can be undone, so if you might want the data back, download a backup first - see [Backup Manager](backup-manager.md).

---

## How to Reach It

<div class="step-container">
<div class="step">
<strong>Open Backup Manager</strong> - "The Bunker," from the home page, header Tools menu, or Settings
</div>
<div class="step">
<strong>Scroll to Utilities</strong> - Atomic Wipe's trigger ("🔥 Clear Data") sits alongside storage stats and the restore-point control
</div>
<div class="step">
<strong>Read the confirmation screen carefully</strong> - It lists the main kinds of data that will be deleted and reminds you to export a backup first if you want to keep anything
</div>
<div class="step">
<strong>Confirm only if certain</strong> - There is no undo once you click "Confirm Wipe"
</div>
</div>

---

## Before You Wipe

!!! tip "Export First"
If there's any chance you'll want this data again, use **"Download Backup"** in [The Bunker](backup-manager.md) before wiping. The wipe also deletes the app's automatic copies, so only a downloaded file or a backup in your own cloud can bring the data back. The wipe doesn't delete the downloaded file and the file is not encrypted, so on a shared computer move it somewhere private.

---

## Important Disclaimer

!!! danger "Irreversible"
Atomic Wipe is intentionally difficult to trigger by accident (a confirmation screen with no default action) but, once confirmed, **is permanent**. Vet-Rate.org cannot recover your data after a wipe - it never had a copy to begin with.
