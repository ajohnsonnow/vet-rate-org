/**
 * VA Data Center - World-Class VA.gov Integration Hub
 *
 * Comprehensive dashboard for veterans to:
 * - View all available VA APIs and what data each provides
 * - Connect to VA.gov securely via OAuth
 * - Selectively download personal data
 * - Preview data before saving locally
 * - Manage consent and privacy preferences
 * - Disconnect while preserving data
 *
 * Demonstrates ALL 7 VA APIs:
 * OAuth Protected: Service History, Claims, Appealable Issues, Appeals Status
 * API Key Access: Facilities, Forms, Benefits Reference Data
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { useVaAuth } from "../hooks/useVaAuth";
import useFocusTrap from "../hooks/useFocusTrap";
import { useBodyScrollLock } from "../utils/useBodyScrollLock";
import {
  isVaIntegrationConfigured,
  isVaApiEnabled,
  getVaConfigStatus,
  VA_FACILITIES_API_KEY,
  VA_FORMS_API_KEY,
  VA_BENEFITS_REF_API_KEY,
} from "../config/vaAuth";
import {
  saveVADataWithConsent,
  loadVARecords,
  clearVARecords,
} from "../utils/vaDataPersistence";
import {
  getServiceHistory,
  getDisabilityRating,
  getClaims,
  getAppealableIssues,
  getAppealsStatus,
  getFacilities,
  searchForms,
  getBenefitsReferenceDisabilities,
  formatServiceHistory,
  formatDisabilityRating,
  formatClaims,
  formatAppealableIssues,
  formatAppealsStatus,
  formatFacilities,
  formatForms,
  formatBenefitsDisabilities,
  getApiRateLimitStatus,
} from "../api/va";
import {
  Shield,
  Database,
  FileText,
  Gavel,
  Medal,
  Clock,
  CheckCircle,
  XCircle,
  Loader2,
  ChevronDown,
  ChevronUp,
  Download,
  Trash2,
  LogIn,
  LogOut,
  RefreshCw,
  Eye,
  EyeOff,
  Info,
  AlertTriangle,
  Lock,
  Unlock,
  Building2,
  ListChecks,
  BookOpen,
  User,
  AlertCircle,
  Check,
  Percent,
} from "lucide-react";
import useCloseLabel from "../hooks/useCloseLabel";

// ============================================================================
// API CATALOG - Defines all 7 VA APIs with use cases
// ============================================================================
const VA_API_CATALOG = {
  // OAuth Protected APIs (require veteran authentication)
  oauth: [
    {
      id: "serviceHistory",
      name: "Service History",
      icon: Medal,
      description:
        "Your military service record including branches, dates, deployments, and discharge status.",
      useCase:
        "Pre-fill claim forms with accurate service dates. Verify eligibility for benefits.",
      dataPoints: [
        "Branch of Service",
        "Service Dates",
        "Discharge Status",
        "Deployments",
        "Character of Service",
      ],
      scope: "service_history.read",
    },
    {
      id: "disabilityRating",
      name: "Disability Rating",
      icon: Percent,
      description:
        "Your combined VA disability rating and individually rated conditions.",
      useCase:
        "See your current combined rating and which conditions are already service-connected and rated.",
      dataPoints: [
        "Combined Rating",
        "Individual Ratings",
        "Effective Dates",
        "Diagnostic Codes",
      ],
      scope: "disability_rating.read",
    },
    {
      id: "claims",
      name: "Benefits Claims",
      icon: FileText,
      description:
        "Your current and past VA disability claims with status updates.",
      useCase:
        "Track claim progress. Identify which conditions are rated. Plan supplemental claims.",
      dataPoints: [
        "Claim Status",
        "Submission Date",
        "Rated Conditions",
        "Phase Dates",
        "Supporting Documents",
      ],
      scope: "claim.read",
    },
    {
      id: "appealsStatus",
      name: "Appeals Status",
      icon: Gavel,
      description:
        "Status of any appeals you have filed (Board Appeals, Higher Level Reviews).",
      useCase:
        "Monitor appeal progress. Prepare for hearings. Track decision timelines.",
      dataPoints: [
        "Appeal Type",
        "Status",
        "Docket Number",
        "Events Timeline",
        "Hearing Info",
      ],
      scope: "appeals_status.read",
    },
    {
      id: "appealableIssues",
      name: "Appealable Issues",
      icon: AlertCircle,
      description: "Decisions from the past year that you can still appeal.",
      useCase:
        "Identify issues eligible for Supplemental Claim or Higher Level Review.",
      dataPoints: [
        "Decision Date",
        "Issue Description",
        "Rating Decision ID",
        "Appeal Deadline",
      ],
      scope: "appealable_issues.read",
    },
  ],
  // API Key APIs (open data, no authentication required)
  apiKey: [
    {
      id: "facilities",
      name: "VA Facilities",
      icon: Building2,
      description:
        "Find VA Medical Centers, Clinics, and regional offices near you.",
      useCase:
        "Locate C&P exam sites. Find nearest VA healthcare. Get facility contact info.",
      dataPoints: [
        "Facility Name",
        "Address",
        "Phone",
        "Services",
        "Hours",
        "Wait Times",
      ],
      requiresInput: true,
      inputLabel: "Enter ZIP code or city",
      inputPlaceholder: "90210",
    },
    {
      id: "forms",
      name: "VA Forms",
      icon: ListChecks,
      description:
        "Search the entire VA forms library - DBQs, claim forms, appeals forms.",
      useCase:
        "Find the right form for your claim. Download DBQs for medical evidence.",
      dataPoints: [
        "Form Number",
        "Title",
        "Description",
        "Last Updated",
        "PDF Link",
      ],
      requiresInput: true,
      inputLabel: 'Search forms (e.g., "21-526EZ" or "PTSD")',
      inputPlaceholder: "21-526EZ",
    },
    {
      id: "disabilities",
      name: "Benefits Reference Data",
      icon: BookOpen,
      description:
        "Official list of ratable disabilities from the VA schedule.",
      useCase:
        "Find diagnostic codes. Understand rating criteria. Research conditions.",
      dataPoints: [
        "Condition Name",
        "Diagnostic Code",
        "Rating Criteria",
        "Body System",
      ],
      requiresInput: false,
    },
  ],
};

// ============================================================================
// PURE HELPERS
// ============================================================================
function getDataCount(apiData, apiId) {
  const data = apiData[apiId]?.formatted;
  if (!data) return 0;
  return Array.isArray(data) ? data.length : 1;
}

function getApiKeyConfigured(apiId, configStatus) {
  if (apiId === "facilities") {
    return configStatus.facilitiesConfigured;
  }
  if (apiId === "forms") {
    return configStatus.formsConfigured;
  }
  return configStatus.benefitsConfigured;
}

function buildVaSaveSelectionPayload(selectedApis, apiData) {
  return {
    serviceHistory:
      selectedApis.serviceHistory && apiData.serviceHistory?.formatted?.[0]
        ? apiData.serviceHistory.formatted[0]
        : null,
    disabilityRating:
      selectedApis.disabilityRating && apiData.disabilityRating?.formatted
        ? apiData.disabilityRating.formatted
        : null,
    claims:
      selectedApis.claims && apiData.claims?.formatted
        ? apiData.claims.formatted
        : [],
    appeals:
      selectedApis.appealsStatus && apiData.appealsStatus?.formatted
        ? apiData.appealsStatus.formatted
        : [],
    appealableIssues:
      selectedApis.appealableIssues && apiData.appealableIssues?.formatted
        ? apiData.appealableIssues.formatted
        : [],
    rawServiceHistory: selectedApis.serviceHistory
      ? apiData.serviceHistory?.raw
      : null,
    rawDisabilityRating: selectedApis.disabilityRating
      ? apiData.disabilityRating?.raw
      : null,
    rawClaims: selectedApis.claims ? apiData.claims?.raw : null,
    rawAppeals: selectedApis.appealsStatus ? apiData.appealsStatus?.raw : null,
    rawAppealableIssues: selectedApis.appealableIssues
      ? apiData.appealableIssues?.raw
      : null,
  };
}

async function fetchVaApiData(apiId, accessToken, searchInputs) {
  switch (apiId) {
    case "serviceHistory": {
      const data = await getServiceHistory(accessToken);
      return { data, formatted: formatServiceHistory(data) };
    }
    case "disabilityRating": {
      const data = await getDisabilityRating(accessToken);
      return { data, formatted: formatDisabilityRating(data) };
    }
    case "claims": {
      const data = await getClaims(accessToken);
      return { data, formatted: formatClaims(data) };
    }
    case "appealsStatus": {
      const data = await getAppealsStatus(accessToken);
      return { data, formatted: formatAppealsStatus(data) };
    }
    case "appealableIssues": {
      const data = await getAppealableIssues(accessToken);
      return { data, formatted: formatAppealableIssues(data) };
    }
    case "facilities": {
      if (!searchInputs.facilities) {
        throw new Error("Please enter a ZIP code or city to search");
      }
      const data = await getFacilities(VA_FACILITIES_API_KEY, {
        zip: searchInputs.facilities,
        radius: 50,
        per_page: 10,
      });
      return { data, formatted: formatFacilities(data) };
    }
    case "forms": {
      if (!searchInputs.forms) {
        throw new Error("Please enter a search term");
      }
      const data = await searchForms(VA_FORMS_API_KEY, searchInputs.forms);
      return { data, formatted: formatForms(data) };
    }
    case "disabilities": {
      const data = await getBenefitsReferenceDisabilities(
        VA_BENEFITS_REF_API_KEY,
      );
      return { data, formatted: formatBenefitsDisabilities(data) };
    }
    default:
      throw new Error("Unknown API");
  }
}

// ============================================================================
// FORMATTED PREVIEW RENDERERS
// ============================================================================
function ServiceHistoryPreviewList({ data }) {
  return data.map((service) => (
    <div
      key={service.startDate}
      className="bg-white dark:bg-gray-800 p-3 rounded-lg border border-gray-200 dark:border-gray-700"
    >
      <div className="font-medium text-gray-900 dark:text-white">
        {service.branchOfService}
      </div>
      <div className="text-sm text-gray-600 dark:text-gray-400">
        {service.startDate} - {service.endDate}
      </div>
      <div className="text-sm text-green-600 dark:text-green-400">
        {service.dischargeStatus}
      </div>
    </div>
  ));
}

function DisabilityRatingPreview({ data }) {
  if (!data) {
    return <p className="text-sm text-gray-500">No data available</p>;
  }
  return (
    <div className="bg-white dark:bg-gray-800 p-3 rounded-lg border border-gray-200 dark:border-gray-700">
      <div className="font-medium text-gray-900 dark:text-white">
        Combined Rating: {data.combinedRating ?? "-"}%
      </div>
      {data.effectiveDate && (
        <div className="text-sm text-gray-600 dark:text-gray-400">
          Effective: {data.effectiveDate}
        </div>
      )}
      {data.individualRatings.length > 0 && (
        <ul className="mt-2 space-y-1">
          {data.individualRatings.map((rating) => (
            <li
              key={rating.diagnosticTypeName || rating.diagnosticText}
              className="text-sm text-gray-700 dark:text-gray-300 flex justify-between"
            >
              <span>
                {rating.diagnosticTypeName || rating.diagnosticText}
                {rating.diagnosticCode && (
                  <span className="text-gray-500">
                    {" "}
                    (DC {rating.diagnosticCode})
                  </span>
                )}
              </span>
              <span className="font-medium">{rating.ratingPercentage}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ClaimsPreviewList({ data }) {
  return data.slice(0, 5).map((claim) => (
    <div
      key={`${claim.claimType}-${claim.claimDate}`}
      className="bg-white dark:bg-gray-800 p-3 rounded-lg border border-gray-200 dark:border-gray-700"
    >
      <div className="flex justify-between items-start">
        <div className="font-medium text-gray-900 dark:text-white">
          {claim.claimType}
        </div>
        <span
          className={`text-xs px-2 py-0.5 rounded-full ${
            claim.status === "COMPLETE"
              ? "bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300"
              : "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/50 dark:text-yellow-300"
          }`}
        >
          {claim.status}
        </span>
      </div>
      <div className="text-sm text-gray-600 dark:text-gray-400">
        Filed: {claim.claimDate}
      </div>
    </div>
  ));
}

function AppealsStatusPreviewList({ data }) {
  return data.slice(0, 5).map((appeal) => {
    // The Appeals Status API's status.details shape varies by status type -
    // sometimes a plain string, sometimes a nested object. Only render it
    // when it's actually a string, so this never prints "[object Object]".
    const statusDetails =
      typeof appeal.status?.details === "string" ? appeal.status.details : null;
    return (
      <div
        key={`${appeal.type}-${appeal.docketNumber || appeal.status?.type}`}
        className="bg-white dark:bg-gray-800 p-3 rounded-lg border border-gray-200 dark:border-gray-700"
      >
        <div className="font-medium text-gray-900 dark:text-white">
          {appeal.type}
        </div>
        <div className="text-sm text-gray-600 dark:text-gray-400">
          Status: {appeal.status?.type}
          {statusDetails && ` - ${statusDetails}`}
        </div>
        {appeal.docketNumber && (
          <div className="text-xs text-gray-500">
            Docket: {appeal.docketNumber}
          </div>
        )}
      </div>
    );
  });
}

function AppealableIssuesPreviewList({ data }) {
  return data.slice(0, 5).map((issue) => (
    <div
      key={issue.description}
      className="bg-white dark:bg-gray-800 p-3 rounded-lg border border-gray-200 dark:border-gray-700"
    >
      <div className="font-medium text-gray-900 dark:text-white">
        {issue.description}
      </div>
      <div className="text-sm text-gray-600 dark:text-gray-400">
        Decision: {issue.decisionDate}
      </div>
    </div>
  ));
}

function FacilitiesPreviewList({ data }) {
  return data.slice(0, 5).map((facility) => (
    <div
      key={facility.name}
      className="bg-white dark:bg-gray-800 p-3 rounded-lg border border-gray-200 dark:border-gray-700"
    >
      <div className="font-medium text-gray-900 dark:text-white">
        {facility.name}
      </div>
      <div className="text-sm text-gray-600 dark:text-gray-400">
        {[
          facility.address?.street,
          facility.address?.city,
          facility.address?.state,
          facility.address?.zip,
        ]
          .filter(Boolean)
          .join(", ")}
      </div>
      {facility.phone && (
        <div className="text-sm text-blue-600 dark:text-blue-400">
          {facility.phone}
        </div>
      )}
    </div>
  ));
}

function FormsPreviewList({ data }) {
  return data.slice(0, 5).map((form) => (
    <div
      key={form.formName}
      className="bg-white dark:bg-gray-800 p-3 rounded-lg border border-gray-200 dark:border-gray-700"
    >
      <div className="font-semibold text-gray-900 dark:text-white">
        {form.formName}
      </div>
      <div className="text-sm text-gray-600 dark:text-gray-400">
        {form.title}
      </div>
      {form.url && (
        <a
          href={form.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-blue-600 hover:underline"
        >
          Download PDF ↗
        </a>
      )}
    </div>
  ));
}

function DisabilitiesPreviewList({ data }) {
  return data.slice(0, 10).map((disability) => (
    <div
      key={disability.diagnosticCode || disability.name}
      className="bg-white dark:bg-gray-800 p-2 rounded border border-gray-200 dark:border-gray-700 text-sm"
    >
      <span className="font-medium">{disability.name}</span>
      {disability.diagnosticCode && (
        <span className="text-gray-500 ml-2">
          ({disability.diagnosticCode})
        </span>
      )}
    </div>
  ));
}

const PREVIEW_LIST_COMPONENTS = {
  serviceHistory: ServiceHistoryPreviewList,
  disabilityRating: DisabilityRatingPreview,
  claims: ClaimsPreviewList,
  appealsStatus: AppealsStatusPreviewList,
  appealableIssues: AppealableIssuesPreviewList,
  facilities: FacilitiesPreviewList,
  forms: FormsPreviewList,
  disabilities: DisabilitiesPreviewList,
};

function renderFormattedPreview(apiId, data) {
  if (!data || (Array.isArray(data) && data.length === 0)) {
    return <p className="text-sm text-gray-500">No data available</p>;
  }

  const PreviewList = PREVIEW_LIST_COMPONENTS[apiId];
  if (!PreviewList) {
    return <pre className="text-xs">{JSON.stringify(data, null, 2)}</pre>;
  }

  return <PreviewList data={data} />;
}

// ============================================================================
// STATE HOOKS
// ============================================================================
function useVaDataCenterAuth() {
  const {
    isAuthenticated,
    isLoading: authLoading,
    userInfo,
    login,
    logout,
    accessToken,
    error: authError,
  } = useVaAuth();

  const configStatus = getVaConfigStatus();
  const isConfigured = isVaIntegrationConfigured();
  const vaApiEnabled = isVaApiEnabled();

  return {
    isAuthenticated,
    authLoading,
    userInfo,
    login,
    logout,
    accessToken,
    authError,
    configStatus,
    isConfigured,
    vaApiEnabled,
  };
}

function useVaSavedRecordsAndRateLimit() {
  const [savedRecords, setSavedRecords] = useState(null);
  const [rateLimitStatus, setRateLimitStatus] = useState(null);

  const loadSavedRecords = () => {
    setSavedRecords(loadVARecords());
  };

  const updateRateLimitStatus = () => {
    setRateLimitStatus(getApiRateLimitStatus());
  };

  useEffect(() => {
    loadSavedRecords();
    updateRateLimitStatus();
  }, []);

  return {
    savedRecords,
    rateLimitStatus,
    loadSavedRecords,
    updateRateLimitStatus,
  };
}

function useVaSelectionState() {
  const [selectedApis, setSelectedApis] = useState({
    serviceHistory: true,
    disabilityRating: true,
    claims: true,
    appealsStatus: true,
    appealableIssues: true,
  });
  const [expandedPreviews, setExpandedPreviews] = useState({});
  const [showRawJson, setShowRawJson] = useState({});

  const toggleSelection = (apiId) => {
    setSelectedApis((prev) => ({ ...prev, [apiId]: !prev[apiId] }));
  };

  const togglePreview = (apiId) => {
    setExpandedPreviews((prev) => ({ ...prev, [apiId]: !prev[apiId] }));
  };

  const toggleRawJson = (apiId) => {
    setShowRawJson((prev) => ({ ...prev, [apiId]: !prev[apiId] }));
  };

  return {
    selectedApis,
    expandedPreviews,
    showRawJson,
    toggleSelection,
    togglePreview,
    toggleRawJson,
  };
}

function useVaApiFetchState(accessToken, selectedApis, updateRateLimitStatus) {
  const [apiData, setApiData] = useState({
    serviceHistory: null,
    disabilityRating: null,
    claims: null,
    appealsStatus: null,
    appealableIssues: null,
    facilities: null,
    forms: null,
    disabilities: null,
  });

  const [loading, setLoading] = useState({
    serviceHistory: false,
    disabilityRating: false,
    claims: false,
    appealsStatus: false,
    appealableIssues: false,
    facilities: false,
    forms: false,
    disabilities: false,
  });

  const [errors, setErrors] = useState({});

  const [searchInputs, setSearchInputs] = useState({
    facilities: "",
    forms: "",
  });

  const fetchApi = useCallback(
    async (apiId) => {
      setLoading((prev) => ({ ...prev, [apiId]: true }));
      setErrors((prev) => ({ ...prev, [apiId]: null }));

      try {
        const { data, formatted } = await fetchVaApiData(
          apiId,
          accessToken,
          searchInputs,
        );
        setApiData((prev) => ({ ...prev, [apiId]: { raw: data, formatted } }));
        updateRateLimitStatus();
      } catch (error) {
        console.error(`[VA Data Center] Error fetching ${apiId}:`, error);
        setErrors((prev) => ({ ...prev, [apiId]: error.message }));
      } finally {
        setLoading((prev) => ({ ...prev, [apiId]: false }));
      }
    },
    [accessToken, searchInputs, updateRateLimitStatus],
  );

  const fetchAllSelected = useCallback(async () => {
    const oauthApis = VA_API_CATALOG.oauth.map((a) => a.id);
    for (const apiId of oauthApis) {
      if (selectedApis[apiId]) {
        await fetchApi(apiId);
      }
    }
  }, [selectedApis, fetchApi]);

  return {
    apiData,
    loading,
    errors,
    searchInputs,
    setSearchInputs,
    fetchApi,
    fetchAllSelected,
  };
}

function useVaSaveActions({ apiData, selectedApis, loadSavedRecords }) {
  const [saveStatus, setSaveStatus] = useState(null);

  const handleSaveSelected = async () => {
    setSaveStatus({ loading: true, message: "Saving your data locally..." });

    try {
      const dataToSave = buildVaSaveSelectionPayload(selectedApis, apiData);

      const result = await saveVADataWithConsent(dataToSave, {
        saveToPacket: true,
        saveToVKB: true,
      });
      loadSavedRecords();

      const attemptedPacket =
        dataToSave.claims.length > 0 || dataToSave.appeals.length > 0;
      const attemptedVkb = Boolean(
        dataToSave.serviceHistory ||
        dataToSave.disabilityRating ||
        dataToSave.appealableIssues.length > 0,
      );
      const packetFailed = attemptedPacket && result.packet.saved === false;
      const vkbFailed = attemptedVkb && result.vkb.saved === false;

      if (packetFailed || vkbFailed || result.errors.length > 0) {
        setSaveStatus({
          loading: false,
          success: false,
          message:
            result.errors.length > 0
              ? `Save completed with errors: ${result.errors.join("; ")}`
              : "Save failed. Please try again.",
        });
      } else {
        const counts = {
          claims: dataToSave.claims.length,
          appeals: dataToSave.appeals.length,
          appealableIssues: dataToSave.appealableIssues.length,
          serviceHistory: dataToSave.serviceHistory ? 1 : 0,
          disabilityRating: dataToSave.disabilityRating ? 1 : 0,
        };

        setSaveStatus({
          loading: false,
          success: true,
          message: `Saved: ${counts.serviceHistory} service record, ${counts.disabilityRating} disability rating, ${counts.claims} claims, ${counts.appeals} appeals, ${counts.appealableIssues} appealable issues`,
        });

        window.dispatchEvent(new CustomEvent("vetrate:va-data-saved"));
      }

      setTimeout(() => setSaveStatus(null), 5000);
    } catch (error) {
      setSaveStatus({
        loading: false,
        success: false,
        message: "Error saving data: " + error.message,
      });
    }
  };

  const handleClearSavedData = () => {
    if (
      window.confirm(
        "Clear all saved VA records? This cannot be undone. Your data on VA.gov is not affected.",
      )
    ) {
      clearVARecords();
      loadSavedRecords();
      setSaveStatus({
        loading: false,
        success: true,
        message: "Saved VA records cleared.",
      });
      setTimeout(() => setSaveStatus(null), 3000);
    }
  };

  return { saveStatus, handleSaveSelected, handleClearSavedData };
}

// ============================================================================
// CONFIG WARNING BANNER
// ============================================================================
function ConfigWarningBanner({ isConfigured, configStatus }) {
  if (isConfigured) return null;

  const oauthOk = configStatus.oauthConfigured;
  const facilitiesOk = configStatus.facilitiesConfigured;
  const formsOk = configStatus.formsConfigured;
  const benefitsOk = configStatus.benefitsConfigured;

  return (
    <div className="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg p-4 mb-6">
      <div className="flex gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
        <div>
          <h3 className="font-semibold text-amber-800 dark:text-amber-200">
            VA Integration Not Configured
          </h3>
          <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
            API keys need to be set in environment variables. Contact your
            administrator.
          </p>
          <div className="mt-2 text-xs space-y-1 text-amber-600 dark:text-amber-400">
            <div className="flex items-center gap-2">
              {oauthOk ? (
                <Check className="w-3 h-3 text-green-500" />
              ) : (
                <XCircle className="w-3 h-3" />
              )}
              <span>OAuth (VA.gov Sign-In)</span>
            </div>
            <div className="flex items-center gap-2">
              {facilitiesOk ? (
                <Check className="w-3 h-3 text-green-500" />
              ) : (
                <XCircle className="w-3 h-3" />
              )}
              <span>Facilities API</span>
            </div>
            <div className="flex items-center gap-2">
              {formsOk ? (
                <Check className="w-3 h-3 text-green-500" />
              ) : (
                <XCircle className="w-3 h-3" />
              )}
              <span>Forms API</span>
            </div>
            <div className="flex items-center gap-2">
              {benefitsOk ? (
                <Check className="w-3 h-3 text-green-500" />
              ) : (
                <XCircle className="w-3 h-3" />
              )}
              <span>Benefits Reference API</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// CONNECTION STATUS HEADER
// ============================================================================
function ConnectionActionButtons({
  isAuthenticated,
  loading,
  onRefresh,
  onDisconnect,
  onLogin,
  authLoading,
  oauthConfigured,
}) {
  if (isAuthenticated) {
    return (
      <>
        <button
          onClick={onRefresh}
          disabled={Object.values(loading).some(Boolean)}
          className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors disabled:opacity-50"
        >
          <RefreshCw
            className={`w-4 h-4 ${Object.values(loading).some(Boolean) ? "animate-spin" : ""}`}
          />
          Refresh Data
        </button>
        <button
          onClick={onDisconnect}
          className="flex items-center gap-2 px-4 py-2 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-lg transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Disconnect
        </button>
      </>
    );
  }

  return (
    <button
      onClick={onLogin}
      disabled={authLoading || !oauthConfigured}
      className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {authLoading ? (
        <Loader2 className="w-4 h-4 animate-spin" />
      ) : (
        <LogIn className="w-4 h-4" />
      )}
      Sign in with VA.gov
    </button>
  );
}

function ConnectionIdentity({ isAuthenticated, userInfo }) {
  return (
    <div className="flex items-center gap-3">
      <div
        className={`p-2 rounded-full ${
          isAuthenticated
            ? "bg-green-100 dark:bg-green-800"
            : "bg-gray-200 dark:bg-gray-700"
        }`}
      >
        {isAuthenticated ? (
          <Unlock className="w-5 h-5 text-green-600 dark:text-green-400" />
        ) : (
          <Lock className="w-5 h-5 text-gray-500 dark:text-gray-400" />
        )}
      </div>
      <div>
        <h3
          className={`font-semibold ${
            isAuthenticated
              ? "text-green-800 dark:text-green-200"
              : "text-gray-700 dark:text-gray-300"
          }`}
        >
          {isAuthenticated ? "Connected to VA.gov" : "Not Connected"}
        </h3>
        {isAuthenticated && userInfo && (
          <p className="text-sm text-green-600 dark:text-green-400">
            {userInfo.firstName} {userInfo.lastName}
          </p>
        )}
        {!isAuthenticated && (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Sign in to access your personal VA records
          </p>
        )}
      </div>
    </div>
  );
}

function ConnectionStatusHeader({
  auth,
  apiState,
  savedRecordsState,
  onDisconnect,
}) {
  const {
    isAuthenticated,
    userInfo,
    authLoading,
    authError,
    configStatus,
    login,
  } = auth;
  const { loading, fetchAllSelected } = apiState;
  const { rateLimitStatus } = savedRecordsState;

  return (
    <div
      className={`rounded-xl p-4 mb-6 ${
        isAuthenticated
          ? "bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800"
          : "bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
      }`}
    >
      <div className="flex items-center justify-between flex-wrap gap-4">
        <ConnectionIdentity
          isAuthenticated={isAuthenticated}
          userInfo={userInfo}
        />

        <div className="flex gap-2">
          <ConnectionActionButtons
            isAuthenticated={isAuthenticated}
            loading={loading}
            onRefresh={fetchAllSelected}
            onDisconnect={onDisconnect}
            onLogin={login}
            authLoading={authLoading}
            oauthConfigured={configStatus.oauthConfigured}
          />
        </div>
      </div>

      {authError && (
        <div className="mt-3 p-3 bg-red-100 dark:bg-red-900/30 rounded-lg text-red-700 dark:text-red-300 text-sm">
          {authError}
        </div>
      )}

      {/* Rate Limit Status */}
      {rateLimitStatus && (
        <div className="mt-3 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
          <Info className="w-3 h-3" />
          API calls remaining: {rateLimitStatus.remaining}/
          {rateLimitStatus.total}
          {rateLimitStatus.resetsIn > 0 &&
            ` (resets in ${rateLimitStatus.resetsIn}s)`}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// TAB NAVIGATION
// ============================================================================
function DataCenterTabs({
  activeTab,
  onChangeTab,
  isAuthenticated,
  savedRecords,
}) {
  const hasSavedData =
    savedRecords &&
    (savedRecords.claims?.length > 0 || savedRecords.serviceHistory);

  return (
    <div className="flex flex-wrap border-b border-gray-200 dark:border-gray-700 mb-6">
      <button
        onClick={() => onChangeTab("personal")}
        className={`px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
          activeTab === "personal"
            ? "border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400"
            : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400"
        }`}
      >
        <div className="flex items-center gap-2">
          <User className="w-4 h-4" />
          Your VA Records
          {isAuthenticated && (
            <span className="bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 text-xs px-2 py-0.5 rounded-full">
              {VA_API_CATALOG.oauth.length} APIs
            </span>
          )}
        </div>
      </button>
      <button
        onClick={() => onChangeTab("reference")}
        className={`px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
          activeTab === "reference"
            ? "border-purple-600 text-purple-600 dark:border-purple-400 dark:text-purple-400"
            : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400"
        }`}
      >
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4" />
          Reference Data
          <span className="bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 text-xs px-2 py-0.5 rounded-full">
            3 APIs
          </span>
        </div>
      </button>
      <button
        onClick={() => onChangeTab("saved")}
        className={`px-4 py-3 font-medium text-sm border-b-2 transition-colors ${
          activeTab === "saved"
            ? "border-green-600 text-green-600 dark:border-green-400 dark:text-green-400"
            : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400"
        }`}
      >
        <div className="flex items-center gap-2">
          <Download className="w-4 h-4" />
          Saved Data
          {hasSavedData && (
            <span className="bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300 text-xs px-2 py-0.5 rounded-full">
              ✓
            </span>
          )}
        </div>
      </button>
    </div>
  );
}

// ============================================================================
// SHARED API CARD PREVIEW
// ============================================================================
function ApiCardPreview({
  apiId,
  data,
  isExpanded,
  showJson,
  onToggleRawJson,
  previewLabel,
}) {
  if (!data || !isExpanded) {
    return null;
  }

  return (
    <div className="border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50 p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {previewLabel}
        </span>
        <button
          onClick={onToggleRawJson}
          className="flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
        >
          {showJson ? (
            <EyeOff className="w-3 h-3" />
          ) : (
            <Eye className="w-3 h-3" />
          )}
          {showJson ? "Hide JSON" : "Show JSON"}
        </button>
      </div>

      {showJson ? (
        <pre className="text-xs bg-gray-900 text-green-400 p-3 rounded-lg overflow-auto max-h-64">
          {JSON.stringify(data.raw, null, 2)}
        </pre>
      ) : (
        <div className="space-y-2 max-h-64 overflow-auto">
          {renderFormattedPreview(apiId, data.formatted)}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// OAUTH API CARD
// ============================================================================
function ApiSelectionCheckbox({ isSelected, isAuthenticated, onToggle }) {
  return (
    <button
      onClick={onToggle}
      disabled={!isAuthenticated}
      className={`mt-1 w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
        isSelected
          ? "bg-blue-600 border-blue-600 text-white"
          : "border-gray-300 dark:border-gray-600 hover:border-blue-400"
      } ${!isAuthenticated ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
    >
      {isSelected && <Check className="w-3 h-3" />}
    </button>
  );
}

function OAuthApiCardHeader({
  api,
  Icon,
  data,
  isLoading,
  error,
  isExpanded,
  isSelected,
  count,
  isAuthenticated,
  onToggleSelection,
  onTogglePreview,
}) {
  return (
    <div className="flex items-start gap-3">
      <ApiSelectionCheckbox
        isSelected={isSelected}
        isAuthenticated={isAuthenticated}
        onToggle={onToggleSelection}
      />

      <div
        className={`p-2 rounded-lg ${
          data
            ? "bg-green-100 dark:bg-green-900/50"
            : "bg-gray-100 dark:bg-gray-700"
        }`}
      >
        <Icon
          className={`w-5 h-5 ${
            data
              ? "text-green-600 dark:text-green-400"
              : "text-gray-500 dark:text-gray-400"
          }`}
        />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-semibold text-gray-900 dark:text-white">
            {api.name}
          </h3>
          {isLoading && (
            <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
          )}
          {data && (
            <span className="bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300 text-xs px-2 py-0.5 rounded-full">
              {count} record{count !== 1 ? "s" : ""} loaded
            </span>
          )}
          {error && (
            <span className="bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300 text-xs px-2 py-0.5 rounded-full">
              Error
            </span>
          )}
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
          {api.description}
        </p>
      </div>

      {/* Expand/Collapse */}
      {data && (
        <button
          onClick={onTogglePreview}
          className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
        >
          {isExpanded ? (
            <ChevronUp className="w-5 h-5" />
          ) : (
            <ChevronDown className="w-5 h-5" />
          )}
        </button>
      )}
    </div>
  );
}

function OAuthApiCard({ api, apiState, selectionState, isAuthenticated }) {
  const Icon = api.icon;
  const data = apiState.apiData[api.id];
  const isLoading = apiState.loading[api.id];
  const error = apiState.errors[api.id];
  const isExpanded = selectionState.expandedPreviews[api.id];
  const isSelected = selectionState.selectedApis[api.id];
  const showJson = selectionState.showRawJson[api.id];
  const count = getDataCount(apiState.apiData, api.id);

  return (
    <div
      className={`border rounded-xl overflow-hidden transition-all ${
        isSelected
          ? "border-blue-300 dark:border-blue-700 bg-blue-50/50 dark:bg-blue-900/10"
          : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
      }`}
    >
      {/* Card Header */}
      <div className="p-4">
        <OAuthApiCardHeader
          api={api}
          Icon={Icon}
          data={data}
          isLoading={isLoading}
          error={error}
          isExpanded={isExpanded}
          isSelected={isSelected}
          count={count}
          isAuthenticated={isAuthenticated}
          onToggleSelection={() => selectionState.toggleSelection(api.id)}
          onTogglePreview={() => selectionState.togglePreview(api.id)}
        />

        {/* Use Case & Data Points */}
        <div className="mt-3 ml-8 pl-3 border-l-2 border-gray-200 dark:border-gray-700">
          <p className="text-xs text-blue-600 dark:text-blue-400 font-medium">
            Use Case: {api.useCase}
          </p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {api.dataPoints.map((point) => (
              <span
                key={point}
                className="text-xs bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 px-2 py-0.5 rounded"
              >
                {point}
              </span>
            ))}
          </div>
        </div>

        {/* Error Display */}
        {error && (
          <div className="mt-3 p-3 bg-red-50 dark:bg-red-900/20 rounded-lg text-red-700 dark:text-red-300 text-sm flex items-start gap-2">
            <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            {error}
          </div>
        )}

        {/* Fetch Button (when not authenticated or no data) */}
        {isAuthenticated && !data && !isLoading && (
          <button
            onClick={() => apiState.fetchApi(api.id)}
            className="mt-3 ml-8 flex items-center gap-2 px-3 py-1.5 bg-blue-100 dark:bg-blue-900/50 hover:bg-blue-200 dark:hover:bg-blue-800/50 text-blue-700 dark:text-blue-300 rounded-lg text-sm transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
            Fetch Data
          </button>
        )}
      </div>

      <ApiCardPreview
        apiId={api.id}
        data={data}
        isExpanded={isExpanded}
        showJson={showJson}
        onToggleRawJson={() => selectionState.toggleRawJson(api.id)}
        previewLabel="Data Preview"
      />
    </div>
  );
}

// ============================================================================
// API KEY CARD (Reference Data)
// ============================================================================
function ApiKeyCardHeader({
  api,
  Icon,
  data,
  isLoading,
  count,
  isExpanded,
  onTogglePreview,
}) {
  return (
    <div className="flex items-start gap-3">
      <div
        className={`p-2 rounded-lg ${
          data
            ? "bg-purple-100 dark:bg-purple-900/50"
            : "bg-gray-100 dark:bg-gray-700"
        }`}
      >
        <Icon
          className={`w-5 h-5 ${
            data
              ? "text-purple-600 dark:text-purple-400"
              : "text-gray-500 dark:text-gray-400"
          }`}
        />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-semibold text-gray-900 dark:text-white">
            {api.name}
          </h3>
          <span className="bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 text-xs px-2 py-0.5 rounded-full">
            Open Data
          </span>
          {isLoading && (
            <Loader2 className="w-4 h-4 animate-spin text-purple-500" />
          )}
          {data && (
            <span className="bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300 text-xs px-2 py-0.5 rounded-full">
              {count} result{count !== 1 ? "s" : ""}
            </span>
          )}
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
          {api.description}
        </p>
      </div>

      {data && (
        <button
          onClick={onTogglePreview}
          className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
        >
          {isExpanded ? (
            <ChevronUp className="w-5 h-5" />
          ) : (
            <ChevronDown className="w-5 h-5" />
          )}
        </button>
      )}
    </div>
  );
}

function ApiKeySearchAndFetch({
  api,
  searchInputs,
  onSearchInputChange,
  isLoading,
  apiKeyConfigured,
  onFetch,
}) {
  return (
    <div className="mt-3 ml-11 flex gap-2 flex-wrap">
      {api.requiresInput && (
        <input
          type="text"
          value={searchInputs[api.id] || ""}
          onChange={(e) =>
            onSearchInputChange((prev) => ({
              ...prev,
              [api.id]: e.target.value,
            }))
          }
          placeholder={api.inputPlaceholder}
          className="flex-1 min-w-[200px] px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-sm"
          onKeyDown={(e) => e.key === "Enter" && onFetch()}
        />
      )}
      <button
        onClick={onFetch}
        disabled={isLoading || !apiKeyConfigured}
        className="flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <RefreshCw className="w-4 h-4" />
        )}
        {api.requiresInput ? "Search" : "Load Data"}
      </button>
    </div>
  );
}

function ApiKeyCard({ api, apiState, selectionState, configStatus }) {
  const Icon = api.icon;
  const data = apiState.apiData[api.id];
  const isLoading = apiState.loading[api.id];
  const error = apiState.errors[api.id];
  const isExpanded = selectionState.expandedPreviews[api.id];
  const showJson = selectionState.showRawJson[api.id];
  const count = getDataCount(apiState.apiData, api.id);
  const apiKeyConfigured = getApiKeyConfigured(api.id, configStatus);

  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden bg-white dark:bg-gray-800">
      {/* Card Header */}
      <div className="p-4">
        <ApiKeyCardHeader
          api={api}
          Icon={Icon}
          data={data}
          isLoading={isLoading}
          count={count}
          isExpanded={isExpanded}
          onTogglePreview={() => selectionState.togglePreview(api.id)}
        />

        {/* Use Case */}
        <div className="mt-3 ml-11 text-xs text-purple-600 dark:text-purple-400 font-medium">
          Use Case: {api.useCase}
        </div>

        {/* Search Input & Fetch */}
        <ApiKeySearchAndFetch
          api={api}
          searchInputs={apiState.searchInputs}
          onSearchInputChange={apiState.setSearchInputs}
          isLoading={isLoading}
          apiKeyConfigured={apiKeyConfigured}
          onFetch={() => apiState.fetchApi(api.id)}
        />

        {!apiKeyConfigured && (
          <div className="mt-2 ml-11 text-xs text-amber-600 dark:text-amber-400">
            ⚠️ API key not configured
          </div>
        )}

        {error && (
          <div className="mt-3 p-3 bg-red-50 dark:bg-red-900/20 rounded-lg text-red-700 dark:text-red-300 text-sm flex items-start gap-2">
            <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            {error}
          </div>
        )}
      </div>

      <ApiCardPreview
        apiId={api.id}
        data={data}
        isExpanded={isExpanded}
        showJson={showJson}
        onToggleRawJson={() => selectionState.toggleRawJson(api.id)}
        previewLabel="Results"
      />
    </div>
  );
}

// ============================================================================
// SAVED DATA TAB
// ============================================================================
function SavedDataSummary({ savedRecords }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl p-4 text-center">
        <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
          {savedRecords.serviceHistory ? "1" : "0"}
        </div>
        <div className="text-sm text-blue-700 dark:text-blue-300">
          Service Record
        </div>
      </div>
      <div className="bg-green-50 dark:bg-green-900/20 rounded-xl p-4 text-center">
        <div className="text-2xl font-bold text-green-600 dark:text-green-400">
          {savedRecords.claims?.length || 0}
        </div>
        <div className="text-sm text-green-700 dark:text-green-300">Claims</div>
      </div>
      <div className="bg-purple-50 dark:bg-purple-900/20 rounded-xl p-4 text-center">
        <div className="text-2xl font-bold text-purple-600 dark:text-purple-400">
          {savedRecords.appeals?.length || 0}
        </div>
        <div className="text-sm text-purple-700 dark:text-purple-300">
          Appeals
        </div>
      </div>
      <div className="bg-amber-50 dark:bg-amber-900/20 rounded-xl p-4 text-center">
        <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">
          {savedRecords.appealableIssues?.length || 0}
        </div>
        <div className="text-sm text-amber-700 dark:text-amber-300">
          Appealable Issues
        </div>
      </div>
    </div>
  );
}

function SavedDataDetails({ savedRecords, onClear }) {
  return (
    <>
      {/* Summary Stats */}
      <SavedDataSummary savedRecords={savedRecords} />

      {/* Last Updated */}
      {savedRecords.lastSyncTime && (
        <div className="text-sm text-gray-500 dark:text-gray-400 flex items-center gap-2">
          <Clock className="w-4 h-4" />
          Last updated: {new Date(savedRecords.lastSyncTime).toLocaleString()}
        </div>
      )}

      {/* Privacy Notice */}
      <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-4">
        <div className="flex items-start gap-3">
          <Shield className="w-5 h-5 text-green-600 dark:text-green-400 mt-0.5" />
          <div>
            <h4 className="font-medium text-green-800 dark:text-green-200">
              Data Privacy
            </h4>
            <p className="text-sm text-green-700 dark:text-green-300 mt-1">
              Your VA data is stored locally on this device only. It is never
              uploaded to any server. AI tools in this app can use this data to
              provide personalized assistance.
            </p>
          </div>
        </div>
      </div>

      {/* Clear Button */}
      <button
        onClick={onClear}
        className="flex items-center gap-2 px-4 py-2 bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-800/30 text-red-700 dark:text-red-300 rounded-lg transition-colors"
      >
        <Trash2 className="w-4 h-4" />
        Clear Saved Data
      </button>
    </>
  );
}

function hasSavedVaData(savedRecords) {
  return Boolean(
    savedRecords?.claims?.length ||
    savedRecords?.serviceHistory ||
    savedRecords?.appeals?.length,
  );
}

function SavedDataTab({ savedRecords, onClear }) {
  return (
    <div className="space-y-4">
      {!hasSavedVaData(savedRecords) ? (
        <div className="text-center py-12 bg-gray-50 dark:bg-gray-800 rounded-xl">
          <Download className="w-12 h-12 mx-auto text-gray-400 mb-4" />
          <h3 className="text-lg font-medium text-gray-700 dark:text-gray-300">
            No Saved VA Data
          </h3>
          <p className="text-gray-500 dark:text-gray-400 mt-2 max-w-md mx-auto">
            Connect to VA.gov and import your records. Data is saved locally on
            your device, available to AI tools, and persists after you
            disconnect.
          </p>
        </div>
      ) : (
        <SavedDataDetails savedRecords={savedRecords} onClear={onClear} />
      )}
    </div>
  );
}

// ============================================================================
// PERSONAL RECORDS TAB
// ============================================================================
function PersonalRecordsContent({
  auth,
  apiState,
  selectionState,
  saveActions,
}) {
  const { saveStatus, handleSaveSelected } = saveActions;
  const { selectedApis } = selectionState;

  return (
    <>
      {/* Selection Actions */}
      <div className="flex items-center justify-between flex-wrap gap-4 mb-4">
        <div className="text-sm text-gray-600 dark:text-gray-400">
          Select the data you want to save locally:
        </div>
        <button
          onClick={handleSaveSelected}
          disabled={
            saveStatus?.loading || !Object.values(selectedApis).some(Boolean)
          }
          className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors disabled:opacity-50"
        >
          {saveStatus?.loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          Save Selected to My Packet
        </button>
      </div>

      {/* Save Status */}
      {saveStatus && !saveStatus.loading && (
        <div
          className={`p-3 rounded-lg flex items-center gap-2 ${
            saveStatus.success
              ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300"
              : "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300"
          }`}
        >
          {saveStatus.success ? (
            <CheckCircle className="w-4 h-4" />
          ) : (
            <XCircle className="w-4 h-4" />
          )}
          {saveStatus.message}
        </div>
      )}

      {/* OAuth API Cards */}
      <div className="space-y-4">
        {VA_API_CATALOG.oauth.map((api) => (
          <OAuthApiCard
            key={api.id}
            api={api}
            apiState={apiState}
            selectionState={selectionState}
            isAuthenticated={auth.isAuthenticated}
          />
        ))}
      </div>
    </>
  );
}

function PersonalRecordsTab({ auth, apiState, selectionState, saveActions }) {
  return (
    <div className="space-y-4">
      {!auth.isAuthenticated ? (
        <div className="text-center py-12 bg-gray-50 dark:bg-gray-800 rounded-xl">
          <Lock className="w-12 h-12 mx-auto text-gray-400 mb-4" />
          <h3 className="text-lg font-medium text-gray-700 dark:text-gray-300">
            Sign in to Access Your Records
          </h3>
          <p className="text-gray-500 dark:text-gray-400 mt-2 max-w-md mx-auto">
            Connect to VA.gov to securely access your service history, claims,
            and appeals information.
          </p>
        </div>
      ) : (
        <PersonalRecordsContent
          auth={auth}
          apiState={apiState}
          selectionState={selectionState}
          saveActions={saveActions}
        />
      )}
    </div>
  );
}

// ============================================================================
// REFERENCE DATA TAB
// ============================================================================
function ReferenceDataTab({ auth, apiState, selectionState }) {
  return (
    <div className="space-y-4">
      <div className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        Reference data from VA.gov - no sign-in required:
      </div>
      {VA_API_CATALOG.apiKey.map((api) => (
        <ApiKeyCard
          key={api.id}
          api={api}
          apiState={apiState}
          selectionState={selectionState}
          configStatus={auth.configStatus}
        />
      ))}
    </div>
  );
}

// ============================================================================
// VA.GOV SIGN-IN UNAVAILABLE
// ============================================================================
// Shown while the VA API is switched off: nothing here can sign in or fetch,
// but records saved earlier stay viewable and clearable.
function VaSignInUnavailable({ savedRecords, onClear }) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 p-4 text-sm text-gray-700 dark:text-gray-300 space-y-3">
        <h3 className="text-base font-semibold text-gray-900 dark:text-white">
          VA.gov sign-in is not available
        </h3>
        <p>
          Vet-Rate cannot connect to your VA.gov account. You can still bring
          your records in yourself:
        </p>
        <ol className="list-decimal pl-5 space-y-1">
          <li>
            Sign in at{" "}
            <a
              href="https://www.va.gov/my-health/medical-records/download/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-blue-700 dark:text-blue-300 underline"
            >
              VA.gov
            </a>{" "}
            and download your Blue Button medical report.
          </li>
          <li>Open Blue Button X-Ray and drop the report in.</li>
        </ol>
      </div>
      {savedRecords && (
        <SavedDataDetails savedRecords={savedRecords} onClear={onClear} />
      )}
    </div>
  );
}

// ============================================================================
// MODAL SHELL
// ============================================================================
function VaDataCenterModalHeader({ onClose }) {
  const closeLabel = useCloseLabel();
  return (
    <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
      <div className="flex items-center gap-3">
        <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-xl">
          <Database className="w-6 h-6 text-blue-600 dark:text-blue-400" />
        </div>
        <div>
          <h2
            id="va-data-center-title"
            className="text-xl font-bold text-gray-900 dark:text-white"
          >
            VA Data Center
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Access your VA.gov records securely
          </p>
        </div>
      </div>
      <button
        onClick={onClose}
        aria-label={closeLabel}
        className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
      >
        <XCircle className="w-6 h-6 text-gray-500" />
      </button>
    </div>
  );
}

function VaConnectedView({
  auth,
  apiState,
  savedRecordsState,
  selectionState,
  saveActions,
  activeTab,
  setActiveTab,
  onDisconnect,
}) {
  return (
    <>
      <ConfigWarningBanner
        isConfigured={auth.isConfigured}
        configStatus={auth.configStatus}
      />
      <ConnectionStatusHeader
        auth={auth}
        apiState={apiState}
        savedRecordsState={savedRecordsState}
        onDisconnect={onDisconnect}
      />
      <DataCenterTabs
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        isAuthenticated={auth.isAuthenticated}
        savedRecords={savedRecordsState.savedRecords}
      />

      {/* Tab Content */}
      {activeTab === "personal" && (
        <PersonalRecordsTab
          auth={auth}
          apiState={apiState}
          selectionState={selectionState}
          saveActions={saveActions}
        />
      )}

      {activeTab === "reference" && (
        <ReferenceDataTab
          auth={auth}
          apiState={apiState}
          selectionState={selectionState}
        />
      )}

      {activeTab === "saved" && (
        <SavedDataTab
          savedRecords={savedRecordsState.savedRecords}
          onClear={saveActions.handleClearSavedData}
        />
      )}
    </>
  );
}

function VaDataCenterBody({
  onClose,
  embeddedMode,
  dialogRef,
  auth,
  savedRecordsState,
  selectionState,
  apiState,
  saveActions,
  activeTab,
  setActiveTab,
  onDisconnect,
}) {
  return (
    <div
      // pt-20 below `sm` reserves the same Quick Exit gutter as
      // ResponsiveModal.jsx (D3, 52a1edd8).
      className={
        embeddedMode
          ? ""
          : "fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 pt-20 sm:pt-4"
      }
    >
      <div
        ref={dialogRef}
        role={embeddedMode ? undefined : "dialog"}
        aria-modal={embeddedMode ? undefined : "true"}
        aria-labelledby={embeddedMode ? undefined : "va-data-center-title"}
        className={`bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full ${
          embeddedMode
            ? ""
            : "max-w-4xl max-h-[90vh] overflow-hidden flex flex-col"
        }`}
      >
        {!embeddedMode && <VaDataCenterModalHeader onClose={onClose} />}

        {/* Content */}
        <div className={embeddedMode ? "" : "flex-1 overflow-y-auto p-6"}>
          {auth.vaApiEnabled ? (
            <VaConnectedView
              auth={auth}
              apiState={apiState}
              savedRecordsState={savedRecordsState}
              selectionState={selectionState}
              saveActions={saveActions}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              onDisconnect={onDisconnect}
            />
          ) : (
            <VaSignInUnavailable
              savedRecords={savedRecordsState.savedRecords}
              onClear={saveActions.handleClearSavedData}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================
const VADataCenter = ({ onClose, embeddedMode = false }) => {
  const auth = useVaDataCenterAuth();

  // Dialog focus management - only when shown as a modal (embeddedMode renders
  // inline inside another shell, so it must not trap focus or handle ESC).
  const dialogRef = useRef(null);
  useFocusTrap(dialogRef, { active: !embeddedMode, onEscape: onClose });
  useBodyScrollLock(!embeddedMode);

  const savedRecordsState = useVaSavedRecordsAndRateLimit();
  const selectionState = useVaSelectionState();
  const [activeTab, setActiveTab] = useState("personal"); // 'personal' | 'reference' | 'saved'
  const apiState = useVaApiFetchState(
    auth.accessToken,
    selectionState.selectedApis,
    savedRecordsState.updateRateLimitStatus,
  );
  const saveActions = useVaSaveActions({
    apiData: apiState.apiData,
    selectedApis: selectionState.selectedApis,
    loadSavedRecords: savedRecordsState.loadSavedRecords,
  });

  // Auto-fetch on authentication
  useEffect(() => {
    if (auth.isAuthenticated && auth.accessToken) {
      apiState.fetchAllSelected();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.isAuthenticated, auth.accessToken]);

  const handleDisconnect = () => {
    if (
      window.confirm(
        "Disconnect from VA.gov? Your saved data will be preserved.",
      )
    ) {
      auth.logout();
    }
  };

  return (
    <VaDataCenterBody
      onClose={onClose}
      embeddedMode={embeddedMode}
      dialogRef={dialogRef}
      auth={auth}
      savedRecordsState={savedRecordsState}
      selectionState={selectionState}
      apiState={apiState}
      saveActions={saveActions}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      onDisconnect={handleDisconnect}
    />
  );
};

export default VADataCenter;
