# Backup & Restore

Export your packet data and restore from backup files to protect your work.

---

## Why Backup?

Your My Packet data is stored locally in your browser. This means it can be lost if you:

- Clear browser cookies/data
- Reinstall your browser
- Switch to a different browser
- Use a different device
- Have browser/storage issues

The app also keeps [automatic copies](#automatic-copies), but in the same browser, so they are lost in the same way.

**Regular backups protect your work.**

---

## Creating a Backup

### Export Process

<div class="step-container">
<div class="step">
Open <strong>My Packet</strong>
</div>
<div class="step">
Click <strong>"Local Backup"</strong> in the toolbar at the top
</div>
<div class="step">
Your browser <strong>downloads</strong> a dated JSON file
</div>
</div>

"Local Backup" is greyed out until My Packet has a saved claim. **"Download Backup"** in the Backup Manager makes the same file at any time.

For more options - storage stats, restoring a previous session, or wiping local data - open the fuller **Backup Manager** ("The Bunker"), reachable from Support & Resources in the header or from within My Packet.

![Backup Manager showing Google Drive Sync and the Export Your Data section](../assets/images/screenshots/my-packet/backup-export.png)
_The Bunker: Google Drive Sync, the JSON backup export, and (further down) an HTML Dossier export._

### What's Included

Your backup includes:

- ✅ All saved claims and statements
- ✅ Veteran Profile, service history and form data
- ✅ Ratings and secondary conditions
- ✅ Symptom log, pain maps, timeline and claim progress
- ✅ Documents in My Packet (the text and details read from them, not the original files)
- ✅ Display settings

Not included: API keys, cloud sign-ins, and agreement to the Terms.

### Backup File Format

The backup file is a **JSON file** named with the date, e.g. `vet-rate-bunker-backup-2026-12-19.json`. It's plain text and **not encrypted**: you can open it in any text editor to see exactly what's in it, and so can anyone else who gets the file. It stays on your device until you delete it, even after you clear your data in the app.

---

## Storing Backups Safely

### Local Storage

Save backups to:

- Documents folder
- External hard drive
- USB flash drive

### Google Drive Sync (Built In)

The Backup Manager has a **"Connect Drive"** button that saves a backup to your own Google Drive account, locked with a passphrase you choose - Vet-Rate never sees that data, and you get 15GB of free storage with any Google account. This is generally easier and more reliable than manually re-uploading a downloaded file.

### Other Cloud Storage

If you'd rather manage it yourself, you can also manually upload the downloaded JSON file to Dropbox, OneDrive, iCloud, or any storage you prefer. That file is not encrypted, so anyone who can open it there can read it.

### Naming Convention

If you rename your downloaded backups, use descriptive names, for example:

```
vetrate_backup_2026-08-20.json
vetrate_backup_pre_filing_2026-08-20.json
vetrate_backup_complete_packet.json
```

---

## Restoring from Backup

### When to Restore

Restore when:

- You've lost your data
- Moving to a new device
- Switching browsers
- After clearing browser data
- Recovering from an issue
- You deleted something by mistake

### Restore Process

<div class="step-container">
<div class="step">
Open <strong>My Packet</strong>
</div>
<div class="step">
Click <strong>"Restore"</strong> and <strong>select</strong> your backup file. The Backup Manager opens with it
</div>
<div class="step">
<strong>Compare</strong> what is in the file with what is on this device, and choose <strong>Merge</strong> or <strong>Replace</strong>
</div>
<div class="step">
<strong>Confirm</strong>, read what was added, kept and skipped, then press <strong>"Reload Now"</strong>
</div>
</div>

You can also open the Backup Manager yourself and use its **Import Backup** section. Files made by older versions of the app, including older My Packet backups, still open there.

Other open Vet-Rate tabs reload when a restore starts, so finish any typing there first.

![Backup Manager's Import Backup section with a drag-and-drop zone](../assets/images/screenshots/my-packet/backup-import.png)
_Choose Replace or Merge, then drag your JSON backup file onto the drop zone (or press it to choose a file)._

### Restore Options

| Option          | What Happens                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Merge**       | The default. Keeps your current data and adds only what isn't there yet. Display settings you already have here, such as theme and text size, stay as they are                                                                                                                                                                                                                                                                                   |
| **Replace All** | Uses the backup's version of each kind of item it holds (claims, statements, forms, ratings and so on, display settings too). Items of those kinds that are only on this device are removed. Documents and knowledge base entries that are only on this device stay, and so do kinds the backup doesn't hold. An empty list in the backup empties the same list on this device: before you confirm, the app names each one and how many items go |

Before you confirm **Replace All**, the app says how many documents on this device are not in the backup and stay. The result lists them again.

### Undoing a Restore

Before anything changes, the app saves a copy of your current data. If that copy can't be saved, nothing is restored. If the restore fails partway, your data is put back the way it was.

- Press **"Undo"** right after the restore, or
- Later, use **"Restore Previous Data"** in the Backup Manager's Utilities section. It works until your next restore. It puts back your data as it was at that date and time, so work you added after the restore is removed too.

If the page is closed or reloaded in the middle of a restore, the app says so the next time it opens and asks what to do: put your earlier data back, keep what is here now, or download the earlier data as a file.

### Automatic Copies

The app keeps up to ten copies of your work, and one of your documents, in this browser. The Backup Manager lists them by date under **Automatic copies**:

- **"Restore"** opens the same last step as a backup file, so you can bring back something you deleted.
- **"Delete automatic copies"** removes them all. What you have saved now stays.

A claim you delete can stay in these copies until you delete them or newer copies push them out. They are not encrypted, and they are lost when the browser's site data is cleared, so they don't take the place of a downloaded backup.

---

## Backup Frequency

### Recommended Schedule

| Situation                   | Backup Frequency |
| --------------------------- | ---------------- |
| **Active claims work**      | Weekly           |
| **After major changes**     | Immediately      |
| **Before clearing browser** | Immediately      |
| **Before device changes**   | Immediately      |
| **Minimal activity**        | Monthly          |

### Trigger Events

Always backup after:

- Adding multiple conditions
- Generating important statements
- Completing forms
- Updating claim statuses
- Before filing with VA

---

## Transferring Between Devices

### Same Browser

<div class="step-container">
<div class="step">
<strong>Export</strong> backup from Device A
</div>
<div class="step">
<strong>Transfer</strong> file (email, cloud, USB)
</div>
<div class="step">
<strong>Import</strong> backup on Device B
</div>
</div>

### Different Browsers

The backup file works across browsers:

- Chrome → Firefox ✅
- Firefox → Edge ✅
- Safari → Chrome ✅

---

## Backup File Contents

### Structure

Your backup file contains:

```json
{
  "schemaVersion": "1.1.0",
  "exportDate": "2026-12-19T10:30:00.000Z",
  "data": {
    "vet_rate_saved_claims": "[...]",
    "vet_rate_veteran_profile": "{...}"
  },
  "stores": {
    "documents": [...],
    "document_index": [...],
    "knowledge_base": [...]
  }
}
```

`data` holds each saved item as text under the name the app uses for it. `stores` holds your documents and the knowledge base built from them.

### Viewing Backup Contents

You can open the JSON file in:

- Text editor (Notepad, TextEdit)
- JSON viewer
- Web browser

---

## Troubleshooting

### Backup Won't Export

- Check browser permissions
- Try a different browser
- Check available storage space

### Restore Fails

- Verify file isn't corrupted
- Check file format (should be .json)
- If it says the backup needs more room, the browser's storage for this site is full. With Replace, items the backup doesn't hold stay on the device and take up room too

### Data Missing After Restore

- Backup may be from before data was added
- Check backup date
- Look at the "Skipped" list shown after the restore
- Try a more recent backup

### File Won't Open

- Ensure file has .json extension
- Check file isn't empty
- Verify it's the correct file

---

## Best Practices

!!! tip "Backup Best Practices" 1. **Backup regularly** - Don't wait until you need it 2. **Store multiple copies** - Local + cloud 3. **Name files clearly** - Include date 4. **Test restores** - Verify backups work 5. **Keep old backups** - Don't overwrite everything 6. **Backup before changes** - Major edits, browser updates 7. **Secure sensitive data** - Store backups safely
