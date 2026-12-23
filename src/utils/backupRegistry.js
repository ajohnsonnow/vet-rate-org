/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The one list of what a backup holds. The file backup, the restore point, the
 * automatic snapshots and the cloud backup all read it, and nothing outside it
 * is ever exported or imported.
 *
 * A new vet_rate_* or vetrate_* storage key has to be added here, either to
 * BACKUP_ENTRIES or to NOT_BACKED_UP with the reason:
 * src/__tests__/backupRegistry.guard.test.js fails until it is.
 *
 * Data only. autoBackup.js imports this before the app has booted, so it must
 * never read storage or import another module.
 *
 * shape: what a value has to look like to be imported (see backupItems.js)
 *   list      a list of records
 *   textList  a list of words
 *   map       records stored by id
 *   mapOrList statements, which older versions kept as a list
 *   record    one record
 *   anyJson   a list or a record
 *   status    "true"/"false", one word, or a record
 *   text      anything (a copy kept because it could not be read)
 *   word      one short word
 *   date      a date
 *   number    a number
 *   flag      "true" or "false"
 * summary: the app works this out from the documents, so a merge never reports it
 * inner: for a record that holds lists, the lists that merge item by item
 * lists: fields that have to be lists of rows; damage in them is left out, and
 *   the record still merges as a whole
 * rowText: fields of each row (of each statement, for a map) that code reads
 *   as text; a row holding anything but text there is left out
 * rowPrintable: fields that screens print as text or a number; a row holding a
 *   record, list or true/false there is left out
 */

// 1.1.0 added documents, the knowledge base and the rest of the listed keys.
// The major number stays at 1 so 1.0.0 files still import.
export const BACKUP_SCHEMA_VERSION = "1.1.0";

