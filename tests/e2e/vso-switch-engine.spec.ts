import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";

/**
 * VSO silos sprint S2: the switch engine and the per-veteran database wiring,
 * in a real browser (docs/VSO_SILOS_SPEC.md sections 3.3 to 3.5).
 *
 *   AC4  switching reloads the page, and afterwards the AI context is built
 *        from the active veteran's data only
 *   AC5  the palette, AI consent and schema version follow their veteran
 *   AC6  a crash at the begin, parked or unparking journal phase is recovered
 *        with no data lost for either veteran
 *
 * There are no VSO screens yet, so the registry and the veterans are created
 * by calling the modules from the page. All veteran data here is invented.
 */

const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

const ACTIVE_KEY = "vetrate_active_silo";
const JOURNAL_KEY = "vetrate_silo_switch_journal";
const REGISTRY_KEY = "vetrate_vso_registry";
const NOTICE = "[data-vetrate-silo-notice]";

const A_FIELDS = {
  initials: "QA",
  caseRef: "E2E-A1",
  authorizationAcknowledged: true,
};
const B_FIELDS = {
  initials: "QB",
  caseRef: "E2E-B2",
  authorizationAcknowledged: true,
};

interface Silo {
  id: string;
  legacy: boolean;
}

// What each veteran owns. `exact` values must come back byte for byte;
// `canary` is the marker that must never be found in the other workspace.
function veteranFixture(tag: "A" | "B") {
  const canary = `CANARY_${tag}_${tag === "A" ? "7f3a" : "c91d"}`;
  return {
    canary,
    exact: {
      vet_rate_my_ratings: JSON.stringify([
        { name: `${canary} knee strain`, rating: tag === "A" ? 10 : 30 },
      ]),
      vet_rate_saved_claims: JSON.stringify([
        { condition: `${canary} claim`, status: "draft" },
      ]),
      vet_rate_future_x: `${canary} key the app has never seen`,
    },
    palette: tag === "A" ? "pride" : "navy",
    consent: tag === "A" ? "true" : null,
    // Newer than the app's own, so its migrations leave it exactly as written.
    schemaVersion: tag === "A" ? "99.0.0" : "98.0.0",
  };
}
const A = veteranFixture("A");
const B = veteranFixture("B");

async function waitForApp(page: Page): Promise<void> {
  await page
    .locator("#main-content")
    .waitFor({ state: "attached", timeout: 30_000 });
}

// Keeps the first-run dialogs of the single-user app out of the way. Written
// once, into whatever workspace is live, never from an init script: an init
// script would run again on every reload and write into every veteran.
async function seedReturningUser(page: Page): Promise<void> {
  await page.evaluate((appVersion) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vet_rate_last_seen_version", appVersion);
    localStorage.setItem("vetrate-tour-completed", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
  }, APP_VERSION);
}

async function reloadApp(page: Page): Promise<void> {
  await page.reload();
  await waitForApp(page);
}

// Leaves a journal in storage and reloads, as one step inside the page. Done
// as two steps from here, the running app can make a write in between: the
// guard drops it, the page takes that as another tab switching and reloads
// itself, and the two reloads race.
async function crashWithJournal(page: Page, journal: string): Promise<void> {
  const loaded = page.waitForEvent("load");
  await page
    .evaluate(
      ({ key, value }) => {
        localStorage.setItem(key, value);
        location.reload();
      },
      { key: JOURNAL_KEY, value: journal },
    )
    .catch(() => undefined);
  await loaded;
}

async function createSilo(page: Page, fields: typeof A_FIELDS): Promise<Silo> {
  return page.evaluate(async (silo) => {
    const engine = await import("/src/utils/siloSwitch.js");
    return engine.createSilo(silo);
  }, fields);
}

