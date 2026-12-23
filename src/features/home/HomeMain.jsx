import { lazy, Suspense, useEffect } from "react";
import CommandersChecklist from "../../components/CommandersChecklist";
import SearchBar from "../../components/SearchBar";
import QuickConditionPicker from "../../components/QuickConditionPicker";
import DemoDataLoader from "../../components/DemoDataLoader";
import ErrorBoundary from "../../components/common/ErrorBoundary";
import HomeFeatureCards from "../home-cta/HomeFeatureCards";
import { dispatchToolById } from "../../utils/dispatchToolById";
import { PROJECT_STATS } from "../../data/projectStats";
import { prefetchKnowledgeQuery } from "../../services/knowledgeQueryLoader";

// Results only exist once the search data has loaded, so their views (and
// the PACT Act data they show) load with it, not with the first screen. The
// prefetch and lazy() share one import, so a prefetched view is the one shown
// offline.
const sharedImport = (load) => {
  let pending = null;
  return () =>
    (pending ??= load().catch((err) => {
      pending = null;
      throw err;
    }));
};
const loadSearchResultCard = sharedImport(
  () => import("../../components/SearchResultCard"),
);
const loadDisabilityDetails = sharedImport(
  () => import("../../components/DisabilityDetails"),
);
const SearchResultCard = lazy(loadSearchResultCard);
const DisabilityDetails = lazy(loadDisabilityDetails);
const RESULT_VIEWS = [loadSearchResultCard, loadDisabilityDetails];

const Spinner = () => (
  <div className="flex justify-center my-8" role="status">
    <span className="sr-only">Loading…</span>
    <div className="animate-spin rounded-full h-12 w-12 border-4 border-va-blue border-t-va-gold"></div>
  </div>
);

/**
 * SearchResultsPanel — the error/loading/results/no-results states rendered
 * directly beneath the search bar. Split out of SearchSection to keep it
 * under the max-lines-per-function budget (audit, wave 4).
 */
function SearchResultsPanel({
  error,
  isLoading,
  results,
  selectedResult,
  setSelectedResult,
  hasSearched,
  searchTerm,
}) {
  const noMatches =
    !isLoading &&
    hasSearched &&
    searchTerm.trim() !== "" &&
    results.length === 0 &&
    !error;
  const foundMessage =
    !isLoading && results.length > 0
      ? `Search Results (${results.length} found)`
      : "";

  return (
    <>
      <div role="status" aria-live="polite">
        <p className="sr-only">{foundMessage}</p>
        {noMatches && (
          <div className="text-center py-8">
            <p className="text-gray-600 dark:text-gray-400 text-lg">
              No matching disabilities found.
            </p>
          </div>
        )}
      </div>
      {/* SEARCH RESULTS - Directly under search bar */}
      {error && (
        <div
          className="mt-4 p-4 bg-yellow-50 dark:bg-yellow-900/30 border border-yellow-200 dark:border-yellow-700 rounded-lg"
          role="alert"
        >
          <p className="text-yellow-800 dark:text-yellow-200">
            <strong>Info:</strong> {error}
          </p>
        </div>
      )}

      {isLoading && (
        <div className="flex justify-center my-8">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-va-blue border-t-va-gold"></div>
        </div>
      )}

      {!isLoading && results.length > 0 && (
        <div className="mt-6">
          <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100 mb-4">
            ✅ Search Results ({results.length} found)
          </h2>
          <ErrorBoundary name="Search results">
            <Suspense fallback={<Spinner />}>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {results.map((result) => (
                  <SearchResultCard
                    key={result.id}
                    result={result}
                    onSelect={() => setSelectedResult(result)}
                    isSelected={selectedResult?.id === result.id}
                  />
                ))}
              </div>
            </Suspense>
          </ErrorBoundary>
        </div>
      )}
    </>
  );
}

/**
 * SearchSection — CommandersChecklist, SearchBar, DemoDataLoader, and the
 * SearchResultsPanel rendered directly beneath it.
 * Split out of HomeMain to keep that component under the
 * max-lines-per-function budget (audit, wave 4).
 */
