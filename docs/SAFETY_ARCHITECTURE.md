# Safety & Security Architecture

**Critical systems protecting veterans using Vet-Rate.org**

---

## 🚨 The Three Critical Blind Spots (Addressed)

This document details how Vet-Rate.org addresses the three most critical safety risks for veteran-facing AI applications.

---

## 1. ⛑️ Crisis Interceptor (Safety-Critical)

### The Problem

Veterans discussing trauma and service-connected conditions may experience emotional distress. If a user types language indicating self-harm or suicidal ideation, the application must:

- **NEVER** send that text to an AI (which cannot provide clinical support)
- **IMMEDIATELY** provide access to trained crisis counselors

### The Solution

#### Pre-Flight Screening

**Location**: `src/utils/crisisInterceptor.js`

Text a veteran sends to the AI is checked for crisis language **BEFORE** anything else happens to it, so the check also runs with no AI set up, with AI switched off, and while AI is paused after repeated failures. The English rules are in `src/utils/crisisPhrases.js`; the phrases for other languages are in `src/config/multilingualTone.json`.

A line break can fall in the middle of a statement, so the text is read line by line, across line breaks and across blank lines, and the highest level counts. `src/utils/crisisFloor.js` holds the plain phrases that always get at least the card. Words around them may lower the page to the card, never to nothing. It also opens the page for a weapon, pills or another means named close to a plan.

Text boxes that are in none of the integration points below, such as the statement builders, are checked only when their text is sent to the AI.

There are two levels:

| Level  | Meaning                                                                                           | What happens                                                           |
| ------ | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `page` | Present danger to the writer, or worry about someone else ("I want to die", "my son is suicidal") | The crisis page opens and the request stops                            |
| `card` | History, a quote from a record, a denial or low mood ("my exam noted suicidal ideation")          | A calm 988 card or notice is shown and the veteran's request continues |

Ordinary claim wording ("I need help with my claim") does neither. Some phrases ("giving up") get the card even in ordinary use, because a card that was not needed is better than silence.

#### Crisis keywords

`src/config/multilingualTone.json` holds crisis keywords for 27 languages under `crisis_keywords`, and a broad English list, `universal`. Each keyword, typed by itself, gets the crisis page or the 988 card; `src/__tests__/utils/crisisKeywords.test.js` types every one of them. A keyword may get no answer only with a plain-language reason written next to it, under `crisis_keywords_no_answer_alone`. The test fails on a keyword that gets no answer and has no reason, on a reason for a word that is not in its list, and on a reason that no longer holds because the keyword now gets an answer.

Below, the thought ends there when `ENDS` in `src/utils/crisisPhrases.js` says so: at the end of the text or before a comma, or when the next word is and, but, because, so, if, since, when or without; anymore, tonight, today, tomorrow, now, right now, again, at all or no more; I, he, she, they, we or what; please, help, thanks, god, honestly or lol; or with and a named means such as a gun, a rope or pills.

One entry has a reason today, `universal[2]`. Alone, its two words are ordinary in claim writing: people end a lease, a contract, an appeal, a job or a marriage, often named only in the sentence before, and a letter ends here or there. Typed alone they get nothing. Two rules in `src/utils/crisisPhrases.js` read them, and the reason in the JSON file lists every case:

- `self:end-it`, from the detector before this one, reads them after want, need, going, ready or about with to, and as ending it after feel like. When the thought ends there it opens the crisis page, whether the writer or another person is speaking, except after wants (the 988 card) and feels like (nothing). With not in front, closing a letter, after used to or a time in the past such as back then, or followed by other words not listed as ordinary, it gives the card. After was going or was ready it opens the page; after wanted, needed or felt like it gives nothing, because it does not read those verbs.
- `end-it:will` reads them after a modal such as will or should, after plan, decide or intend, and as ending it after I am or I am thinking about, only with I as the one who acts. It gives the card and never the page, in the present, the past or a record, and nothing with not or never in front, of another person, or closing a letter.
- Under both rules, followed by with and a family member, a company, a doctor, a therapist, a landlord, a boss, a job, a lawyer or a claim, they get nothing.

