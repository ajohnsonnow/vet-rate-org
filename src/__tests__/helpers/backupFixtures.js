/**
 * A made-up veteran with something saved in every place a backup covers.
 * backupRoundTrip.test.js fails if a listed key is missing here.
 */

export const LOCAL_ITEMS = {
  vet_rate_saved_claims: [
    { id: "claim_1", conditionName: "Tinnitus", status: "Drafting" },
    {
      id: "claim_2",
      conditionName: "Migraines",
      parentCondition: "Tinnitus",
      status: "Filed",
    },
  ],
  vet_rate_statements: {
    claim_1: {
      condition: "Tinnitus",
      statement: 'Ringing & "buzzing" <daily>',
    },
  },
  vet_rate_veteran_profile: {
    fullName: "Pat Example",
    branch: "Army",
    currentCombinedRating: 30,
    lastUpdated: "2026-11-02T10:00:00.000Z",
  },
  vet_rate_veteran_profile_unreadable_copy: "{not json",
  vet_rate_veteran_profile_unreadable_copy_1766102400000: "{also not json",
  vet_rate_saved_forms: [
    { id: "form_1", formType: "21-526EZ", title: "Claim", formData: { a: 1 } },
  ],
  vet_rate_my_ratings: [
    { id: "rating_1", name: "Tinnitus", rating: 10, side: "none" },
  ],
  vet_rate_service_history: {
    servicePeriods: [{ id: "p1", serviceStartDate: "2001-05-04" }],
    deployments: [{ location: "Example Base" }],
    schemaVersion: 2,
  },
  vet_rate_timeline_events: [
    { id: 1700000000000, title: "Injury", date: "2003-04-05" },
  ],
  vet_rate_timeline_removed_imports: ["abc123"],
  vet_rate_pain_maps: [{ id: "painmap_1", name: "Knee", painPoints: { k: 4 } }],
  vet_rate_gap_analyses: [{ condition: "Tinnitus", score: 40 }],
  vetrate_symptom_logs: [{ id: 5, symptom: "Headache", severity: 6 }],
  vetrate_symptom_logs_unreadable_backup: "[broken",
  vet_rate_claim_navigator_claims: {
    version: 1,
    lastUpdated: "2026-11-02T10:00:00.000Z",
    claims: [{ id: "claim_nav_1", title: "Original claim" }],
  },
  vet_rate_claim_navigator_settings: { remindersEnabled: true },
  vet_rate_claim_navigator_active: "true",
  vet_rate_claim_navigator_claim_created: { created: true, type: "original" },
  vet_rate_claim_navigator_phase_advanced: [
    { claimId: "claim_nav_1", fromPhase: "a", toPhase: "b" },
  ],
  vet_rate_claim_navigator_phase_advanced_unreadable_copy: "{{",
  vet_rate_itf_status: { filed: true, date: "2026-10-01T00:00:00.000Z" },
  vet_rate_itf_date: "2026-10-01",
  vet_rate_estimated_rating: "70",
  vet_rate_medical_records_status: { reviewed: true },
  cfile_analysis_completed: { completed: true },
  vet_rate_exam_prep_complete: "true",
  vet_rate_retro_pay_history: {
    history: [{ id: "h1", amount: 120 }],
    conditions: [{ id: "c1", name: "Tinnitus" }],
  },
  vet_rate_workflow_progress: { getting_started: { step: 2 } },
  vet_rate_manual_progress: { nexus: { completed: true, notes: "asked" } },
  vetrate_bdd_data: { separationDate: "2027-03-01" },
  vet_rate_va_records: { claims: [{ id: "600" }] },
  vetrate_my_packet_data: { personalInfo: { name: "Pat Example" } },
  vetrate_my_packet_meta: { documentCount: 2, byType: { DD214: 1 } },
  veteranProfile: { serviceHistory: { branch: "Army" } },
  vetrate_knowledge_base: {
    metadata: { documentCount: 2 },
    source: "indexeddb",
  },
  vet_rate_symptom_log: [{ id: 1, note: "old entry" }],
  vet_rate_conditions: ["Tinnitus"],
  vet_rate_buddy_statements: [{ id: 1, from: "Sam Example" }],
  vet_rate_evidence_timeline: [{ id: 1, title: "old event" }],
  vet_rate_nexus_letters: [{ id: 1, condition: "Migraines" }],
  "vet-rate-dbq-recent-searches": ["knee"],
  "vet-rate-theme": "light",
  "vet-rate-palette": "default",
  "vet-rate-color-blind-mode": "none",
  "vet-rate-reduced-motion": "true",
  "vet-rate-font-size": "large",
  vetrate_language: "es",
  "vetrate-focus-mode": "false",
  "vetrate-helper-mode": "true",
  "vetrate-helper-tooltips": "false",
  tinnitus_diagnosis: "true",
  sleep_apnea_nexus: "false",
};

