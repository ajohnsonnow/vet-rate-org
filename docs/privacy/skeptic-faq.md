# Security & Privacy FAQ - For the Skeptics

**Because healthy skepticism keeps everyone honest**

---

## 🎯 Quick Navigation

- [Trust & Free Services](#trust--free-services)
- [Data Collection & Training](#data-collection--training)
- [Technical Architecture](#technical-architecture)
- [AI Features](#ai-features)
- [Comparisons](#comparisons)
- [Verification](#verification)

---

## Trust & Free Services

### Q: "If it's free, I'm the product. Right?"

**A: Not here.** That business model requires collecting your data to sell or monetize. We can't sell what we don't collect.

**Why this is free:**

- **No servers to pay for** - Static hosting costs ~$0/month (Render free tier)
- **No employees** - Built by one veteran (me, AJ Johnson) volunteering time
- **No user-data infrastructure** - No user database, no API that receives what you enter, no backend processing of it
- **Passion project** - This is about helping veterans, not making money

**The actual "product":** Putting predatory claim sharks (who charge 20-30% of backpay) out of business.

---

### Q: "How do you make money then?"

**A: I don't.**

There's an optional donation link if people want to support hosting/development, but:

- ✅ Zero features are paywalled
- ✅ No subscriptions
- ✅ No premium tiers
- ✅ No upsells
- ✅ No ads

**My conviction:** Veterans shouldn't have to pay to understand their benefits. Full stop.

---

### Q: "What's the catch? There's always a catch."

**A: The catch is it's limited to what can run in a browser.**

**Trade-offs of this architecture:**

- ❌ No sync across devices (must manually backup/restore)
- ❌ No collaborative features (can't share packets with VSO)
- ❌ No automatic cloud backups (you export yourself, or choose to connect your own Google Drive, Dropbox or OneDrive)
- ❌ Limited to browser capabilities

**Benefits:**

- ✅ What you save stays on your device, not on our servers
- ✅ No user database on our side to breach
- ✅ No account to manage
- ✅ Works offline (after initial load)
- ✅ You own your data

---

### Q: "Why should I trust you over other 'veteran-owned' tools?"

**A: Don't.**

Don't trust my service record, my promises, or my privacy policy.

**Verify instead:**

1. Use browser DevTools to watch network traffic
2. Read the source code on GitHub
3. Check localStorage to see where data lives
4. Compare to what we claim
5. Report any discrepancies

**See:** [Security Proof - How to Verify](./security-proof.md)

---

## Data Collection & Training

### Q: "The LLM needs data to train. You must be collecting something."

**A: We don't train any models.**

**Here's how AI features work:**

1. **You provide your own API key** (Google Gemini)
2. **The context the tool builds and the text you type are sent**, after the values saved in your profile and anything that looks like an identifier are removed. A name you type that is not saved in your profile is not removed
3. **Sent directly from YOUR browser to Google** (we never see it)
4. **We don't log requests or responses**
5. **Optional** - all features work without AI
6. **A failed Local AI request can fall back to Gemini while a key is saved.** Remove the key to guarantee no Gemini use
7. **The full text of a document is never sent to Gemini.** What the app saved from your documents (decisions, diagnoses, treatments and medications, examiner opinions, the names of examiners and doctors, exam and service dates, evidence VA asked for, C-File findings, DD-214 service details) is part of the context other tools send

**Google's responsibility:** Their privacy policy applies to API usage, not ours (because we never touch the data).

---

### Q: "Can't be entirely client-side - regulations change periodically."

**A: Good catch! Yes, regulations change. No, we don't need servers for that.**

**How updates work:**

1. Disability data compiled from public CFR sources (ecfr.gov)
2. Data stored as static JSON files bundled with the app
3. When regulations change, we update JSON files
4. You download new files when visiting (like any website update)
5. Think: "app update" not "sync"

**No continuous connection required** - the data IS the site itself.

---

### Q: "What data do you actually collect?"

**A: We do not receive what you enter.**

| Data Type          | Received by us?  | Stored Where?                                 |
| ------------------ | ---------------- | --------------------------------------------- |
| Name               | ❌ No            | Your browser, on your device, not encrypted   |
| Email              | ❌ No            | Your browser, if you save it, not encrypted   |
| SSN                | ❌ No            | Your browser, if you save it, not encrypted   |
| Service dates      | ❌ No            | Your browser, on your device, not encrypted   |
| Medical conditions | ❌ No            | Your browser, on your device, not encrypted   |
| Search queries     | ❌ No            | Your browser                                  |
| Usage analytics    | Page-view counts | GoatCounter, after you accept the Terms       |
| IP addresses       | In host logs     | Render's request logs (IP address, time, URL) |
| Cookies            | ❌ None set      | This site's own code sets no cookies          |

**What we see:**

- Page-view counts from GoatCounter, after you accept the Terms
- Our host's request logs can include IP addresses, times and requested URLs
- That's it

---

### Q: "You say no tracking, but I see requests in DevTools."

**A: Let's break down what you should see:**

**Normal Requests:**

| Domain                                      | Purpose                                                | Your Data Sent? |
| ------------------------------------------- | ------------------------------------------------------ | --------------- |
| `vet-rate.org/assets/*`                     | App files (HTML/CSS/JS)                                | ❌ No           |
| `gc.zgo.at`, `vet-rate-org.goatcounter.com` | Page-view counter, after you accept the Terms          | ❌ No           |
| `cdn.jsdelivr.net`                          | Library files when a feature needs them                | ❌ No           |
| `huggingface.co`, `hf.co`                   | Model files, when you turn on a feature that needs one | ❌ No           |
| `ecfr.gov`                                  | External regulation links                              | ❌ No           |

**Optional AI Requests:**

| Domain                              | Purpose           | Your Data Sent?                                                                           |
| ----------------------------------- | ----------------- | ----------------------------------------------------------------------------------------- |
| `generativelanguage.googleapis.com` | Google Gemini API | ⚠️ The context the tool builds and the text you type, after removals. Never document text |

The full host list, with what is sent and when, is in the [Privacy Policy](../legal/privacy-policy.md).

**🚨 RED FLAG - Report these:**

| Domain                 | Reason                       |
| ---------------------- | ---------------------------- |
| `analytics.google.com` | Tracking (we don't use this) |
| `facebook.com`         | Tracking pixel               |
| Any tracking domain    | Compromise                   |
| `vet-rate.org/api/*`   | We have no API               |

---

## Technical Architecture

### Q: "How can a website work without a backend?"

**A: Single Page Application (SPA) architecture.**

**Traditional Web App:**

```
Browser → Internet → Server → Database → Processing → Response
```

Your data travels to servers.

**Vet-Rate.org:**

```
Browser → Static Files → Local Processing → Browser Storage
```

What you save stays on your device, not on our servers.

**What we serve:**

- HTML/CSS/JavaScript files (React app)
- JSON data files (disability ratings from public sources)
- That's it

**No server-side code processes your data.**

---

### Q: "Where is my data actually stored?"

**A: In your browser's storage (localStorage and IndexedDB) on YOUR device, not encrypted.**

**Verify it yourself:**

1. Open DevTools (F12)
2. Go to Application → Local Storage
3. Click `vet-rate.org`
4. See your data

**Test:**

- Clear site data → data disappears
- Proves it was never on our servers

---

### Q: "Can you see my data if it's in my browser?"

**A: No. localStorage is device-specific.**

**Why we can't access it:**

- No backend to receive what you enter, unless you turn on an outside service
- Browser security model prevents cross-origin access
- We'd need malicious JavaScript (which you can audit on GitHub)
- If we added tracking later, you'd see it in DevTools

**Analogy:** It's like asking if I can see a file on your computer. I can't, unless you send it to me (which the app never does).

---

## AI Features

### Q: "What exactly gets sent when I use AI features?"

**A: What the tool builds and what you type, minus the identifiers the app removes.**

**Example: Nexus Builder**

**Sent to AI:**

```json
{
  "primary_condition": "PTSD",
  "secondary_condition": "Sleep Apnea",
  "request": "Generate nexus reasoning"
}
```

**Removed before sending** (values saved in your profile, and anything that looks like one):

```json
{
  "name": "John Doe", // removed if saved in your profile
  "ssn": "123-45-6789", // removed
  "dob": "1980-01-01", // removed
  "address": "...", // removed if saved in your profile
  "medical_record_number": "..." // removed
}
```

**Not removed:** a name, dates, places or unit names that you type into the tool and that are not saved in your profile. The full text of a document is never sent to Gemini, but what the app saved from your documents is part of the context.

**Where it goes:**

- Directly from YOUR browser to Google's servers
- Using YOUR API key
- We never see the request or response

---

### Q: "Can I use the site without AI?"

**A: Yes. Every feature has a version that works without AI.**

**AI is enhancement, not requirement:**

- **Nexus Builder:** Manual mode available
- **Forms Helper:** Template-based without AI
- **C-File Analyzer:** Local PDF parsing (no AI needed)
- **Statement Helper:** Example templates provided

**Toggle:** You can disable AI entirely in Settings.

---

### Q: "What's Google doing with my data?"

**A: See Google's privacy policy:**

- [Google AI API Privacy Policy](https://policies.google.com/privacy)
- [Gemini API Terms](https://aistudio.google.com/docs/terms)

Vet-Rate.org cannot vouch for how Google retains, reviews or trains on what you send. What Google does with it is governed by those documents, not by us.

**Our recommendation:** Only send what you're comfortable with Google seeing, or use Local AI.

---

## Comparisons

### Q: "How is this different from other VA tools?"

| Feature              | Typical VA Tools | Vet-Rate.org                                                    |
| -------------------- | ---------------- | --------------------------------------------------------------- |
| **Account Required** | ✅ Yes           | ❌ No                                                           |
| **Email Collection** | ✅ Yes           | ❌ No                                                           |
| **Server Storage**   | ✅ Yes           | ❌ No                                                           |
| **Open Source**      | ❌ No            | ✅ Yes (GitHub)                                                 |
| **Verifiable**       | ❌ No            | ✅ Yes (DevTools)                                               |
| **Analytics**        | ✅ Yes           | Page-view counts only (GoatCounter), after you accept the Terms |
| **Tracking Pixels**  | ✅ Often         | ❌ No                                                           |
| **Premium Tiers**    | ✅ Often         | ❌ Never                                                        |

---

### Q: "Other tools claim privacy too. What's different?"

**A: Verification.**

**Most tools:**

- "We protect your data" (trust-based)
- Closed source (can't verify)
- Privacy policy says they collect data

**Vet-Rate.org:**

- "Verify we don't collect data" (proof-based)
- Open source (audit the code)
- Architecture means we do not receive what you enter

**Difference:** You can PROVE our claims using DevTools and source code.

---

## Verification

### Q: "How do I verify you're not lying?"

**A: Multiple methods:**

#### Method 1: Network Monitor (Easy)

1. Open DevTools (F12) → Network tab
2. Use the site normally
3. Watch for suspicious requests
4. See no requests that carry what you entered, unless you have turned on an outside service

**Expected:** Asset loading (HTML/CSS/JS), the GoatCounter page-view request after you accept the Terms, and any outside service you turned on

#### Method 2: Local Storage Inspection (Easy)

1. Open DevTools (F12) → Application tab
2. Check Local Storage → vet-rate.org
3. See your data stored locally
4. Clear it → proves it was never on our servers

#### Method 3: Source Code Audit (Advanced)

1. Visit: `github.com/ajohnsonnow/vet-rate-org`
2. Search for `fetch`, `axios`, API calls
3. Compare them with the host list in the [Privacy Policy](../legal/privacy-policy.md)
4. See that the only analytics is the GoatCounter page-view counter, loaded after the Terms are accepted

**Full guide:** [Security Proof - No BS Transparency](./security-proof.md)

---

### Q: "What if you add tracking later?"

**A: You'd see it immediately.**

**How:**

- Network tab would show new requests
- Source code would show new tracking scripts
- GitHub commit history would show the addition
- Community can monitor for changes

**Our promise:** Any tracking addition would be:

1. Announced publicly
2. Opt-in only
3. Documented in privacy policy
4. Visible in source code

---

### Q: "Can I host this myself?"

**A: Yes. It's open source.**

**How:**

1. Fork the repo: `github.com/ajohnsonnow/vet-rate-org`
2. Build it: `npm run build`
3. Host the `dist/` folder anywhere
4. You control everything

**Use cases:**

- Total privacy (self-hosted)
- Verify the code matches the live site
- Customize for your needs
- Trust no one

---

## Skeptic Scenarios

### Q: "What if you're a long con - privacy now, data collection later?"

**A: Open source + DevTools make that impossible to hide.**

**If we tried:**

- GitHub commit would show code changes
- Network tab would show new requests
- Community would catch it instantly
- You'd see it before we could collect anything meaningful

**Protection:** Star the repo and watch for changes. If we go rogue, you'll know.

---

### Q: "What if there's a data breach?"

**A: We hold no user database to breach.**

**Traditional breach:**

1. Hackers compromise server
2. Steal user database
3. Your data is leaked

**Vet-Rate.org breach scenario:**

1. Hackers compromise... nothing (no servers with data)
2. Steal... static HTML files (public anyway)
3. Your data... was never sent to us (it sits on your device, not encrypted, so device security matters)

**Only risk:** Your device getting compromised (true for ANY website).

---

### Q: "I still don't trust you. What now?"

**A: Good. You shouldn't blindly trust anyone.**

**Options:**

1. **Use with caution** - Don't enter real data, use fake info to test
2. **Verify first** - Follow the verification guide before entering real info
3. **Self-host** - Fork the repo and run it yourself
4. **Don't use** - That's valid too. Use whatever you trust

**Healthy skepticism keeps everyone honest.**

---

## Final Word

### The Real Answer to "Why Free?"

**Because I watched too many veterans get ripped off by claim sharks charging $3,000-$8,000 for "help" that should be free.**

**Because VSOs are great but overloaded.**

**Because the claims process shouldn't be a mystery that only "experts" can decode.**

**Because every dollar a veteran spends on claim help is a dollar NOT spent on rent, food, or their family.**

**This tool exists to level the playing field. Period.**

If you find this useful, recommend it to other veterans. If you don't trust it, verify it. If you catch me lying, blast me publicly.

**The mission matters more than trust.**

---

## Still Have Questions?

- 📖 Read: [Security Proof Guide](./security-proof.md)
- 🔍 Audit: [GitHub Repository](https://github.com/ajohnsonnow/vet-rate-org)
- 🐛 Report: Use Bug Squasher tool on site
- 📬 Contact: GitHub Issues for security concerns

---

**Updated:** January 19, 2026  
**Author:** AJ Johnson (U.S. Air Force Veteran)  
**License:** MIT (Open Source)