function SearchSection({
  searchTerm,
  setSearchTerm,
  results,
  selectedResult,
  setSelectedResult,
  isLoading,
  error,
  hasSearched,
  setHasSearched,
  handleClearSearch,
}) {
  return (
    <div className="max-w-4xl mx-auto mb-8">
      {/* Mission Readiness Progress Bar - Embedded */}
      <div className="mb-6">
        <CommandersChecklist
          isEmbedded={true}
          onToolSelect={(toolName) => {
            // 3 mappings diverge from dispatchToolById:
            // conditions-search clears the search instead of
            // opening a modal; veteran-profile here means
            // "edit profile" (FormsHelper), not "view packet"
            // (MyPacket) like the other surfaces; symptom-logger
            // isn't in the shared map. Everything else delegates.
            if (toolName === "conditions-search") setHasSearched(false);
            else if (toolName === "veteran-profile")
              window.dispatchEvent(new CustomEvent("openFormsHelper"));
            else if (toolName === "symptom-logger")
              window.dispatchEvent(new CustomEvent("openSymptomLogger"));
            else dispatchToolById(toolName);
          }}
        />
      </div>

      <div
        id="tour-search-section"
        className="bg-white dark:bg-emerald-900 rounded-2xl shadow-lg border-2 border-blue-200 dark:border-emerald-600 p-6"
      >
        <SearchBar
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          onClear={handleClearSearch}
          isLoading={isLoading}
        />
        <p className="text-sm text-gray-500 dark:text-gray-400 text-center mt-3">
          💡 <strong>Tip:</strong> Search by condition name, diagnostic code, or
          keyword - covers all 15 body systems from 38 CFR Part 4
        </p>

        {/* Demo Data Loader - "Gold Standard" Example */}
        <div className="text-center mt-4">
          <DemoDataLoader
            onDataLoaded={() =>
              window.dispatchEvent(new CustomEvent("openMyPacket"))
            }
            variant="link"
          />
        </div>
      </div>

      <SearchResultsPanel
        error={error}
        isLoading={isLoading}
        results={results}
        selectedResult={selectedResult}
        setSelectedResult={setSelectedResult}
        hasSearched={hasSearched}
        searchTerm={searchTerm}
      />
    </div>
  );
}

/**
 * Home page <main> region — the hero, search bar, CommandersChecklist,
 * results list, QuickConditionPicker, the optional DisabilityDetails
 * panel, and the HomeFeatureCards grid below it.
 *
 * Takes its search-related state + handlers from useDisabilitySearch
 * (called in App.jsx so siblings like BuyMeCoffee and AIAssistantBubble
 * can also read the values). All other dependencies (CommandersChecklist
 * tool routing, MyPacket dispatch for DemoDataLoader, etc.) are
 * self-contained.
 *
 * Extracted from App.jsx (audit #35, B75).
 */
export default function HomeMain({
  searchTerm,
  setSearchTerm,
  results,
  selectedResult,
  setSelectedResult,
  isLoading,
  error,
  hasSearched,
  setHasSearched,
  handleClearSearch,
  handleBuildStatementFromSearch,
  handleSecondaryConditionClick,
}) {
  // HomeMain mounts only once the boot screen is gone, so this is the first
  // moment the screen is usable; the search data downloads after it.
  useEffect(() => prefetchKnowledgeQuery(RESULT_VIEWS), []);

  return (
    <main
      id="main-content"
      className="flex-1 container mx-auto px-4 py-8 max-w-7xl 3xl:max-w-[96rem] 4xl:max-w-[120rem]"
      role="main"
      aria-label="Main content"
    >
      {/* Hero Section with Search */}
      <div className="text-center mb-8">
        <h1 className="text-4xl md:text-5xl font-bold text-gray-900 dark:text-white mb-4">
          🛡️ Your VA Claims Command Center
        </h1>
        <p className="text-lg text-gray-700 dark:text-gray-300 max-w-3xl mx-auto mb-6">
          Search{" "}
          <strong>
            {PROJECT_STATS.disabilitiesValidated} rated disabilities
          </strong>{" "}
          with official rating criteria, discover secondary conditions, practice
          for C&P exams, and build your evidence packet - all in one place.
        </p>
      </div>

      <SearchSection
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        results={results}
        selectedResult={selectedResult}
        setSelectedResult={setSelectedResult}
        isLoading={isLoading}
        error={error}
        hasSearched={hasSearched}
        setHasSearched={setHasSearched}
        handleClearSearch={handleClearSearch}
      />

      {/* Quick Condition Picker - Below Search Results */}
      <div id="tour-quick-picker" className="max-w-4xl mx-auto mb-8">
        <QuickConditionPicker
          onViewPacket={() =>
            window.dispatchEvent(new CustomEvent("openMyPacket"))
          }
        />
      </div>

      {selectedResult && (
        <ErrorBoundary name="Condition details">
          <Suspense fallback={<Spinner />}>
            <DisabilityDetails
              result={selectedResult}
              searchTerm={searchTerm}
              onClose={() => setSelectedResult(null)}
              onBuildStatement={handleBuildStatementFromSearch}
              onSecondaryConditionClick={handleSecondaryConditionClick}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      <HomeFeatureCards />
    </main>
  );
}
