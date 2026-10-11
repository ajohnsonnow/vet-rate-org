import { readFileSync } from "node:fs";
import { test, expect, Page, Route } from "@playwright/test";

/**
 * VSO silos leakage suite (docs/VSO_SILOS_SPEC.md section 7).
 *
 *   T1  after a switch to a new veteran, nothing of the previous veteran is
 *       readable: not in localStorage, sessionStorage, any database that is
 *       not the previous veteran's own, any cache, or on screen
 *   T2  switching back, every storage area of the previous veteran is exactly
 *       as it was recorded
 *
 * Both run twice: once with the data owned by the first (legacy) veteran,
 * whose databases keep their unsuffixed names, and once with it owned by a
 * veteran added later, whose databases carry that veteran's suffix.
 *
 * T3 (the engine's side) and T4 are in vso-switch-engine.spec.ts. The parts of
 * T3 and T5 to T8 that need the VSO screens are listed at the bottom as fixme.
 *
 * There are no VSO screens yet, so the registry and the veterans are created
 * by calling the modules from the page. All veteran data here is invented.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

const APP_ROOT = "**/src/appRoot.jsx*";
const SESSION_SILO_KEY = "vetrate_session_silo";
const OWNER_CANARY = "CANARY_A_5d81c2";
const OTHER_CANARY = "CANARY_B_e07f39";

const FIRST_FIELDS = {
  initials: "QF",
  caseRef: "E2E-F1",
  authorizationAcknowledged: true,
};
const ADDED_FIELDS = {
  initials: "QA",
  caseRef: "E2E-A2",
  authorizationAcknowledged: true,
};
const NEW_FIELDS = {
  initials: "QB",
  caseRef: "E2E-B3",
  authorizationAcknowledged: true,
};

interface Silo {
  id: string;
  legacy: boolean;
}

interface DatabaseState {
  version: number;
  stores: Record<string, { count: number; digest: string }>;
  markers: string[];
}

interface StorageState {
  local: Record<string, string>;
  veteranLocal: Record<string, string>;
  session: Record<string, string>;
  databases: Record<string, DatabaseState>;
  cacheUrlsWithMarkers: string[];
  elsewhere: Record<string, string>;
}

// Holds the app back on demand. With the import of the app root held, a page
// load stops where the pre-boot has put the veteran's keys in place and no app
// code has run, so storage can be read without the app writing to it.
interface AppGate {
  hold: () => void;
  release: () => Promise<void>;
}

async function installAppGate(page: Page): Promise<AppGate> {
  let holding = false;
  let held: Route[] = [];
  await page.route(APP_ROOT, (route) => {
    if (holding) held.push(route);
    else void route.continue();
  });
  return {
    hold: () => {
      holding = true;
      held = [];
    },
    release: async () => {
      holding = false;
      const waiting = held;
      held = [];
      // A route held for a document that has since been replaced is gone.
      for (const route of waiting) await route.continue().catch(() => {});
    },
  };
}

async function waitForApp(page: Page): Promise<void> {
  await page
    .locator("#main-content")
    .waitFor({ state: "attached", timeout: 45_000 });
}

async function reloadApp(page: Page): Promise<void> {
  await page.reload();
  await waitForApp(page);
}

// Keeps the first-run dialogs out of the way. Written into whichever
// workspace is live, never from an init script: that would run again on every
// reload and write into every veteran.
async function seedReturningUser(page: Page): Promise<void> {
  await page.evaluate((appVersion) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vet_rate_last_seen_version", appVersion);
    localStorage.setItem("vetrate-tour-completed", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
  }, APP_VERSION);
}

async function createSilo(
  page: Page,
  fields: typeof FIRST_FIELDS,
): Promise<Silo> {
  return page.evaluate(async (silo) => {
    const engine = await import("/src/utils/siloSwitch.js");
    return engine.createSilo(silo);
  }, fields);
}

