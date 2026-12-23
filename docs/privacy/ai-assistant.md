# AI Assistant Privacy

Understanding how the AI Statement Assistant works and what data is shared.

<div class="crisis-banner">
🆘 <strong>Veterans Crisis Line:</strong> Call 988, Press 1 | Text 838255 | Available 24/7
</div>

---

## Overview

Vet-Rate.org offers an **optional** AI-powered statement assistant that helps veterans write more professional and effective statements for their VA claims. The app has two kinds of AI:

- **Local AI** runs in your browser, or on a model server on your own computer, and needs no key.
- **Cloud AI** uses **Google Gemini** and works only if you save your own Gemini API key in the app.

The AI assistant is available in:

- ✨ **Nexus Builder** - For secondary claim statements
- ✨ **Forms Helper** - For buddy statements, PTSD stressor statements, and personal statements
- ✨ **My Packet** - When resuming saved claims
- ✨ **Secondary Scout** - When building statements for discovered conditions
- ✨ **Disability Details** - When building statements for primary conditions
- 🔬 **C-File AI Analyzer** - For analyzing your Claims File (see the section below)

!!! warning "AI is Optional"
The AI assistant is completely optional. You can always use the standard template, which is filled in on your device and sends nothing to an AI.

---

## Checking Your AI Mode

The **AI Command Center** (Support & Resources → AI Settings in the header) is where you choose and manage which AI powers these features, and it shows you the privacy trade-off for each option up front.

![AI Command Center showing Local AI and Cloud AI (Gemini) options with their privacy disclosures](../assets/images/screenshots/privacy/ai-command-center.png)
_Local AI runs on your device (requires a WebGPU-capable browser/GPU, or a model server on your own computer). Cloud AI (Gemini) is faster but sends what you type to Google's servers. Your API key is kept in your browser and is sent to Google with each Gemini request._

!!! warning "A failed Local AI request can fall back to Gemini"
If a Local AI request fails while a Gemini key is saved, the app can fall back to Gemini for that request. Removing your Gemini key is the way to be sure the app never uses Gemini. The full text of a document is never sent to Gemini, with or without a key. What the app read from your documents and saved is a different matter (see below).

---

## How It Works

```
┌─────────────────────────────────────────────────────────┐
│                   YOUR DEVICE                            │
│  ┌─────────────────────────────────────────────────┐    │
│  │              VET-RATE.ORG APP                    │    │
│  │                                                  │    │
│  │  1. You fill out the statement wizard           │    │
│  │  2. Click "✨ Enhance with AI"                  │    │
│  │  3. Review privacy disclosure                   │    │
│  │  4. Consent to send data                        │    │
│  └─────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────┘
                          │
                          ▼ (Only with a saved Gemini key)
┌─────────────────────────────────────────────────────────┐
│                 GOOGLE GEMINI API                        │
│                                                          │
│  • Receives what the tool builds and what you typed,    │
│    after the removals described below                   │
│  • Generates a statement                                │
│  • Returns the text to your browser                     │
│  • Handled under Google's Gemini API Terms              │
│                                                          │
└─────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────┐
│                   YOUR DEVICE                            │
│  ┌─────────────────────────────────────────────────┐    │
│  │  5. Review AI-generated statement               │    │
│  │  6. Edit as needed                              │    │
│  │  7. Download (saved on your device, not         │    │
│  │     encrypted)                                  │    │
│  └─────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────┘
```

---

## What Data Is Shared

When you use Gemini, the context the tool builds and the text you type are sent to Google. Typical examples:

### Personal Statement (Nexus Builder)

| Data Shared                      | Example                                     |
| -------------------------------- | ------------------------------------------- |
| Condition name                   | "Sleep Apnea"                               |
| Primary condition (if secondary) | "PTSD"                                      |
| Symptom onset timeframe          | "2019"                                      |
| Treatment status                 | "VA treatment"                              |
| Connection mechanism             | "Stress and anxiety from primary condition" |
| Work impact description          | "Difficulty concentrating at work"          |
| Social impact description        | "Avoiding social gatherings"                |
| Daily life examples              | "Need to take breaks during tasks"          |

### Buddy/Lay Statement

| Data Shared           | Example                      |
| --------------------- | ---------------------------- |
| Condition name        | "Back Pain"                  |
| Relationship type     | "Spouse"                     |
| Duration known        | "15 years"                   |
| Observations          | "Has difficulty standing"    |
| Changes noticed       | "Mobility has decreased"     |
| Daily impact observed | "Can no longer do yard work" |

### PTSD Stressor Statement

| Data Shared               | Example                       |
| ------------------------- | ----------------------------- |
| Stressor type             | "Combat"                      |
| General event description | "Exposed to hostile fire"     |
| Emotional impact          | "Felt terrified and helpless" |
| Current symptoms          | "Nightmares, hypervigilance"  |
| Daily impact              | "Difficulty sleeping"         |

Whatever you type goes as you typed it, apart from the removals below.

---

## What Is Removed Before Sending

Before anything goes to Gemini, the app removes:

| Removed                                                                                                                                                                                                                                     | How                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| The values saved in your profile: your saved name (most name parts), date of birth, Social Security number, VA file and claim numbers, service number, email, phone and address                                                             | Matched against your saved profile       |
| Anything that looks like a Social Security number, date of birth, phone number, email, street address, card number, VA file number, DoD ID or medical record number, and any date written as month/day/four-digit year (such as 03/15/1998) | Pattern matching, built for English text |

