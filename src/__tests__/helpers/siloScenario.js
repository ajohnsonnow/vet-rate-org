/**
 * Shared scenario for the veteran switch engine's unit tests: two invented
 * veterans on one device, and readers for what ended up where. Everything
 * takes the device from createSiloDevice() (siloTestPage.js).
 */
import { expect } from "vitest";
import {
  ACTIVE_SILO_KEY,
  SILO_SWITCH_JOURNAL_KEY,
  isDeviceKey,
} from "../../utils/siloScope";

export const A_FIELDS = {
  initials: "AB",
  caseRef: "CASE-1",
  authorizationAcknowledged: true,
};
export const B_FIELDS = {
  initials: "CD",
  caseRef: "CASE-2",
  authorizationAcknowledged: true,
};

export const A_DATA = {
  vet_rate_veteran_profile: '{"branch":"Army","note":"alpha"}',
  vet_rate_my_ratings: '[{"name":"Knee","rating":10}]',
  "vet-rate-palette": "pride",
  vetrate_ai_consent: "true",
  vet_rate_data_schema_version: "2.0.0",
};
export const B_DATA = {
  vet_rate_veteran_profile: '{"branch":"Navy","note":"bravo"}',
  "vet-rate-palette": "default",
  vet_rate_data_schema_version: "3.1.0",
};
export const DEVICE_DATA = {
  "vet-rate-theme": "dark",
  vetrate_language: "es",
  vet_rate_wrapped_key_vso_test: "wrapped-key-material",
};

export const SNAPSHOT_DB = "VetRate_SiloSnapshot";
export const GENERATION_KEY = "vetrate_silo_park_generation";
export const KEYVAL_DB = "keyval-store";
export const MARKER = "vet_rate_migrated_to_indexeddb";
export const NOTICE_SELECTOR = "[data-vetrate-silo-notice]";

export function plant(device, data) {
  for (const [key, value] of Object.entries(data)) device.disk.set(key, value);
}

export function veteranData(device) {
  return Object.fromEntries(
    [...device.disk].filter(([key]) => !isDeviceKey(key)),
  );
}

export function journal(device) {
  const raw = device.disk.get(SILO_SWITCH_JOURNAL_KEY);
  return raw === undefined ? null : JSON.parse(raw);
}

export function plantJournal(device, value) {
  device.disk.set(SILO_SWITCH_JOURNAL_KEY, JSON.stringify(value));
}

export function journalPhases(page) {
  return page.writes
    .filter(([op, key]) => op === "setItem" && key === SILO_SWITCH_JOURNAL_KEY)
    .map(([, , value]) => JSON.parse(value).phase);
}

function snapshotRecord(device, silo) {
  const name = silo.legacy ? SNAPSHOT_DB : `${SNAPSHOT_DB}__s_${silo.id}`;
  return device.idb.records(name, "snapshot")[0];
}

export function snapshotOf(device, silo) {
  const record = snapshotRecord(device, silo);
  return record ? Object.fromEntries(record.sealed.entries) : undefined;
}

/** The number of the park that wrote the veteran's snapshot. */
export function snapshotGeneration(device, silo) {
  return snapshotRecord(device, silo)?.generation;
}

/**
 * Puts an earlier copy of localStorage back: what a browser that was killed
 * before it had written localStorage to disk finds when it starts again.
 */
export function rollBackStorage(device, saved) {
  device.disk.clear();
  for (const [key, value] of saved) device.disk.set(key, value);
}

export function deleteRecord(device, database, store, key) {
  return new Promise((resolve) => {
    const request = device.idb.indexedDB.open(database);
    request.onsuccess = () => {
      const tx = request.result.transaction(store);
      tx.objectStore(store).delete(key);
      tx.oncomplete = resolve;
    };
  });
}

/**
 * Turns VSO mode on with veteran A (legacy, owning A_DATA) and adds veteran
 * B, then reloads so the page under test booted in VSO mode as A.
 */
export async function deviceWithTwoVeterans(device) {
  plant(device, { ...DEVICE_DATA, ...A_DATA });
  const setup = await device.openPage();
  setup.engine.installWriteGuard();
  const a = await setup.engine.createSilo(A_FIELDS);
  const b = await setup.engine.createSilo(B_FIELDS);
  const page = await device.reloadPage(setup);
  expect(await page.boot()).toMatchObject({ mode: "vso", siloId: a.id });
  return { page, a, b };
}

/** Boots the next page, following any reload the boot itself asks for. */
export async function bootNext(device, page, options) {
  let next = await device.reloadPage(page);
  let state = await next.boot(options);
  for (let hops = 0; state.mode === "reloading" && hops < 3; hops += 1) {
    next = await device.reloadPage(next);
    state = await next.boot(options);
  }
  return { page: next, state };
}

/**
 * A browser started again: every earlier page is gone and so is its
 * sessionStorage. Boots the first page, following any reload boot asks for.
 */
export async function restartBrowser(device, options) {
  let page = await device.openPage();
  let state = await page.boot(options);
  for (let hops = 0; state.mode === "reloading" && hops < 3; hops += 1) {
    page = await device.reloadPage(page);
    state = await page.boot(options);
  }
  return { page, state };
}

/** Visits A and B in turn and checks each still has exactly its own data. */
export async function expectBothVeteransIntact(
  device,
  page,
  a,
  b,
  expectedB = {},
) {
  let current = page;
  if (device.disk.get(ACTIVE_SILO_KEY) !== a.id) {
    expect(veteranData(device)).toEqual(expectedB);
    await current.switchTo(a.id);
    current = (await bootNext(device, current)).page;
  }
  expect(veteranData(device)).toEqual(A_DATA);
  await current.switchTo(b.id);
  current = (await bootNext(device, current)).page;
  expect(veteranData(device)).toEqual(expectedB);
  await current.switchTo(a.id);
  await bootNext(device, current);
  expect(veteranData(device)).toEqual(A_DATA);
}