export const BACKUP_ENTRIES = Object.freeze([
  {
    key: "vet_rate_saved_claims",
    label: "Saved claims",
    kind: "work",
    shape: "list",
    rowText: [
      "conditionName",
      "parentCondition",
      "status",
      "source",
      "dateSaved",
      "dateUpdated",
    ],
    rowPrintable: ["diagnosticCode"],
  },
  {
    key: "vet_rate_statements",
    label: "Personal statements",
    kind: "work",
    shape: "mapOrList",
    rowText: [
      "condition",
      "primaryCondition",
      "statement",
      "doctorNote",
      "generatedDate",
      "savedDate",
    ],
  },
  {
    key: "vet_rate_veteran_profile",
    label: "Veteran profile",
    kind: "work",
    shape: "record",
  },
  {
    key: "vet_rate_veteran_profile_unreadable_copy",
    label: "Copy of a profile that could not be read",
    kind: "work",
    shape: "text",
  },
  {
    key: "vet_rate_saved_forms",
    label: "Saved forms",
    kind: "work",
    shape: "list",
  },
  {
    key: "vet_rate_my_ratings",
    label: "Ratings",
    kind: "work",
    shape: "list",
    rowText: [
      "name",
      "bodyPart",
      "side",
      "effectiveDate",
      "dateAdded",
      "dateUpdated",
    ],
    rowPrintable: ["rating"],
  },
  {
    key: "vet_rate_service_history",
    label: "Service history",
    kind: "work",
    shape: "record",
    lists: [
      "deployments",
      "awards",
      "servicePeriods",
      "unmatchedServiceRecords",
      "dutyStations",
    ],
  },
  {
    key: "vet_rate_timeline_events",
    label: "Timeline events",
    kind: "work",
    shape: "list",
  },
  {
    key: "vet_rate_timeline_removed_imports",
    label: "Timeline events you removed",
    kind: "work",
    shape: "textList",
  },
  {
    key: "vet_rate_pain_maps",
    label: "Pain maps",
    kind: "work",
    shape: "list",
  },
  {
    key: "vet_rate_gap_analyses",
    label: "Evidence gap checks",
    kind: "work",
    shape: "list",
  },
  {
    key: "vetrate_symptom_logs",
    label: "Symptom log",
    kind: "work",
    shape: "list",
  },
  {
    key: "vetrate_symptom_logs_unreadable_backup",
    label: "Copy of symptom entries that could not be read",
    kind: "work",
    shape: "text",
  },
  {
    key: "vet_rate_claim_navigator_claims",
    label: "Claim Navigator claims",
    kind: "work",
    shape: "record",
    inner: ["claims"],
  },
  {
    key: "vet_rate_claim_navigator_settings",
    label: "Claim Navigator settings",
    kind: "work",
    shape: "record",
  },
  {
    key: "vet_rate_claim_navigator_active",
    label: "Claim Navigator progress",
    kind: "work",
    shape: "status",
  },
  {
    key: "vet_rate_claim_navigator_claim_created",
    label: "Claim Navigator progress",
    kind: "work",
    shape: "status",
  },
  {
    key: "vet_rate_claim_navigator_phase_advanced",
    label: "Claim Navigator history",
    kind: "work",
    shape: "list",
  },
  {
    key: "vet_rate_claim_navigator_phase_advanced_unreadable_copy",
    label: "Copy of Claim Navigator history that could not be read",
    kind: "work",
    shape: "text",
  },
  {
    key: "vet_rate_itf_status",
    label: "Intent to File status",
    kind: "work",
    shape: "status",
  },
  {
    key: "vet_rate_itf_date",
    label: "Intent to File date",
    kind: "work",
    shape: "date",
  },
  {
    key: "vet_rate_estimated_rating",
    label: "Estimated rating",
    kind: "work",
    shape: "number",
  },
  {
    key: "vet_rate_medical_records_status",
    label: "Medical records progress",
    kind: "work",
    shape: "status",
  },
  {
    key: "cfile_analysis_completed",
    label: "C-File review progress",
    kind: "work",
    shape: "status",
  },
  {
    key: "vet_rate_exam_prep_complete",
    label: "Exam preparation progress",
    kind: "work",
    shape: "status",
  },
  {
    key: "vet_rate_retro_pay_history",
    label: "Retro pay history",
    kind: "work",
    shape: "record",
    inner: ["history", "conditions"],
  },
  {
    key: "vet_rate_workflow_progress",
    label: "Workflow progress",
    kind: "work",
    shape: "record",
  },
  {
    key: "vet_rate_manual_progress",
    label: "Claim progress you marked",
    kind: "work",
    shape: "map",
  },
  {
    key: "vetrate_bdd_data",
    label: "Pre-discharge claim plan",
    kind: "work",
    shape: "record",
  },
  {
    key: "vet_rate_va_records",
    label: "VA records",
    kind: "work",
    shape: "record",
  },
  {
    key: "vetrate_my_packet_data",
    label: "Packet details",
    kind: "work",
    shape: "record",
  },
  {
    key: "vetrate_my_packet_meta",
    label: "Document summary",
    kind: "work",
    shape: "record",
    summary: true,
  },
  {
    key: "veteranProfile",
    label: "DD214 form details",
    kind: "work",
    shape: "record",
  },
  {
    // A small summary of the knowledge base, rewritten whenever it loads, or
    // in old installs the whole thing. It cannot say whether work changed.
    key: "vetrate_knowledge_base",
    label: "Knowledge base summary",
    kind: "work",
    shape: "record",
    summary: true,
    rewrittenOnLoad: true,
  },
  // Read by the app or written by older versions of it.
  {
    key: "vet_rate_symptom_log",
    label: "Older symptom log",
    kind: "work",
    shape: "anyJson",
  },
  {
    key: "vet_rate_conditions",
    label: "Older conditions list",
    kind: "work",
    shape: "anyJson",
  },
  {
    key: "vet_rate_buddy_statements",
    label: "Buddy statements",
    kind: "work",
    shape: "anyJson",
  },
  {
    key: "vet_rate_evidence_timeline",
    label: "Older evidence timeline",
    kind: "work",
    shape: "anyJson",
  },
  {
    key: "vet_rate_nexus_letters",
    label: "Nexus letters",
    kind: "work",
    shape: "anyJson",
  },

  {
    key: "vet-rate-dbq-recent-searches",
    label: "Recent DBQ searches",
    kind: "setting",
    shape: "textList",
  },
  { key: "vet-rate-theme", label: "Theme", kind: "setting", shape: "word" },
  {
    key: "vet-rate-palette",
    label: "Color palette",
    kind: "setting",
    shape: "word",
  },
  {
    key: "vet-rate-color-blind-mode",
    label: "Color-blind mode",
    kind: "setting",
    shape: "word",
  },
  {
    key: "vet-rate-reduced-motion",
    label: "Reduced motion",
    kind: "setting",
    shape: "flag",
  },
  {
    key: "vet-rate-font-size",
    label: "Text size",
    kind: "setting",
    shape: "word",
  },
  {
    key: "vetrate_language",
    label: "Language",
    kind: "setting",
    shape: "word",
  },
  {
    key: "vetrate-focus-mode",
    label: "Focus mode",
    kind: "setting",
    shape: "flag",
  },
  {
    key: "vetrate-helper-mode",
    label: "Helper mode",
    kind: "setting",
    shape: "flag",
  },
  {
    key: "vetrate-helper-tooltips",
    label: "Helper tips",
    kind: "setting",
    shape: "flag",
  },
]);

