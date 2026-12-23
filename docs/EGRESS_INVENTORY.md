# Egress Inventory: every network destination the app can reach

> RT1-6 deliverable for the June 2026 red-team audit (its report, `RED_TEAM_AUDIT_2026-06.md`, is not part of the public repository).
> The CSP allowlists in [index.html](../index.html) (`script-src`, `style-src`, `font-src`, `img-src`, `connect-src`, `frame-src`, `worker-src`) are the
> **authoritative, browser-enforced** list of origins the app can talk to. This doc maps each one to
> _what data, which direction, what triggers it, and whether it is disclosed_, so the privacy policy can be checked against reality.
>
> **Last reconciled:** 2026-12-23, against the code at that date and the Privacy Policy version 1.1.
> `src/__tests__/privacyPolicyClaims.test.js` derives the host list from `index.html` and from hard-coded URLs in `src/`, and fails when a host is missing from the policy (static HTML, in-app English text and `docs/legal/privacy-policy.md`). Re-run this review when that test or the CSP changes.

Legend. **Direction:** ⬇️ inbound only (download/read, nothing user-authored leaves) · ⬆️ outbound (carries app/user data) · ↔️ both.

Every outside request also shows the host the browser's IP address and basic request details. Rows below describe what the app itself puts in the request.

This site's own host (Render) keeps request logs that can include the client IP address, the time and the requested URL ([Render logging documentation](https://render.com/docs/logging)). The Privacy Policy says so in sections 2.3 and 8.

**Local AI can fall back to Gemini.** For a context-class call (not a document), a failed Swarm or Local request falls back to Cloud when a Gemini key is saved (`_pickFallbackMode` in `src/utils/unifiedAIService.js`). Document-class calls are refused for Gemini (ADR-009) and never fall back. A context call still carries what the app saved from documents: `getVeteranAIContext` adds the saved summaries built in `src/utils/myPacketManager.js` (decisions, diagnoses, treatments and medications, nexus and examiner opinions, rationale, the names of examiners and providers, evidence needed, C-File findings and summary, DD-214 service details) and the VKB context. The Privacy Policy says so in section 7. The Privacy Policy says that removing the key is the way to guarantee no Gemini use.

## Contacted by the code

| Origin                                                                          | Data                                                                                                                                                                                          | Dir | Trigger                                                                                                                          | Disclosed in the Privacy Policy |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `generativelanguage.googleapis.com`                                             | Gemini API key (request header), tool context and typed text after PII removal. The tool context includes fields the app saved from documents (see below). Never the full text of a document. | ⬆️  | Cloud AI, only after the user saves their own key                                                                                | Sections 7 and 8                |
| `accounts.google.com`, `apis.google.com`                                        | Google sign-in and API scripts                                                                                                                                                                | ⬇️  | Opening the Google Drive backup screen (`cloudSync.js` loads them on demand)                                                     | Section 8                       |
| `www.googleapis.com`                                                            | AES-GCM-encrypted backup files; user profile lookup after sign-in                                                                                                                             | ↔️  | Google Drive backup, user connects                                                                                               | Section 8                       |
| `*.googleusercontent.com`                                                       | The user's Google profile picture (`CloudSyncManager.jsx`)                                                                                                                                    | ⬇️  | After Google sign-in                                                                                                             | Section 8                       |
| `www.dropbox.com`, `api.dropboxapi.com`, `content.dropboxapi.com`               | Sign-in redirect, token exchange, encrypted backup files                                                                                                                                      | ↔️  | Dropbox backup, user connects                                                                                                    | Section 8                       |
| `login.microsoftonline.com`, `graph.microsoft.com`                              | Sign-in, encrypted backup files                                                                                                                                                               | ↔️  | OneDrive backup, user connects                                                                                                   | Section 8                       |
| `gc.zgo.at`, `vet-rate-org.goatcounter.com`                                     | Page-view count request; script is SRI-pinned                                                                                                                                                 | ⬆️  | After the Terms are accepted; never when GPC or DNT is sent (`analytics.js`)                                                     | Sections 2.2 and 8              |
| `huggingface.co`, `*.hf.co`, `*.cdn.hf.co`, `*.aws.cdn.hf.co`, `*.xethub.hf.co` | Local AI, on-device search and document-vision model files                                                                                                                                    | ⬇️  | User turns on Local AI, on-device search or an on-device document reader                                                         | Section 8                       |
| `cdn.jsdelivr.net`                                                              | Tesseract worker, core and English data (OCR); pdf.js fonts and character maps; on-device search runtime files                                                                                | ⬇️  | User starts OCR, opens PDFs, or uses on-device search                                                                            | Section 8                       |
| `raw.githubusercontent.com`                                                     | Compiled model runtime files fetched by the in-browser AI library (WebLLM)                                                                                                                    | ⬇️  | User loads a local AI model. Not referenced in `src/`; named from the library's defaults, so the policy says "may".              | Section 8                       |
| `www.federalregister.gov`                                                       | Fixed Title 38 search                                                                                                                                                                         | ⬇️  | Opening Legislative Watchdog, only when the saved weekly copy (`/data/legislative-alerts.json`) is missing or older than 14 days | Section 8                       |
| `sandbox-api.va.gov`, `api.va.gov`                                              | VA sign-in and API requests                                                                                                                                                                   | ↔️  | Only when the build sets `VITE_VA_API_ENABLED=true` (default off)                                                                | Section 8                       |
| `valighthouse.statuspage.io`                                                    | VA API status                                                                                                                                                                                 | ⬇️  | Only when the build sets `VITE_VA_API_ENABLED=true`                                                                              | Section 8                       |
| `ws://127.0.0.1:*`, `http://127.0.0.1:*`, `localhost`                           | Local model server traffic                                                                                                                                                                    | ↔️  | User runs and chooses a local server                                                                                             | Section 8                       |

## Allowed by the CSP but not used by the code

These hosts are in `index.html` but nothing in `src/` or `index.html` outside the CSP tag requests them. The Privacy Policy does not list them. Removing them is a CSP change, which is outside the privacy-text work. The host test lists them as named exceptions and checks that each one is still unused.

| Origin                                      | CSP directive           | Why it is unused                                                  |
| ------------------------------------------- | ----------------------- | ----------------------------------------------------------------- |
| `flagcdn.com`, `*.flagcdn.com`              | `img-src`               | Flags are served from this site (`public/flags`, `FlagIcon.jsx`). |
| `www.gravatar.com`                          | `img-src`               | No Gravatar lookup in the code.                                   |
| `fonts.googleapis.com`, `fonts.gstatic.com` | `style-src`, `font-src` | No Google Fonts link or `@import` in the code.                    |
| `api.anthropic.com`                         | `connect-src`           | No Anthropic client in the code.                                  |

## Not network requests

- Quick Exit sends the browser to a neutral site. The app does not fetch from it.
- Links to va.gov, ecfr.gov, govinfo.gov and similar sites are ordinary links.
- The Contact Us form opens the user's own email app (`mailto:`).
- Voice input uses the browser's built-in speech recognition. Depending on the browser, its maker may process audio on its own servers. The app does not see it.

## CSP notes carried forward

1. `script-src` still has `'unsafe-inline'`; tightening it is a separate item (RT-5).
2. `style-src` allows `cdn.jsdelivr.net` although flag icons are now local; confirm nothing needs it before removing.
