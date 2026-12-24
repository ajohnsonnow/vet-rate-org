/**
 * Vet-Rate.org - Profile Import Confirmation Modal
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Shows extracted DD214/PDF data before auto-filling Veteran Profile
 * Prevents accidental overwriting of existing information
 */

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useId,
  useRef,
} from "react";
import ResponsiveModal from "./common/ResponsiveModal";
import TourChoicePanel, { TourAlreadySaved } from "./TourChoicePanel";
import { APP_TRANSLATIONS } from "../i18n/translations";
import { useOptionalLanguage } from "../contexts/LanguageContext";
import { isSameCalendarDay } from "../utils/serviceEntryDate";
import { parseExplicitDate } from "../utils/dateUtils";
import {
  VALUE_SOURCE,
  countBySource,
  describeSourceCounts,
} from "../utils/dd214ValueSources";
import {
  MODEL_LIST_FIELDS,
  MODEL_TEXT_FIELDS,
} from "../utils/dd214ModelOutputGuards";
import {
  planIncomingTour,
  problemWithChoice,
  readTourDate,
} from "../utils/tourReview";
import useCloseLabel from "../hooks/useCloseLabel";

// Field labels for display
const fieldLabels = {
  // Personal Information (Blocks 1-7)
  firstName: "First Name",
  middleInitial: "Middle Initial",
  middleName: "Middle Name",
  lastName: "Last Name",
  fullName: "Full Name",
  dob: "Date of Birth",
  dateOfBirth: "Date of Birth",
  ssnLast4: "SSN (Last 4)",
  ssnFull: "SSN (Full)",
  serviceNumber: "Service Number",
  vaFileNumber: "VA File Number",
  placeOfBirth: "Place of Birth",
  homeOfRecord: "Home of Record",

  // Service Information (Blocks 2, 4a-4c, 17)
  branch: "Branch of Service",
  component: "Component",
  componentFull: "Component (Full Name)",
  rank: "Rank",
  payGrade: "Pay Grade",
  dateOfRank: "Date of Rank",

  // MOS & Assignments (Blocks 4b, 8, 9, 11)
  mos: "MOS/Rating",
  mosTitle: "MOS Title",
  primarySpecialty: "Primary Specialty",
  lastDutyAssignment: "Last Duty Assignment",
  commandTransferredTo: "Command Transferred To",

  // Service Dates (Blocks 12a-12e)
  serviceStartDate: "Service Start Date",
  entryDate: "Entry Date",
  serviceEndDate: "Separation Date",
  separationDate: "Separation Date",
  netActiveService: "Net Active Service",
  totalPriorActiveService: "Total Prior Active Service",
  totalPriorInactiveService: "Total Prior Inactive Service",
  yearsService: "Years of Service",
  monthsService: "Months of Service",
  daysService: "Days of Service",
  totalActiveDutyDays: "Total Active Duty Days",

  // Benefits & Obligations (Blocks 10, 26-29)
  sglCoverage: "SGLI Coverage",
  giBlStatus: "Post-9/11 GI Bill Status",
  reserveObligationDate: "Reserve Obligation End Date",
  daysLost: "Days Lost",
  foreignService: "Foreign Service",
  foreignServiceDetails: "Foreign Service Details",
  seaService: "Sea Service",

  // Separation Info (Blocks 19-25)
  separationAuthority: "Separation Authority",
  separationCode: "Separation Code (SPD/SPN)",
  reentryCode: "Reentry Code (RE)",
  separationProgramDesignator: "Separation Program Designator",
  separationType: "Type of Separation",
  characterOfService: "Character of Service",
  narrativeReason: "Narrative Reason for Separation",

  // Education & Training (Blocks 14, 15)
  militaryEducation: "Military Education",
  memberRequests: "Member Requests",

  // Contact (Block 30)
  homeAddress: "Home Address at Separation",
  email: "Email",
  phone: "Phone",
  alternatePhone: "Alternate Phone",
  street: "Street Address",
  city: "City",
  state: "State",
  zip: "ZIP Code",

  // Combat & Qualifications
  specialQualifications: "Special Qualifications",
  awards: "Awards and Decorations",
  combatService: "Combat Service Details",
  securityClearance: "Security Clearance",

  // Legacy
  reenlisted: "Re-enlisted",
};

