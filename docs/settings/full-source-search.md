---
# Search VA's full source library

A switch in the Accessibility menu lets the AI assistant search the full text of VA's source collections when it answers. It is **off by default**.
---

## Where it is

Open the **Accessibility** menu in the header, go to **AI Features**, and use the switch **Search VA's full source library**. It is there because that menu is on every page and does not depend on which AI backend is loaded. On a phone, open the menu drawer first; the Accessibility menu is in it.

## What it searches

| AI mode                             | Collections searched                                                                               | Download                     |
| ----------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------- |
| On-device (Swarm, Local AI, wllama) | 38 CFR, the M21-1 and M21-5 claims manuals, 129 VA General Counsel opinions                        | about 60 MB                  |
| Cloud AI or a local server          | The same, plus the federal court decisions (Court of Appeals for Veterans Claims, Federal Circuit) | about 119 MB                 |
| No AI backend ready yet             | The on-device list, and the text says the cloud and local-server size                              | 60 MB, with a note on 119 MB |

Board of Veterans' Appeals decisions and the M21-4 manual are never searched. The sizes are the real file sizes plus the search model (`Xenova/bge-small-en-v1.5`, about 37 MB), computed by `src/utils/fullKnowledgeSearch.js`. A unit test compares them with the shipped files and fails if any differs by more than 10%.

## What happens when you turn it on or off

- **On:** nothing downloads until you open the assistant or ask the AI a question. Answers can take longer. If you open the assistant while it is on, the files are fetched in the background.
- **Off:** works at once. The next question does not use these sources, and downloads that have not finished are stopped. A search that is already under way, and the search model's download, cannot be stopped.
- **Files already downloaded** stay in your browser's cache. Clear this site's cached files in your browser settings to remove them. **Clear All Data** turns the switch off but cannot clear the browser's cache.
- **Data saver:** if your browser asks to save data, the files are not downloaded ahead of time. A question may still start the download. The switch says so.
- **If the browser will not save the setting** (storage blocked), the switch stays off and says so. If the files cannot be loaded, the assistant still answers from its built-in entries.
- **Other tabs** follow the switch without a reload, and so does the assistant's description of its own knowledge.

## Storage and backups

The setting is the `localStorage` key `vet_rate_experimental_full_dkb` (the value `"true"` means on). It is a device setting, not part of a veteran's data (`src/utils/siloScope.js`), and it is **not** in backups, like the other AI preferences. A restore does not start a download on a device nobody chose it for.
