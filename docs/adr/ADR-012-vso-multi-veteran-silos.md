# ADR-012: VSO multi-veteran silos

**Status:** Proposed. S0, S1 and S2 are implemented. Since S2 the pre-boot, the write guard and the per-veteran database names run on every page load; with no veteran registry they change nothing (section 6). Accepting this ADR is Anth's call after Vera's V1 and V2 reports.
**Date:** 2026-10-08.
**Decided under:** [docs/VSO_SILOS_SPEC.md](../VSO_SILOS_SPEC.md) (decisions recorded 2026-09-24) and its companion [docs/VSO_ENCRYPTION_BRIEF.md](../VSO_ENCRYPTION_BRIEF.md).
**Numbering:** the spec calls this `ADR-004`. That number is taken by `ADR-004-service-entry-date-single-source-of-truth.md`, so this record uses the next free number, 012.

## 1. Context

A Veterans Service Officer may need to help several veterans on one device. The app has no multi-user code: every veteran-related value lives in `localStorage` under string-literal keys spread across about 100 files, in eleven or so IndexedDB opening sites, and in in-memory state. No veteran's data may appear in, be readable from, or be written into another veteran's workspace.

## 2. Decision

1. **Swap, do not prefix.** Everything that is not on an explicit device list belongs to a veteran. On a switch the veteran's `localStorage` keys are parked in a per-veteran store and removed, the incoming veteran's are loaded, and the page reloads. S1 supplies the classifier (`isDeviceKey` in `src/utils/siloScope.js`); the switch engine is S2.
2. **Fail closed on the classifier.** A key the list has never seen is veteran data (spec AC3). The device list is exact names plus four keystore prefixes. It is matched case-sensitively with no trimming, non-strings are veteran data, and a near miss such as `vet_rate_kek` (no trailing underscore) is veteran data. The cost of a wrong "veteran" is a preference that resets per veteran; the cost of a wrong "device" is a leak.
3. **Per-veteran database names.** `siloDbName(base)` in `src/utils/siloDb.js` returns `base` for the legacy (first) veteran, or when no registry exists, and `${base}__s_${id}` for every other veteran. It resolves the active veteran once at module load, which is safe because every switch reloads the page. If a registry exists but the active veteran cannot be resolved (no active id, an id the registry does not list, or an unreadable registry), the call throws `SiloScopeError`. It never falls back to the unsuffixed names, because those are the legacy veteran's data. The per-veteran base names are one frozen list (`PER_VETERAN_DB_BASES`, nine entries); shared databases (`VetRate_DKB`, `vet-rate-dbq-cache`) and model caches are deliberately not on it, and a test reads the source files that open databases to catch a new database that is on neither list.
4. **Registry.** `vetrate_vso_registry` is stored in shared `localStorage` with the fields in spec section 3.1. `src/utils/vsoRegistry.js` validates the exact field set on every read and write. An unreadable or malformed registry is a distinct `corrupt` state, never "absent", and the mutating functions refuse to overwrite it. The display label is derived from `initials` and `caseRef` and never stored. Timestamps are ISO 8601 UTC strings; `reviewBy` is a `YYYY-MM-DD` date or null. `addSilo` throws unless the authorization acknowledgement is true, and records `authAckAt`.
5. **Entry-point flag.** `VITE_VSO_MODE_ENABLED` (default `false`) is read by `src/config/vsoMode.js`, next to `vaAuth.js` and in the same style: only the string `true`, case-insensitively, turns it on. It is not routed through `featureFlags.js`, which treats unknown features as enabled. It gates the entry point only; `isVsoModeActive()` is true whenever a registry key exists, whatever the flag says (AC8), so data is never stranded by a build that turns the flag off.
6. **Label rules (Q6)** live in `src/utils/vsoLabel.js`. They are set out in section 3 below.
7. **Help page first (Q8, S0).** The "one browser profile per veteran" guidance ships now, with no flag, from the footer and from VSO Finder. It is the isolation a representative can have today.

## 3. Label rules as implemented

