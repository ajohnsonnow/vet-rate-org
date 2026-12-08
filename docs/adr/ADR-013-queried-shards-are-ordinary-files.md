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
