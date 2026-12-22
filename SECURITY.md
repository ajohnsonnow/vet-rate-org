# Security Policy

This file describes how to report a security problem in vet-rate.org and what the code does with your data. The code is open source under the GNU AGPL v3 or later, so anyone can check these statements against it.

## Reporting a Vulnerability

If you find a vulnerability, please report it privately so it can be fixed before it is public.

**Do not file a public issue on GitHub.**

### How to Report

Report it by email to **<Anth@StructuredForGrowth.com>**, the contact listed in [`public/.well-known/security.txt`](public/.well-known/security.txt) (also served at <https://vet-rate.org/.well-known/security.txt>). The support page at <https://vet-rate.org/support.html> lists the same contact.

1. Write to <Anth@StructuredForGrowth.com>.
2. **CRITICAL**: Start the subject with the tag `[SECURITY]`.
3. Describe the vulnerability and the steps to reproduce it.

The **Contact Us** form in the application prepares an email to the same address. It opens in your own email app, and nothing is sent until you press Send there.

### Disclosure

This is a small project. Please give us reasonable time to fix a problem before you make it public.

## Where Your Data Goes

- **Stored in your browser.** The app runs in your browser. It keeps your entries in browser storage (`localStorage` and IndexedDB) on your device. vet-rate.org is a static site: the app has no server of ours that receives your claim data.
- **Downloaded files are not encrypted.** A backup or dossier you download is a plain file. Anyone who has the file can read it.
- **Cloud backups are encrypted first.** If you back up to your own Google Drive, Dropbox or OneDrive, the backup is encrypted in your browser with AES-256-GCM before it is uploaded. New Google Drive backups are locked with a passphrase you choose; nothing is uploaded without one. Dropbox and OneDrive backups use a passphrase if you give one, and otherwise a random key that is kept on your device.

### AI features

- **Local AI** runs in your browser or on a model server on your own computer (`localhost`). The models are downloaded when you turn them on.
- **Cloud AI** uses Google Gemini, and only if you save your own Gemini API key in the app. The key is kept in your browser's `localStorage`. With a key saved, the app can use Gemini, either because you chose it or because no local AI is ready.
- **Documents stay on your device.** Text from documents you upload or paste (scans, C-File pages, DD-214, VA letters) is only sent to an AI that runs on your device. The app refuses to send it to Gemini. Any AI call that is not marked as plain context is treated as a document.
- **What is sent to Gemini.** The context the tool builds and the text you type into AI tools (questions, statements, notes) go to Google. Before sending, the app removes:
  - the values saved in your profile: your saved name (most name parts), date of birth, Social Security number, VA file and claim numbers, service number, email, phone and address;
  - anything that looks like a Social Security number, date of birth, phone number, email, street address, card number, VA file number, DoD ID or medical record number.
- **What is not removed.** A name the app does not have saved is not recognised, so a name you type into an AI tool that is not in your saved profile goes to Google as you typed it. The AI Assistant shows a notice near its input when the app has no name saved. Pattern matching is built for English text and may miss details in other scripts. If this matters to you, use Local AI.

## Outside Connections

These are the outside hosts the app's code contacts. The libraries it uses for local AI may also fetch files from the other hosts that the Content Security Policy below allows.

- **Google Gemini API** (`generativelanguage.googleapis.com`): Cloud AI, only with your own key, as described above.
- **Google sign-in and Google Drive** (`accounts.google.com`, `apis.google.com`, `www.googleapis.com`): only if you connect Google Drive for backups.
- **Dropbox** (`www.dropbox.com` for sign-in, `api.dropboxapi.com`, `content.dropboxapi.com`) and **Microsoft OneDrive** (`login.microsoftonline.com`, `graph.microsoft.com`): only if you connect them for backups.
- **Hugging Face** (`huggingface.co` and its `hf.co` download hosts): downloads of local AI model files and the on-device search model.
- **jsDelivr** (`cdn.jsdelivr.net`): a public CDN. Every page load fetches the flag-icons stylesheet from it. It also serves runtime files for document reading (OCR and PDF) and for on-device search.
- **Federal Register API** (`www.federalregister.gov`): the Legislative Watchdog tool looks up public notices.
- **VA API status page** (`valighthouse.statuspage.io`): status of VA's public APIs in their sandbox and production environments.
- **VA's API hosts** (`sandbox-api.va.gov`, `api.va.gov`): every VA API feature, including sign-in with VA.gov, is off unless the build sets `VITE_VA_API_ENABLED=true`. The default is off.
- **flagcdn.com**: country flag images.
- **GoatCounter** (`gc.zgo.at`, `vet-rate-org.goatcounter.com`): web analytics. The script is not loaded when your browser sends Global Privacy Control or the older Do Not Track setting.

Links to sites such as ecfr.gov and va.gov are ordinary links; the app does not fetch from them when you are not following one.

## Content Security Policy

[`index.html`](index.html) carries a Content-Security-Policy `<meta>` tag. It limits where the page may load scripts, styles, fonts, images and frames from, and which hosts it may connect to (`connect-src`). It blocks plugins (`object-src 'none'`) and limits `<base>` and form targets to the site itself. Plain `http://` and `ws://` connections are allowed only to `localhost` and `127.0.0.1` (your own computer), for a local model server. `index.html` is the source of truth for the exact list.

[`render.yaml`](render.yaml) defines response headers for the static host (a CSP with the same sources, HSTS, X-Frame-Options and others). It is configuration in the repository; this file makes no claim about which headers the live site sends.

## Out of Scope

These are not considered security vulnerabilities:

- Attacks that need physical access to the user's unlocked device.
- Social engineering (phishing) of the user.
- Vulnerabilities in the user's own browser or operating system.
- "Self-XSS" (the user pasting malicious code into their own console).
- A downloaded backup file being readable by whoever has it (see above).
