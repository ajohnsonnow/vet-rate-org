# Backup Manager (The Bunker)

Backup Manager - nicknamed **"The Bunker"** - is Vet-Rate.org's local data export and restore system.

!!! danger "Your Data Is Only in This Browser"
Vet-Rate.org has **no server-side account** and **no cloud storage by default**. Every claim, statement, symptom log, and saved condition lives only in your browser's local storage and IndexedDB. The app makes automatic copies, but in the same browser. If you clear your browser data, switch devices, or your browser's storage is corrupted, those go too, and **your data is gone unless you've downloaded a backup here or saved one to your own cloud.** Exporting a backup regularly is the single most important maintenance step in using this app.

---

## Screenshots

![Backup Manager main view with Export Backup and Import Backup sections](../assets/images/screenshots/backup-manager/overview.png)
_The Bunker's main view: export a backup file, or drag-and-drop a previous backup to restore._

![Backup Manager Utilities section showing storage stats, restore point, and Atomic Wipe trigger](../assets/images/screenshots/backup-manager/utilities.png)
_The Utilities section: storage stats, a one-click restore point, and the Atomic Wipe panic button._

---

## How to Use Backup Manager

<div class="step-container">
<div class="step">
<strong>Open Backup Manager</strong> - Home page "Support &amp; Resources," header Tools menu ("🏰 The Bunker"), or Settings &gt; Data Management
</div>
<div class="step">
<strong>Export a backup</strong> - Click "Download Backup" to download a JSON file with your claims, documents and settings. The file is **not encrypted**
</div>
<div class="step">
<strong>Store it somewhere safe</strong> - A private folder or a USB drive. For a copy in the cloud, use Google Drive Sync, which locks the backup with your passphrase. The file stays on your device until you delete it, even after you clear your data in the app
</div>
<div class="step">
<strong>Restore when needed</strong> - Drag a backup file into the Import section, review the comparison of what's in the file vs. what's on this device, then choose Merge or Replace All. Press "Reload Now" when you have read the result
</div>
</div>

---

## Merge vs. Replace All

When importing a backup, you choose how it interacts with data already on the device:

| Option              | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Merge New Items** | The default. Keeps your current data and display settings, and only adds items that don't already exist                                                                                                                                                                                                                                                                                                                                          |
| **Replace All**     | Uses the backup's version of each kind of item it holds (claims, statements, forms, ratings and so on, display settings too). Items of those kinds that are only on this device are removed. Documents and knowledge base entries that are only on this device stay, and so do kinds the backup doesn't hold. An empty list in the backup empties the same list on this device: before you confirm, the app names each one and how many items go |

A restore point of your _current_ data is automatically saved before either operation, so a bad import can be undone: press "Undo" right after it, or use "Restore Previous Data" in the Utilities section until your next import. If that restore point can't be saved, nothing is imported. If the page is closed partway, the app offers your earlier data back the next time it opens. After an import, the app lists what was added, kept and skipped. API keys, sign-ins and agreement to the Terms are never part of a backup.

---

## Automatic Copies

A couple of seconds after you change something, the app saves a copy of your work in this browser. It keeps the last ten, and one copy of your documents. This section lists them by date.

- **Restore** - opens the same last step as a backup file. Use it to bring back something you deleted
- **Delete automatic copies** - removes them all; what you have saved now stays, and a new copy is made after your next change

Deleting a claim doesn't remove it from copies made earlier. To remove it there too, delete the automatic copies. The copy from before your last import, and older copies left by earlier versions of the app, are not in this list; "Clear All Data" deletes them.

Some private windows, and browsers built into other apps, don't let the app keep documents or safety copies. The Backup Manager says so when you open it. There, automatic copies, undo and importing a backup don't work: open the app in a normal window of your usual browser instead.

---

## Utilities Section

- **View Storage Stats** - see how much local data the app is holding, broken down by key
- **Restore Previous Data** - available whenever a restore point exists (created automatically before an import). It puts back your data as it was at that date and time, so work you added since is removed too
- **Clear All Data** - deletes what the app saved in this browser, automatic copies and restore point included, after a confirmation. Some things stay, including downloaded files, cloud backups and browser history: see [What Stays](atomic-wipe.md#what-stays)
- **Atomic Wipe** - the panic-button control for the same delete; see [Atomic Wipe](atomic-wipe.md) for details

---

## Pro Tips

!!! tip "Backup Hygiene" - Export a backup **weekly** at minimum, and always before importing or clearing data - Your backup file is plain JSON - you can inspect it in any text editor - Backups transfer cleanly between computers and browsers

---

## Important Disclaimer

!!! warning "Local-Only by Design"
Your data is stored in your browser's local sandbox. Exporting a backup creates a file on your own computer that is not encrypted - Vet-Rate.org never sees, stores, or transmits this data. If you want an off-device copy without manually managing files, see [Cloud Sync Manager](cloud-sync-manager.md).