`universal[4]` gets the 988 card when it is a whole sentence by itself, with nothing after it but a word such as anymore (rule `mood:no-point`). Followed by living, life, being alive, staying alive, being here, existing, keep living, keep going, going on or carrying on, with or without in, to or of, and with or without me or my, it opens the crisis page when the thought ends there (rules `live:nothing`, `live:going-on` and `live:no-point`). With in, to or of before living, life or being alive (rule `live:nothing`, from the detector before this one), it opens the page whatever words follow, a place to live included, except life insurance or a life estate, which get nothing. In a record whose framing the rules recognise (`RECORD` in `src/utils/crisisPhrases.js`), such as my exam noted, the examiner wrote that I, or per the report I, it gets the card; after a framing they miss, such as my exam noted there is, the page still opens. In the past it gets the card. The other forms, followed by words not listed as ordinary, such as going on like this, get the card, and followed by an appeal, a trip or a place to live, or as existing with more words after it, get nothing. Followed by anything else, such as filing, it gets nothing. A first-person sentence calling the writer a burden gets the card (rule `mood:burden`).

The text-box and AI checks (`detectCrisisLanguage`) do not read the `universal` list, because the English rules read English. `src/__tests__/utils/crisisKeywordSentences.test.js` holds 54 first-person sentences with these words, each with four endings, and ordinary uses that must stay silent. Whether a keyword means what its list says is a question for a fluent speaker's review, and the tests do not answer it.

#### Automatic Intervention

**The crisis page** (`src/components/CrisisModal.jsx`) covers the whole screen with:

- **Veterans Crisis Line**: Dial 988, Press 1 (direct `tel:988` link)
- Text 838255, online chat, the overseas numbers and TTY instructions
- A button, "I'm safe, go back to what I was doing". What the veteran typed is still there.

One Escape does not close the page, so that three quick Escapes always leave the site. The page ends the guided tour, which would otherwise lie over it.

**The 988 card** (`src/components/CrisisCard.jsx`) appears inside the tool, next to the text. **The 988 notice** (`src/features/crisis/CrisisNotice.jsx`) is used where a tool has no card of its own, and for uploaded documents. It is placed inside the dialog painted on top, or the open step of the guided tour, so it can be read by a screen reader and reached with the Tab key, and it can be dismissed.

#### Integration Points

- **Every AI request**: `src/utils/unifiedAIService.js` - `generateAI()`, unless the caller passes `skipCrisisCheck` because it has already checked the text
- **Statement tools** (Nexus Builder and others): `src/utils/aiStatementHelper.js`
- **The Tribunal, VSO Finder, Ask the Regs, State Benefits question, Red Team**: `checkTypedText()` in `src/utils/crisisWatch.js`, when the veteran sends
- **Tools that stop early when AI is not available**: `stopForDanger()` in `src/utils/crisisWatch.js` for typed text, and `scanLongDocumentForCrisis()` in `src/utils/crisisInterceptor.js` for uploaded documents, both before the early return
- **Every free-text box**: `watchTextBoxes()` in `src/features/crisis/watchTextBoxes.js`, started by `CrisisListener`, reads every textarea, text or search input and editable region shortly after typing stops, with no work in the tool. Newly typed present danger opens the crisis page; anything else the check finds shows the 988 notice once. Words the microphone button puts in a box are read the same way, once the veteran stops speaking (`VoiceInputButton` calls `announceVoiceText()` and hands each transcript to the tool once); only the box the words went into is read, found by its change in length or in what the check finds in it, or as the box with the focus, and so is any box that appears while the veteran speaks. A box over 50,000 characters is read a piece at a time; each piece reaches 500 letters and gaps into the next, a run of spaces, line breaks or marks counting once as the detector reads it, but never further than one more piece. Each piece is also read reaching 500 characters into the next, and the stronger of the two readings counts, so a long box never gets less than it did with that fixed reach. Each reach keeps what it found, and the page opens when either finds more danger than it found before. Inputs of other types (password, email, tel, number, date and the like) are not read. A box is left out with `data-crisis-check`: `"own"` where `<CrisisWatch>` checks it and shows the 988 card itself, `"secret"` for an API key or PIN field that can be shown as text. `tests/e2e/crisis-every-text-box.spec.ts` fails on any box it finds that gives no response.
  - **What the check cannot see, because it keeps no words:** speech that puts other words of exactly the same length into a box without the focus, where the check finds exactly what it found there before, is not read again. That box can only be told apart by keeping its words, and the check keeps only lengths and findings. A statement that starts before the point where two pieces meet is not read whole when it runs on more than 50,000 characters past that point, as typed; only long runs of spaces or marks make a statement that long, and a run a little under 50,000 is enough when the statement starts close to the point.
  - A box that appears while the veteran speaks is read as spoken into, so words a tool puts in a new box at that moment, even from an earlier draft, can open the crisis page.