// Resolves once the switch has reloaded the page and the app is back up.
async function switchTo(page: Page, siloId: string): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __beforeSwitch: boolean }).__beforeSwitch = true;
  });
  const loaded = page.waitForEvent("load");
  await page.evaluate((id) => {
    void import("/src/utils/siloSwitch.js").then((engine) =>
      engine.switchSilo(id),
    );
  }, siloId);
  await loaded;
  await waitForApp(page);
  // AC4: a switch is a full page load, never an in-place swap.
  expect(
    await page.evaluate(
      () => (window as unknown as { __beforeSwitch?: boolean }).__beforeSwitch,
    ),
  ).toBeUndefined();
  expect(
    await page.evaluate((key) => localStorage.getItem(key), ACTIVE_KEY),
  ).toBe(siloId);
}

async function plantVeteranData(
  page: Page,
  fixture: ReturnType<typeof veteranFixture>,
): Promise<void> {
  await page.evaluate((data) => {
    for (const [key, value] of Object.entries(data.exact)) {
      localStorage.setItem(key, value);
    }
    localStorage.setItem("vet-rate-palette", data.palette);
    localStorage.setItem("vet_rate_data_schema_version", data.schemaVersion);
    if (data.consent === null) localStorage.removeItem("vetrate_ai_consent");
    else localStorage.setItem("vetrate_ai_consent", data.consent);
    sessionStorage.setItem("vet_rate_va_raw_data", `${data.canary} session`);
  }, fixture);
}

async function plantIdbData(page: Page, canary: string): Promise<void> {
  await page.evaluate(async (marker) => {
    const { storage } = await import("/src/utils/storage.js");
    await storage.setItem("e2e_keyval_canary", `${marker} keyval`);
    const vkbModule = await import("/src/utils/veteranKnowledgeBase.js");
    const vkb = await vkbModule.loadVKB();
    vkb.e2eCanary = `${marker} knowledge base`;
    await vkbModule.saveVKB(vkb);
    const backup = await import("/src/utils/autoBackup.js");
    await backup.performBackup("manual");
  }, canary);
}

interface Workspace {
  boot: { mode: string; siloId?: string; lastSessionUnlocked?: boolean };
  active: string | null;
  journal: string | null;
  values: Record<string, string | null>;
  localText: string;
  sessionText: string;
  paletteClasses: string[];
  aiContext: string;
  keyvalCanary: unknown;
  vkbCanary: unknown;
}

async function readWorkspace(page: Page): Promise<Workspace> {
  return page.evaluate(
    async ({ activeKey, journalKey }) => {
      const engine = await import("/src/utils/siloSwitch.js");
      const { isDeviceKey } = await import("/src/utils/siloScope.js");
      const prompts = await import("/src/utils/aiSystemPrompts.js");
      const { storage } = await import("/src/utils/storage.js");
      const vkbModule = await import("/src/utils/veteranKnowledgeBase.js");

      const values: Record<string, string | null> = {};
      const veteranEntries: string[] = [];
      for (const key of Object.keys(localStorage)) {
        values[key] = localStorage.getItem(key);
        if (!isDeviceKey(key)) {
          veteranEntries.push(`${key}=${localStorage.getItem(key)}`);
        }
      }
      const vkb = await vkbModule.loadVKB({ fresh: true });
      return {
        boot: engine.getSiloBootState(),
        active: localStorage.getItem(activeKey),
        journal: localStorage.getItem(journalKey),
        values,
        localText: veteranEntries.join("\n"),
        sessionText: JSON.stringify({ ...sessionStorage }),
        paletteClasses: [...document.documentElement.classList].filter((c) =>
          c.startsWith("palette-"),
        ),
        aiContext:
          JSON.stringify(prompts.gatherVeteranContext()) +
          prompts.buildSystemPrompt({ task: "general" }),
        keyvalCanary: await storage.getItem("e2e_keyval_canary"),
        vkbCanary: vkb?.e2eCanary ?? null,
      };
    },
    { activeKey: ACTIVE_KEY, journalKey: JOURNAL_KEY },
  );
}

