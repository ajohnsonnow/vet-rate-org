# Privacy Policy

How Vet-Rate.org handles your privacy.

_Document Version: 1.1 | Effective: December 23, 2026 | Last Updated: December 23, 2026_

---

## Overview

Vet-Rate.org is committed to protecting your privacy. This policy explains how we handle information when you use our Service.

**The short version:** There are no accounts, and we do not run a server that receives what you enter. What you save is stored on your device, not on our servers. It is not encrypted there. A few features, which you start or turn on yourself, contact outside services. [Outside Services](#outside-services-this-app-can-contact) lists every one of them, with its hosts, what is sent and when.

---

## What Is Stored on Your Device

What you enter and save is stored in your browser on your device (in localStorage and IndexedDB), not on our servers. This can include:

- Your profile and service details, such as your name, date of birth, Social Security number, VA file and claim numbers, service number, address, email and phone
- Service records and DD-214 details, and what the tools read from documents you load
- Medical conditions, symptoms, ratings, statements, notes, forms and saved packets
- Settings, automatic backup copies kept in your browser, and your own Gemini API key if you save one

**What is stored on your device is not encrypted at rest.** Anyone who can use your browser profile, or read your device's files, can read it. Files you export or download (backups, packets, dossiers, letters and forms) are not encrypted either. The only exception is a backup you send to your own Google Drive, Dropbox or OneDrive, which is encrypted in your browser before it is uploaded.

You can remove what is stored by clearing this site's data and your browser's cached files in your browser settings. Files you downloaded stay where you saved them until you delete them.

---

## What We Do Not Do

- We do not run accounts or a server that receives what you enter.
- We do not sell, trade or rent your information.
- We do not use advertising networks, and we do not build advertising profiles about you.
- This site's own code does not set cookies. Your preferences and work are saved in localStorage and IndexedDB, not in cookies.

---

## Analytics (GoatCounter)

We use **GoatCounter**, an open-source analytics tool, to count basic site usage (page views and referrers, plus browser, operating system, language, screen width, and a location derived from your IP address, such as a country).

- It loads only after you accept the Terms, and not at all when your browser sends Global Privacy Control or the older Do Not Track setting.
- Its hosts are `gc.zgo.at` and `vet-rate-org.goatcounter.com`.
- GoatCounter says it uses no cookies or other browser storage, stores no IP addresses, uses no persistent tracker IDs, and shares no information with third parties. It says it records aggregate counts. What it records and keeps is governed by [GoatCounter's privacy policy](https://www.goatcounter.com/help/privacy).
- The app adds nothing you type or save to the request.

We do not use Google Analytics, Facebook Pixel or advertising networks.

---

## AI Processing

Vet-Rate.org does not run AI for you. The app has two kinds of AI:

- **Local AI** runs in your browser, or on a model server on your own computer, and needs no key. What you type and the documents you load are processed on your device. The model files are downloaded from the hosts listed below when you turn Local AI on. **A Local AI request that fails can fall back to Gemini while a Gemini key is saved.** Removing the key is the way to be sure the app never uses Gemini.
- **Cloud AI** uses **Google Gemini** and works only if you save your own Gemini API key in the app. Your key is kept in your browser's localStorage and is sent to Google, in a request header, with each Gemini request. With a key saved, the app can use Gemini, either because you chose it or because no local AI is ready.

**What is sent to Gemini.** The context a tool builds and the text you type into AI tools (questions, statements, notes, and text you paste into a chat or question box) go from your browser to Google. The context includes what the app read from your documents and saved: conditions, rating decisions and dates, diagnoses, treatments and medications, examiner opinions and the reasons given, the names of examiners and doctors on those documents, exam and service dates, the evidence VA asked for, C-File findings, and service details from a DD-214. Vet-Rate.org is not involved in the transmission and does not receive it. Before sending, the app removes:

- the values saved in your profile: your saved name (most name parts), date of birth, Social Security number, VA file and claim numbers, service number, email, phone and address;
- anything that looks like a Social Security number, date of birth, a date written as month/day/four-digit year, phone number, email, street address, card number, VA file number, DoD ID or medical record number.

**Document text is read only on your device.** The full text of a document you upload to, or paste into, a document tool (scans, C-File pages, DD-214, VA letters, contracts) is sent only to an AI that runs on your device. The app refuses to send it to Gemini. What the app read from your documents and saved is covered in the next paragraph.

**What is not removed.** A name the app does not have saved is not recognised, so a name you type into an AI tool that is not in your saved profile goes to Google as you typed it. Text you paste into a chat or question box counts as typed text and is sent. The names of examiners and doctors on your documents are part of that saved context and are not removed, because the app only removes names saved in your profile. Dates written in other ways, such as 3/15/98, 1998-03-15 or March 15, 1998, are not removed unless they follow a birth-date label or are your saved date of birth written in a common form (a date split by a line break or extra spaces can be missed). The pattern matching is built for English text and may miss details in other scripts. If this matters to you, use Local AI.

What Google does with what you send is governed by [Google's Gemini API Terms](https://aistudio.google.com/docs/terms) and [Google's Privacy Policy](https://policies.google.com/privacy), not by Vet-Rate.org.

---

## Outside Services This App Can Contact

This site is a set of files served from one host. Its own code does not send what you enter to us. Whenever your browser contacts an outside host, that host can see your IP address and basic browser details, as with any website. What a provider does with what it receives is governed by that provider's own privacy policy.

| Service                                                                                                                              | Hosts                                                                                         | When                                                                                                                                                     | What is sent                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| This site, hosted by Render ([privacy policy](https://render.com/privacy), [logging documentation](https://render.com/docs/logging)) | `vet-rate.org`                                                                                | Always                                                                                                                                                   | Your browser downloads the app, its data files and its images. Render's request logs can include the client IP address, the time and the requested URL. We do not control those logs.                                                                                              |
| GoatCounter ([privacy policy](https://www.goatcounter.com/help/privacy))                                                             | `gc.zgo.at`, `vet-rate-org.goatcounter.com`                                                   | After you accept the Terms, and never when your browser sends Global Privacy Control or Do Not Track                                                     | A page-view count request.                                                                                                                                                                                                                                                         |
| Google Gemini ([privacy policy](https://policies.google.com/privacy))                                                                | `generativelanguage.googleapis.com`                                                           | Only if you save your own Gemini API key and an AI tool uses it, including a Local AI request that fails and falls back to Gemini                        | Your key (in a request header), the context the tool builds (including what the app read from your documents and saved) and the text you type into AI tools, after the removals described above. The full text of a document you upload or paste into a document tool is not sent. |
| Google sign-in and Google Drive ([privacy policy](https://policies.google.com/privacy))                                              | `accounts.google.com`, `apis.google.com`, `www.googleapis.com`, `googleusercontent.com` hosts | Only if you use cloud backup with Google Drive                                                                                                           | Using the Google Drive backup screen loads Google's sign-in scripts. Connecting signs you in with Google. Backing up uploads an encrypted backup file to your own Google Drive. After you sign in, your Google profile picture is loaded from Google and shown on that screen.     |
| Dropbox ([privacy policy](https://www.dropbox.com/privacy))                                                                          | `www.dropbox.com`, `api.dropboxapi.com`, `content.dropboxapi.com`                             | Only if you connect Dropbox for backups                                                                                                                  | You sign in on Dropbox's site. Backing up uploads an encrypted backup file to your own Dropbox.                                                                                                                                                                                    |
| Microsoft OneDrive ([privacy statement](https://www.microsoft.com/privacy/privacystatement))                                         | `login.microsoftonline.com`, `graph.microsoft.com`                                            | Only if you connect OneDrive for backups                                                                                                                 | You sign in on Microsoft's site. Backing up uploads an encrypted backup file to your own OneDrive.                                                                                                                                                                                 |
| Hugging Face ([privacy policy](https://huggingface.co/privacy))                                                                      | `huggingface.co`, and its download hosts under `hf.co`                                        | Only when you use a feature that needs a model, such as turning on Local AI, on-device search, or document reading with an on-device model               | Model files are downloaded to your device. Nothing you entered is sent. The request itself shows your IP address and which file you asked for.                                                                                                                                     |
| jsDelivr ([privacy policy](https://www.jsdelivr.com/terms/privacy-policy))                                                           | `cdn.jsdelivr.net`                                                                            | Only when you use document reading or on-device search                                                                                                   | OCR fetches its Tesseract worker, core and English data when you start OCR. PDF reading fetches font and character-map files. On-device search fetches its runtime files. Files are downloaded to your device. Nothing you entered is sent.                                        |
| GitHub ([privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement))               | `raw.githubusercontent.com`                                                                   | Only when you load a local AI model in your browser                                                                                                      | The in-browser AI library may download compiled model runtime files from this host. Nothing you entered is sent.                                                                                                                                                                   |
| Federal Register (governed by the Federal Register's own privacy policy)                                                             | `www.federalregister.gov`                                                                     | Only when you open Legislative Watchdog, and only if the weekly copy of notices saved on this site is missing or older than 14 days                      | A fixed search for Department of Veterans Affairs notices under Title 38. Nothing you entered is sent.                                                                                                                                                                             |
| VA API status page ([Atlassian privacy policy](https://www.atlassian.com/legal/privacy-policy), Statuspage)                          | `valighthouse.statuspage.io`                                                                  | Only in a build of the app with the VA API features turned on. They are off unless the app is built with them on, and the standard build leaves them off | The public status of VA's APIs is read.                                                                                                                                                                                                                                            |
| VA API hosts ([VA.gov privacy policy](https://www.va.gov/privacy-policy/))                                                           | `sandbox-api.va.gov`, `api.va.gov`                                                            | Only in a build of the app with the VA API features turned on (off in the standard build)                                                                | Signing in with VA.gov and requests to VA's APIs.                                                                                                                                                                                                                                  |
| A model server on your own computer                                                                                                  | `localhost`, `127.0.0.1`                                                                      | Only if you run one and choose it                                                                                                                        | This traffic stays on your computer.                                                                                                                                                                                                                                               |

**Cloud backups.** Cloud backups are encrypted in your browser (AES-256-GCM) before they are uploaded. Google Drive backups are locked with a passphrase you choose, and nothing is uploaded to Google Drive without one. Dropbox and OneDrive backups use a passphrase if you give one, and otherwise a random key that is kept on your device. The provider holds the encrypted file under its own privacy policy.

**Voice input.** The microphone button uses your browser's built-in speech recognition. Depending on your browser, its maker may process your audio on its own servers, under its own privacy policy. This site does not receive your audio.

**Links.** Links to other sites (VA.gov, eCFR and others) are ordinary links. The app does not contact those sites unless you follow a link, and their own privacy policies apply.

---

## Cookies

This site's own code does not set cookies. If you connect Google, Dropbox or Microsoft, their sign-in pages belong to them and may set their own cookies under their own privacy policies.

---

## Your Control

You control what is stored and what is sent. You can:

- Delete what this site saved in your browser by clearing this site's data and your browser's cached files in your browser settings
- Export your data (backup feature)
- Use your browser's private/incognito mode
- Keep everything on your device: use Local AI instead of Gemini, remove your Gemini key (a Local AI request that fails can fall back to Gemini while a key is saved, so removing the key is the way to guarantee no Gemini use), and do not connect a cloud backup

There is no account to delete or manage.

---

## Children's Privacy

The Service is not intended for children under 13. We do not knowingly collect information from children.

---

## Security

- What you save stays in your browser on your device, and it is not encrypted there. Anyone who can use your browser profile or read your device's files can read it, so keep your device secure.
- Connections to this site and to the outside services above use HTTPS, except a model server you run on your own computer.
- Files you export or download are not encrypted. Backups sent to your own Google Drive, Dropbox or OneDrive are encrypted in your browser first.
- Back up your data regularly.

---

## Changes to This Policy

We may update this Privacy Policy. Changes will be:

- Posted on this page, with an updated version and date
- Effective immediately upon posting

Continued use after changes constitutes acceptance.

---

## Contact

For privacy questions, contact us through the Contact Us form on the website. The form opens your own email app with a message addressed to us. Nothing is sent until you press Send there.

---

## Summary

| Question                        | Answer                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Where is what I enter stored?   | In your browser, on your device. Not on our servers.                                                                |
| Is it encrypted on my device?   | No. Files you export or download are not encrypted either. Cloud backups are encrypted before upload.               |
| Can you see what I enter?       | No. We do not run a server that receives it.                                                                        |
| Do you use analytics?           | Page-view counts only (GoatCounter), after you accept the Terms.                                                    |
| When does data leave my device? | When you use a feature that contacts an outside service, listed above, or when you export or share a file yourself. |
| Do you sell or share my data?   | We do not sell, trade or rent it, and we do not receive it.                                                         |