// The evidence checklist keeps one key per condition, for example
// "sleep_apnea_nexus", so it can only be described by its pattern.
export const BACKUP_PATTERN_ENTRIES = Object.freeze([
  {
    pattern: /^[a-z0-9_]{1,200}_(?:diagnosis|event|nexus)$/,
    label: "Evidence checklist",
    kind: "work",
    shape: "flag",
  },
  {
    // veteranProfile.js adds the time to the key of a second or later copy.
    pattern: /^vet_rate_veteran_profile_unreadable_copy_\d{1,16}$/,
    label: "Copy of a profile that could not be read",
    kind: "work",
    shape: "text",
  },
]);

// `companion` is the index that has to change together with the documents.
export const BACKUP_STORES = Object.freeze([
  {
    id: "documents",
    database: "VetRateMyPacket",
    store: "documents",
    label: "Documents in My Packet",
    companion: "document_index",
  },
  {
    id: "document_index",
    database: "VetRateMyPacket",
    store: "document_index",
    label: "Document list",
  },
  {
    id: "knowledge_base",
    database: "VetRateVKB",
    store: "knowledge_base",
    label: "Knowledge base",
    single: true,
  },
]);

export const NOT_BACKED_UP_DATABASES = Object.freeze({
  VetRateAutoBackup: "holds the automatic snapshots themselves",
  VetRate_CFileStream: "working pages while a C-File is being read",
  VetRate_UserDocVectors: "search index, rebuilt from the documents",
  "keyval-store":
    "older copies of the items above, the restore point and logs; an older copy that still holds something is added to the backup separately",
  VetRateBugSquasher: "bug reports, not claim work",
  VetRateFeatureRequests: "feature requests, not claim work",
  VetRate_SiloSnapshot: "parked copy of another veteran's workspace",
});

const SECRET = "secret";
const CONSENT = "consent";
const DEVICE = "device";
const BOOKKEEPING = "bookkeeping";
const DRAFT = "draft";

export const NOT_BACKED_UP_REASONS = Object.freeze({
  [SECRET]: "a private key or sign-in, which a backup never carries",
  [CONSENT]: "something each person agrees to or dismisses on each device",
  [DEVICE]: "a setting or status that only fits one device",
  [BOOKKEEPING]: "the app's own record-keeping, not your work",
  [DRAFT]:
    "an unfinished calculator worksheet; save it as My Ratings to back it up",
});

