# Data Management

Control how your data is stored, backed up, and managed in Vet-Rate.org.

---

## How Data is Stored

### Local Storage

All your data is stored locally in your browser:

| Data Type           | Storage Location     |
| ------------------- | -------------------- |
| **My Packet**       | Browser localStorage |
| **Settings**        | Browser localStorage |
| **Veteran Profile** | Browser localStorage |
| **Form Drafts**     | Browser localStorage |

The text read from your documents, and the app's automatic copies of your work, are in the browser's IndexedDB storage.

### What This Means

- ✅ Data never leaves your device
- ✅ No account required
- ✅ Complete privacy
- ✅ Instant access
- ❌ No sync across devices
- ❌ Data can be lost if browser data is cleared

---

## Checking Storage Usage

### How Much Space?

Browser localStorage typically allows 5-10 MB per site.

Approximate usage:

| Data                        | Typical Size |
| --------------------------- | ------------ |
| Settings                    | <1 KB        |
| Veteran Profile             | 1-2 KB       |
| Per Condition               | 5-15 KB      |
| Per Statement               | 10-30 KB     |
| Full Packet (10 conditions) | 200-400 KB   |

### Checking Usage

The easiest way is in-app - open the **Backup Manager** and click **"View Storage Stats"** in the Utilities section for a breakdown of total keys and size by item, no developer tools required.

You can also check manually in any browser:

1. Open Developer Tools (F12)
2. Go to Application/Storage tab
3. View localStorage usage

---

## Backing Up Data

### Why Backup?

Regular backups protect against:

- Browser data clearing
- Browser reinstall
- Computer changes
- Accidental deletion

The app also keeps automatic copies, listed in the Backup Manager. They are in the same browser, so they help with a deletion but not with the rest of this list.

### How to Backup

<div class="step-container">
<div class="step">
Open <strong>My Packet</strong>
</div>
<div class="step">
Click <strong>"Local Backup"</strong> in the toolbar
</div>
<div class="step">
<strong>Save</strong> the JSON file. It holds the same things as "Download Backup" in the Backup Manager
</div>
<div class="step">
Store in a <strong>safe location</strong>, or use <strong>Google Drive Sync</strong> for a cloud backup locked with your passphrase. The downloaded file is not encrypted
</div>
</div>

See [Backup & Restore](../my-packet/backup-restore.md) for the fuller **Backup Manager** ("The Bunker"), which adds Google Drive Sync, the list of automatic copies, an HTML Dossier export, and storage utilities.

### Backup Best Practices

!!! tip "Backup Schedule"

    - **Weekly** during active claims work
    - **Before** clearing browser data
    - **Before** major changes
    - **After** adding important content
    - Store **multiple copies** (local + cloud)

---

## Restoring Data

### From Backup File

<div class="step-container">
<div class="step">
Open <strong>My Packet</strong> and click <strong>"Restore"</strong>, or open the Backup Manager's <strong>"Import Backup"</strong> section
</div>
<div class="step">
<strong>Select</strong> your backup file (drag-and-drop works in the Backup Manager)
</div>
<div class="step">
Choose <strong>Merge</strong> or <strong>Replace</strong>, confirm, then press <strong>"Reload Now"</strong>
</div>
</div>

### Restore Options

| Option      | What Happens                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Merge**   | The default. Keeps current data and display settings, and adds only what isn't there yet                                                                                                                                                                                                                                                                                                                                                         |
| **Replace** | Uses the backup's version of each kind of item it holds (claims, statements, forms, ratings and so on, display settings too). Items of those kinds that are only on this device are removed. Documents and knowledge base entries that are only on this device stay, and so do kinds the backup doesn't hold. An empty list in the backup empties the same list on this device: before you confirm, the app names each one and how many items go |

You can undo a restore right after it, or later with "Restore Previous Data" in the Backup Manager. The later way also removes work you added since the restore.

---

## Clearing Data

The Backup Manager's **Utilities** section has two different clearing options, side by side:

![Backup Manager's Utilities section with Clear All Data and Atomic Wipe](../assets/images/screenshots/settings/data-management.png)
_Storage stats, "Clear All Data," and the compact "🔥 Clear Data" Atomic Wipe trigger._

### Clear All Data

The **"Clear All Data"** button deletes what Vet-Rate saved in this browser (My Packet, documents, forms, profile, settings, automatic copies and the restore point) after a confirmation step, then reloads the page. Some things stay, including downloaded files, cloud backups and browser history: see [What Stays](../resources-tools/atomic-wipe.md#what-stays).

### Atomic Wipe

The red **"🔥 Clear Data"** button opens **Atomic Wipe**, the same delete with its own confirmation screen. See the dedicated Atomic Wipe page for the full walkthrough.

![Atomic Wipe confirmation dialog listing what will be deleted](../assets/images/screenshots/settings/atomic-wipe-confirm.png)
_Atomic Wipe's confirmation screen - nothing is deleted until you click "Confirm Wipe."_

### Browser-Level Clear

You can also remove Vet-Rate.org's data through your browser itself:

<div class="step-container">
<div class="step">
Open browser <strong>Settings</strong>
</div>
<div class="step">
Find <strong>"Clear browsing data"</strong> or <strong>"Privacy"</strong>
</div>
<div class="step">
Select <strong>"Cookies and site data"</strong> and <strong>"Cached images and files"</strong>
</div>
<div class="step">
Clear for <strong>vet-rate.org</strong> specifically (if possible). Some browsers clear cached files only as a separate step
</div>
</div>

!!! warning "Backup First!"
Always backup your data before clearing, using Local Backup or Google Drive Sync in the Backup Manager. Both clearing methods above are **irreversible**. Files you downloaded are not deleted and are not encrypted, so delete those yourself.

---

## Transferring Data

### To Another Browser

<div class="step-container">
<div class="step">
<strong>Export backup</strong> from current browser
</div>
<div class="step">
Open Vet-Rate.org in <strong>new browser</strong>
</div>
<div class="step">
<strong>Import backup</strong> in new browser
</div>
</div>

### To Another Device

<div class="step-container">
<div class="step">
<strong>Export backup</strong> from current device
</div>
<div class="step">
<strong>Transfer file</strong> (email, cloud, USB)
</div>
<div class="step">
<strong>Import backup</strong> on new device
</div>
</div>

---

## Privacy Controls

### Data We Don't Collect

Vet-Rate.org does NOT collect:

- ❌ Personal information
- ❌ Personally-identifying usage data
- ❌ Cookies, profiling, or cross-site tracking
- ❌ Your saved content

The only analytics is **GoatCounter** — cookieless, aggregate page views with no
personal identifiers.

### Your Control

You have complete control:

- View all your data (it's in your browser)
- Export all your data
- Delete what the site saved in your browser
- No account to delete

---

## Storage Limits

### Browser Limits

Different browsers have different limits:

| Browser | Typical Limit    |
| ------- | ---------------- |
| Chrome  | 5 MB per origin  |
| Firefox | 10 MB per origin |
| Safari  | 5 MB per origin  |
| Edge    | 10 MB per origin |

### If Storage is Full

If you hit storage limits:

1. Delete old/unused conditions
2. Remove completed forms
3. Export and delete archived data
4. Clear other site data from browser

---

## Troubleshooting

### Data Not Saving

- Check if localStorage is enabled
- Check if private/incognito browsing
- Check available storage space

### Data Disappeared

- Check if browser data was cleared
- Check if you're in a different browser
- Try restoring from backup

### Can't Export Backup

- Check browser download permissions
- Check available disk space
- Try a different browser