// Switches (or locks, when `toId` is the active veteran) and resolves once
// the page that follows the reload has the veteran's workspace in place. With
// `holdApp` the app is not loaded on that page.
async function switchTo(
  page: Page,
  gate: AppGate,
  toId: string,
  { holdApp }: { holdApp: boolean },
): Promise<void> {
  if (holdApp) gate.hold();
  await page.evaluate((id) => {
    const marked = window as unknown as {
      __beforeSwitch?: boolean;
      __switchError?: string;
    };
    marked.__beforeSwitch = true;
    void import("/src/utils/siloSwitch.js")
      .then((engine) => engine.switchSilo(id))
      .catch((error: { code?: string }) => {
        marked.__switchError = String(error?.code ?? error);
      });
  }, toId);

  await expect
    .poll(
      () =>
        page
          .evaluate(async () => {
            const marked = window as unknown as {
              __beforeSwitch?: boolean;
              __switchError?: string;
            };
            if (marked.__switchError) return `failed: ${marked.__switchError}`;
            // AC4: a switch is a full page load, never an in-place swap.
            if (marked.__beforeSwitch) return "still the old document";
            const engine = await import("/src/utils/siloSwitch.js");
            return engine.getSiloBootState();
          })
          .catch(() => "navigating"),
      { timeout: 90_000 },
    )
    .toMatchObject({ mode: "vso", siloId: toId });
  if (!holdApp) await waitForApp(page);
}

