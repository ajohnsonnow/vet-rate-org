# ADR-013: The knowledge shards the assistant queries are ordinary files in the repository

**Status:** Accepted (owner decision, 2026-12-01)  
**Date:** 2026-12-01  
**Context:** A check of the live site found it serving Git LFS pointer text for every data file under `public/dkb-index`.

---

## Context

Every chunk and vector file under `public/dkb-index` was committed as Git LFS pointer text, 131 to 133 bytes each. `.gitattributes` has no `filter=lfs` rule, so the pointer text was the tracked content. [ADR-003](./ADR-003-dkb-web-file-only.md) describes the same situation for `diamond_knowledge_full.json`. Render does not resolve Git LFS, so production answered requests for those files with pointer text and HTTP 200.

When the experimental full-DKB grounding setting is on (`src/utils/dkbGroundingFlag.js`), the assistant retrieves passages from six shards, listed in `DKB_SHARD_IDS` in `src/utils/aiSystemPrompts.js`. One of them, `ecfr`, lives under `public/legal-index` and was always a real file. The other five (`m21_1`, `m21_5`, `cavc`, `fedcir`, `ogc`) live under `public/dkb-index` and contributed nothing in production. Until the loader learned to leave out a shard it cannot load, one pointer file also discarded the passages of the shard that did load.

## Decision

The chunk and vector files of `cavc`, `fedcir`, `m21_1`, `m21_5` and `ogc` are committed as ordinary git blobs: 10 files, 76,957,895 bytes, about 20 MB as git stores them. The largest is 32.2 MB, under GitHub's 50 MB warning and its 100 MB limit. Each committed blob has the SHA-256 and size recorded in the pointer it replaced.

`bva` (about 200 MB, with one file of 93 MB) and `m21_4` stay as pointers. Nothing queries them.

`src/__tests__/services/dkbShardFiles.test.js` fails if a queried shard's files are pointers again or disagree with `registry.json`.

## Alternatives considered

- **Keep Git LFS and fetch the objects during the Render build.** This needs `git lfs` in Render's build image and spends GitHub LFS bandwidth on every build. It cannot be tried without a production build, and a build that failed to fetch the objects would ship pointers again unless it checked for them.
- **Host the shards somewhere else, such as object storage or a CDN.** That adds a second origin to `connect-src` and an account to pay for and keep in step with `registry.json`.
- **Leave the pointers.** Shard grounding stays inert in production, so it cannot be evaluated there.

## Consequences

- A clone grows by about 20 MB. That is permanent, because git history keeps every version of a file.
- Rebuilding a shard adds its whole stored size to history again, since embedding vectors do not delta-compress. Rebuild a shard when its content has changed, not on a schedule. If rebuilds become routine, move the shards out of the repository (the second alternative).
- Do not add a `filter=lfs` rule that matches these paths. The next `git add` would turn the files back into pointers. The test named above catches that.
- A browser with the setting on downloads up to 77 MB of shard data. `dkbShardedRag.js` does not keep a part in memory between queries, and the service worker does not cache `.jsonl` or `.bin` files, so every query requests every part again and relies on the browser's HTTP cache. The retrieval is also limited to `DKB_SHARD_TIMEOUT_MS` (4 seconds) and falls back to the curated entries when it runs out. Measure the download and the time per query before the setting is offered to everyone.

## Shard warm-up (2026-12-08)

The first question after a page load used to download every part inside the 4 second limit and fall back to the curated entries. Over a throttled connection (9 Mbps, 170 ms) a cold first question was not answered from the shards. It took 11.5 to 17.0 seconds to come back in three runs during development, and 18.4 and 19.0 seconds in two review runs on a browser with an in-memory cache. That is the time for the question, not for the download: the full cold download of all six shards on that connection took 69.7 to 73.7 seconds when it was measured in review.

**What it does.** `src/services/dkbShardWarmup.js` starts when the veteran opens the assistant with the bubble, and only while the full-corpus setting is on and the browser does not ask to save data. It runs at most once per page load. It requests each part's chunk and vector file with the same URL as `dkbShardedRag.js`, reads each response to its end and drops it, one part at a time, so the one-part-in-memory rule still holds. It stops when the page is unloaded or enters the back/forward cache (`pagehide`), when the setting is turned off in this tab or another, or when another tab clears local storage and the setting is then off. A failure of any kind stops it without a console message. It does not stop or pause when the tab goes to the background. It does not change retrieval, ranking or the 4 second limit.

**Which shards.** The shards that every backend queries come first, smallest first by the vector size in `registry.json`. The court shards (`cavc`, `fedcir`) follow, and only while the effective AI mode (the backend that is ready, the same value a question reads) queries them. The decision is made again before each part, so an on-device engine that finishes loading or a key that is added changes the plan. While no backend is ready, only the shards every backend queries are fetched; a court shard is fetched only when, at the moment of that decision, a backend is ready whose mode queries it. A question asked with no backend ready stops at "No AI available" before any shard retrieval.

