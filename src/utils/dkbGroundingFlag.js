/**
 * The "Search VA's full source library" switch in Settings: grounding AI
 * answers in the full sharded knowledge base. Same convention as the other
 * experimental AI toggles (localStorage "vet_rate_experimental_webgpu"): off
 * unless the stored value is exactly "true". Deliberately not routed through
 * featureFlags.js, whose remote kill switch fails open (unknown flags read as
 * enabled).
 *
 * The key is listed in siloScope.js as a device key, like the other AI
 * preferences, and is not part of a backup (dataBackup.js STORAGE_KEYS): a
 * restore must not start a download of about a hundred megabytes on a device
 * the veteran did not choose it for. localStorage.clear() in the data wipes
 * resets it.
 */
export const FULL_DKB_GROUNDING_KEY = "vet_rate_experimental_full_dkb";

// localStorage fires "storage" in other tabs only; this tells this tab.
export const FULL_DKB_GROUNDING_EVENT = "vetrate:full-dkb-grounding-change";

export function isFullDKBGroundingEnabled() {
  try {
    return localStorage.getItem(FULL_DKB_GROUNDING_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Turn the switch on or off and report whether the browser kept it. The
 * answer comes from reading the value back, not from the write not throwing:
 * a blocked, full or lying store must leave the switch looking off. Off removes
 * the key, so a switch turned off is the same as one never touched.
 *
 * @returns {boolean} true when the stored value now matches `enabled`
 */
export function setFullDKBGroundingEnabled(enabled) {
  let saved = true;
  try {
    if (enabled) {
      localStorage.setItem(FULL_DKB_GROUNDING_KEY, "true");
    } else {
      localStorage.removeItem(FULL_DKB_GROUNDING_KEY);
    }
  } catch {
    saved = false;
  }
  const matches = isFullDKBGroundingEnabled() === Boolean(enabled);
  window.dispatchEvent(new Event(FULL_DKB_GROUNDING_EVENT));
  return saved && matches;
}

/**
 * Call `listener` whenever the switch may have changed: in this tab (the
 * setter above) or in another tab (a "storage" event for the key, or key null
 * for localStorage.clear()). Returns the function that stops listening.
 */
export function subscribeFullDKBGrounding(listener) {
  const onStorage = (event) => {
    if (event.key === null || event.key === FULL_DKB_GROUNDING_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(FULL_DKB_GROUNDING_EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(FULL_DKB_GROUNDING_EVENT, listener);
  };
}