// One marker in every storage surface of spec section 7's setup list, written
// through the module that owns the surface so each lands where the app would
// put it. Resolves the outcome of each step.
async function plantEverywhere(
  page: Page,
  canary: string,
): Promise<Record<string, unknown>> {
  return page.evaluate(async (marker) => {
    const outcome: Record<string, unknown> = {};
    const load = (path: string) => import(/* @vite-ignore */ path);
    const step = async (label: string, run: () => unknown) => {
      try {
        outcome[label] = (await run()) ?? true;
      } catch (error) {
        outcome[label] = `FAILED: ${String(error)}`;
      }
    };

    const profile = await load("/src/utils/veteranProfile.js");
    const claims = await load("/src/utils/claimsStorage.js");
    await step("profile", () =>
      profile.saveVeteranProfile({
        firstName: `${marker}First`,
        lastName: "Testerly",
        branch: "Army",
      }),
    );
    await step("ratings", () =>
      profile.saveMyRatings([
        {
          id: "r1",
          name: `${marker} knee strain`,
          rating: 10,
          diagnosticCode: "5260",
        },
      ]),
    );
    await step("claims", () =>
      claims.saveClaim({ conditionName: `${marker} claim` }),
    );
    await step("statements", () =>
      claims.saveStatementForCondition({
        condition: `${marker} claim`,
        primaryCondition: null,
        statement: `${marker} statement`,
      }),
    );
    await step("serviceHistory", () =>
      profile.addDeployment({
        location: `${marker} Camp Example`,
        startDate: "2010-01-01",
        endDate: "2010-12-31",
      }),
    );
    await step("symptomLog", () => {
      localStorage.setItem(
        "vetrate_symptom_logs",
        JSON.stringify([
          {
            id: "1700000000000",
            type: "migraine",
            date: "2026-01-05",
            time: "10:00",
            severity: 7,
            duration: "2 hours",
            prostrating: true,
            notes: `${marker} symptom note`,
            createdAt: "2026-01-05T10:00:00.000Z",
          },
        ]),
      );
    });
    await step("paletteAndConsent", () => {
      localStorage.setItem("vet-rate-palette", "pride");
      localStorage.setItem("vetrate_ai_consent", "true");
      // AC3: a key the app has never seen is veteran data.
      localStorage.setItem("vet_rate_future_x", `${marker} unknown key`);
    });
    await step("myPacketDocument", async () => {
      const packet = await load("/src/utils/myPacketManager.js");
      const saved = await packet.saveDocumentToPacket({
        fileName: `${marker}-letter.pdf`,
        fileSize: 4321,
        rawText: `${marker} raw text of an invented letter`,
        extractedData: { note: `${marker} extracted` },
      });
      return saved.success;
    });
    await step("cFilePageBatch", async () => {
      // processLargePDF opens its database before it looks at the file, so
      // the database exists under the name the module itself resolves.
      const extractor = await load("/src/utils/pdfExtractor.js");
      await extractor
        .processLargePDF(
          new File(["not a pdf"], "canary.pdf", { type: "application/pdf" }),
        )
        .catch(() => undefined);
      const { siloDbName } = await load("/src/utils/siloDb.js");
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(siloDbName("VetRate_CFileStream"));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("page_batches", "readwrite");
        tx.objectStore("page_batches").put({
          batchKey: `${marker}-session:0`,
          sessionKey: `${marker}-session`,
          batchIndex: 0,
          text: `${marker} page batch`,
          stats: {},
          savedAt: 1,
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    });
    await step("knowledgeBase", async () => {
      const vkbModule = await load("/src/utils/veteranKnowledgeBase.js");
      const vkb = await vkbModule.loadVKB();
      vkb.e2eCanary = `${marker} knowledge base`;
      await vkbModule.saveVKB(vkb);
      await vkbModule.addDocumentToVKB({
        fileName: `${marker}-record.pdf`,
        fileSize: 2468,
        classification: "OTHER",
        summary: `${marker} summary of an invented record`,
      });
    });
    await step("userDocVector", async () => {
      const index = await load("/src/utils/userDocSemanticIndex.js");
      const store = await index.createIdbStore();
      await store.putBatch([
        {
          id: `${marker}:0`,
          sessionKey: `${marker}-session`,
          page: 1,
          chunk: 0,
          text: `${marker} vector chunk`,
          vec: new Int8Array(8),
        },
      ]);
      store.close?.();
    });
    await step("autoBackup", async () => {
      const backup = await load("/src/utils/autoBackup.js");
      await backup.performBackup("manual");
    });
    await step("keyvalPacket", async () => {
      const persistent = await load("/src/utils/persistentStorage.js");
      return persistent.saveToIndexedDB({
        canary: `${marker} complete packet`,
      });
    });
    await step("aiAuditLog", async () => {
      const audit = await load("/src/utils/aiAuditLog.js");
      await audit.logModelCall({
        tag: `${marker}-tag`,
        model: "invented-model",
      });
    });
    await step("bugReport", async () => {
      const bugs = await load("/src/utils/bugReportStorage.js");
      await bugs.saveBugReport({
        additionalContext: `${marker} bug context`,
        category: "ui",
        severity: "low",
      });
    });
    // Not on the spec's list, but it is the ninth per-veteran database.
    await step("featureRequest", async () => {
      const requests = await load("/src/utils/featureRequestStorage.js");
      await requests.saveFeatureRequest({
        title: `${marker} feature`,
        description: `${marker} feature description`,
      });
    });
    await step("sessionStorage", () => {
      sessionStorage.setItem("vet_rate_va_raw_data", `${marker} session`);
    });
    return outcome;
  }, canary);
}

// Reads every storage area the origin has. Each database is walked record by
// record with a cursor; a store is reduced to a count and a digest, and to
// which of the markers it holds.
async function inspectStorage(
  page: Page,
  markers: string[],
): Promise<StorageState> {
  return page.evaluate(async (needles) => {
    const { isDeviceKey } = await import("/src/utils/siloScope.js");
    const asText = (value: unknown) =>
      JSON.stringify(value, (_key, item) => {
        if (item instanceof Blob) return `[Blob ${item.size} ${item.type}]`;
        if (item instanceof ArrayBuffer) {
          return `[ArrayBuffer ${Array.from(new Uint8Array(item)).join(",")}]`;
        }
        if (ArrayBuffer.isView(item)) {
          const bytes = new Uint8Array(
            item.buffer,
            item.byteOffset,
            item.byteLength,
          );
          return `[${item.constructor.name} ${Array.from(bytes).join(",")}]`;
        }
        return item;
      });
    // A parked workspace lists its keys in the order the browser enumerated
    // them, and Firefox does not keep that order across a reload. What is
    // compared is what was parked, not that order. Nor the number of the park
    // that wrote the record: it goes up with every park (spec section 3.4
    // step 8, amended 2026-10-11) and is not the veteran's data.
    const inKeyOrder = (record: unknown) => {
      const parked = record as {
        sealed?: { entries?: [string, string][] };
        generation?: number;
      };
      if (!Array.isArray(parked?.sealed?.entries)) return record;
      const entries = [...parked.sealed.entries].sort(([a], [b]) =>
        a < b ? -1 : a > b ? 1 : 0,
      );
      const { generation: _parkNumber, ...whatWasParked } = parked;
      return { ...whatWasParked, sealed: { ...parked.sealed, entries } };
    };
    const digestOf = async (text: string) => {
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(text),
      );
      return Array.from(new Uint8Array(bytes), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
    };
    const entriesOf = (storage: Storage) => {
      const entries: Record<string, string> = {};
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key !== null) entries[key] = storage.getItem(key) ?? "";
      }
      return entries;
    };

    const local = entriesOf(localStorage);
    const veteranLocal = Object.fromEntries(
      Object.entries(local).filter(([key]) => !isDeviceKey(key)),
    );

    const databases: Record<
      string,
      {
        version: number;
        stores: Record<string, { count: number; digest: string }>;
        markers: string[];
      }
    > = {};
    for (const info of await indexedDB.databases()) {
      const name = info.name ?? "";
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const stores: Record<string, { count: number; digest: string }> = {};
      const found = new Set<string>();
      for (const storeName of Array.from(db.objectStoreNames)) {
        const records = await new Promise<string[]>((resolve, reject) => {
          const lines: string[] = [];
          const request = db
            .transaction(storeName)
            .objectStore(storeName)
            .openCursor();
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const cursor = request.result;
            if (!cursor) {
              resolve(lines);
              return;
            }
            lines.push(
              `${asText(cursor.key)}=${asText(inKeyOrder(cursor.value))}`,
            );
            cursor.continue();
          };
        });
        const text = records.join("\n");
        for (const needle of needles) {
          if (text.includes(needle)) found.add(needle);
        }
        stores[storeName] = {
          count: records.length,
          digest: await digestOf(text),
        };
      }
      db.close();
      databases[name] = {
        version: db.version,
        stores,
        markers: [...found].sort(),
      };
    }

    const cacheUrlsWithMarkers: string[] = [];
    for (const cacheName of await caches.keys()) {
      const cache = await caches.open(cacheName);
      for (const request of await cache.keys()) {
        if (needles.some((needle) => request.url.includes(needle))) {
          cacheUrlsWithMarkers.push(`${cacheName}: ${request.url}`);
        }
      }
    }

    return {
      local,
      veteranLocal,
      session: entriesOf(sessionStorage),
      databases,
      cacheUrlsWithMarkers,
      // Places that outlive a reload of the same tab without being storage.
      elsewhere: {
        windowName: window.name,
        historyState: JSON.stringify(history.state),
        cookie: document.cookie,
        title: document.title,
        url: location.href,
      },
    };
  }, markers);
}