**Data.** With an on-device backend ready the warm-up downloads `ecfr`, `ogc`, `m21_1` and `m21_5`: 20,930,076 bytes, 19.96 MiB. With a cloud or local-server backend ready it downloads all six shards: 75.89 MiB. While no backend is ready it downloads only the four shards every backend queries (19.96 MiB) and leaves out the two court shards (58,645,456 bytes, 55.93 MiB). In the measured runs a warm cache cost one revalidation request per file (a 304) when the question came.

**The model host.** Opening the assistant with the setting on also starts the query embedder, which loads the embedding model from `huggingface.co` before any question is asked. A veteran who has not typed anything has then contacted that host.

**A browser that does not keep the files.** Some browsers drop the large files (Chromium with an in-memory cache, as in Playwright's default context and probably a private window; the 14.3 MB `m21_1` chunks, the 19 MB `fedcir` chunks and the 32 MB `cavc` chunks were dropped, the small files were kept). After each file the warm-up asks the cache with `fetch(url, { cache: "only-if-cached", mode: "same-origin" })`, which answers for a stale entry and fails for a missing one without touching the network, and cancels the answer's body. At the first file that is not there the warm-up stops for the rest of the page load. In a measured run on a throttled connection that cost 19.97 MiB (`m21_5`, `ogc`, `ecfr` and `m21_1`). The version before the check spent 85.89 MiB in one development run and 88.7 MiB in one review run. After the check no file was downloaded twice. The browser prints one `net::ERR_CACHE_MISS` line for the failed check; the warm-up prints nothing. The first question in such a browser is still not answered from the shards. A page restored from the back/forward cache does not resume a warm-up that `pagehide` aborted. That is a known limitation and is not fixed.

**Options not built.** Cache Storage would keep the files in browsers that drop them and would skip the 304 requests (2.66 to 2.74 seconds for the twelve requests of the six-shard set on the throttled connection, measured in review), but when a new service worker activates its `activate` handler deletes every cache whose name is not the current `CACHE_VERSION`, `"vetrate-v3"` (`public/service-worker.js` lines 36 and 106 to 108). Nothing in the repository's build changes that value, so this happens when the worker file changes, not on every deploy, and a shard cache under another name would be deleted then and the files downloaded again. 76 MiB also needs quota handling. Holding the bodies in memory for the first question breaks the one-part-in-memory rule. Splitting the shard files into smaller ones would let more of them stay in a small cache.

**When the assistant starts open.** When `vet_rate_ai_assistant_used` is set and `vetrate-tour-completed` is not, `useAIAssistant.js` starts with the assistant open (lines 9 to 18). `open()` is not called, so `startShardWarmup()` is not called and no warm-up starts. The first question then behaves as it did before the warm-up.

**Before the setting gets a control in the interface.** Show the sizes, with a way to cancel and to clear what was downloaded. Take the connection type into account. Do not warm again when the files are already cached. Pause while the page is hidden. Name the model host in the privacy text. Use a storage choice that works in private windows: Cache Storage is the candidate, with its cache name added to the wipe list (`AtomicWipe.jsx`) and to the service worker's keep list.

**Known and not changed here.** A retrieval that runs out of its 4 seconds is not cancelled. `retrieveShardPassages` in `src/utils/aiSystemPrompts.js` races the retrieval against a timer (lines 1686 and 1691), and the loader fetches without an abort signal (`src/services/dkbShardedRag.js`, `fetchText` at line 75 and `fetchBytes` at line 81), so the downloads keep running after the answer has given up. The curated-entries file the fallback needs, `/data/diamond_knowledge.json` (fetched at `aiSystemPrompts.js` line 1415), is 8,224,550 bytes, 7.84 MiB. Measured in review on a browser with an in-memory cache, against a build of `main` at `36a2cb10`, a cold first question took 18.4 seconds to reach the model on the throttled connection and 4.6 seconds unthrottled, with the shard downloads sharing the connection with that file. While the first retrieval is still running a second question skips shard retrieval and uses the curated entries only, because `shardRetrievalInFlight` is still set (`aiSystemPrompts.js` lines 1652 and 1665 to 1670); it is cleared when the retrieval itself finishes (line 1682).

**Amendment, 2026-12-19.** The `ogc` shard was removed because none of its 893 entries carried VA's own opinion text. The assistant now retrieves from five shards. The figures above that count `ogc` (six shards, 10 files, 76,957,895 bytes, the warm-up download sizes) are out of date by that shard's two files: 342,912 bytes of vectors and 368,281 bytes of chunks.

**Amendment, 2026-12-20.** The `ogc` shard is back, rebuilt from VA's own opinion text and holding only the 55 opinions named on an allow list (`scripts/legal-ingestion/ogc-keep-list.json`; the other 407 of the 462 on VA's index are left out): 470 chunks, 830,693 bytes of chunks and 180,480 bytes of vectors, 1,011,173 bytes (0.96 MiB) in all. The assistant retrieves from six shards again. The figures above that were counted before the 2026-12-19 removal or after it are out of date. Counted from the files: the four shards every backend queries (`ecfr`, `ogc`, `m21_1`, `m21_5`) are 21,230,056 bytes (20.25 MiB) and all six shards are 79,875,512 bytes (76.18 MiB). The two court shards are unchanged.