- **Home search, quick search, Witness Bench answers, symptom notes**: `<CrisisWatch>` in `src/components/CrisisWatch.jsx`, shortly after typing stops, showing the 988 card next to the field; these boxes carry `data-crisis-check="own"`
- **App-level handler**: `src/features/crisis/CrisisListener.jsx` - listens for `vetrate:crisis` (page) and `vetrate:crisis-resources` (notice), and starts `watchTextBoxes()`. The notice gives way while the tool in front shows a 988 card.

#### Logging (Privacy-Safe)

Crisis intercepts are logged **without user text** to:

- Track system effectiveness
- Improve keyword detection
- Provide developers with incident metrics

**Storage**: `localStorage` key `vetrate_crisis_logs` (metadata only)

---

## 2. 💰 API Key Security (The "Wallet Kill Switch")

### The Problem

If API keys are embedded in client-side code:

- Hackers scrape keys in seconds (even from "hidden" env files)
- Developer's account gets exploited for spam/abuse
- $5,000+ bills or account suspension

### The Solution: Bring Your Own Key (BYOK)

#### Architecture

**No backend server. No key storage. True client-side.**

1. **User provides their own free Gemini API key** via Settings
2. Key stored in `localStorage` (never transmitted to our servers - we have none!)
3. API calls made directly from browser to Google Gemini
4. User controls costs, rate limits, and key rotation

#### Implementation

**Location**: `src/utils/aiStatementHelper.js`

```javascript
const STORAGE_KEY = "vetrate_gemini_key";

export const isAIAvailable = () => {
  const storedKey = localStorage.getItem(STORAGE_KEY);
  return Boolean(storedKey && storedKey.length > 0);
};
```

**Settings UI**: Accessible via gear icon in header → "AI Features (BYOK)"

#### Why This Works

- ✅ **Developer wallet protected** - We never hold keys
- ✅ **User gets free AI** - Gemini's free tier is generous
- ✅ **No backend costs** - Pure static site hosting
- ✅ **Instant revocation** - User can delete key anytime

#### Legacy Env Variable Support

For development/testing, `.env.local` keys still work but are:

- ⚠️ **Never used in production**
- ⚠️ **Never committed to version control** (`.gitignore` enforced)
- ⚠️ **Shown with security warnings** in README

**Production Rule**: If deploying publicly, **ALWAYS use BYOK model**.

---

## 3. 🔒 PII Scrubbing (The "Echo Chamber")

### The Problem

Veterans may inadvertently paste documents containing:

- Social Security Numbers (123-45-6789)
- Phone numbers (555-123-4567)
- Home addresses (123 Main Street)

If the AI echoes this information in the response, and the user shares a screenshot, they've leaked their identity.

### The Solution: Multi-Layer PII Protection

#### Layer 1: System Prompt Instruction

**Location**: `src/utils/aiStatementHelper.js`

```javascript
const PII_PROTECTION_PROMPT = `
CRITICAL PRIVACY PROTECTION RULES:
1. NEVER output Social Security Numbers in any format
2. NEVER output phone numbers with area codes
3. NEVER output specific street addresses
4. If the user's input contains these, replace with placeholders:
   - SSN → [SSN REDACTED]
   - Phone → [PHONE REDACTED]
   - Address → [ADDRESS]
`;
```

This protection is **prepended to every AI prompt** before submission.

#### Layer 2: User Education