const PERSONAL_FIELDS = new Set([
  "firstName",
  "middleInitial",
  "middleName",
  "lastName",
  "fullName",
  "dob",
  "dateOfBirth",
  "ssnLast4",
  "ssnFull",
  "serviceNumber",
  "vaFileNumber",
  "placeOfBirth",
  "homeOfRecord",
]);

const SERVICE_FIELDS = new Set([
  "branch",
  "component",
  "componentFull",
  "rank",
  "payGrade",
  "dateOfRank",
  "mos",
  "mosTitle",
  "primarySpecialty",
  "lastDutyAssignment",
  "commandTransferredTo",
  "serviceStartDate",
  "entryDate",
  "serviceEndDate",
  "separationDate",
  "netActiveService",
  "totalPriorActiveService",
  "totalPriorInactiveService",
  "yearsService",
  "monthsService",
  "daysService",
  "totalActiveDutyDays",
  "sglCoverage",
  "giBlStatus",
  "reserveObligationDate",
  "daysLost",
  "foreignService",
  "foreignServiceDetails",
  "seaService",
  "separationAuthority",
  "separationCode",
  "reentryCode",
  "separationProgramDesignator",
  "separationType",
  "characterOfService",
  "narrativeReason",
  "militaryEducation",
  "memberRequests",
  "specialQualifications",
  "awards",
  "combatService",
  "securityClearance",
  "reenlisted",
]);

const CONTACT_FIELDS = new Set([
  "homeAddress",
  "email",
  "phone",
  "alternatePhone",
  "street",
  "city",
  "state",
  "zip",
]);

const CATEGORY_SECTIONS = [
  { key: "personal", icon: "👤", title: "Personal Information" },
  { key: "service", icon: "🎖️", title: "Service Information" },
  { key: "contact", icon: "📞", title: "Contact Information" },
  { key: "other", icon: "📝", title: "Other Information" },
];

