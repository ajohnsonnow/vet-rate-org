// Field Manual pages for tools that have a sidebar entry of their own. Keys are
// the sidebar ids in UserManual.jsx and each title matches its sidebar label.
export const MANUAL_TOOL_PAGES = {
  "what-if-sandbox": {
    title: "What-If Sandbox",
    content: `
Plan rating scenarios and see how the combined rating changes.

## How to use it

1. Tap or press Enter on a condition in the Condition Library to add it (on a desktop you can also drag it)
2. Use **Load My Ratings** to start from the ratings you have saved
3. Read the combined rating and monthly pay, which update as you change the scenario
4. Use **Clear All** to start over

The sandbox applies VA combined-rating math. The bilateral factor (38 CFR 4.26) needs a compensable rating in both arms or both legs.
    `,
  },

  "retro-pay-hunter": {
    title: "Retro Pay Hunter",
    content: `
Estimate what your rating history should have paid.

## How to use it

1. Add a rating period for each effective date, with the combined rating and dependents
2. Optionally enter what you actually received per month, from your award letter
3. Select **Analyze Pay Records** to see the estimated total and the yearly breakdown

Payment starts on the first day of the month after the effective date (38 CFR 3.31). The result is an estimate: months without a loaded rate table are left out, and the tool says so. Check any dispute with a VSO or an attorney.
    `,
  },

  "time-machine": {
    title: "Time Machine",
    content: `
Count down the year you have to file a complete claim after an Intent to File.

## How to use it

1. Enter the date you filed your Intent to File
2. Check the estimated combined rating used for the back pay figure
3. Select **Start Countdown** to see days remaining, the expiration date and the potential back pay

The tool warns you as the expiration date gets close. Use **Edit ITF Date** to correct the date.
    `,
  },

  "bdd-builder": {
    title: "BDD Builder",
    content: `
Plan a Benefits Delivery at Discharge claim, which active duty members can file 180 to 90 days before separation.

## How to use it

1. Choose your service branch and enter your separation or ETS date
2. Add the conditions you plan to claim
3. Work through the checklist and timeline
4. Review the common mistakes before you file
    `,
  },

  "consistency-engine": {
    title: "Consistency Engine",
    content: `
Compare the wording of your saved statements and point out places that may contradict each other.

## How to use it

1. Save a personal statement, for example from Nexus Builder
2. Open Consistency Engine to run the rules check, or use the AI cross-exam if you have AI set up
3. Fix the items listed, then select **Re-check for Contradictions**

A result with no findings is not a pass. The checks only compare wording, so read your statement through yourself and check that sides, dates and how often things happen agree.
    `,
  },

  "denials-decoder": {
    title: "Denials Decoder",
    content: `
Turn a picture of a denial letter into plain English.

## How to use it

1. Take a photo of the letter or choose an image of it
2. The text is read from the image in your browser
3. Read the reason for the denial, what evidence was missing and the suggested next steps

The full plain-English analysis needs on-device AI. If only an outside AI service is set up, the letter text stays on your device and a simpler built-in reader is used. Check any deadline against the letter itself.
    `,
  },

  "evidence-gap-finder": {
    title: "Evidence Gap Finder",
    content: `
See which evidence a target rating calls for.

## How to use it

1. Choose a condition, or load one from your saved records
2. Choose the target rating
3. Mark the evidence you already have, then look at what is still missing
4. Select **Save to My Packet** to keep the checklist
    `,
  },

  "the-war-game": {
    title: "The War Game",
    content: `
Practice against tough C&P examiner questions about your own claim text.

## How to use it

1. Pick a saved claim or statement from your packet, or paste your text
2. Select **Run Red Team Analysis**
3. Read the critical issues and recommended actions
4. Practice your answers to the mock examiner questions

This is a simulation. A real examiner may ask different questions.
    `,
  },

  "somatic-target": {
    title: "Somatic Target",
    content: `
Mark where it hurts on a body map and see the related medical terms.

## How to use it

1. Switch between the front, back, left and right views (keys F, B, L and R)
2. Select a body area and describe the pain there
3. Adjust the body type on the **Body Configuration** tab if you want
4. Save the pain map to My Packet, or export it
    `,
  },

  "evidence-timeline": {
    title: "Evidence Timeline",
    content: `
Lay out your service and medical events in date order and spot gaps.

## How to use it

1. Add events such as service events, diagnoses, treatment and buddy statements, or import from your records
2. Look for gaps longer than 5 years
3. Fill gaps with medical visits, buddy statements or other lay evidence
4. Copy the timeline to your clipboard when you need it elsewhere
    `,
  },

  "pdf-evidence-finder": {
    title: "Record Search",
    content: `
Search a long Service Treatment Record or C-File PDF by keyword.

## How to use it

1. Drop in your PDF, or click to browse
2. Search for a word, or use a quick search category
3. Note the page numbers, and give them to your VSO or doctor

The search runs in your browser. The file is not uploaded.
    `,
  },

  "the-tribunal": {
    title: "The Tribunal",
    content: `
Practice a Board of Veterans' Appeals hearing with an AI judge.

## How to use it

1. Read the audio notice and tick the box to acknowledge it
2. Choose a judge
3. Answer by typing, or by voice if you allow the microphone

The judge needs AI: load the on-device AI or add your own Gemini API key. Voice input uses your browser's speech recognition, so type if you do not want your voice processed by it. This is practice only, not legal representation.
    `,
  },

  "legislative-watchdog": {
    title: "Legislative Watchdog",
    content: `
Follow VA rule changes published in the Federal Register.

## How to use it

1. Search by condition or keyword
2. Open a card's link to read the notice itself
3. Check the comment deadline on proposed rules

Your browser asks federalregister.gov for the latest notices. Rules can be changed or withdrawn, so read the notice before you act on it.
    `,
  },

  "field-manual": {
    title: "Field Manual",
    content: `
This manual. It explains what each tool does and how to use it.

## Finding your way

- Pick a tool or topic in the list. On a phone, open the list with the menu button
- Sections with an arrow open to show their topics, starting with **Overview**
- On larger screens, use the search box at the top of the list
- **Start tour** walks you through the app, and **Report bug** tells us about a problem
    `,
  },

  "the-bunker": {
    title: "The Bunker",
    content: `
Back up and restore your data.

## What you can do

- **Download Backup** saves your data to a file. The file is not encrypted, so keep it somewhere safe
- **Download Dossier** saves a readable report of your main records
- **Import Backup** restores from a file. **Merge** is selected for you; **Replace** overwrites
- **Restore Previous Data** undoes a restore
- **Clear All Data** removes your saved information from this browser

Quick Exit leaves the site fast but does not erase anything.
    `,
  },

  "cloud-sync": {
    title: "Cloud Sync",
    content: `
Keep an encrypted backup in your own cloud storage.

## How to use it

1. Connect Google Drive, or Dropbox or OneDrive if they are set up
2. Choose a passphrase and keep it safe. Without it, you cannot restore on another device
3. Back up, and later restore from the list of backups

Google Drive always needs a passphrase. On Dropbox and OneDrive you can use a key kept on this device instead, but then only this device can open the backup.
    `,
  },

  "va-gov-integration": {
    title: "VA.gov Integration",
    content: `
Signing in to VA.gov from Vet-Rate is not available in this version.

## Getting your records

1. Sign in at VA.gov yourself and download your Blue Button medical report
2. Open **Blue Button X-Ray** and drop the report in
3. For your C-File or service records, use **FOIA Keysmith** to write the request
    `,
  },

  "knowledge-base": {
    title: "Knowledge Base",
    content: `
See what the app has read from your documents: your service, conditions, timeline and insights.

## What you can do

- Review and edit the details, then save them
- Export a copy
- **Clear All Data** deletes all your data in the app, not only the Knowledge Base
    `,
  },
};