// Kept on the device only. Each value is marked so a test can look for it in
// a backup.
export const PRIVATE_ITEMS = {
  vetrate_gemini_key: "PRIVATE-api-key",
  vet_rate_kek_meta: "PRIVATE-kek-meta",
  vet_rate_kek_verifier: "PRIVATE-kek-verifier",
  vet_rate_wrapped_key_google_drive_a: "PRIVATE-wrapped",
  vet_rate_backup_key_google_drive_b: "PRIVATE-raw-key",
  vet_rate_rotating_key_c: "PRIVATE-rotating",
  "vet-rate-tos-accepted": "PRIVATE-terms",
  "vet-rate-tos-accepted-date": "PRIVATE-terms-date",
  "vetrate_disclaimer-acknowledged": "PRIVATE-disclaimer",
  vetrate_ai_consent: "PRIVATE-consent",
  vetrate_local_server_config: "PRIVATE-server",
  vetrate_vso_registry: "PRIVATE-registry",
};

export const STORES = {
  documents: [
    {
      id: "doc_1",
      fileName: "dd214-example.pdf",
      classification: "DD214",
      rawText: "Example text",
      extractedData: { branch: "Army" },
      metadata: { pageCount: 2, fileSize: 1000 },
      lastUpdated: "2026-11-01T00:00:00.000Z",
    },
    {
      id: "doc_2",
      fileName: "records-example.pdf",
      classification: "MEDICAL",
      rawText: "Example record",
      metadata: { pageCount: 9, fileSize: 5000 },
      lastUpdated: "2026-11-02T00:00:00.000Z",
    },
  ],
  document_index: [
    {
      id: "doc_1",
      fileName: "dd214-example.pdf",
      classification: "DD214",
      fileSize: 1000,
    },
    {
      id: "doc_2",
      fileName: "records-example.pdf",
      classification: "MEDICAL",
      fileSize: 5000,
    },
  ],
  knowledge_base: [
    {
      id: "main",
      metadata: { documentCount: 2, lastUpdated: "2026-11-02T00:00:00.000Z" },
      personal: { fullName: "Pat Example" },
      medicalConditions: { current: [{ name: "Tinnitus" }] },
    },
  ],
};

export const toText = (value) =>
  typeof value === "string" ? value : JSON.stringify(value);

export function seedLocalItems(items = LOCAL_ITEMS) {
  for (const [key, value] of Object.entries(items)) {
    localStorage.setItem(key, toText(value));
  }
}

const SCHEMA = {
  VetRateMyPacket: ["documents", "document_index"],
  VetRateVKB: ["knowledge_base"],
};

function putAll(idb, base, stores) {
  return new Promise((resolve, reject) => {
    const request = idb.indexedDB.open(base);
    request.onupgradeneeded = () => {
      for (const store of SCHEMA[base]) request.result.createObjectStore(store);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction(SCHEMA[base], "readwrite");
      tx.oncomplete = () => resolve();
      for (const store of SCHEMA[base]) {
        tx.objectStore(store).clear();
        for (const record of stores[store]) tx.objectStore(store).put(record);
      }
    };
  });
}

export async function seedStores(idb, stores = STORES) {
  await putAll(idb, "VetRateMyPacket", stores);
  await putAll(idb, "VetRateVKB", stores);
}

export const storedRecords = (idb) => ({
  documents: idb.records("VetRateMyPacket", "documents"),
  document_index: idb.records("VetRateMyPacket", "document_index"),
  knowledge_base: idb.records("VetRateVKB", "knowledge_base"),
});

export function wipeDevice(idb) {
  localStorage.clear();
  sessionStorage.clear();
  for (const name of idb.names()) idb.indexedDB.deleteDatabase(name);
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