async function databaseNamesOf(page: Page, silo: Silo): Promise<string[]> {
  return page.evaluate(async (entry) => {
    const { PER_VETERAN_DB_BASES, dbNameForSilo } =
      await import("/src/utils/siloDb.js");
    return PER_VETERAN_DB_BASES.map((base: string) =>
      dbNameForSilo(base, entry),
    );
  }, silo);
}

// What a person looking at the page can read: its text and the values sitting
// in its form fields.
async function screenText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const fields = Array.from(
      document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        "input, textarea",
      ),
      (field) => field.value,
    );
    return `${document.body.innerText}\n${fields.join("\n")}`;
  });
}

async function openTool(page: Page, event: string): Promise<void> {
  await reloadApp(page);
  await page.evaluate(
    (name) => window.dispatchEvent(new CustomEvent(name)),
    event,
  );
  await page
    .locator('[role="dialog"]')
    .last()
    .waitFor({ state: "visible", timeout: 30_000 });
  // Tool dialogs fill in from storage after they mount.
  await page.waitForTimeout(2000);
}

interface Screens {
  myPacket: string;
  profile: string;
  documents: string;
  pathfinder: string;
  symptomLogger: string;
  aiContext: string;
  paletteClasses: string[];
}

// The screens spec section 7 names for T1(e), the AI context built from live
// storage, and the palette class for T1(f). `symptomLogger` is false to leave
// that tool closed.
async function readScreens(
  page: Page,
  { symptomLogger }: { symptomLogger: boolean },
): Promise<Screens> {
  await openTool(page, "openMyPacket");
  const myPacket = await screenText(page);
  await page.locator("#mypacket-tab-profile").click();
  await page.waitForTimeout(1000);
  const profile = await screenText(page);
  // The documents tab is read from the veteran's knowledge-base database.
  await page.locator("#mypacket-tab-documents").click();
  await page.waitForTimeout(1500);
  const documents = await screenText(page);

  await openTool(page, "openPathfinder");
  const pathfinder = await screenText(page);

  let symptomLoggerText = "";
  if (symptomLogger) {
    await openTool(page, "openSymptomLogger");
    await page
      .locator('[role="dialog"] button', { hasText: "History" })
      .first()
      .click();
    await page.waitForTimeout(500);
    symptomLoggerText = await screenText(page);
  }

  await reloadApp(page);
  const rest = await page.evaluate(async () => {
    const prompts = await import("/src/utils/aiSystemPrompts.js");
    return {
      aiContext:
        JSON.stringify(prompts.gatherVeteranContext()) +
        prompts.buildSystemPrompt({ task: "general" }),
      paletteClasses: [...document.documentElement.classList].filter((name) =>
        name.startsWith("palette-"),
      ),
    };
  });
  return {
    myPacket,
    profile,
    documents,
    pathfinder,
    symptomLogger: symptomLoggerText,
    ...rest,
  };
}