// Walks every record of every database and reports which databases hold the
// marker. Binary fields are skipped; the markers here are all strings.
async function databasesContaining(
  page: Page,
  marker: string,
): Promise<string[]> {
  return page.evaluate(async (needle) => {
    const names = (await indexedDB.databases()).map((db) => db.name ?? "");
    const hits: string[] = [];
    for (const name of names) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      let found = false;
      for (const storeName of Array.from(db.objectStoreNames)) {
        const records = await new Promise<unknown[]>((resolve, reject) => {
          const request = db
            .transaction(storeName)
            .objectStore(storeName)
            .getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const text = JSON.stringify(records, (_key, value) =>
          value instanceof Blob || ArrayBuffer.isView(value)
            ? undefined
            : value,
        );
        if (text.includes(needle)) found = true;
      }
      db.close();
      if (found) hits.push(name);
    }
    return hits.sort();
  }, marker);
}

function expectOwnData(
  workspace: Workspace,
  fixture: ReturnType<typeof veteranFixture>,
): void {
  for (const [key, value] of Object.entries(fixture.exact)) {
    expect(workspace.values[key], key).toBe(value);
  }
  expect(workspace.values["vet-rate-palette"]).toBe(fixture.palette);
  expect(workspace.values["vetrate_ai_consent"] ?? null).toBe(fixture.consent);
  expect(workspace.values["vet_rate_data_schema_version"]).toBe(
    fixture.schemaVersion,
  );
  expect(workspace.paletteClasses).toEqual([`palette-${fixture.palette}`]);
  expect(workspace.aiContext).toContain(`${fixture.canary} knee strain`);
  expect(workspace.aiContext).toContain(`${fixture.canary} claim`);
}

function expectNothingOf(workspace: Workspace, canary: string): void {
  expect(workspace.localText).not.toContain(canary);
  expect(workspace.sessionText).not.toContain(canary);
  expect(workspace.aiContext).not.toContain(canary);
  expect(String(workspace.keyvalCanary)).not.toContain(canary);
  expect(String(workspace.vkbCanary)).not.toContain(canary);
}

/**
 * Turns VSO mode on with veteran A owning the data already in the browser,
 * adds veteran B, and leaves the page booted in VSO mode as A.
 */
async function startWithTwoVeterans(page: Page): Promise<{ a: Silo; b: Silo }> {
  await page.goto("/");
  await waitForApp(page);
  await seedReturningUser(page);
  await plantVeteranData(page, A);
  const a = await createSilo(page, A_FIELDS);
  const b = await createSilo(page, B_FIELDS);
  expect(a.legacy).toBe(true);
  expect(b.legacy).toBe(false);
  await reloadApp(page);
  await plantIdbData(page, A.canary);
  return { a, b };
}

test.describe("VSO switch engine", () => {
  test.describe.configure({ timeout: 180_000 });

  test("AC4 + AC5: a switch reloads into the other veteran's workspace and nothing crosses over", async ({
    page,
  }) => {
    const consoleText: string[] = [];
    page.on("console", (message) => consoleText.push(message.text()));

    const { a, b } = await startWithTwoVeterans(page);

    let workspace = await readWorkspace(page);
    expect(workspace.boot).toMatchObject({ mode: "vso", siloId: a.id });
    expectOwnData(workspace, A);
    expect(workspace.keyvalCanary).toBe(`${A.canary} keyval`);
    expect(workspace.vkbCanary).toBe(`${A.canary} knowledge base`);

    // --- To B: a new, empty workspace -------------------------------------
    await switchTo(page, b.id);
    workspace = await readWorkspace(page);
    expect(workspace.boot).toMatchObject({ mode: "vso", siloId: b.id });
    expect(workspace.journal).toBeNull();
    expectNothingOf(workspace, A.canary);
    // AC5: B does not inherit A's palette, consent or schema version.
    expect(workspace.paletteClasses).toEqual([]);
    expect(workspace.values["vetrate_ai_consent"] ?? null).toBeNull();
    await expect
      .poll(() =>
        page.evaluate(() =>
          localStorage.getItem("vet_rate_data_schema_version"),
        ),
      )
      .not.toBe(A.schemaVersion);
    // Device settings stay put across the switch.
    expect(workspace.values["vetrate-tour-completed"]).toBe("true");
    expect(workspace.values["vet_rate_last_seen_version"]).toBe(APP_VERSION);

    // A's records are all still on disk, and none of them under B's names.
    const suffixB = `__s_${b.id}`;
    const holdingA = await databasesContaining(page, A.canary);
    expect(holdingA).toEqual(
      expect.arrayContaining([
        "VetRateAutoBackup",
        "VetRateVKB",
        "VetRate_SiloSnapshot",
        "keyval-store",
      ]),
    );
    expect(holdingA.filter((name) => name.endsWith(suffixB))).toEqual([]);

    // SPEC-DEFECT-1: B's keyval store was never "migrated", so it holds no
    // copy of the registry or of any other device key.
    const keyvalOfB = await page.evaluate(async (name) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const store = db.transaction("keyval").objectStore("keyval");
      const read = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve) => {
          request.onsuccess = () => resolve(request.result);
        });
      const keys = (await read(store.getAllKeys())).map(String);
      const marker = await read(store.get("vet_rate_migrated_to_indexeddb"));
      db.close();
      return { keys, marker };
    }, `keyval-store${suffixB}`);
    expect(keyvalOfB.marker).toBe("true");
    expect(keyvalOfB.keys).not.toContain(REGISTRY_KEY);
    expect(keyvalOfB.keys).not.toContain(ACTIVE_KEY);
    expect(keyvalOfB.keys).not.toContain("vet_rate_last_seen_version");

    // --- B gets its own data ----------------------------------------------
    await seedReturningUser(page);
    await plantVeteranData(page, B);
    await reloadApp(page);
    await plantIdbData(page, B.canary);
    workspace = await readWorkspace(page);
    expectOwnData(workspace, B);
    expectNothingOf(workspace, A.canary);

    // --- Back to A: exactly as it was left --------------------------------
    await switchTo(page, a.id);
    workspace = await readWorkspace(page);
    expect(workspace.boot).toMatchObject({ mode: "vso", siloId: a.id });
    expectOwnData(workspace, A);
    expectNothingOf(workspace, B.canary);
    expect(workspace.keyvalCanary).toBe(`${A.canary} keyval`);
    expect(workspace.vkbCanary).toBe(`${A.canary} knowledge base`);
    // sessionStorage does not survive a switch in either direction.
    expect(workspace.sessionText).not.toContain("CANARY_");

    // --- And to B again ---------------------------------------------------
    await switchTo(page, b.id);
    workspace = await readWorkspace(page);
    expectOwnData(workspace, B);
    expectNothingOf(workspace, A.canary);
    expect(workspace.keyvalCanary).toBe(`${B.canary} keyval`);
    expect(workspace.vkbCanary).toBe(`${B.canary} knowledge base`);

    // B's records live only under B's suffixed names.
    const holdingB = await databasesContaining(page, B.canary);
    expect(holdingB.length).toBeGreaterThan(0);
    expect(holdingB.filter((name) => !name.endsWith(suffixB))).toEqual([]);

    // The engine never puts a veteran's label in the console, title or URL.
    const logged = consoleText.join("\n");
    for (const label of [A_FIELDS.caseRef, B_FIELDS.caseRef]) {
      expect(logged).not.toContain(label);
      expect(await page.title()).not.toContain(label);
      expect(page.url()).not.toContain(label);
    }
  });

  test("a lock parks the workspace and the next boot brings it back", async ({
    page,
  }) => {
    const { a } = await startWithTwoVeterans(page);

    await switchTo(page, a.id);

    const workspace = await readWorkspace(page);
    expect(workspace.boot).toMatchObject({
      mode: "vso",
      siloId: a.id,
      unparked: true,
    });
    expectOwnData(workspace, A);
    expect(workspace.journal).toBeNull();
  });

  test("a plain reload keeps the live keys and reports the session was not locked", async ({
    page,
  }) => {
    const { a, b } = await startWithTwoVeterans(page);
    // Give A a snapshot that is older than what the session then writes.
    await switchTo(page, b.id);
    await switchTo(page, a.id);
    await page.evaluate(() =>
      localStorage.setItem("vet_rate_future_x", "written after the last park"),
    );

    await reloadApp(page);

    const workspace = await readWorkspace(page);
    expect(workspace.boot).toMatchObject({
      mode: "vso",
      siloId: a.id,
      unparked: false,
      lastSessionUnlocked: true,
      lastSessionReplaced: false,
    });
    expect(workspace.values["vet_rate_future_x"]).toBe(
      "written after the last park",
    );
  });

  // A browser writes localStorage to disk some time after the page asked, and
  // the snapshot at once. Killed soon after a lock, it starts again with
  // localStorage as it was before the edit and the lock: no journal, the old
  // keys, the old park number. That state is put in place here by hand; the
  // kill itself was run separately (see ADR-012 section 6, decision 11).
  test("a lock survives the browser stopping before localStorage was saved", async ({
    page,
  }) => {
    const { a } = await startWithTwoVeterans(page);
    const beforeEdit = await page.evaluate(() =>
      Object.entries({ ...localStorage }),
    );
    await page.evaluate(() =>
      localStorage.setItem("vet_rate_future_y", "edited, then locked"),
    );
    await switchTo(page, a.id);
    expect(
      await page.evaluate(() => localStorage.getItem("vet_rate_future_y")),
    ).toBe("edited, then locked");

    const loaded = page.waitForEvent("load");
    await page
      .evaluate((entries) => {
        localStorage.clear();
        for (const [key, value] of entries) localStorage.setItem(key, value);
        sessionStorage.clear();
        location.reload();
      }, beforeEdit)
      .catch(() => undefined);
    await loaded;
    await waitForApp(page);

    const workspace = await readWorkspace(page);
    expect(workspace.boot).toMatchObject({
      mode: "vso",
      siloId: a.id,
      unparked: true,
      lastSessionUnlocked: false,
      lastSessionReplaced: true,
    });
    expect(workspace.values["vet_rate_future_y"]).toBe("edited, then locked");
    expectOwnData(workspace, A);
    expect(workspace.journal).toBeNull();
  });
});

