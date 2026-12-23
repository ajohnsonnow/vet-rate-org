/**
 * The condition, regulation and secondary-claims data behind search is about
 * 210 kB compressed, so it loads on first use instead of with the first
 * screen. prefetchKnowledgeQuery starts the download once the first screen
 * is up, so the service worker caches it for offline search.
 */
import { useEffect, useState } from "react";
import { afterFirstScreen } from "../utils/afterFirstScreen";

let pending = null;
let loaded = null;

export function loadKnowledgeQuery() {
  pending ??= import("./knowledgeQuery").then(
    (module) => {
      loaded = module;
      return module;
    },
    (err) => {
      pending = null;
      throw err;
    },
  );
  return pending;
}

/** The module if it has already loaded, otherwise null. */
export const loadedKnowledgeQuery = () => loaded;

/** Also starts each loader in `alsoLoad`, such as the views that show results. */
export function prefetchKnowledgeQuery(alsoLoad = []) {
  return afterFirstScreen(() => {
    for (const load of [loadKnowledgeQuery, ...alsoLoad]) {
      load().catch((err) => console.warn("Search data prefetch failed:", err));
    }
  });
}

export const SEARCH_DATA_LOAD_ERROR =
  "The search data could not be loaded. Check your connection and try again.";

/**
 * The module once `enabled` is true and it has loaded. `error` is set when
 * the download fails; `retry` tries again.
 */
export function useKnowledgeQuery(enabled) {
  const [knowledge, setKnowledge] = useState(loaded);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || knowledge) return undefined;
    let stale = false;
    setError(null);
    loadKnowledgeQuery().then(
      (module) => {
        if (!stale) setKnowledge(module);
      },
      (err) => {
        console.error("Search data failed to load:", err);
        if (!stale) setError(err);
      },
    );
    return () => {
      stale = true;
    };
  }, [enabled, knowledge, attempt]);

  return { knowledge, error, retry: () => setAttempt((n) => n + 1) };
}
