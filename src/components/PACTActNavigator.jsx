/**
 * Vet-Rate.org - PACT Act Navigator
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * HARD-CODED presumptive condition logic tree
 * NO AI - Pure rule-based matching for accuracy
 *
 * Covers Agent Orange, Gulf War, burn pit, radiation and Camp Lejeune
 * exposures. Locations and date windows come from src/data/pactActData.json,
 * the same file the PACT Act Indicator reads, and the veteran's service
 * dates are compared with the window before a condition is called
 * presumptive.
 *
 * The PACT Act (Promise to Address Comprehensive Toxics Act of 2022)
 * is the largest expansion of VA healthcare and benefits in 30 years.
 */

import { useState } from "react";
import ResponsiveModal from "./common/ResponsiveModal";
import HeaderCloseSlot from "./common/HeaderCloseSlot";
import BuyMeCoffee from "./BuyMeCoffee";
import ReportBugLink from "./ReportBugLink";
import { getMyRatings } from "../utils/veteranProfile";
import { isConditionAlreadyRated } from "../utils/secondaryClaimsEngine";
import {
  checkServiceDates,
  formatWindow,
  getExposureLocations,
  getExposureStatute,
  getMinimumService,
  windowForCondition,
} from "../utils/pactActWindows";

/**
 * PACT ACT DATA
 * Conditions are listed here; each exposure's locations and date windows
 * come from src/data/pactActData.json.
 */
const PACT_ACT_DATA = {
  // AGENT ORANGE / HERBICIDE EXPOSURE
  agentOrange: {
    name: "Agent Orange / Herbicide Exposure",
    icon: "🌿",
    description:
      "Veterans exposed to Agent Orange or other tactical herbicides during military service",
    locations: getExposureLocations("agentOrange"),
    conditions: [
      { name: "AL Amyloidosis", presumptive: true },
      { name: "Bladder Cancer", presumptive: true, pactAdded: true },
      { name: "Chronic B-cell Leukemias", presumptive: true },
      {
        name: "Chloracne",
        presumptive: true,
        notes: "Must manifest within 1 year of exposure",
      },
      { name: "Diabetes Mellitus Type 2", presumptive: true },
      {
        name: "High Blood Pressure (Hypertension)",
        presumptive: true,
        pactAdded: true,
      },
      { name: "Hodgkin's Disease", presumptive: true },
      { name: "Hypothyroidism", presumptive: true, pactAdded: true },
      { name: "Ischemic Heart Disease", presumptive: true },
      {
        name: "Monoclonal Gammopathy of Undetermined Significance (MGUS)",
        presumptive: true,
        pactAdded: true,
      },
      { name: "Multiple Myeloma", presumptive: true },
      { name: "Non-Hodgkin's Lymphoma", presumptive: true },
      { name: "Parkinson's Disease", presumptive: true },
      { name: "Parkinsonism", presumptive: true, pactAdded: true },
      { name: "Peripheral Neuropathy (Early Onset)", presumptive: true },
      {
        name: "Porphyria Cutanea Tarda",
        presumptive: true,
        notes: "Must manifest within 1 year of exposure",
      },
      { name: "Prostate Cancer", presumptive: true },
      {
        name: "Respiratory Cancers",
        presumptive: true,
        notes: "Lung, bronchus, larynx, trachea",
      },
      { name: "Soft Tissue Sarcomas", presumptive: true },
    ],
  },

  // GULF WAR PRESUMPTIVES
  gulfWar: {
    name: "Gulf War Illness",
    icon: "🏜️",
    description:
      "Veterans who served in Southwest Asia during the Gulf War era",
    locations: getExposureLocations("gulfWar"),
    conditions: [
      { name: "Chronic Fatigue Syndrome", presumptive: true },
      { name: "Fibromyalgia", presumptive: true },
      {
        name: "Functional Gastrointestinal Disorders",
        presumptive: true,
        notes: "IBS, functional dyspepsia, etc.",
      },
      {
        name: "Undiagnosed Illnesses",
        presumptive: true,
        notes: "Medically unexplained chronic multi-symptom illness",
      },
      {
        name: "Infectious Diseases",
        presumptive: true,
        windowKey: "infectiousDisease",
        notes:
          "Including brucellosis, malaria, leishmaniasis, tuberculosis, West Nile virus, and others acquired in Southwest Asia. In Afghanistan this applies only from September 19, 2001",
      },
    ],
  },

  // BURN PIT / POST-9/11 PRESUMPTIVES (PACT ACT MAIN FOCUS)
  burnPit: {
    name: "Burn Pit / Toxic Exposure",
    icon: "🔥",
    description:
      "Veterans exposed to burn pits or other toxic exposures post-9/11",
    locations: getExposureLocations("burnPit"),
    conditions: [
      // Respiratory Conditions - PACT Act Added
      {
        name: "Asthma (diagnosed during or after service)",
        presumptive: true,
        pactAdded: true,
      },
      { name: "Rhinitis", presumptive: true, pactAdded: true },
      { name: "Sinusitis", presumptive: true, pactAdded: true },
      {
        name: "Constrictive Bronchiolitis",
        presumptive: true,
        pactAdded: true,
      },
      { name: "Interstitial Lung Disease", presumptive: true, pactAdded: true },
      { name: "Pleuritis", presumptive: true, pactAdded: true },
      { name: "Pulmonary Fibrosis", presumptive: true, pactAdded: true },
      { name: "Sarcoidosis", presumptive: true, pactAdded: true },
      {
        name: "Chronic Obstructive Pulmonary Disease (COPD)",
        presumptive: true,
        pactAdded: true,
      },
      { name: "Bronchiectasis", presumptive: true, pactAdded: true },
      { name: "Chronic Rhinosinusitis", presumptive: true, pactAdded: true },
      { name: "Granulomatous Disease", presumptive: true, pactAdded: true },

      // Cancers - PACT Act Added
      { name: "Head Cancer (of any type)", presumptive: true, pactAdded: true },
      { name: "Neck Cancer (of any type)", presumptive: true, pactAdded: true },
      { name: "Respiratory Cancer", presumptive: true, pactAdded: true },
      {
        name: "Gastrointestinal Cancer (of any type)",
        presumptive: true,
        pactAdded: true,
      },
      {
        name: "Reproductive Cancer (of any type)",
        presumptive: true,
        pactAdded: true,
      },
      { name: "Lymphoma (of any type)", presumptive: true, pactAdded: true },
      {
        name: "Lymphomatic Cancer (of any type)",
        presumptive: true,
        pactAdded: true,
      },
      { name: "Kidney Cancer", presumptive: true, pactAdded: true },
      { name: "Brain Cancer", presumptive: true, pactAdded: true },
      { name: "Melanoma", presumptive: true, pactAdded: true },
      { name: "Pancreatic Cancer", presumptive: true, pactAdded: true },
      { name: "Glioblastoma", presumptive: true, pactAdded: true },
    ],
  },

  // RADIATION EXPOSURE
  radiation: {
    name: "Radiation Exposure",
    icon: "☢️",
    description:
      "Veterans exposed to ionizing radiation during military service",
    locations: getExposureLocations("radiation"),
    conditions: [
      {
        name: "All Cancers",
        presumptive: true,
        notes: "All forms of cancer for radiation-exposed veterans",
      },
      { name: "Leukemia", presumptive: true },
      { name: "Multiple Myeloma", presumptive: true },
      { name: "Lymphomas", presumptive: true },
      { name: "Primary Liver Cancer", presumptive: true },
      { name: "Thyroid Cancer", presumptive: true },
      { name: "Bone Cancer", presumptive: true },
      { name: "Breast Cancer", presumptive: true },
    ],
  },

  // CAMP LEJEUNE WATER CONTAMINATION
  campLejeune: {
    name: "Camp Lejeune Water Contamination",
    icon: "💧",
    description:
      "Veterans and family members exposed to contaminated water at Camp Lejeune",
    locations: getExposureLocations("campLejeune"),
    conditions: [
      { name: "Adult Leukemia", presumptive: true },
      {
        name: "Aplastic Anemia and Other Myelodysplastic Syndromes",
        presumptive: true,
      },
      { name: "Bladder Cancer", presumptive: true },
      { name: "Kidney Cancer", presumptive: true },
      { name: "Liver Cancer", presumptive: true },
      { name: "Multiple Myeloma", presumptive: true },
      { name: "Non-Hodgkin's Lymphoma", presumptive: true },
      { name: "Parkinson's Disease", presumptive: true },
    ],
  },
};

