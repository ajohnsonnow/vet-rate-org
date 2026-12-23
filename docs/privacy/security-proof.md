# 🕵️ Security Proof: Verify It Yourself

**"Trust, but verify."** — _Russian Proverb_

At Vet-Rate.org, we don't ask you to trust our word that your data is private. We ask you to verify it. This guide shows you how to use standard browser developer tools to check what stays on your device and what goes to an outside service. What you save is stored on your device, not on our servers, and it is not encrypted there. The [Privacy Policy](../legal/privacy-policy.md) lists every outside service the app can contact.

---

## 🧪 Test 1: The "Silent Runner" Test (Network Traffic)

**Goal:** Prove that typing in your disability ratings or medical info does not send data to a server.

1. **Open Vet-Rate.org** in Google Chrome or Edge.
2. **Open Developer Tools**:
   - Right-click anywhere on the page and select **Inspect**.
   - Or press `F12` (Windows) / `Cmd+Option+I` (Mac).
3. Click the **Network** tab at the top of the developer panel.
4. **Important**: Click the "Clear" icon (🚫) to wipe the current log.
5. **The Test**:
   - Go to the **Tactical Calculator** or **Symptom Logger**.
   - Enter a rating, add a condition, or type a symptom.
   - **Watch the Network tab.**

**✅ What you should see:**

- **Silence.** No new rows should appear in the Network tab as you type or click "Calculate."
- This shows the math is running inside your browser's JavaScript engine, not on a remote server.
- Loading or changing pages can add a request to GoatCounter (`gc.zgo.at`), the page-view counter, after you accept the Terms. It carries no ratings or text you typed.

---

## 🧪 Test 2: The "Vault" Test (Data Storage)

**Goal:** Check that your data is stored on your device, not in a cloud database.

1. Keep Developer Tools open.
2. Click the **Application** tab (you might need to click `>>` to see it).
3. On the left sidebar, expand **Local Storage** and click on `https://vet-rate.org`.
4. **The Test**:
   - Look for keys like `vet_rate_my_ratings`, `vet_rate_veteran_profile`, `vet_rate_saved_claims` or `vet_rate_service_history`. Larger items, such as documents in My Packet, are in **IndexedDB** instead (the same Application tab).
   - Modify your data in the main app window (e.g., change a rating from 30% to 50%).

**✅ What you should see:**

- The values in the **Value** column update instantly.
- **Disconnect your internet** (turn off Wi-Fi).
- Refresh the page. Your data is still there.
- This shows the data lives on _your_ machine. If we had a database, your data would vanish when you went offline.
- You can read it in plain text here. That is the point: **it is not encrypted at rest**, so anyone who can use your browser profile can read it too.

---

## 🧪 Test 3: The "AI Consent" Test (Optional Features)

**Goal:** Verify that AI features are opt-in, and see what the app removes from what it sends and what it does not.

_Note: This test requires a Gemini key saved in the app and an AI feature that uses it, like the "Nexus Builder" or "Pathfinder". The "Decision Decoder" reads letters, so it is a document tool and never sends the letter to Gemini._

1. Go to the **Network** tab again.
2. Trigger an AI feature (e.g., run Pathfinder's strategy analysis).
3. Look for a network request to: `generativelanguage.googleapis.com` (this is Google's Gemini API).
4. Click on that request and select the **Payload** (or **Request**) tab.

**✅ What you should see:**

- You will see the prompt text being sent. This request only happens if you saved your own Gemini key and used an AI tool, or if a failed Local AI request fell back to Gemini.
- **Verify**: The values saved in your profile (name, date of birth, SSN, email, phone, address) and anything that looks like an identifier should be removed. Text you typed is sent as you typed it, so a name that is not saved in your profile will appear.
- The full text of a document you upload to a document tool is never in this request. What the app saved from your documents (decisions, diagnoses, treatments and medications, examiner opinions, the names of examiners and doctors, exam and service dates, evidence VA asked for, C-File findings, DD-214 service details) can be, because it is part of the context.

---

## 🚨 Found a Leak?

If you see anything suspicious—data being sent to an unknown URL, or PII included in an AI payload—please report it immediately using the built-in tool.

1. Click the **"Feedback / Report Bug"** button in the application.
2. Select **"Security Vulnerability"** as the category.
3. Attach a screenshot of your Network tab if possible.