// T1 (a) to (d), and the places beyond the spec's list that survive a reload.
function expectNothingReadable(
  state: StorageState,
  canary: string,
  ownDatabases: string[],
): void {
  // (a) no localStorage value, device keys included
  for (const [key, value] of Object.entries(state.local)) {
    expect(`${key}=${value}`, `localStorage ${key}`).not.toContain(canary);
  }
  // (b) no record in any database that is not the marker's own veteran's
  for (const [name, database] of Object.entries(state.databases)) {
    if (ownDatabases.includes(name)) continue;
    expect(database.markers, `database ${name}`).not.toContain(canary);
  }
  // (c) not in sessionStorage
  expect(JSON.stringify(state.session)).not.toContain(canary);
  // (d) no cached request
  expect(
    state.cacheUrlsWithMarkers.filter((url) => url.includes(canary)),
  ).toEqual([]);
  expect(JSON.stringify(state.elsewhere)).not.toContain(canary);
}

for (const ownerKind of ["legacy", "added"] as const) {
  test.describe(`VSO silo isolation: data owned by the ${ownerKind} veteran`, () => {
    test.describe.configure({ timeout: 480_000 });

    test("T1 + T2: nothing is readable from another veteran's workspace, and switching back loses nothing", async ({
      page,
    }) => {
      const gate = await installAppGate(page);

      // --- Setup: VSO mode on, the workspace under test open --------------
      await page.goto("/");
      await waitForApp(page);
      await seedReturningUser(page);
      const first = await createSilo(page, FIRST_FIELDS);
      expect(first.legacy).toBe(true);
      let owner = first;
      if (ownerKind === "added") {
        owner = await createSilo(page, ADDED_FIELDS);
        expect(owner.legacy).toBe(false);
        await reloadApp(page);
        await switchTo(page, gate, owner.id, { holdApp: false });
        await seedReturningUser(page);
      }
      await reloadApp(page);

      const planted = await plantEverywhere(page, OWNER_CANARY);
      for (const [surface, outcome] of Object.entries(planted)) {
        expect(String(outcome), surface).not.toContain("FAILED");
      }
      // The debounced auto-backup and packet autosave have run.
      await page.waitForTimeout(4000);

      // The screens do show this veteran's data. The Symptom Logger is left
      // closed here: on the dev server React runs its mount effects twice,
      // and the tool's save effect then writes an empty list over the stored
      // log. Its marker is checked in storage instead.
      const ownScreens = await readScreens(page, { symptomLogger: false });
      expect(ownScreens.myPacket).toContain(OWNER_CANARY);
      expect(ownScreens.profile).toContain(`${OWNER_CANARY}First`);
      expect(ownScreens.documents).toContain(`${OWNER_CANARY}-record.pdf`);
      expect(ownScreens.pathfinder).toContain(OWNER_CANARY);
      expect(ownScreens.aiContext).toContain(`${OWNER_CANARY} knee strain`);
      expect(ownScreens.paletteClasses).toEqual(["palette-pride"]);

      // --- Record that workspace's state ----------------------------------
      // A lock parks the workspace; the page that follows has it back in
      // place, and with the app held nothing writes to it while it is read.
      await switchTo(page, gate, owner.id, { holdApp: true });
      const ownerDatabases = await databaseNamesOf(page, owner);
      const recorded = await inspectStorage(page, [OWNER_CANARY]);

      const markedKeys = Object.entries(recorded.veteranLocal)
        .filter(([, value]) => value.includes(OWNER_CANARY))
        .map(([key]) => key);
      expect(markedKeys).toEqual(
        expect.arrayContaining([
          "vet_rate_veteran_profile",
          "vet_rate_my_ratings",
          "vet_rate_saved_claims",
          "vet_rate_statements",
          "vet_rate_service_history",
          "vetrate_symptom_logs",
          "vet_rate_future_x",
        ]),
      );
      expect(recorded.veteranLocal["vet-rate-palette"]).toBe("pride");
      expect(recorded.veteranLocal["vetrate_ai_consent"]).toBe("true");
      // All nine of the veteran's databases exist and hold the marker.
      for (const name of ownerDatabases) {
        expect(recorded.databases[name]?.markers, name).toEqual([OWNER_CANARY]);
      }
      // A lock clears sessionStorage (spec section 2), so it is not part of
      // what T2 compares.
      expect(Object.keys(recorded.session)).toEqual([SESSION_SILO_KEY]);

      // --- T1: a new veteran ----------------------------------------------
      const other = await createSilo(page, NEW_FIELDS);
      expect(other.legacy).toBe(false);
      await switchTo(page, gate, other.id, { holdApp: true });
      const otherDatabases = await databaseNamesOf(page, other);

      // Before any app code has run: a new workspace holds no veteran key
      // at all, and the tab's sessionStorage is this veteran's alone.
      const atBoot = await inspectStorage(page, [OWNER_CANARY]);
      expect(atBoot.veteranLocal).toEqual({});
      expect(atBoot.session).toEqual({ [SESSION_SILO_KEY]: other.id });
      expectNothingReadable(atBoot, OWNER_CANARY, ownerDatabases);

      await gate.release();
      await waitForApp(page);
      await seedReturningUser(page);
      // The new veteran gets data of their own, so the way back can be
      // checked for it too.
      await reloadApp(page);
      await page.evaluate(async (marker) => {
        const profile = await import("/src/utils/veteranProfile.js");
        profile.saveMyRatings([
          { id: "r1", name: `${marker} shoulder strain`, rating: 30 },
        ]);
        localStorage.setItem("vet-rate-palette", "navy");
        const { storage } = await import("/src/utils/storage.js");
        await storage.setItem("e2e_keyval_canary", `${marker} keyval`);
        sessionStorage.setItem("vet_rate_va_raw_data", `${marker} session`);
      }, OTHER_CANARY);

      // (e) the screens, and the AI context built from live storage
      const otherScreens = await readScreens(page, { symptomLogger: true });
      for (const [screen, text] of Object.entries(otherScreens)) {
        expect(String(text), screen).not.toContain(OWNER_CANARY);
      }
      expect(otherScreens.aiContext).toContain(OTHER_CANARY);
      // (f) the palette is not the previous veteran's
      expect(otherScreens.paletteClasses).not.toContain("palette-pride");

      // (a) to (d) again, now that the app has run here and opened its tools
      const withApp = await inspectStorage(page, [OWNER_CANARY, OTHER_CANARY]);
      expectNothingReadable(withApp, OWNER_CANARY, ownerDatabases);
      // The previous veteran's records are all still on disk, under their
      // own names only.
      for (const name of ownerDatabases) {
        expect(withApp.databases[name]?.markers, name).toEqual([OWNER_CANARY]);
      }
      // The new veteran's records are under the new veteran's names only.
      const holdingOther = Object.entries(withApp.databases)
        .filter(([, database]) => database.markers.includes(OTHER_CANARY))
        .map(([name]) => name);
      expect(holdingOther.length).toBeGreaterThan(0);
      expect(
        holdingOther.filter((name) => !otherDatabases.includes(name)),
      ).toEqual([]);

      // --- T2: back to the owner ------------------------------------------
      await switchTo(page, gate, owner.id, { holdApp: true });
      const restored = await inspectStorage(page, [OWNER_CANARY, OTHER_CANARY]);

      expect(restored.veteranLocal).toEqual(recorded.veteranLocal);
      for (const name of ownerDatabases) {
        expect(
          { ...restored.databases[name], markers: [OWNER_CANARY] },
          name,
        ).toEqual(recorded.databases[name]);
        expect(restored.databases[name].markers, name).toEqual([OWNER_CANARY]);
      }
      expect(restored.session).toEqual({ [SESSION_SILO_KEY]: owner.id });
      // And nothing of the other veteran came back with it.
      expectNothingReadable(restored, OTHER_CANARY, otherDatabases);

      // With the app running again the same data is on screen as before.
      await gate.release();
      await waitForApp(page);
      const backScreens = await readScreens(page, { symptomLogger: false });
      expect(backScreens.myPacket).toContain(OWNER_CANARY);
      expect(backScreens.profile).toContain(`${OWNER_CANARY}First`);
      expect(backScreens.documents).toContain(`${OWNER_CANARY}-record.pdf`);
      expect(backScreens.aiContext).toContain(`${OWNER_CANARY} knee strain`);
      expect(backScreens.aiContext).not.toContain(OTHER_CANARY);
      expect(backScreens.paletteClasses).toEqual(["palette-pride"]);
    });
  });
}

test.describe("VSO silo isolation: waiting for the VSO screens", () => {
  test.fixme("T3: a second tab reloads within 5 seconds and its banner names the new veteran", () => {
    // Needs the "You are working on" banner (sprint S3). The engine's side,
    // that the tab reloads onto the new veteran and its late writes are
    // dropped, is covered in vso-switch-engine.spec.ts.
  });

  test.fixme("T5: deleting a veteran leaves no database with their suffix and no wrapped key", () => {
    // Needs the delete dialog (sprint S3) and deletion by key destruction
    // (encryption brief, sprint B4).
  });

  test.fixme("T6: axe finds nothing on the banner, switcher, add dialog and wizard, and none of them scrolls sideways", () => {
    // Needs those screens (sprint S3).
  });

  test.fixme("T7: the policy gates, AC8 to AC15, one test each", () => {
    // Needs the VSO setting and the cloud, consent and export gates (sprints
    // S3 and S4).
  });

  test.fixme("T8: after the browser is closed without locking, the notice is shown", () => {
    // Needs the "Last session wasn't locked" notice (sprint S3). That the
    // live keys are kept over the older snapshot is covered in
    // vso-switch-engine.spec.ts.
  });
});