test.describe("VSO switch engine: recovery after a crash (AC6)", () => {
  test.describe.configure({ timeout: 240_000 });

  // The state a crash leaves is built by hand, the way spec section 7 (T4)
  // describes, on top of snapshots the engine itself wrote. Veteran keys are
  // changed first and the journal is written last: once a journal exists the
  // write guard drops every veteran write this page makes.
  async function prepare(page: Page): Promise<{ a: Silo; b: Silo }> {
    const { a, b } = await startWithTwoVeterans(page);
    await switchTo(page, b.id);
    await seedReturningUser(page);
    await plantVeteranData(page, B);
    await switchTo(page, a.id);
    expectOwnData(await readWorkspace(page), A);
    return { a, b };
  }

  async function expectBothIntact(page: Page, a: Silo, b: Silo): Promise<void> {
    const active = await page.evaluate(
      (key) => localStorage.getItem(key),
      ACTIVE_KEY,
    );
    if (active !== a.id) {
      expectOwnData(await readWorkspace(page), B);
      await switchTo(page, a.id);
    }
    let workspace = await readWorkspace(page);
    expectOwnData(workspace, A);
    expectNothingOf(workspace, B.canary);
    await switchTo(page, b.id);
    workspace = await readWorkspace(page);
    expectOwnData(workspace, B);
    expectNothingOf(workspace, A.canary);
  }

  // Removes roughly half of the veteran keys, as a crash part-way through
  // step 3 (or part-way through an unpark) would leave them.
  async function removeHalfTheVeteranKeys(page: Page): Promise<number> {
    return page.evaluate(async () => {
      const { isDeviceKey } = await import("/src/utils/siloScope.js");
      const keys = Object.keys(localStorage)
        .filter((key) => !isDeviceKey(key))
        .sort();
      const doomed = keys.filter((_key, index) => index % 2 === 0);
      for (const key of doomed) localStorage.removeItem(key);
      return doomed.length;
    });
  }

  // Parks the live keys exactly as step 2 does, through the snapshot module.
  async function parkLiveKeysOf(page: Page, silo: Silo): Promise<void> {
    await page.evaluate(async (entry) => {
      const { isDeviceKey } = await import("/src/utils/siloScope.js");
      const { writeSnapshot } = await import("/src/utils/siloSnapshot.js");
      const entries = Object.keys(localStorage)
        .filter((key) => !isDeviceKey(key))
        .map((key) => [key, localStorage.getItem(key)]);
      await writeSnapshot(entry, { v: 1, entries });
    }, silo);
  }

  test("at begin: the journal is thrown away and the outgoing veteran carries on", async ({
    page,
  }) => {
    const { a, b } = await prepare(page);
    await crashWithJournal(
      page,
      JSON.stringify({ phase: "begin", from: a.id, to: b.id }),
    );
    await waitForApp(page);

    const workspace = await readWorkspace(page);
    expect(workspace.boot).toMatchObject({ mode: "vso", siloId: a.id });
    expect(workspace.journal).toBeNull();
    expect(workspace.active).toBe(a.id);
    expectOwnData(workspace, A);
    await expectBothIntact(page, a, b);
  });

  test("at parked, before any key was removed: the switch is finished", async ({
    page,
  }) => {
    const { a, b } = await prepare(page);
    await parkLiveKeysOf(page, a);
    await crashWithJournal(
      page,
      JSON.stringify({ phase: "parked", from: a.id, to: b.id }),
    );
    await waitForApp(page);

    const workspace = await readWorkspace(page);
    expect(workspace.boot).toMatchObject({ mode: "vso", siloId: b.id });
    expect(workspace.journal).toBeNull();
    expect(workspace.active).toBe(b.id);
    expectOwnData(workspace, B);
    expectNothingOf(workspace, A.canary);
    await expectBothIntact(page, a, b);
  });

  test("at parked, part-way through removing the keys: the switch is finished", async ({
    page,
  }) => {
    const { a, b } = await prepare(page);
    await parkLiveKeysOf(page, a);
    expect(await removeHalfTheVeteranKeys(page)).toBeGreaterThan(2);
    await crashWithJournal(
      page,
      JSON.stringify({ phase: "parked", from: a.id, to: b.id }),
    );
    await waitForApp(page);

    const workspace = await readWorkspace(page);
    expect(workspace.boot).toMatchObject({ mode: "vso", siloId: b.id });
    expectOwnData(workspace, B);
    expectNothingOf(workspace, A.canary);
    await expectBothIntact(page, a, b);
  });

  test("at unparking, part-way through loading the keys: they are all loaded again", async ({
    page,
  }) => {
    const { a, b } = await prepare(page);
    // A is parked by a real lock, then half-loaded, then the crash.
    await parkLiveKeysOf(page, a);
    expect(await removeHalfTheVeteranKeys(page)).toBeGreaterThan(2);
    await crashWithJournal(
      page,
      JSON.stringify({ phase: "unparking", silo: a.id }),
    );
    await waitForApp(page);

    const workspace = await readWorkspace(page);
    expect(workspace.boot).toMatchObject({
      mode: "vso",
      siloId: a.id,
      unparked: true,
    });
    expect(workspace.journal).toBeNull();
    expectOwnData(workspace, A);
    await expectBothIntact(page, a, b);
  });

  test("an unreadable journal stops the app from loading and leaves storage alone", async ({
    page,
  }) => {
    await prepare(page);
    await crashWithJournal(page, "{not json");

    await expect(page.locator(NOTICE)).toContainText(
      "This veteran workspace could not be opened",
    );
    await expect(page.locator("#main-content")).toHaveCount(0);
    // Boot wrote nothing and removed nothing: the journal is as it was left
    // and veteran A's keys are all still there.
    const storage = await page.evaluate(() => ({ ...localStorage }));
    expect(storage[JOURNAL_KEY]).toBe("{not json");
    for (const [key, value] of Object.entries(A.exact)) {
      expect(storage[key], key).toBe(value);
    }
    expect(await page.locator(NOTICE).textContent()).not.toContain(
      A_FIELDS.caseRef,
    );
  });
});

