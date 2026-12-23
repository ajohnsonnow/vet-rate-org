/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * GoatCounter page-view counting. A visitor's browser must not contact any
 * host but this site until they accept the Terms, so this is not in
 * index.html: it runs from TermsOfServiceModal, on load when acceptance is
 * already stored and right after the visitor accepts.
 *
 * The acceptance key is the Terms modal's own (`vet-rate-tos-accepted`), read
 * here too so no caller can load analytics before acceptance.
 *
 * B-M01: Honors GPC (CCPA/CPRA) and DNT.
 * D-M08: SRI-pinned so a gc.zgo.at CDN compromise can't inject arbitrary JS
 * over this PII-bearing SPA. crossorigin is required for SRI on a cross-origin
 * script (gc.zgo.at sends Access-Control-Allow-Origin: *). If GoatCounter ever
 * rotates count.js the browser blocks the stale hash: analytics stops, the app
 * is unaffected, so refresh this hash (or self-host count.js) when that
 * happens.
 */

import { BRAND } from "../config/branding";

const TOS_ACCEPTED_KEY = "vet-rate-tos-accepted";
const COUNT_SCRIPT_URL = "https://gc.zgo.at/count.js";
const COUNT_SCRIPT_INTEGRITY =
  "sha384-2UjvVpptg4JlEVgJI2PdscrjOjPcil/4F1ZvIMJ81CShQnEDSlPI+l4PfogvTLYi";

let requested = false;

function termsAccepted() {
  try {
    return Boolean(localStorage.getItem(TOS_ACCEPTED_KEY));
  } catch {
    return false;
  }
}

/**
 * Adds the GoatCounter script once, if the Terms were accepted and the
 * browser has not sent Global Privacy Control or Do Not Track. Returns true
 * when it added the script on this call.
 */
export function loadAnalyticsAfterTerms() {
  if (requested || !termsAccepted()) return false;
  if (navigator.globalPrivacyControl || navigator.doNotTrack === "1") {
    return false;
  }
  requested = true;
  const script = document.createElement("script");
  script.dataset.goatcounter = `${BRAND.goatCounterUrl}/count`;
  script.async = true;
  script.src = COUNT_SCRIPT_URL;
  script.integrity = COUNT_SCRIPT_INTEGRITY;
  script.crossOrigin = "anonymous";
  document.head.appendChild(script);
  return true;
}