## What Is Not Removed

| Not removed                                                                                                                                                                   | Why                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| A name that is not saved in your profile (yours or anyone else's), including the names of examiners and doctors on your documents                                             | The app does not recognise a name it does not have |
| Dates written as 3/15/98, 1998-03-15 or March 15, 1998, unless they follow a birth-date label or are your saved date of birth in a common written form; places and unit names | They are not matched by the patterns               |
| Text you paste into a chat or question box                                                                                                                                    | It counts as typed text and is sent                |
| Details in other scripts or unusual formats                                                                                                                                   | The pattern matching may miss them                 |

If this matters to you, use Local AI.

---

## Google's Data Handling

What Google does with what you send is governed by [Google's Gemini API Terms](https://aistudio.google.com/docs/terms) and [Google's Privacy Policy](https://policies.google.com/privacy), not by Vet-Rate.org. Vet-Rate.org cannot vouch for Google's retention, review or training practices, so read those documents before you save a key. The request goes over HTTPS.

---

## Your Consent

Before the assistant sends anything to Gemini:

1. **Explicit consent required** - You must click "I Understand, Enhance with AI"
2. **Disclosure shown** - You see what the tool will send and what it removes
3. **Easy opt-out** - Click "No Thanks" to use the standard template

---

## Where Things Are Stored

- Your Gemini key is kept in your browser's localStorage, on your device, not encrypted. It is sent to Google in a request header with each Gemini request. Vet-Rate.org does not receive it.
- AI-generated statements you save stay in your browser on your device, not encrypted. Downloads save to your device, not encrypted.
- Vet-Rate.org has no server that stores your statements.

---

## Frequently Asked Questions

### Can I use Vet-Rate without AI?

**Yes.** The AI assistant is optional. Every feature has a version that works without it, using templates filled in on your device.

### Who can see my AI-enhanced statement?

You, on your device. What you sent to produce it also reached Google, under Google's terms. Vet-Rate.org does not receive it.

### Is my medical information safe?

The app removes the values saved in your profile and anything that looks like an identifier before sending. It cannot remove a name you typed that is not in your profile, or other details you wrote. What you describe about conditions and symptoms goes to Google. Use Local AI if you want it to stay on your device.

### Can Google identify me from the data?

Vet-Rate.org cannot say. Google receives your API key and your IP address with each request, as with any request to a Google service, and it receives the text you typed after the removals above.

### What if I change my mind?

You can switch back to the standard template anytime by clicking the "Standard" toggle on the review screen. To be sure the app never uses Gemini, remove your Gemini key in AI Settings.

### Does AI cost extra?

Vet-Rate.org does not charge for it. Gemini runs on your own key, so Google's terms and pricing for that key apply.

---

## Documents and the C-File Analyzer

**The full text of a document is read only on your device.** When you upload a document to, or paste it into, a document tool (C-File pages, scans, DD-214s, VA letters, contracts), the app refuses to send that text to Gemini.

**What the app read from your documents and saved is not covered by that.** It is part of the context that other AI tools send to Gemini after the removals above, when you have saved a key and use a tool that adds your saved context. That includes conditions, rating decisions and dates, diagnoses, treatments and medications, examiner opinions and the reasons given, the names of examiners and doctors on those documents, exam and service dates, the evidence VA asked for, C-File findings, and service details from a DD-214. Text you paste into a chat or question box counts as typed text and is sent.

| Aspect              | Statement Assistant       | C-File Analyzer          |
| ------------------- | ------------------------- | ------------------------ |
| Data source         | What you type             | Your PDF file            |
| Processing location | Local AI, or Gemini (key) | Your device only         |
| Gemini used?        | Only with a saved key     | Never; the app refuses   |
| Contains PII?       | Removed before sending    | May contain full records |

### What Happens to Your C-File

1. You drop your C-File PDF. It is read in your browser and is not uploaded to any server.
2. Text is extracted on your device.
3. An AI that runs on your device analyzes it. If none is ready, the app shows what its built-in reader found instead.
4. Your browser may keep working data for the analysis on your device (for example in IndexedDB). It is not encrypted. Clearing this site's data in your browser removes it.

!!! warning "Your C-File Contains Sensitive Data"
Your C-File likely contains your name and SSN, medical diagnoses and treatments, service history details, addresses and family information. Anyone who can use your browser profile or read your device's files can read what the app saved. Analyze it only on a device you trust.

### Recommendations

1. **Only analyze on secure devices** - Don't use public computers
2. **Review results carefully** - Verify AI findings against the original documents
3. **Clear site data after** - Clear this site's data in your browser if you want it removed

---

## Opting Out

To avoid AI data sharing entirely:

1. Don't click "✨ Enhance with AI"
2. Use the standard template instead
3. Remove your Gemini key, so a failed Local AI request cannot fall back to Gemini

---

## Contact

Questions about AI privacy?

- Use the Bug Squasher tool in the app
- Review our main [Privacy Policy](data-privacy.md)
- See [Security Practices](security-practices.md)

---

<div class="info-box">
<strong>🔒 Remember:</strong> AI enhancement is optional. The standard template is filled in on your device and sends nothing to an AI.
</div>