- Initials: one to four letters (any script), each optionally followed by one period, so `J.D.S.` and `JDS` pass and `JD.S.X` does not. The spec says "1-4 characters, with periods allowed" in one place and "1-4 letters" in another; this reading satisfies both and bounds the length at eight characters.
- Case reference: 1 to 24 characters from `A-Z a-z 0-9 space - _ / # .`.
- Both fields are normalised with NFKC and trimmed before any check, so full-width and other compatibility digits and letters fold to ASCII. Characters outside the allowed set (zero-width characters, soft hyphens, non-ASCII digits that survive NFKC) fail the format check, and are still counted as digits by the privacy check.
- Blocked: the digits are counted with every non-digit ignored, so separators of any kind, repeated or mixed separators, letters between digit groups and a `C` or `c` prefix make no difference. Nine or more digits are reported as an SSN; exactly eight as a VA file number. The count is taken per field and over the two fields together, so an identifier split across initials and case reference is caught. This is stricter than the spec's `\d{3}[-\s]?\d{2}[-\s]?\d{4}` and "8 to 9 digits in a row" patterns, which `123.45.6789`, `123/45/6789` or `1 2 3 4 5 6 7 8 9` slip past.
- Cost of that choice: a case reference with eight or more digits in total is refused, for example `2024-0042`, `2024-12-31`, or `CASE 1234 5678`. References with seven or fewer digits pass, for example `2024-042` or `CASE-1042`. Eight is the smallest count that can be a VA file number; a VSO whose scheme needs more digits has to add letters or shorten the number.
- Warned, not blocked: two consecutive capitalised alphabetic words (`Jane Roe`) in the case reference.
- Error messages never include the text that was entered, and a rejected result carries no value, so an SSN-shaped string typed into the field is not handed back to code that might log it.

## 4. Rejected alternatives

- Adding a veteran prefix to keys at all of the roughly 100 `localStorage` call sites: any key added later leaks by default.
- A proxy on `Storage.prototype` that rewrites keys: breaks the `key(i)` and `length` loops in `cloudEncryption.js` and `storage.js`.
- A separate subdomain per veteran: the strongest isolation, but every veteran would re-download the multi-gigabyte AI models, and it needs DNS changes.

## 5. Consequences and limits

- S1 changes no runtime behaviour. Only the S0 help page's own code is reachable from the app; the S1 modules have no importers outside their tests.
- The registry is read-modify-written with synchronous `localStorage` calls. Two tabs editing the registry at the same moment could interleave. The switch engine (S2) and the dialogs (S3) hold the `vetrate_silo_switch` web lock while they change it; the registry module does not take that lock itself.
- Browser-profile separation (the help page) protects veterans from each other, not the files if the device is lost. Per-veteran encryption is the companion brief and is required before VSO mode is turned on in production (spec F1, AC17).
- Legal questions Q3 and Q5 stay open for counsel. The authorization acknowledgement and the review-by reminder are product safeguards only; neither deletes anything.

## 6. S2: the switch engine as built

Added 2026-10-10. Files: `src/vsoPreboot.js`, `src/appRoot.jsx`, `src/utils/siloSwitch.js`, `src/utils/siloSnapshot.js`, `src/utils/siloKeyval.js`, `src/utils/nativeStorage.js`.

**Boot.** `src/main.jsx` imports `src/vsoPreboot.js` first and reaches the app (`src/appRoot.jsx`) only through a dynamic `import()` once the pre-boot has finished. The pre-boot's static import graph is a fixed short list, pinned by `src/__tests__/vsoPrebootGraph.test.js`; adding a module to it means checking that the module reads no veteran storage when it is evaluated. `safetyRedirect.js` is on that list, so the panic key and the cross-tab wipe listener install before the app is fetched. The build keeps the list out of the app's chunks with a `$initial` code-splitting group in `vite.config.js`; without it the shared modules land in an app chunk and the entry imports megabytes of app code statically.

**Decisions that differ from, or add to, spec sections 3.4 and 3.5.**

