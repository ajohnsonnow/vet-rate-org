import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  isFullDKBGroundingEnabled,
  setFullDKBGroundingEnabled,
  subscribeFullDKBGrounding,
} from "../utils/dkbGroundingFlag";
import { fullSearchIncludesCourtDecisions } from "../utils/unifiedAIService";

const BACKEND_POLL_MS = 1000;

const readSaveData = () => Boolean(globalThis.navigator?.connection?.saveData);

/** Only whether the switch is on, for screens that word a claim by it. */
export function useFullKnowledgeSearchEnabled() {
  return useSyncExternalStore(
    subscribeFullDKBGrounding,
    isFullDKBGroundingEnabled,
    () => false,
  );
}

/**
 * State of the "Search VA's full source library" switch for the screens that
 * show or describe it. `enabled` is read from storage on every change, in this
 * tab or another, so it is never a copy that can drift. `courts` follows the
 * AI backend that would answer now (see fullSearchIncludesCourtDecisions).
 */
export function useFullKnowledgeSearch() {
  const enabled = useFullKnowledgeSearchEnabled();

  const [courts, setCourts] = useState(fullSearchIncludesCourtDecisions);
  useEffect(() => {
    const timer = setInterval(
      () => setCourts(fullSearchIncludesCourtDecisions()),
      BACKEND_POLL_MS,
    );
    return () => clearInterval(timer);
  }, []);

  const [dataSaver, setDataSaver] = useState(readSaveData);
  useEffect(() => {
    const connection = globalThis.navigator?.connection;
    if (!connection?.addEventListener) return undefined;
    const update = () => setDataSaver(readSaveData());
    connection.addEventListener("change", update);
    return () => connection.removeEventListener("change", update);
  }, []);

  const set = useCallback((next) => setFullDKBGroundingEnabled(next), []);

  return { enabled, courts, dataSaver, set };
}

export default useFullKnowledgeSearch;
