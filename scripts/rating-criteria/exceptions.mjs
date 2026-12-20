/**
 * Where an entry in disabilityData.json may differ from the text of 38 CFR
 * Part 4. Everything else has to match. Each exception gives its reason.
 */

/** Notes that are true but come from outside 38 CFR Part 4. */
export const EXTRA_NOTES = {
  7005: {
    text: "Ischemic heart disease, including coronary artery disease, is on VA's list of diseases presumed to be caused by herbicide (Agent Orange) exposure in 38 CFR 3.309(e).",
    reason: "Service connection, not a rating rule: 38 CFR 3.309(e).",
  },
  7101: {
    text: "Hypertension is presumed to be caused by herbicide (Agent Orange) exposure under the PACT Act of 2022 (38 U.S.C. 1116).",
    reason:
      "Service connection, not a rating rule: 38 U.S.C. 1116, PL 117-168.",
  },
  7528: {
    text: "Prostate cancer is on VA's list of diseases presumed to be caused by herbicide (Agent Orange) exposure in 38 CFR 3.309(e).",
    reason: "Service connection, not a rating rule: 38 CFR 3.309(e).",
  },
  7903: {
    text: "Hypothyroidism is presumed to be caused by herbicide (Agent Orange) exposure under the National Defense Authorization Act for Fiscal Year 2021 (38 U.S.C. 1116).",
    reason:
      "Service connection, not a rating rule: 38 U.S.C. 1116, PL 116-283.",
  },
  8515: {
    text: "Carpal tunnel syndrome is an entrapment of the median nerve at the wrist and is rated under this code.",
    reason:
      "The schedule lists the median nerve without naming carpal tunnel syndrome.",
  },
};

/**
 * Entries that stand for a run of codes. The schedule has no criteria for the
 * run as a whole, so these carry no percentages and only point to the codes.
 */
export const GROUP_ENTRIES = {
  "5250-5259": "Hip conditions as one search result.",
  "5256-5262": "Knee conditions as one search result.",
  "5270-5276": "Ankle and foot conditions as one search result.",
  "8510-8540": "Peripheral neuropathy as one search result.",
};

/** Codes in the bundled schedule that have no entry of their own. */
export const CODES_WITHOUT_ENTRY = {
  6037: "Pinguecula has never been in the app's list.",
};