// The review dialog is also mounted without a LanguageProvider (unit tests), so
// it falls back to the English entry directly.
const useDialogText = () => {
  const language = useOptionalLanguage();
  return (key, params = {}) => {
    if (language) return language.t("dd214Analyzer", key, params);
    return Object.entries(params).reduce(
      (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
      APP_TRANSLATIONS.dd214Analyzer[key].en,
    );
  };
};

/**
 * Get field label
 */
const getFieldLabel = (field) => {
  return fieldLabels[field] || field.replace(/([A-Z])/g, " $1").trim();
};

/**
 * Format field value for display
 */
const formatFieldValue = (field, value) => {
  if (value === null || value === undefined || value === "") return "(empty)";
  if (typeof value === "boolean") return value ? "Yes" : "No";

  // Handle service time objects
  if (typeof value === "object" && value.years !== undefined) {
    const years = value.years || 0;
    const months = value.months || 0;
    const days = value.days || 0;
    return `${years}y ${months}m ${days}d`;
  }

  // Handle arrays (like militaryEducation)
  if (Array.isArray(value)) {
    return value.length > 0 ? value.join(", ") : "(none)";
  }

  return String(value);
};

/**
 * Categorize fields
 */
const categorizeFields = (editableData) => {
  const categories = {
    personal: [],
    service: [],
    contact: [],
    other: [],
  };

  Object.keys(editableData).forEach((field) => {
    if (PERSONAL_FIELDS.has(field)) {
      categories.personal.push(field);
    } else if (SERVICE_FIELDS.has(field)) {
      categories.service.push(field);
    } else if (CONTACT_FIELDS.has(field)) {
      categories.contact.push(field);
    } else {
      categories.other.push(field);
    }
  });

  return categories;
};

/**
 * Simplified value formatter used for row-level "has this changed" detection
 */
const formatSimpleFieldValue = (value) => {
  if (value === null || value === undefined || value === "") return "(empty)";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
};

// Owner decision (F): nothing identifier-related is ever pre-selected for
// import. The veteran ticks the box deliberately. Text a model writes counts:
// a name the app has never seen cannot be recognised in it.
const NEVER_PRESELECTED_FIELDS = new Set([
  ...MODEL_TEXT_FIELDS,
  ...MODEL_LIST_FIELDS,
  "fullName",
  "firstName",
  "middleName",
  "lastName",
  "ssnLast4",
  "ssnFull",
  "dateOfBirth",
  "dob",
  "serviceNumber",
  "homeOfRecord",
  "homeAddress",
  "placeOfBirth",
  "email",
  "phone",
  "alternatePhone",
  "nextOfKin",
  "nearestRelative",
  "signature",
]);

// Owner decision (G), 2026-10-03 (ADR-009): a row is pre-ticked only when its
// value came from the app's own parser. A value the AI read, one typed by the
// veteran, or one with no known source is offered unticked.
const useEditableProfileData = (
  extractedData,
  currentProfile,
  fieldSources,
) => {
  const [editableData, setEditableData] = useState({});
  const [selectedFields, setSelectedFields] = useState({});

  // Initialize with extracted data
  useEffect(() => {
    if (extractedData) {
      setEditableData({ ...extractedData });

      // Auto-select parser-read fields that are new or different
      const autoSelected = {};
      Object.keys(extractedData).forEach((key) => {
        if (NEVER_PRESELECTED_FIELDS.has(key)) return;
        if (fieldSources?.[key] !== VALUE_SOURCE.PARSER) return;
        // Select if current profile doesn't have this field, or if values differ
        if (
          !currentProfile[key] ||
          currentProfile[key] !== extractedData[key]
        ) {
          autoSelected[key] = true;
        }
      });
      setSelectedFields(autoSelected);
    }
  }, [extractedData, currentProfile, fieldSources]);

  return { editableData, setEditableData, selectedFields, setSelectedFields };
};

const FIELD_BOX_CLASS =
  "w-full px-2 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded text-gray-900 dark:text-white disabled:opacity-50";

// A service time or other structured value is shown read-only; a yes/no is a
// select; everything else is a text box that can be corrected once ticked.
const ImportedValueField = ({
  label,
  labelledBy,
  importedValue,
  isSelected,
  isBooleanField,
  onChange,
}) => {
  if (typeof importedValue === "object" && importedValue !== null) {
    return (
      <div
        aria-label={`${label} (read from the document)`}
        className="px-2 py-1.5 bg-gray-100 dark:bg-gray-700 rounded text-gray-700 dark:text-gray-300 break-words"
      >
        {formatFieldValue(label, importedValue)}
      </div>
    );
  }
  if (isBooleanField) {
    return (
      <select
        value={importedValue ? "true" : "false"}
        onChange={(e) => onChange(e.target.value === "true")}
        aria-labelledby={labelledBy}
        disabled={!isSelected}
        className={FIELD_BOX_CLASS}
      >
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  }
  return (
    <input
      type="text"
      value={importedValue || ""}
      onChange={(e) => onChange(e.target.value)}
      aria-labelledby={labelledBy}
      disabled={!isSelected}
      className={FIELD_BOX_CLASS}
    />
  );
};

/**
 * Value Comparison - current value display + editable imported value
 */
const FieldValueComparison = ({
  label,
  labelId,
  currentValue,
  importedValue,
  dateHint,
  isSelected,
  isBooleanField,
  onChange,
}) => {
  const captionId = useId();
  return (
    <div className="grid grid-cols-2 gap-3 text-sm">
      <div>
        <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">
          Current Value:
        </div>
        <div className="px-2 py-1.5 bg-gray-100 dark:bg-gray-700 rounded text-gray-700 dark:text-gray-300 break-words">
          {currentValue}
        </div>
      </div>
      <div>
        <div
          id={captionId}
          className="text-xs text-gray-500 dark:text-gray-400 mb-1"
        >
          Imported Value:
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <div className="min-w-[9rem] flex-1">
            <ImportedValueField
              label={label}
              labelledBy={`${labelId} ${captionId}`}
              importedValue={importedValue}
              isSelected={isSelected}
              isBooleanField={isBooleanField}
              onChange={onChange}
            />
          </div>
          {dateHint && (
            <span
              className="text-sm text-gray-600 dark:text-gray-300"
              data-testid="import-readable-date"
            >
              {dateHint}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

function countRowSources(editableData, fieldSources) {
  const rows = Object.keys(editableData).filter(
    (field) => fieldSources?.[field],
  );
  return countBySource(
    Object.fromEntries(rows.map((field) => [field, fieldSources[field]])),
  );
}

const SOURCE_NOTES = {
  [VALUE_SOURCE.PARSER]: {
    text: "Read from your document by the app's own parser.",
    className: "text-green-700 dark:text-green-300",
  },
  [VALUE_SOURCE.PARSER_CHECK]: {
    text: "Read by the app's own parser, but not from its own printed box, or the rest of the page does not agree with it. Check this against your document before you tick it.",
    className: "text-amber-700 dark:text-amber-300",
  },
  [VALUE_SOURCE.MODEL]: {
    text: "Read by the AI. Check it against your document before you tick it.",
    className: "text-amber-700 dark:text-amber-300",
  },
  [VALUE_SOURCE.VETERAN]: {
    text: "Typed by you.",
    className: "text-gray-600 dark:text-gray-300",
  },
};

// "paste" is the My Packet pasted-text review, where nothing is ever
// pre-ticked and every row is a plain reading of the pasted text. The file
// import keeps its own wording.
const ImportWordingContext = createContext("file");

const PASTE_SOURCE_NOTES = {
  [VALUE_SOURCE.PARSER_CHECK]: {
    text: "Read from your pasted text. Check it against your document, then tick it if it is right.",
    className: "text-gray-600 dark:text-gray-300",
  },
};

const PASTE_DATE_FIELDS = new Set([
  "entryDate",
  "separationDate",
  "dateOfBirth",
]);

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function readableDate(value) {
  // A two-digit year is refused on confirm, so it is not previewed as a date.
  if (/^\s*\d{1,2}[-/]\d{1,2}[-/]\d{2}\s*$/.test(String(value ?? ""))) {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
    parseExplicitDate(value) ?? "",
  );
  if (!match) return null;
  return `${MONTH_NAMES[Number(match[2]) - 1]} ${Number(match[3])}, ${match[1]}`;
}

const SourceNote = ({ source }) => {
  const wording = useContext(ImportWordingContext);
  const note =
    (wording === "paste" && PASTE_SOURCE_NOTES[source]) || SOURCE_NOTES[source];
  if (!note) return null;
  return (
    <p
      className={`text-xs mb-2 ${note.className}`}
      data-source={source}
      data-testid="import-row-source"
    >
      {note.text}
    </p>
  );
};

// A list row shows a bounded summary, but every item in it is saved when the row
// is ticked, so the whole list is one disclosure away, where the tick is.
const FullList = ({ label, items }) => {
  const text = useDialogText();
  if (!Array.isArray(items) || items.length === 0) return null;
  return (
    <details className="mt-2 text-sm">
      <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-indigo-700 dark:text-indigo-300">
        {text("listShowAll", { count: items.length, label })}
      </summary>
      <div
        role="region"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        aria-label={text("listRegionLabel", { count: items.length, label })}
        className="max-h-60 overflow-y-auto rounded bg-gray-100 px-3 py-2 dark:bg-gray-700"
      >
        <ul className="list-disc space-y-1 pl-4 text-gray-800 dark:text-gray-200">
          {items.map((item, index) => (
            <li key={`${index}-${item}`} className="break-words">
              {item}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
};

/**
 * Field Row Component - Shows current vs imported value with checkbox
 */
const FieldRow = ({
  label,
  source,
  currentValue,
  currentDisplay,
  dateHint,
  problem,
  importedValue,
  fullList,
  isSelected,
  onToggle,
  onChange,
}) => {
  const hasChange =
    currentValue !== formatSimpleFieldValue(importedValue) &&
    currentValue !== "(empty)";
  const isBooleanField = typeof importedValue === "boolean";
  const labelId = useId();

  return (
    <div
      className={`p-3 rounded-lg border ${
        isSelected
          ? "border-indigo-300 dark:border-indigo-600 bg-indigo-50 dark:bg-indigo-900/20"
          : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
      } transition-all`}
    >
      <div className="flex items-start gap-3">
        {/* Checkbox */}
        <div className="pt-1">
          <input
            type="checkbox"
            checked={isSelected === true}
            onChange={onToggle}
            aria-label={label}
            className="w-5 h-5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
          />
        </div>

        {/* Field Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between mb-2">
            <label className="font-semibold text-gray-900 dark:text-white flex items-center gap-2">
              <span id={labelId}>{label}</span>
              {hasChange && (
                <span className="px-2 py-0.5 text-xs bg-yellow-100 dark:bg-yellow-900/50 text-yellow-800 dark:text-yellow-200 rounded">
                  Changed
                </span>
              )}
            </label>
          </div>

          <SourceNote source={source} />
          <FieldValueComparison
            label={label}
            labelId={labelId}
            currentValue={currentDisplay ?? currentValue}
            importedValue={importedValue}
            dateHint={dateHint}
            isSelected={isSelected}
            isBooleanField={isBooleanField}
            onChange={onChange}
          />
          {problem && (
            <p
              role="alert"
              tabIndex={-1}
              data-import-problem="true"
              className="mt-2 text-sm font-medium text-red-700 dark:text-red-300"
              data-testid="import-row-problem"
            >
              {problem}
            </p>
          )}
          <FullList label={label} items={fullList} />
        </div>
      </div>
    </div>
  );
};

/**
 * Renders one field category section (Personal / Service / Contact / Other)
 */
const FieldCategorySection = ({
  icon,
  title,
  fields,
  currentProfile,
  editableData,
  selectedFields,
  fieldSources,
  fullLists,
  problems,
  onToggle,
  onChange,
}) => {
  const pasteWording = useContext(ImportWordingContext) === "paste";
  if (fields.length === 0) return null;

  return (
    <div className="mb-6">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
        {icon} {title}
      </h3>
      <div className="space-y-3">
        {fields.map((field) => (
          <FieldRow
            key={field}
            label={getFieldLabel(field)}
            source={fieldSources?.[field]}
            currentValue={formatFieldValue(field, currentProfile[field])}
            currentDisplay={
              pasteWording && PASTE_DATE_FIELDS.has(field)
                ? (readableDate(currentProfile[field]) ?? undefined)
                : undefined
            }
            dateHint={
              pasteWording && PASTE_DATE_FIELDS.has(field)
                ? readableDate(editableData[field])
                : null
            }
            problem={problems?.[field]}
            importedValue={editableData[field]}
            fullList={fullLists?.[field]}
            isSelected={selectedFields[field]}
            onToggle={() => onToggle(field)}
            onChange={(value) => onChange(field, value)}
          />
        ))}
      </div>
    </div>
  );
};

/**
 * Selection Controls - selected/total count + select all/none actions
 */
const SelectionControls = ({
  selectedCount,
  totalCount,
  onSelectAll,
  onSelectNone,
}) => (
  <div className="px-6 py-3 bg-gray-50 dark:bg-gray-700/50 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
    <div className="text-sm text-gray-600 dark:text-gray-400">
      <strong className="text-gray-900 dark:text-white">{selectedCount}</strong>{" "}
      of <strong className="text-gray-900 dark:text-white">{totalCount}</strong>{" "}
      fields selected for import
    </div>
    <div className="flex gap-2">
      <button
        onClick={onSelectAll}
        className="px-3 py-1.5 text-sm bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-200 dark:hover:bg-indigo-900/70 rounded transition-colors"
      >
        ✓ Select All
      </button>
      <button
        onClick={onSelectNone}
        className="px-3 py-1.5 text-sm bg-gray-100 dark:bg-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-500 rounded transition-colors"
      >
        ✗ Select None
      </button>
    </div>
  </div>
);

/**
 * Modal header: title/close, warning banner, selection controls
 */
const ImportHeader = ({
  onCancel,
  selectedCount,
  totalCount,
  sourceCounts,
  onSelectAll,
  onSelectNone,
}) => {
  const closeLabel = useCloseLabel();
  const pasteWording = useContext(ImportWordingContext) === "paste";
  return (
    <>
      <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
        <div>
          <h2
            id="profile-import-title"
            className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2"
          >
            📋 Review Imported Profile Data
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
            Review and edit information before saving to your Veteran Profile
          </p>
        </div>
        <button
          onClick={onCancel}
          className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
          aria-label={closeLabel}
          data-header-close
        >
          <svg
            className="w-6 h-6 text-gray-500"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      </div>

      {/* Warning Banner */}
      <div className="px-6 py-3 bg-yellow-50 dark:bg-yellow-900/20 border-b border-yellow-200 dark:border-yellow-800">
        <p className="text-sm text-yellow-800 dark:text-yellow-200 flex items-start gap-2">
          <span className="text-lg">⚠️</span>
          <span>
            <strong>Important:</strong>{" "}
            {pasteWording
              ? "Review what was read from your pasted text. Nothing is ticked and nothing is saved until you tick the rows that are right and confirm. Check each one against your document."
              : "Review the extracted information below. Only values the app's own parser read from your document are pre-selected, and only when they differ from what is already in your profile. Anything the AI read is left unticked: check it against your document, then tick it if it is right."}
          </span>
        </p>
        <p
          className="text-sm text-yellow-800 dark:text-yellow-200 mt-2"
          data-testid="import-source-counts"
        >
          {describeSourceCounts(sourceCounts)}.
        </p>
      </div>

      <SelectionControls
        selectedCount={selectedCount}
        totalCount={totalCount}
        onSelectAll={onSelectAll}
        onSelectNone={onSelectNone}
      />
    </>
  );
};

/**
 * Modal footer: cancel + confirm import actions
 */
const IMPORTING_NOTE =
  "Importing. Cancel stops the import before its next step. A step that has finished stays saved, and you will be told which.";
const FINISHING_NOTE =
  "Finishing the last step. It cannot be stopped now, and you will be told when it is done.";
const STOPPING_NOTE =
  "Stopping after the step in progress. A step that has finished stays saved, and you will be told which.";

const importNote = (importState) => {
  if (importState === "finishing") return FINISHING_NOTE;
  return importState === "stopping" ? STOPPING_NOTE : IMPORTING_NOTE;
};

const ImportFooter = ({
  onCancel,
  selectedCount,
  onConfirm,
  message,
  importState = "idle",
}) => {
  const text = useDialogText();
  const importing = importState !== "idle";
  const cannotImport = selectedCount === 0 || importing;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <p
        role="status"
        className="w-full text-sm font-medium text-blue-800 empty:hidden dark:text-blue-200"
        data-testid="import-working-note"
      >
        {importing ? importNote(importState) : null}
      </p>
      {message && (
        <p
          role="alert"
          className="w-full text-sm font-medium text-red-700 dark:text-red-300"
          data-testid="import-footer-message"
        >
          {message}
        </p>
      )}
      <button
        onClick={onCancel}
        disabled={importState === "finishing"}
        className="min-h-[44px] px-4 sm:px-6 py-2.5 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 disabled:opacity-60 disabled:cursor-not-allowed text-gray-800 dark:text-gray-200 font-semibold rounded-lg transition-colors"
      >
        ✗ {text("importCancel")}
      </button>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <span className="min-w-0 text-sm text-gray-600 dark:text-gray-400">
          {selectedCount === 0 ? (
            <span className="text-red-600 dark:text-red-400 font-semibold">
              ⚠️ {text("importNoFieldsSelected")}
            </span>
          ) : (
            <span>
              {text(
                selectedCount === 1 ? "importReadyOne" : "importReadyMany",
                {
                  count: selectedCount,
                },
              )}
            </span>
          )}
        </span>
        <button
          onClick={onConfirm}
          disabled={cannotImport}
          aria-busy={importing}
          aria-label={importing ? "Importing, please wait" : undefined}
          className={`min-h-[44px] px-4 sm:px-6 py-2.5 font-semibold rounded-lg transition-colors ${
            cannotImport
              ? "bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-500 cursor-not-allowed"
              : "bg-indigo-600 hover:bg-indigo-700 text-white"
          }`}
        >
          {importing ? "Importing…" : `✓ ${text("importSelectedFields")}`}
        </button>
      </div>
    </div>
  );
};

// A plain truthiness check dropped an explicit `false` (e.g.
// DD214Analyzer.jsx's serviceStartDateDerived: false, clearing a stale
// calculated flag on import) as if the field had never been extracted at
// all - only null/undefined/"" mean that.
function _hasImportableValue(value) {
  return value !== null && value !== undefined && value !== "";
}

// ADR-007 W10/W9: serviceStartDateEdited is distinct from merely selecting
// the field - a genuine typed edit is the only thing that may correct the
// canonical period's start date; an unedited, selected extraction never
// should.
function _buildProfileImportConfirmPayload(
  selectedFields,
  editableData,
  extractedData,
) {
  const fieldsToImport = {};
  Object.keys(selectedFields).forEach((key) => {
    const value = editableData[key];
    if (selectedFields[key] && _hasImportableValue(value)) {
      fieldsToImport[key] = value;
    }
  });
  const serviceStartDateEdited =
    !!selectedFields.serviceStartDate &&
    !isSameCalendarDay(
      editableData.serviceStartDate,
      extractedData?.serviceStartDate,
    );
  return { fieldsToImport, meta: { serviceStartDateEdited } };
}

const CategorySections = ({ categories, ...sectionProps }) =>
  CATEGORY_SECTIONS.map(({ key, icon, title }) => (
    <FieldCategorySection
      key={key}
      icon={icon}
      title={title}
      fields={categories[key]}
      {...sectionProps}
    />
  ));

function fieldHandlers(editableData, setEditableData, setSelectedFields) {
  return {
    handleFieldChange: (field, value) => {
      setEditableData((prev) => ({ ...prev, [field]: value }));
    },
    handleFieldToggle: (field) => {
      setSelectedFields((prev) => ({
        ...prev,
        [field]: prev[field] === true ? false : true,
      }));
    },
    handleSelectAll: () => {
      const allSelected = {};
      Object.keys(editableData).forEach((key) => {
        allSelected[key] = true;
      });
      setSelectedFields(allSelected);
    },
    handleSelectNone: () => {
      setSelectedFields({});
    },
  };
}

// A problem shown after a confirm is about the value as it was then; once
// the veteran edits that row it is no longer true, so it is hidden.
function useRowProblems(problems) {
  const [edited, setEdited] = useState(() => new Set());
  return {
    shownProblems: Object.fromEntries(
      Object.entries(problems || {}).filter(([field]) => !edited.has(field)),
    ),
    markEdited: (field) => setEdited((prev) => new Set(prev).add(field)),
    resetEdited: () => setEdited(new Set()),
  };
}

const TourReviewSection = ({ tourReview }) => {
  const { plan } = tourReview;
  if (plan?.kind === "skip") return <TourAlreadySaved plan={plan} />;
  if (plan?.kind !== "ask") return null;
  return (
    <TourChoicePanel
      plan={plan}
      choice={tourReview.choice}
      onChoose={tourReview.choose}
      problem={tourReview.problem}
    />
  );
};

// The service period the ticked rows would save, as the tour review reads it.
function incomingTourFrom(setup, editableData, selectedFields) {
  const picked = (key) =>
    selectedFields[key] && _hasImportableValue(editableData[key])
      ? editableData[key]
      : undefined;
  return {
    start: readTourDate(picked(setup.startKey)) || undefined,
    end: readTourDate(picked(setup.endKey)) || undefined,
    branch: picked("branch"),
    characterOfService: picked("characterOfService"),
    sourceDocument: setup.sourceDocument,
  };
}

// What the veteran decided about a saved tour that resembles the incoming
// one. The choice belongs to the exact set of saved tours it was made for;
// when the ticks change which tours resemble, it starts over, unchosen.
function useTourReview({
  tourSetup,
  savedTours,
  editableData,
  selectedFields,
  tourProblem,
}) {
  const [decision, setDecision] = useState({ signature: "", choice: null });
  const [localProblem, setLocalProblem] = useState(null);
  if (!tourSetup) return { plan: null };
  const tour = incomingTourFrom(tourSetup, editableData, selectedFields);
  const plan = planIncomingTour(tour, savedTours || []);
  const signature = `${plan.kind}:${(plan.candidates || []).map((p) => p.id).join(",")}`;
  const choice = decision.signature === signature ? decision.choice : null;
  return {
    plan,
    tour,
    choice,
    choose: (next) => {
      setLocalProblem(null);
      setDecision({ signature, choice: next });
    },
    problem: localProblem || tourProblem || null,
    check: () => {
      const problem = problemWithChoice(plan, choice, tour, savedTours || [], {
        canUntick: true,
      });
      setLocalProblem(problem);
      return problem;
    },
  };
}

// A message about a value that was refused is moved into view and given
// focus, so it is seen on a phone as well as on a wide screen.
function useShowFirstProblem(contentRef, key) {
  useEffect(() => {
    const first = contentRef.current?.querySelector("[data-import-problem]");
    if (!first) return;
    first.focus({ preventScroll: true });
    first.scrollIntoView?.({ block: "center" });
  }, [contentRef, key]);
}

// Confirming sends what is ticked. When a saved tour resembles the one being
// imported, it also needs the veteran's choice, and a missing or impossible
// choice stops here with its message beside the choice.
function useConfirmHandler({
  extractedData,
  editableData,
  selectedFields,
  tourReview,
  resetEdited,
  onConfirm,
}) {
  const [attempt, setAttempt] = useState(0);
  const handleConfirm = () => {
    resetEdited();
    const { fieldsToImport, meta } = _buildProfileImportConfirmPayload(
      selectedFields,
      editableData,
      extractedData,
    );
    if (Object.keys(fieldsToImport).length === 0) return;
    setAttempt((n) => n + 1);
    const asking = tourReview.plan?.kind === "ask";
    if (asking && tourReview.check()) return;
    onConfirm(fieldsToImport, {
      ...meta,
      tourChoice: asking ? tourReview.choice : null,
    });
  };
  return { attempt, handleConfirm };
}

function useImportRows(extractedData, currentProfile, fieldSources, problems) {
  const { editableData, setEditableData, selectedFields, setSelectedFields } =
    useEditableProfileData(extractedData, currentProfile, fieldSources);
  const {
    handleFieldChange,
    handleFieldToggle,
    handleSelectAll,
    handleSelectNone,
  } = fieldHandlers(editableData, setEditableData, setSelectedFields);
  const { shownProblems, markEdited, resetEdited } = useRowProblems(problems);
  const handleEdit = (field, value) => {
    markEdited(field);
    handleFieldChange(field, value);
  };
  return {
    editableData,
    selectedFields,
    shownProblems,
    resetEdited,
    handleEdit,
    handleFieldToggle,
    handleSelectAll,
    handleSelectNone,
  };
}

function useReviewConfirm({
  tourSetup,
  savedTours,
  tourProblem,
  extractedData,
  editableData,
  selectedFields,
  shownProblems,
  resetEdited,
  onConfirm,
}) {
  const tourReview = useTourReview({
    tourSetup,
    savedTours,
    editableData,
    selectedFields,
    tourProblem,
  });
  const contentRef = useRef(null);
  const { attempt, handleConfirm } = useConfirmHandler({
    extractedData,
    editableData,
    selectedFields,
    tourReview,
    resetEdited,
    onConfirm,
  });
  useShowFirstProblem(
    contentRef,
    `${attempt}|${JSON.stringify(shownProblems)}|${tourReview.problem || ""}`,
  );
  return { tourReview, contentRef, handleConfirm };
}

const ImportBody = ({
  contentRef,
  tourReview,
  categories,
  ...sectionProps
}) => (
  <div ref={contentRef}>
    <TourReviewSection tourReview={tourReview} />
    <CategorySections categories={categories} {...sectionProps} />
  </div>
);

/**
 * Profile Import Confirmation Modal
 * Shows extracted data with side-by-side comparison and selective import
 */
const ProfileImportConfirmModal = ({
  extractedData,
  fieldSources,
  fullLists,
  currentProfile,
  wording = "file",
  problems,
  message,
  importState = "idle",
  tourSetup,
  savedTours,
  tourProblem,
  onConfirm,
  onCancel,
}) => {
  const rows = useImportRows(
    extractedData,
    currentProfile,
    fieldSources,
    problems,
  );
  const { editableData, selectedFields, shownProblems } = rows;
  const { tourReview, contentRef, handleConfirm } = useReviewConfirm({
    tourSetup,
    savedTours,
    tourProblem,
    extractedData,
    onConfirm,
    ...rows,
  });

  const categories = categorizeFields(editableData);
  const selectedCount = Object.values(selectedFields).filter(Boolean).length;
  const totalCount = Object.keys(editableData).length;
  const sourceCounts = countRowSources(editableData, fieldSources);

  return (
    <ImportWordingContext.Provider value={wording}>
      <ResponsiveModal
        isOpen
        onClose={onCancel}
        size="2xl"
        zIndex={9999}
        labelledBy="profile-import-title"
        footer={
          <ImportFooter
            onCancel={onCancel}
            selectedCount={selectedCount}
            onConfirm={handleConfirm}
            message={message}
            importState={importState}
          />
        }
        header={
          <ImportHeader
            onCancel={onCancel}
            selectedCount={selectedCount}
            totalCount={totalCount}
            sourceCounts={sourceCounts}
            onSelectAll={rows.handleSelectAll}
            onSelectNone={rows.handleSelectNone}
          />
        }
      >
        <ImportBody
          contentRef={contentRef}
          tourReview={tourReview}
          categories={categories}
          currentProfile={currentProfile}
          editableData={editableData}
          selectedFields={selectedFields}
          fieldSources={fieldSources}
          fullLists={fullLists}
          problems={shownProblems}
          onToggle={rows.handleFieldToggle}
          onChange={rows.handleEdit}
        />
      </ResponsiveModal>
    </ImportWordingContext.Provider>
  );
};

export default ProfileImportConfirmModal;