export const NOT_BACKED_UP = Object.freeze({
  vetrate_gemini_key: SECRET,
  vet_rate_kek_meta: SECRET,
  vet_rate_kek_rotating: SECRET,
  vet_rate_kek_verifier: SECRET,
  vet_rate_kek_verifier_tag: SECRET,
  vetrate_admin_audit: SECRET,
  vetrate_admin_lockout: SECRET,

  "vet-rate-tos-accepted": CONSENT,
  "vet-rate-tos-accepted-date": CONSENT,
  "vetrate_disclaimer-acknowledged": CONSENT,
  vetrate_ai_consent: CONSENT,
  "vetrate_affiliation-prompt-seen": CONSENT,
  "vetrate-tour-completed": CONSENT,
  "vetrate-mobile-notice-dismissed": CONSENT,
  "vetrate-helper-explainer-seen": CONSENT,
  vetrate_backup_guide_dismissed: CONSENT,
  vet_rate_ai_assistant_used: CONSENT,
  vet_rate_ai_assistant_welcomed: CONSENT,
  pwa_install_dismissed: CONSENT,
  luna_messages_disabled: CONSENT,
  vetrate_voice_safety_confirmed: CONSENT,

  // A server address from someone else's file would send the veteran's
  // questions to that person's machine.
  vetrate_local_server_config: DEVICE,
  vet_rate_local_ai_model: DEVICE,
  vet_rate_ai_mode: DEVICE,
  vetrate_ai_preset: DEVICE,
  vet_rate_experimental_webgpu: DEVICE,
  vet_rate_experimental_full_dkb: DEVICE,
  vet_rate_selected_gpu: DEVICE,
  vet_rate_gpu_preference: DEVICE,
  vetrate_token_limit_config: DEVICE,
  vetrate_diamond_swarm_config: DEVICE,
  vetrate_diamond_swarm_status: DEVICE,
  vetrate_wllama_config: DEVICE,
  vetrate_wllama_cache: DEVICE,
  vetrate_voice_preferences: DEVICE,
  vetrate_voice_enabled: DEVICE,
  vetrate_voice_language: DEVICE,
  vet_rate_navigator_position: DEVICE,
  vet_rate_show_vision_simulator: DEVICE,
  vetrate_vso_registry: DEVICE,
  vetrate_active_silo: DEVICE,
  vetrate_session_silo: DEVICE,
  vetrate_silo_page: DEVICE,
  vetrate_silo_switch: DEVICE,
  vetrate_silo_switch_journal: DEVICE,
  vetrate_silo_park_generation: DEVICE,
  vetrate_vso_idle_minutes: DEVICE,

  // Kept out so that typing in the calculator never raises the "Leave site?"
  // prompt, which would hold up Quick Exit.
  vet_rate_calculator_draft: DRAFT,

  vet_rate_app_version: BOOKKEEPING,
  vet_rate_data_schema_version: BOOKKEEPING,
  vet_rate_last_seen_version: BOOKKEEPING,
  vet_rate_maintenance_mode_cached: BOOKKEEPING,
  vet_rate_maintenance_mode_cached_at: BOOKKEEPING,
  vetrate_system_status: BOOKKEEPING,
  vet_rate_migrated_to_indexeddb: BOOKKEEPING,
  vet_rate_migration_timestamp: BOOKKEEPING,
  vetrate_last_backup_time: BOOKKEEPING,
  vetrate_last_backup_timestamp: BOOKKEEPING,
  vetrate_data_hash: BOOKKEEPING,
  vetrate_auto_download_backups: BOOKKEEPING,
  vetrate_last_auto_download: BOOKKEEPING,
  vetrate_storage_persist_asked: BOOKKEEPING,
  vetrate_external_backup_created: BOOKKEEPING,
  vetrate_import_restore_point: BOOKKEEPING,
  vetrate_import_restore_point_b: BOOKKEEPING,
  vetrate_import_restore_state: BOOKKEEPING,
  vetrate_restore_count: BOOKKEEPING,
  // Built from the listed keys after each save; nothing reads it back.
  vetrate_complete_packet: BOOKKEEPING,
  vetrate_unsaved_changes: BOOKKEEPING,
  vetrate_last_save_timestamp: BOOKKEEPING,
  vetrate_file_handle_metadata: BOOKKEEPING,
  vetrate_data_wipe_broadcast: BOOKKEEPING,
  vetrate_data_wipe_pending_broadcast: BOOKKEEPING,
  vetrate_import_in_progress: BOOKKEEPING,
  vetrate_import_liveness: BOOKKEEPING,
  vetrate_import_owner: BOOKKEEPING,
  vetrate_formation_state: BOOKKEEPING,
  vetrate_storage_probe: BOOKKEEPING,
  vetrate_safety_use_count: BOOKKEEPING,
  vetrate_ai_ratelimit: BOOKKEEPING,
  vet_rate_log_persist: BOOKKEEPING,
  vet_rate_console_logs: BOOKKEEPING,
  vet_rate_va_sync_log: BOOKKEEPING,
  vet_rate_va_raw_data: BOOKKEEPING,
  vet_rate_bug_reports_backup: BOOKKEEPING,
  vetrate_feature_requests_backup: BOOKKEEPING,
  vetrate_roadmap_votes: BOOKKEEPING,
  vetrate_roadmap_submissions: BOOKKEEPING,
  // A one-time hand-off between two screens.
  vetrate_symptom_prefill: BOOKKEEPING,
  // Written only by the demo data loader; nothing reads it.
  vetrate_symptom_log: BOOKKEEPING,
});

export const NOT_BACKED_UP_PREFIXES = Object.freeze({
  vet_rate_kek_: SECRET,
  vet_rate_backup_key_: SECRET,
  vet_rate_wrapped_key_: SECRET,
  vet_rate_rotating_key_: SECRET,
  vet_rate_keystore_: SECRET,
  va_auth_: SECRET,
  gdrive_: SECRET,
  dropbox_: SECRET,
  onedrive_: SECRET,
  "vetrate_import_owner:": BOOKKEEPING,
  "vetrate_import_in_progress:": BOOKKEEPING,
});

const ENTRIES_BY_KEY = new Map(
  BACKUP_ENTRIES.map((entry) => [entry.key, entry]),
);

export function excludedReason(key) {
  if (Object.hasOwn(NOT_BACKED_UP, key)) return NOT_BACKED_UP[key];
  const prefix = Object.keys(NOT_BACKED_UP_PREFIXES).find((candidate) =>
    key.startsWith(candidate),
  );
  return prefix ? NOT_BACKED_UP_PREFIXES[prefix] : null;
}

export function findBackupEntry(key) {
  if (typeof key !== "string") return null;
  const listed = ENTRIES_BY_KEY.get(key);
  if (listed) return listed;
  if (excludedReason(key)) return null;
  return (
    BACKUP_PATTERN_ENTRIES.find((entry) => entry.pattern.test(key)) ?? null
  );
}

export function isWorkKey(key) {
  return findBackupEntry(key)?.kind === "work";
}

/** Work the veteran enters, without what the app rewrites each time it opens. */
export function isChangeToWork(key) {
  return isWorkKey(key) && !findBackupEntry(key).rewrittenOnLoad;
}

const EMPTY_VALUES = new Set(["", "[]", "{}", "null", "undefined"]);

/** @returns {boolean} Whether a stored value holds nothing yet */
export const isEmptyValue = (text) => EMPTY_VALUES.has(text ?? "");