test.describe("VSO switch engine: a second tab (spec 3.5)", () => {
  test.describe.configure({ timeout: 240_000 });

  test("is told, drops its writes, reloads onto the new veteran, and leaks nothing", async ({
    page,
    context,
  }) => {
    const { a, b } = await startWithTwoVeterans(page);
    const second = await context.newPage();
    await second.goto("/");
    await waitForApp(second);

    // The second tab tries to write A's profile the moment it hears a switch
    // has begun, on every storage event during it, and as it unloads. What
    // it saw is kept in window.name, which survives the reload.
    await second.evaluate(() => {
      const state = { attempts: 0, landed: 0, noticeSeen: false };
      const write = () => {
        state.attempts += 1;
        localStorage.setItem("vet_rate_late_key", "LATE_WRITE_FROM_A");
        localStorage.setItem("vet_rate_veteran_profile", "LATE_WRITE_FROM_A");
        if (localStorage.getItem("vet_rate_late_key") !== null) {
          state.landed += 1;
        }
        state.noticeSeen ||= !!document.querySelector(
          "[data-vetrate-silo-notice]",
        );
        window.name = JSON.stringify(state);
      };
      new BroadcastChannel("vetrate-silo").addEventListener("message", write);
      window.addEventListener("storage", write);
      window.addEventListener("pagehide", write);
    });

    const secondReloaded = second.waitForEvent("load");
    await switchTo(page, b.id);
    await secondReloaded;
    await waitForApp(second);

    // Two tabs coming up together on a brand-new workspace settle there:
    // neither one's boot makes the other reload again.
    let laterLoads = 0;
    const countLoad = () => {
      laterLoads += 1;
    };
    page.on("load", countLoad);
    second.on("load", countLoad);
    await page.waitForTimeout(3000);
    page.off("load", countLoad);
    second.off("load", countLoad);
    expect(laterLoads).toBe(0);

    // The second tab really did try, during the switch, and every attempt
    // was dropped while the notice was up.
    const late = JSON.parse(await second.evaluate(() => window.name));
    expect(late.attempts).toBeGreaterThan(0);
    expect(late.landed).toBe(0);
    expect(late.noticeSeen).toBe(true);

    // Both tabs are on B, and B holds nothing the second tab tried to write.
    for (const tab of [page, second]) {
      const workspace = await readWorkspace(tab);
      expect(workspace.boot).toMatchObject({ mode: "vso", siloId: b.id });
      expect(workspace.localText).not.toContain("LATE_WRITE_FROM_A");
      expectNothingOf(workspace, A.canary);
    }

    // A's parked data does not hold it either.
    await switchTo(page, a.id);
    const workspace = await readWorkspace(page);
    expectOwnData(workspace, A);
    expect(workspace.localText).not.toContain("LATE_WRITE_FROM_A");
    expect(workspace.values["vet_rate_late_key"]).toBeUndefined();
  });

  test("a tab waiting for another tab's switch drops its writes, and triple Escape still gets out", async ({
    page,
    context,
  }) => {
    const { b } = await startWithTwoVeterans(page);
    const second = await context.newPage();
    await second.route("https://www.weather.com/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<html><body>stub</body></html>",
      }),
    );
    await second.goto("/");
    await waitForApp(second);

    // A park that takes several seconds keeps the switch lock held.
    await page.evaluate((id) => {
      void import("/src/utils/siloSwitch.js").then((engine) =>
        engine.switchSilo(id, {
          codec: {
            seal: async (payload: unknown) => {
              await new Promise((resolve) => setTimeout(resolve, 8000));
              return payload;
            },
            open: async (sealed: unknown) => sealed,
          },
        }),
      );
    }, b.id);

    // The second tab has reloaded and is waiting its turn, with no app.
    await expect(second.locator(NOTICE)).toHaveText(
      "Another tab is switching veterans. This tab will continue when it has finished.",
    );
    await expect(second.locator(NOTICE)).toHaveAttribute("role", "alert");
    await expect(second.locator("#main-content")).toHaveCount(0);

    // The guard is dropping veteran writes; device keys still pass.
    const written = await second.evaluate(() => {
      localStorage.setItem("vet_rate_late_key", "dropped");
      localStorage.setItem("vet-rate-theme", "dark");
      return {
        late: localStorage.getItem("vet_rate_late_key"),
        theme: localStorage.getItem("vet-rate-theme"),
      };
    });
    expect(written).toEqual({ late: null, theme: "dark" });

    for (let press = 0; press < 3; press += 1) {
      await second.keyboard.press("Escape");
    }
    await second.waitForURL(/weather.com/, { timeout: 15_000 });
  });

  // A tab can be too busy to hear that a switch has begun: its own view of
  // storage is stale and none of its handlers run. Its writes are not what
  // protects the incoming veteran then; the page lock is. Nothing is loaded
  // until that tab has gone, and what it wrote in the meantime is removed.
  test("no keys are loaded while a tab that has not heard of the switch is still alive", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(
      browserName === "firefox",
      "Under Playwright's Firefox the switching tab's own reload does not complete until the busy tab is free again, so the waiting state this test checks never arises there",
    );
    const { a, b } = await startWithTwoVeterans(page);
    await switchTo(page, b.id);
    await seedReturningUser(page);
    await plantVeteranData(page, B);
    await switchTo(page, a.id);

    const second = await context.newPage();
    await second.goto("/");
    await waitForApp(second);
    // Blocks the second tab's main thread, then writes A's data the moment
    // it is free, before any of its event handlers have run.
    await second.evaluate(() => {
      setTimeout(() => {
        const until = performance.now() + 7000;
        while (performance.now() < until) {
          // busy
        }
        localStorage.setItem("vet_rate_late_key", "LATE_WRITE_FROM_A");
        localStorage.setItem("vet_rate_veteran_profile", "LATE_WRITE_FROM_A");
      }, 0);
    });

    const reloaded = page.waitForEvent("load");
    await page.evaluate((id) => {
      void import("/src/utils/siloSwitch.js").then((engine) =>
        engine.switchSilo(id),
      );
    }, b.id);
    await reloaded;

    // The switching tab is back, but B's keys are not in place yet.
    await expect(page.locator(NOTICE)).toHaveText(
      "Another tab still has the previous veteran open. This tab will continue when that tab has reloaded or been closed.",
    );
    await expect(page.locator("#main-content")).toHaveCount(0);
    const waiting = await page.evaluate((key) => {
      const text = JSON.stringify({ ...localStorage });
      return { journal: localStorage.getItem(key), text };
    }, JOURNAL_KEY);
    expect(JSON.parse(waiting.journal ?? "{}")).toEqual({
      phase: "unparking",
      silo: b.id,
    });
    expect(waiting.text).not.toContain(B.canary);

    // Once the busy tab comes round it reloads, and the switch completes.
    await waitForApp(page);
    await waitForApp(second);
    for (const tab of [page, second]) {
      const workspace = await readWorkspace(tab);
      expect(workspace.boot).toMatchObject({ mode: "vso", siloId: b.id });
      expectOwnData(workspace, B);
      expect(workspace.localText).not.toContain("LATE_WRITE_FROM_A");
      expect(workspace.values["vet_rate_late_key"]).toBeUndefined();
    }

    await switchTo(page, a.id);
    const workspace = await readWorkspace(page);
    expectOwnData(workspace, A);
    expect(workspace.localText).not.toContain("LATE_WRITE_FROM_A");
  });
});