/**
 * Render Step 1: Exposure Type Selection
 */
function renderExposureSelection({
  selectedExposure,
  setSelectedExposure,
  setStep,
}) {
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* What is PACT Act */}
      <div className="bg-blue-50 dark:bg-blue-900/30 border-l-4 border-blue-500 p-4 rounded-r-lg">
        <div className="flex items-start gap-3">
          <span className="text-2xl">📜</span>
          <div>
            <h3 className="font-bold text-blue-800 dark:text-blue-200">
              What is the PACT Act?
            </h3>
            <p className="text-blue-700 dark:text-blue-300 text-sm mt-1">
              The{" "}
              <strong>
                Promise to Address Comprehensive Toxics Act of 2022
              </strong>{" "}
              is the largest expansion of VA healthcare and benefits in 30
              years. It creates <strong>presumptive service connection</strong>{" "}
              for many conditions - meaning you don&apos;t have to prove your
              illness is connected to service, the VA presumes it.
            </p>
          </div>
        </div>
      </div>

      <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100">
        What type of exposure did you experience?
      </h3>

      <div className="grid gap-4">
        {Object.entries(PACT_ACT_DATA).map(([key, data]) => (
          <button
            type="button"
            key={key}
            onClick={() => {
              setSelectedExposure(key);
              setStep(2);
            }}
            className={`text-left p-6 rounded-xl border-2 transition-all hover:shadow-lg ${
              selectedExposure === key
                ? "border-blue-500 bg-blue-50 dark:bg-blue-900/30"
                : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-gray-300 dark:hover:border-gray-600"
            }`}
          >
            <div className="flex items-start gap-4">
              <span className="text-4xl">{data.icon}</span>
              <div>
                <h4 className="text-lg font-bold text-gray-800 dark:text-gray-100">
                  {data.name}
                </h4>
                <p className="text-gray-600 dark:text-gray-300 text-sm mt-1">
                  {data.description}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <span className="px-2 py-1 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 text-xs rounded">
                    {data.locations.length} locations
                  </span>
                  <span className="px-2 py-1 bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300 text-xs rounded">
                    {data.conditions.length} presumptive conditions
                  </span>
                </div>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Render Step 2: Location Selection
 */
function renderLocationSelection({
  selectedExposure,
  selectedLocation,
  setSelectedLocation,
  setStep,
}) {
  const exposure = PACT_ACT_DATA[selectedExposure];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400 text-sm">
        <button
          type="button"
          onClick={() => setStep(1)}
          className="hover:text-blue-500"
        >
          Exposure Type
        </button>
        <span>→</span>
        <span className="font-semibold text-gray-800 dark:text-gray-200">
          Location
        </span>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
        <div className="flex items-center gap-3 mb-6">
          <span className="text-3xl">{exposure.icon}</span>
          <div>
            <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100">
              {exposure.name}
            </h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Select where you served
            </p>
          </div>
        </div>

        <div className="grid gap-3">
          {exposure.locations.map((loc) => (
            <button
              type="button"
              key={loc.name}
              onClick={() => {
                setSelectedLocation(loc.name);
                setStep(3);
              }}
              className={`text-left p-4 rounded-lg border-2 transition-all hover:shadow-md ${
                selectedLocation === loc.name
                  ? "border-blue-500 bg-blue-50 dark:bg-blue-900/30"
                  : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
              }`}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-between sm:items-start">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-800 dark:text-gray-100">
                    {loc.name}
                  </p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {loc.description}
                  </p>
                </div>
                <span className="self-start px-2 py-1 bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 text-xs rounded sm:shrink-0 sm:text-right">
                  {formatWindow(loc)}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => setStep(1)}
        className="w-full px-4 py-3 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl font-medium hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
      >
        ← Back to Exposure Selection
      </button>
    </div>
  );
}

/**
 * Filter conditions based on search
 */
function getFilteredConditions(selectedExposure, searchQuery) {
  if (!selectedExposure) return [];
  const conditions = PACT_ACT_DATA[selectedExposure].conditions;
  if (!searchQuery.trim()) return conditions;

  return conditions.filter((c) =>
    c.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );
}

/**
 * Render Step 3 section: Service Dates (Optional)
 */
function renderServiceDatesSection({ serviceDates, setServiceDates }) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-4">
      <h4 className="font-semibold text-gray-800 dark:text-gray-100 mb-1">
        When did you serve there?
      </h4>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">
        Enter your dates so they can be checked against VA&apos;s dates. If you
        leave them blank, they are not checked. If you served there more than
        once, enter the whole span, from your first arrival to your last
        departure. Any overlap with VA&apos;s dates counts here, and VA checks
        the exact days in your records.
      </p>
      <div className="flex gap-4">
        <div className="flex-1">
          {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
          <label className="block text-sm text-gray-500 dark:text-gray-400 mb-1">
            From
          </label>
          <input
            type="month"
            value={serviceDates.start}
            onChange={(e) =>
              setServiceDates((prev) => ({
                ...prev,
                start: e.target.value,
              }))
            }
            className="w-full p-2 border border-gray-200 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
          />
        </div>
        <div className="flex-1">
          {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
          <label className="block text-sm text-gray-500 dark:text-gray-400 mb-1">
            To
          </label>
          <input
            type="month"
            value={serviceDates.end}
            onChange={(e) =>
              setServiceDates((prev) => ({ ...prev, end: e.target.value }))
            }
            className="w-full p-2 border border-gray-200 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Render Step 3 section: Conditions list (search + selectable list)
 */
function renderConditionsListSection({
  searchQuery,
  setSearchQuery,
  filteredConditions,
  selectedConditions,
  toggleCondition,
}) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg overflow-hidden">
      <div className="p-4 border-b border-gray-200 dark:border-gray-700">
        <h4 className="font-semibold text-gray-800 dark:text-gray-100 mb-3">
          What conditions do you have? (Select all that apply)
        </h4>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search conditions..."
          className="w-full p-3 border border-gray-200 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-800 dark:text-gray-100"
        />
      </div>

      <div className="max-h-96 overflow-y-auto p-4 space-y-2">
        {filteredConditions.map((cond) => (
          <button
            type="button"
            key={cond.name}
            onClick={() => toggleCondition(cond.name)}
            className={`w-full text-left p-3 rounded-lg border-2 transition-all ${
              selectedConditions.includes(cond.name)
                ? "border-green-500 bg-green-50 dark:bg-green-900/30"
                : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
            }`}
          >
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <p className="font-medium text-gray-800 dark:text-gray-100">
                  {selectedConditions.includes(cond.name) ? "✓ " : ""}
                  {cond.name}
                </p>
                {cond.notes && (
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                    {cond.notes}
                  </p>
                )}
              </div>
              <div className="flex flex-col items-end gap-1">
                <span
                  className={`px-2 py-1 text-xs rounded ${
                    cond.presumptive
                      ? "bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300"
                      : "bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400"
                  }`}
                >
                  {cond.presumptive ? "✓ Presumptive" : "Not Presumptive"}
                </span>
                {cond.pactAdded && (
                  <span className="px-2 py-1 bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 text-xs rounded">
                    🆕 PACT Act
                  </span>
                )}
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Render Step 3 section: breadcrumb navigation
 */
function renderConditionSelectionBreadcrumb({ setStep }) {
  return (
    <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400 text-sm">
      <button
        type="button"
        onClick={() => setStep(1)}
        className="hover:text-blue-500"
      >
        Exposure Type
      </button>
      <span>→</span>
      <button
        type="button"
        onClick={() => setStep(2)}
        className="hover:text-blue-500"
      >
        Location
      </button>
      <span>→</span>
      <span className="font-semibold text-gray-800 dark:text-gray-200">
        Conditions
      </span>
    </div>
  );
}

/**
 * Render Step 3 section: selected exposure + location info
 */
function renderSelectedExposureInfo({
  exposure,
  selectedLocation,
  locationData,
}) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-4">
      <div className="flex items-center gap-4">
        <span className="text-3xl">{exposure.icon}</span>
        <div>
          <p className="font-bold text-gray-800 dark:text-gray-100">
            {exposure.name}
          </p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            📍 {selectedLocation} • {formatWindow(locationData)}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Render Step 3: Condition Selection
 */
function renderConditionSelection({
  selectedExposure,
  selectedLocation,
  serviceDates,
  setServiceDates,
  searchQuery,
  setSearchQuery,
  selectedConditions,
  toggleCondition,
  setStep,
  analyzeResults,
}) {
  const exposure = PACT_ACT_DATA[selectedExposure];
  const locationData = exposure.locations.find(
    (l) => l.name === selectedLocation,
  );
  const filteredConditions = getFilteredConditions(
    selectedExposure,
    searchQuery,
  );

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {renderConditionSelectionBreadcrumb({ setStep })}

      {/* Selected Info */}
      {renderSelectedExposureInfo({ exposure, selectedLocation, locationData })}

      {/* Service Dates (Optional) */}
      {renderServiceDatesSection({ serviceDates, setServiceDates })}

      {/* Condition Selection */}
      {renderConditionsListSection({
        searchQuery,
        setSearchQuery,
        filteredConditions,
        selectedConditions,
        toggleCondition,
      })}

      {/* Selected Summary */}
      {selectedConditions.length > 0 && (
        <div className="bg-green-50 dark:bg-green-900/30 border-l-4 border-green-500 p-4 rounded-r-lg">
          <p className="font-semibold text-green-800 dark:text-green-200">
            {selectedConditions.length} condition
            {selectedConditions.length > 1 ? "s" : ""} selected
          </p>
          <p className="text-sm text-green-600 dark:text-green-400 mt-1">
            {selectedConditions.slice(0, 3).join(", ")}
            {selectedConditions.length > 3 ? "..." : ""}
          </p>
        </div>
      )}

      {/* Navigation */}
      <div className="flex gap-4">
        <button
          type="button"
          onClick={() => setStep(2)}
          className="flex-1 px-4 py-3 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl font-medium hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
        >
          ← Back
        </button>
        <button
          type="button"
          onClick={analyzeResults}
          disabled={selectedConditions.length === 0}
          className="flex-1 px-4 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl font-bold hover:from-blue-700 hover:to-indigo-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Check Presumptive Status →
        </button>
      </div>
    </div>
  );
}

/**
 * Headline, subtitle and colour for the results banner. A condition is only
 * called "found" when the veteran's dates were checked and overlap VA's.
 */
function getBannerContent(results) {
  const { presumptiveCount, dateCheck } = results;
  const suffix = presumptiveCount > 1 ? "s" : "";
  if (dateCheck.status === "outside") {
    return {
      tone: "amber",
      icon: "⚠️",
      headline: "No Presumptive Conditions Found for Your Dates",
      detail:
        "Your service dates are outside VA's dates for this location. You may still qualify on a direct connection basis",
    };
  }
  if (presumptiveCount === 0) {
    return {
      tone: "amber",
      icon: "⚠️",
      headline: "No Presumptive Conditions Found",
      detail: "You may still qualify on a direct connection basis",
    };
  }
  if (dateCheck.status === "inside") {
    return {
      tone: "green",
      icon: "✅",
      headline: `${presumptiveCount} Presumptive Condition${suffix} Found!`,
      detail:
        "Your service dates overlap VA's dates. You may qualify for expedited service connection under the PACT Act",
    };
  }
  return {
    tone: "blue",
    icon: "ℹ️",
    headline: `${presumptiveCount} Condition${suffix} on VA's Presumptive List`,
    detail:
      "These are presumptive only if your service falls inside VA's dates. See the dates check below",
  };
}

const BANNER_TONES = {
  green: "bg-gradient-to-r from-green-500 to-emerald-600",
  amber: "bg-gradient-to-r from-amber-500 to-orange-500",
  blue: "bg-gradient-to-r from-blue-600 to-indigo-600",
};

/**
 * Render Step 4 section: Status banner
 */
function renderResultsBanner({ results }) {
  const banner = getBannerContent(results);

  return (
    <div
      className={`rounded-xl p-6 text-white shadow-lg ${BANNER_TONES[banner.tone]}`}
    >
      <div className="flex items-center gap-4">
        <div className="bg-white/20 rounded-full p-3">
          <span className="text-4xl">{banner.icon}</span>
        </div>
        <div>
          <h3 className="text-2xl font-bold">{banner.headline}</h3>
          <p className="text-white/90">{banner.detail}</p>
        </div>
      </div>
    </div>
  );
}

const DATE_CHECK_TONES = {
  inside:
    "bg-green-50 dark:bg-green-900/30 border-green-500 text-green-800 dark:text-green-200",
  outside:
    "bg-amber-50 dark:bg-amber-900/30 border-amber-500 text-amber-800 dark:text-amber-200",
  other:
    "bg-blue-50 dark:bg-blue-900/30 border-blue-500 text-blue-800 dark:text-blue-200",
};

/**
 * Render Step 4 section: what the dates check found, in plain words
 */
function renderServiceDatesCheck({ results }) {
  const { status, message } = results.dateCheck;
  const tone = DATE_CHECK_TONES[status] || DATE_CHECK_TONES.other;

  return (
    <div
      role="status"
      className={`border-l-4 p-4 rounded-r-lg text-sm ${tone}`}
    >
      <h4 className="font-bold mb-1">Service dates check</h4>
      <p>{message}</p>
    </div>
  );
}

/**
 * Render Step 4 section: Exposure summary
 */
function renderExposureProfileSummary({ results }) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6">
      <h4 className="font-bold text-gray-800 dark:text-gray-100 mb-4">
        📋 Your Exposure Profile
      </h4>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Exposure Type
          </p>
          <p className="font-medium text-gray-800 dark:text-gray-100">
            {results.exposure}
          </p>
        </div>
        <div>
          <p className="text-sm text-gray-500 dark:text-gray-400">Location</p>
          <p className="font-medium text-gray-800 dark:text-gray-100">
            {results.location}
          </p>
        </div>
        <div>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Qualifying Dates
          </p>
          <p className="font-medium text-gray-800 dark:text-gray-100">
            {results.locationDates}
          </p>
        </div>
        {results.minimumService && (
          <div>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Minimum Service
            </p>
            <p className="font-medium text-gray-800 dark:text-gray-100">
              {results.minimumService}
            </p>
          </div>
        )}
        {results.serviceDates.start && (
          <div>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Your Service Dates
            </p>
            <p className="font-medium text-gray-800 dark:text-gray-100">
              {results.serviceDates.start} to{" "}
              {results.serviceDates.end || "present"}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Render Step 4 section: Presumptive conditions list
 */
function renderPresumptiveConditionsSection({
  presumptiveConditions,
  alreadyRatedNames,
  datesCheckedInside,
}) {
  return (
    <div className="bg-green-50 dark:bg-green-900/30 rounded-xl shadow-lg overflow-hidden">
      <div className="p-4 bg-green-100 dark:bg-green-900/50 border-b border-green-200 dark:border-green-700">
        <h4 className="font-bold text-green-800 dark:text-green-200 flex items-center gap-2">
          ✅ Presumptive Conditions ({presumptiveConditions.length})
        </h4>
        <p className="text-sm text-green-600 dark:text-green-400">
          {datesCheckedInside
            ? "VA will presume these are related to your service - no nexus letter required!"
            : "VA will presume these are related to your service if your dates fall inside VA's dates - no nexus letter required."}
        </p>
      </div>
      <div className="divide-y divide-green-200 dark:divide-green-700">
        {presumptiveConditions.map((cond) => (
          <div key={cond.name} className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-medium text-green-800 dark:text-green-200 flex items-center gap-2">
                  {cond.name}
                  {alreadyRatedNames.has(cond.name) && (
                    <span className="px-2 py-0.5 bg-emerald-200 dark:bg-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs rounded-full font-semibold">
                      ✅ Already Rated
                    </span>
                  )}
                </p>
                {cond.notes && (
                  <p className="text-sm text-green-600 dark:text-green-400 mt-1">
                    {cond.notes}
                  </p>
                )}
              </div>
              {cond.pactAdded && (
                <span className="px-2 py-1 bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 text-xs rounded font-medium">
                  🆕 PACT Act Added
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Render Step 4 section: Non-presumptive conditions list
 */
function renderNonPresumptiveConditionsSection({
  nonPresumptiveConditions,
  alreadyRatedNames,
  outsideDates,
}) {
  return (
    <div className="bg-amber-50 dark:bg-amber-900/30 rounded-xl shadow-lg overflow-hidden">
      <div className="p-4 bg-amber-100 dark:bg-amber-900/50 border-b border-amber-200 dark:border-amber-700">
        <h4 className="font-bold text-amber-800 dark:text-amber-200 flex items-center gap-2">
          ⚠️{" "}
          {outsideDates
            ? "Not Presumptive for Your Dates"
            : "Not Currently Presumptive"}{" "}
          ({nonPresumptiveConditions.length})
        </h4>
        <p className="text-sm text-amber-600 dark:text-amber-400">
          You can still claim these conditions but will need medical
          evidence/nexus
        </p>
      </div>
      <div className="divide-y divide-amber-200 dark:divide-amber-700">
        {nonPresumptiveConditions.map((cond) => (
          <div key={cond.name} className="p-4">
            <p className="font-medium text-amber-800 dark:text-amber-200 flex items-center gap-2">
              {cond.name}
              {alreadyRatedNames.has(cond.name) && (
                <span className="px-2 py-0.5 bg-emerald-200 dark:bg-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs rounded-full font-semibold">
                  ✅ Already Rated
                </span>
              )}
            </p>
            {cond.notes && (
              <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
                {cond.notes}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Render Step 4 section: PACT Act info banner
 */
function renderPactActInfoSection({ pactAddedConditions }) {
  return (
    <div className="bg-purple-50 dark:bg-purple-900/30 border-l-4 border-purple-500 p-4 rounded-r-lg">
      <h4 className="font-bold text-purple-800 dark:text-purple-200 mb-2">
        🆕 New Under PACT Act
      </h4>
      <p className="text-purple-700 dark:text-purple-300 text-sm">
        {pactAddedConditions.length} of your conditions were added as
        presumptive by the PACT Act in 2022. These claims are now much easier to
        win!
      </p>
    </div>
  );
}

/**
 * Render Step 4 section: Next steps
 */
function renderNextStepsSection({ presumptiveConditions }) {
  return (
    <div className="bg-blue-50 dark:bg-blue-900/30 border-l-4 border-blue-500 p-4 rounded-r-lg">
      <h4 className="font-bold text-blue-800 dark:text-blue-200 mb-3">
        📋 Next Steps
      </h4>
      <ol className="text-blue-700 dark:text-blue-300 text-sm space-y-2 list-decimal list-inside">
        {presumptiveConditions.length > 0 ? (
          <>
            <li>
              Gather proof you served in the qualifying location (DD-214,
              orders, personnel records)
            </li>
            <li>Get a current diagnosis for each condition from your doctor</li>
            <li>File your claim on VA.gov - select the presumptive exposure</li>
            <li>
              <strong>No nexus letter needed</strong> for presumptive
              conditions!
            </li>
          </>
        ) : (
          <>
            <li>Gather proof you served in the qualifying location</li>
            <li>Get a current diagnosis for each condition</li>
            <li>
              Obtain a nexus letter from a doctor linking your condition to
              service
            </li>
            <li>File your claim with supporting evidence</li>
          </>
        )}
      </ol>
    </div>
  );
}

/**
 * Render Step 4 section: Legal references
 */
function renderLegalReferencesSection({ authority }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-800/50 rounded-xl p-4">
      <h4 className="font-bold text-gray-800 dark:text-gray-100 mb-2">
        📚 Legal References
      </h4>
      <ul className="text-sm text-gray-600 dark:text-gray-300 space-y-1">
        {authority && <li>• {authority}</li>}
        <li>• PACT Act of 2022 (Public Law 117-168)</li>
        <li>• 38 CFR § 3.309 - Presumptive service connection</li>
        <li>• 38 CFR § 3.317 - Gulf War presumptives</li>
        <li>• 38 CFR § 3.311 - Radiation exposure</li>
      </ul>
    </div>
  );
}

/**
 * Render Step 4 section: Start over button
 */
function renderStartOverButton({ onReset }) {
  return (
    <button
      type="button"
      onClick={onReset}
      className="w-full px-4 py-3 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl font-medium hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
    >
      🔄 Check Another Exposure
    </button>
  );
}

/**
 * Render Step 4: Results
 */
function renderResults({ results, onReset }) {
  if (!results) return null;

  const presumptiveConditions = results.conditions.filter((c) => c.presumptive);
  const nonPresumptiveConditions = results.conditions.filter(
    (c) => !c.presumptive,
  );
  const pactAddedConditions = results.conditions.filter(
    (c) => c.presumptive && c.pactAdded,
  );

  // Cross-tool awareness: flag conditions the veteran already has rated
  // (e.g. rhinitis) so this doesn't read as a brand-new opportunity.
  const savedRatingNames = getMyRatings().map((r) => r.name);
  const alreadyRatedNames = new Set(
    results.conditions
      .filter((c) => isConditionAlreadyRated(c.name, savedRatingNames))
      .map((c) => c.name),
  );

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {renderResultsBanner({ results })}
      {renderExposureProfileSummary({ results })}
      {renderServiceDatesCheck({ results })}
      {presumptiveConditions.length > 0 &&
        renderPresumptiveConditionsSection({
          presumptiveConditions,
          alreadyRatedNames,
          datesCheckedInside: results.dateCheck.status === "inside",
        })}
      {nonPresumptiveConditions.length > 0 &&
        renderNonPresumptiveConditionsSection({
          nonPresumptiveConditions,
          alreadyRatedNames,
          outsideDates: results.dateCheck.status === "outside",
        })}
      {pactAddedConditions.length > 0 &&
        renderPactActInfoSection({ pactAddedConditions })}
      {renderNextStepsSection({ presumptiveConditions })}
      {renderLegalReferencesSection({ authority: results.authority })}
      {renderStartOverButton({ onReset })}
    </div>
  );
}

/**
 * Render the modal header (title + report bug + close button)
 */
function renderModalHeader({ onClose, onReportBug }) {
  return (
    <div className="flex-shrink-0 bg-gradient-to-r from-amber-600 to-orange-600 p-4 shadow-lg rounded-t-xl">
      <HeaderCloseSlot
        close={
          <button
            type="button"
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center text-white hover:bg-white/20 rounded-lg transition-colors"
            aria-label="Close"
          >
            <svg
              className="w-6 h-6"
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
        }
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-3xl">🔥</span>
          <div className="min-w-0">
            <h2
              id="pact-act-navigator-title"
              className="text-xl font-bold text-white"
            >
              PACT Act Navigator{" "}
              <span className="px-1.5 py-0.5 bg-amber-700 text-white text-[10px] font-bold rounded align-middle">
                BETA
              </span>
            </h2>
            <p className="text-sm text-amber-100">
              Presumptive Condition Checker
            </p>
          </div>
        </div>
        {onReportBug && (
          <ReportBugLink
            onClick={onReportBug}
            variant="light"
            moduleName="PACT Act Navigator"
          />
        )}
      </HeaderCloseSlot>
    </div>
  );
}

/**
 * Render the step progress indicator
 */
function renderProgressSteps({ step }) {
  return (
    <div className="max-w-4xl mx-auto px-2 pt-2">
      <div className="flex items-center justify-center gap-4 mb-6">
        {[1, 2, 3, 4].map((s) => (
          <div key={s} className="flex items-center">
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center font-bold ${
                step >= s
                  ? "bg-blue-600 text-white"
                  : "bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400"
              }`}
            >
              {step > s ? "✓" : s}
            </div>
            {s < 4 && (
              <div
                className={`w-12 h-1 ${step > s ? "bg-blue-600" : "bg-gray-200 dark:bg-gray-700"}`}
              ></div>
            )}
          </div>
        ))}
      </div>
      <div className="flex justify-center gap-4 text-xs text-gray-500 dark:text-gray-400 mb-6">
        <span className={step === 1 ? "font-bold text-blue-600" : ""}>
          Exposure
        </span>
        <span className={step === 2 ? "font-bold text-blue-600" : ""}>
          Location
        </span>
        <span className={step === 3 ? "font-bold text-blue-600" : ""}>
          Conditions
        </span>
        <span className={step === 4 ? "font-bold text-blue-600" : ""}>
          Results
        </span>
      </div>
    </div>
  );
}

/**
 * Render the "Support CTA" banner shown on the results page
 */
function renderSupportCta() {
  return (
    <div className="bg-gradient-to-r from-blue-900/40 to-indigo-900/40 rounded-2xl p-6 border border-blue-700/50 mt-6">
      <div className="flex items-center gap-4">
        <img
          src="/images/Anth.jpg"
          alt="Anthony - Vet-Rate Developer"
          className="w-14 h-14 rounded-full object-cover border-2 border-blue-500 shadow-lg flex-shrink-0"
        />
        <div className="flex-1">
          <p className="text-blue-200 font-semibold mb-1">
            🔥 You just saved $1,500+ on nexus letters
          </p>
          <p className="text-blue-300/70 text-sm">
            Presumptive conditions don&apos;t require expensive medical nexus
            letters - the VA MUST grant them if you served in the right place at
            the right time. This database took months to compile from 38 CFR and
            the PACT Act. Keep it free.
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * A condition can have its own dates at a place (infectious diseases in
 * Afghanistan). Work them out for that condition only, so a date that
 * qualifies for the exposure is never shown as outside for the others.
 */
function checkConditionDates(condData, locationData, serviceDates, dateCheck) {
  if (!condData?.windowKey) return { check: dateCheck, note: null };
  const conditionLocation = windowForCondition(
    locationData,
    condData.windowKey,
  );
  if (conditionLocation === null) {
    return {
      check: { status: "outside" },
      note: `${locationData.name} is not on VA's list for ${condData.name}, so it is not presumptive here. You can still claim it with medical evidence linking it to service`,
    };
  }
  if (conditionLocation === locationData) {
    return { check: dateCheck, note: null };
  }
  const check = checkServiceDates(conditionLocation, serviceDates);
  const window = formatWindow(conditionLocation).replace(
    /^On or after/,
    "on or after",
  );
  if (check.status === "outside") {
    return {
      check,
      note: `For ${condData.name}, VA's dates for ${locationData.name} are ${window}, and your dates are outside them, so it is not presumptive for these dates. You can still claim it with medical evidence linking it to service`,
    };
  }
  return {
    check,
    note: `For ${condData.name}, VA's dates for ${locationData.name} are ${window}`,
  };
}

/**
 * Compute presumptive-status analysis results for the current selections
 */
function computeAnalysisResults({
  selectedExposure,
  selectedLocation,
  selectedConditions,
  serviceDates,
}) {
  const exposure = PACT_ACT_DATA[selectedExposure];
  const locationData = exposure.locations.find(
    (l) => l.name === selectedLocation,
  );

  const dateCheck = checkServiceDates(locationData, serviceDates);

  const conditionResults = selectedConditions.map((condName) => {
    const condData = exposure.conditions.find((c) => c.name === condName);
    const { check, note } = checkConditionDates(
      condData,
      locationData,
      serviceDates,
      dateCheck,
    );
    return {
      name: condName,
      presumptive:
        check.status !== "outside" && (condData?.presumptive || false),
      pactAdded: condData?.pactAdded || false,
      notes:
        [condData?.notes, note]
          .filter(Boolean)
          .join(". ")
          .replace(/\.\./g, ".") || null,
    };
  });

  return {
    exposure: exposure.name,
    location: selectedLocation,
    locationDates: formatWindow(locationData),
    locationDescription: locationData?.description,
    minimumService: getMinimumService(selectedExposure),
    authority: getExposureStatute(selectedExposure),
    dateCheck,
    serviceDates,
    conditions: conditionResults,
    presumptiveCount: conditionResults.filter((c) => c.presumptive).length,
    totalConditions: conditionResults.length,
  };
}

/**
 * Render the step 1-4 wizard body plus the results-page support CTA
 */
function renderMainContent({
  step,
  selectedExposure,
  setSelectedExposure,
  selectedLocation,
  setSelectedLocation,
  serviceDates,
  setServiceDates,
  searchQuery,
  setSearchQuery,
  selectedConditions,
  toggleCondition,
  setStep,
  analyzeResults,
  results,
  onReset,
}) {
  return (
    <div className="max-w-4xl mx-auto p-6 pt-0">
      {step === 1 &&
        renderExposureSelection({
          selectedExposure,
          setSelectedExposure,
          setStep,
        })}
      {step === 2 &&
        renderLocationSelection({
          selectedExposure,
          selectedLocation,
          setSelectedLocation,
          setStep,
        })}
      {step === 3 &&
        renderConditionSelection({
          selectedExposure,
          selectedLocation,
          serviceDates,
          setServiceDates,
          searchQuery,
          setSearchQuery,
          selectedConditions,
          toggleCondition,
          setStep,
          analyzeResults,
        })}
      {step === 4 && renderResults({ results, onReset })}

      {/* Support CTA on results page */}
      {step === 4 &&
        results &&
        results?.presumptive?.length > 0 &&
        renderSupportCta()}
    </div>
  );
}

export default function PACTActNavigator({ onClose, onReportBug }) {
  // Navigation state
  const [step, setStep] = useState(1);
  const [selectedExposure, setSelectedExposure] = useState(null);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [serviceDates, setServiceDates] = useState({ start: "", end: "" });
  const [selectedConditions, setSelectedConditions] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");

  // Results
  const [results, setResults] = useState(null);

  /**
   * Toggle condition selection
   */
  const toggleCondition = (condition) => {
    setSelectedConditions((prev) =>
      prev.includes(condition)
        ? prev.filter((c) => c !== condition)
        : [...prev, condition],
    );
  };

  /**
   * Analyze presumptive status
   */
  const analyzeResults = () => {
    setResults(
      computeAnalysisResults({
        selectedExposure,
        selectedLocation,
        selectedConditions,
        serviceDates,
      }),
    );

    setStep(4);
  };

  /**
   * Reset the wizard back to step 1
   */
  const resetWizard = () => {
    setStep(1);
    setSelectedExposure(null);
    setSelectedLocation(null);
    setSelectedConditions([]);
    setServiceDates({ start: "", end: "" });
    setSearchQuery("");
    setResults(null);
  };

  return (
    <>
      <ResponsiveModal
        isOpen
        onClose={onClose}
        size="2xl"
        labelledBy="pact-act-navigator-title"
        header={renderModalHeader({ onClose, onReportBug })}
      >
        <div>
          {/* Progress Steps */}
          {renderProgressSteps({ step })}

          {/* Main Content */}
          {renderMainContent({
            step,
            selectedExposure,
            setSelectedExposure,
            selectedLocation,
            setSelectedLocation,
            serviceDates,
            setServiceDates,
            searchQuery,
            setSearchQuery,
            selectedConditions,
            toggleCondition,
            setStep,
            analyzeResults,
            results,
            onReset: resetWizard,
          })}
        </div>
      </ResponsiveModal>

      {/* BuyMeCoffee - shows on results page */}
      <div className="relative z-[70]">
        <BuyMeCoffee
          show={step === 4 && results?.presumptive?.length > 0}
          trigger="pact-act"
          context={{ condition: results?.presumptive?.[0]?.name }}
        />
      </div>
    </>
  );
}