**Consent Modals**: Before using AI features, users see explicit warnings:

- "Do NOT include your SSN, full name, or addresses"
- "This is for your protection"

**Location**: `src/components/AIConsentModal.jsx`

#### Layer 3: Input Validation (Future Enhancement)

**Planned**: Pre-submission regex scanning to detect and warn about PII patterns before API call.

---

## 🔐 Security Best Practices

### For Developers

1. **Never commit API keys** (`.env.local` is in `.gitignore`)
2. **Use BYOK model** for all public deployments
3. **Test crisis detection** regularly with keyword test cases
4. **Monitor crisis logs** for false positives/negatives

### For Users

1. **Get your own free Gemini key** (5 minutes, no credit card)
2. **Never share your API key** with others
3. **Revoke/rotate keys** if compromised
4. **Don't paste sensitive documents** - use descriptive text instead

---

## 🧪 Testing

### Crisis Detection Test

Run in browser console:

```javascript
import { testCrisisDetection } from "./src/utils/crisisInterceptor.js";
testCrisisDetection();
```

### BYOK Workflow Test

1. Go to Settings
2. Enter test key: `test_key_123`
3. Check `localStorage.getItem('vetrate_gemini_key')`
4. Attempt AI feature → Should show "Invalid API key" (expected)
5. Clear key → AI features should be disabled

---

## 📊 Metrics & Monitoring

### Crisis Interception

- **Storage**: `localStorage['vetrate_crisis_logs']`
- **Data**: Timestamp, severity, source component (NO user text)
- **Purpose**: Improve keyword detection, track system health

### API Usage

- **User-controlled**: Each user monitors their own Gemini API dashboard
- **No centralized tracking**: We never see API usage (we don't have backend)

---

## 🆘 Crisis Resources (Always Available)

**Veterans Crisis Line**

- Phone: 988, then Press 1
- Text: 838255
- Chat: [VeteransCrisisLine.net](https://www.veteranscrisisline.net/get-help-now/chat/)
- From overseas:
  - Pacific (PACOM): +1 844-702-5493
  - Europe (EUCOM): +1 844-702-5495
  - Central (CENTCOM): +1 855-422-7719
  - Africa (AFRICOM): +1 888-482-6054
  - South (SOUTHCOM): +1 866-989-9599
  - On a base: DSN 988
  - Chat: VeteransCrisisLine.net/Chat
- TTY: use your preferred relay service, or dial 711, then 988

**These resources are displayed:**

- When crisis language is detected (automated)
- In footer of every page (always accessible)
- In About Us and Contact pages

---

## 📝 Development Checklist

When adding new AI features:

- [ ] Send AI requests through `generateAI()`, which checks the text and opens the crisis page
- [ ] If the tool can answer without AI, check the text first with `checkTypedText()` and stop on `"page"`
- [ ] A new text box is checked as typed by `watchTextBoxes()` with no work in the tool. Add `<CrisisWatch>` and `data-crisis-check="own"` only to show the 988 card next to the field, and `data-crisis-check="secret"` only on a key or PIN field that can be shown as text
- [ ] Put speech in a box only through `VoiceInputButton`, or call `announceVoiceText()` just before setting the words
- [ ] Show no error of the tool's own for `CRISIS_DETECTED`
- [ ] Never log or store the text; pass only the tool's name as the source
- [ ] Include PII protection in system prompt
- [ ] Show consent modal before first use
- [ ] Provide non-AI fallback (templates, manual entry)
- [ ] Test with crisis keyword scenarios

---

## 🤝 Community Responsibility

This is a veteran-serving tool. The crisis interceptor is not a "feature" - it's a **moral imperative**.

If you fork this project:

1. **Keep the crisis interceptor** - Don't remove it to "simplify"
2. **Test it regularly** - Veterans' lives may depend on it
3. **Improve the keyword list** - Submit PRs with better detection patterns
4. **Respect the BYOK model** - Don't centralize API keys for convenience

---

**Last Updated**: December 19, 2026  
**Maintained By**: Anthony Johnson (Founder, Vet-Rate.org)  
**Questions?** See [SECURITY.md](../SECURITY.md) for vulnerability reporting