1. **The journal is handed over at step 4, not deleted.** A switch ends by writing `{phase:"unparking", silo:to}` and reloading; the boot that follows removes every veteran key, loads the snapshot, and only then deletes the journal. The spec deletes the journal at step 4 and writes a new one at boot. In between, nothing would mark the workspace as mid-switch: after a lock (`to = from`) the active veteran does not change, so a tab left behind would pass the guard, write into the emptied `localStorage`, and the next boot would keep that stray key as "live data" and never load the snapshot. The three phases and what recovery does for each are as the spec gives them.
2. **`localStorage.clear()` is not guarded.** Its only caller is the full data wipe (`AtomicWipe.jsx`), which must never be droppable. `siloDbWiring.test.js` fails if a second caller appears.
3. **The guard is installed on every page load.** It passes everything while no registry exists, so a tab opened before VSO mode was turned on is covered from the moment another tab switches, without waiting for an event to arrive.
4. **A tab that loaded with no registry counts as the legacy veteran.** It uses the unsuffixed database names and the live keys, which is that veteran's workspace. Its writes pass while the legacy veteran is active and are dropped once any other veteran is.
5. **The first veteran created is always the legacy one.** `createSilo` derives `legacy` from whether a registry exists; it is not a parameter.
6. **The migrated marker (SPEC-DEFECT-1) is written at creation and again at every VSO boot.** `addSilo` is synchronous and generates the id, so the marker cannot be written before the registry entry. The boot-time write covers a creation cut short between the two. In VSO mode the one-time `localStorage` to IndexedDB copy therefore never runs, for the legacy veteran included.
7. **A second web lock, the page lock, is what keeps one veteran's keys away from another veteran's page.** The guard runs in the page, so it cannot stop a tab that is too busy to have heard of the switch: that tab's view of storage is stale and none of its handlers have run. Every page whose app is running on a veteran's keys therefore holds `vetrate_silo_page`, shared, until its document is gone, and boot takes it exclusively before it loads keys after a switch. Nothing is loaded while a page that booted on another veteran is alive, and whatever that page wrote in the meantime is removed first. A page that never goes away keeps the next boot waiting, with a notice, rather than letting it through. Switching and creating need Web Locks and refuse without it; boot falls back to running unlocked, as `cloudEncryption.js` does.
8. **Boot stops, with a notice, rather than load the app on a workspace it could not open:** unreadable registry, no active veteran, a journal it cannot parse or that does not fit the registry, a snapshot that cannot be read. Loading the app on an empty workspace would let the next park overwrite the snapshot.
9. **Other tabs.** On `switch-begin`, or a storage event for the journal or the active veteran, a tab whose app is running drops its veteran writes from then on, stops auto-backup, clears its own `sessionStorage`, shows the notice and reloads at once; its next boot waits its turn on the switch lock. A page that is still booting ignores these signals, since it has no app to stop and reads everything again under the lock. A page restored from the back/forward cache checks whether it was left behind. Once the panic key has fired, nothing in the engine starts a reload: one begun after the redirect would cancel it. The notice sits below the Quick Exit button's layer.
10. **Boot writes no journal for a workspace that was never parked.** With no journal and no veteran keys the spec writes an `unparking` journal before looking for a snapshot. A journal tells every other tab on that veteran that a switch has begun, so two tabs opening a new workspace together reloaded each other. Boot now reads the snapshot first and journals only when there is one to load. With live keys present the snapshot is not opened at all.

**Snapshot.** One record per veteran in `VetRate_SiloSnapshot` (store `snapshot`, key path `id`): `{id, sealed}`, where `sealed` is whatever the seal function returned for `{v:1, entries:[[key, value], ...]}`. The write asks for `durability: "strict"`. Seal and open receive `{siloId, dbBase, store, key}`, the fields brief B section 3.2 binds a ciphertext to; in S2 both are the identity. The pair comes from `bootSilo`'s `unlock(silo)` option, which is spec step 7 and resolves at once in S2.

**`vet-rate-dbq-cache` stays shared.** `dbqOfflineStorage.js` writes only what it fetched from the static `/forms/` paths in `dbq-index.json`; `pdfDbqFiller.js` reads a cached blank and hands the filled copy to a download, never back to the cache. The cache does record which blank forms were downloaded on the device.

**Known limits.**

- The page lock is only taken by pages that booted in VSO mode, or that turned it on or switched. A tab that was opened before VSO mode existed, and is then too busy to hear that another tab turned it on and switched, is not waited for. Single-user pages do not take the lock because holding one for the life of the page would keep them out of the browser's back/forward cache.
- Between the moment a switch removes the outgoing veteran's keys and the moment the page unloads, that page's own timers still run. An autosave that fires in that gap reads emptied storage and can overwrite that same veteran's complete-packet backup in IndexedDB (or a Bunker file, until S4 turns automatic file writes off) with an empty one. It cannot reach another veteran's data. Stopping those writers at `switch-begin` belongs with S4's work in `persistentStorage.js`.
- In production the app's chunks are no longer hinted from `index.html`, so they start downloading one round trip later than on `main`. `modulepreload` hints for the app root's chunks would restore that without evaluating anything early; not done here.
- `AtomicWipe.jsx`'s fallback list, used only by browsers without `indexedDB.databases()`, knows neither the suffixed database names nor `VetRate_SiloSnapshot`. The spec forbids changing what the wipe does, so this is left for a decision.
- Turning VSO mode off removes the registry. If the veteran that remains is not the legacy one, its databases have suffixed names that nothing would open afterwards. That path is S3's to design.
- `lastOpenedAt` is not updated by a switch.
- The notices are plain, unstyled, English-only elements. S3 owns their presentation.
