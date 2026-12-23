import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { APP_TRANSLATIONS } from "../i18n/translations.js";

/**
 * S6-1: the privacy text has to match what the code does.
 *
 * 1. Every host the app can contact is named in the policy: the static HTML,
 *    the English in-app text and docs/legal/privacy-policy.md. The host list is
 *    derived from index.html (the CSP) and from hard-coded https URLs in the
 *    fetch, import and URL-constant code under src/. A host leaves the list only
 *    through a named exception below, and each exception is checked against
 *    the code so it cannot go stale.
 * 2. The phrases that were false ("No data is stored", "does not transmit or
 *    store", "NEVER leaves your device", "encrypted localStorage") appear
 *    nowhere in the shipped text.
 */
const ROOT = process.cwd();
const read = (p) => readFileSync(join(ROOT, p), "utf8");

const SKIP_DIRS = new Set(["node_modules", "__tests__", ".git"]);
const isTestFile = (name) => /\.(test|spec)\.[a-z]+$/i.test(name);

function walk(dir, accept, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const info = statSync(full);
    if (info.isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(full, accept, out);
    } else if (accept(name)) {
      out.push(full);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Host derivation
// ---------------------------------------------------------------------------

const NOT_A_HOST = /^('|data:$|blob:$|\*$)/;

// "https://*.hf.co:443" -> "hf.co"; keywords and data:/blob: -> "".
function hostOfSource(source) {
  if (NOT_A_HOST.test(source)) return "";
  return source
    .replace(/^[a-z]+:\/\//i, "")
    .replace(/:(\*|\d+)$/, "")
    .replace(/^\*\./, "")
    .toLowerCase();
}

// *.cdn.hf.co and *.xethub.hf.co are covered by naming hf.co.
function dropSubdomains(hosts) {
  const all = [...hosts];
  return new Set(
    all.filter((h) => !all.some((o) => o !== h && h.endsWith(`.${o}`))),
  );
}

function cspHosts() {
  const tag = read("index.html").match(
    /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/,
  );
  if (!tag) throw new Error("index.html has no Content-Security-Policy tag");
  const hosts = new Set();
  for (const directive of tag[1].split(";")) {
    const [, ...sources] = directive.trim().split(/\s+/);
    for (const source of sources) {
      const host = hostOfSource(source);
      if (host) hosts.add(host);
    }
  }
  return dropSubdomains(hosts);
}

const CALL_WORDS = [
  "fetch(",
  "import(",
  "importScripts(",
  "XMLHttpRequest(",
  "sendBeacon(",
  "new WebSocket(",
  "new EventSource(",
  "new Worker(",
  "loadScript(",
  "new URL(",
  ".src =",
];
const URL_NAME = /(URL|Url|URI|ENDPOINT|Endpoint|API|Api|BASE|Base)/;
const ASSIGNMENT = /^\s*(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=/;
const LINK_HOST = /https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi;

const callsOut = (line) => CALL_WORDS.some((word) => line.includes(word));
const isUrlConstant = (line) => URL_NAME.test(ASSIGNMENT.exec(line)?.[1] ?? "");
// A URL on its own line after `const X_URL =` or `fetch(`.
function continuesContact(previous) {
  const text = previous.trimEnd();
  return (
    (text.endsWith("=") && isUrlConstant(text)) ||
    (text.endsWith("(") && callsOut(text))
  );
}

function sourceHosts() {
  const files = walk(
    join(ROOT, "src"),
    (n) => /\.(js|jsx|mjs|ts|tsx)$/.test(n) && !isTestFile(n),
  );
  const hosts = new Map();
  for (const file of files) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      const contacts =
        callsOut(line) ||
        isUrlConstant(line) ||
        continuesContact(lines[i - 1] ?? "");
      if (!contacts) return;
      for (const match of line.matchAll(LINK_HOST)) {
        const host = match[1].toLowerCase();
        if (!hosts.has(host))
          hosts.set(host, `${relative(ROOT, file)}:${i + 1}`);
      }
    });
  }
  return hosts;
}

/**
 * Hosts that stay out of the "named in the policy" check. Each has a reason,
 * and the test below checks the reason still holds.
 *   unused: in the CSP, but nothing under src/ requests it.
 *   navigation: the code holds the URL, but the browser is sent there by the
 *     user's own action; the app does not fetch from it.
 */
const EXCEPTIONS = {
  "flagcdn.com": {
    kind: "unused",
    reason:
      "img-src entry left over from remote flag icons. Flags are served from /flags on this site (FlagIcon.jsx).",
  },
  "www.gravatar.com": {
    kind: "unused",
    reason: "img-src entry. No Gravatar lookup exists in the code.",
  },
  "fonts.googleapis.com": {
    kind: "unused",
    reason:
      "style-src entry. No Google Fonts link or import exists in the code.",
  },
  "fonts.gstatic.com": {
    kind: "unused",
    reason:
      "font-src entry. No Google Fonts link or import exists in the code.",
  },
  "api.anthropic.com": {
    kind: "unused",
    reason: "connect-src entry. No Anthropic client exists in the code.",
  },
  "archive.org": {
    kind: "navigation",
    reason:
      "StressReliefDivision opens it in a new browser tab as a link; the app never fetches from it.",
  },
  "www.weather.com": {
    kind: "navigation",
    reason:
      "Quick Exit sends the browser there on the user's own action; the app sends nothing to it.",
  },
};

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const namesHost = (text, host) =>
  new RegExp(`(?<![a-z0-9.-])${escapeRegExp(host)}(?![a-z0-9-])`, "i").test(
    text,
  );

function policySurfaces() {
  const english = Object.values(APP_TRANSLATIONS.privacyPolicy)
    .map((leaf) => leaf.en)
    .filter((value) => typeof value === "string")
    .join("\n");
  return {
    "public/privacy-policy.html": read("public/privacy-policy.html"),
    "in-app English text (privacyPolicy.* and PrivacyPolicyPage.jsx)":
      english + "\n" + read("src/components/PrivacyPolicyPage.jsx"),
    "docs/legal/privacy-policy.md": read("docs/legal/privacy-policy.md"),
  };
}

describe("every host the app can contact is named in the privacy policy (S6-1)", () => {
  const csp = cspHosts();
  const code = sourceHosts();

  it("derives a real host list, so this guard is meaningful", () => {
    for (const host of [
      "generativelanguage.googleapis.com",
      "www.googleapis.com",
      "api.dropboxapi.com",
      "graph.microsoft.com",
      "cdn.jsdelivr.net",
      "huggingface.co",
      "hf.co",
      "gc.zgo.at",
      "www.federalregister.gov",
      "sandbox-api.va.gov",
      "valighthouse.statuspage.io",
    ]) {
      expect(csp.has(host), `${host} missing from the CSP-derived list`).toBe(
        true,
      );
    }
    for (const host of [
      "generativelanguage.googleapis.com",
      "www.dropbox.com",
      "www.federalregister.gov",
      "cdn.jsdelivr.net",
      "valighthouse.statuspage.io",
    ]) {
      expect(
        code.has(host),
        `${host} missing from the source-derived list`,
      ).toBe(true);
    }
  });

  it("every named exception is still true", () => {
    const sourceText = walk(
      join(ROOT, "src"),
      (n) => /\.(js|jsx|mjs|ts|tsx|json)$/.test(n) && !isTestFile(n),
    )
      .map((f) => readFileSync(f, "utf8"))
      .join("\n");
    for (const [host, { kind, reason }] of Object.entries(EXCEPTIONS)) {
      expect(reason.length, `${host} needs a reason`).toBeGreaterThan(20);
      if (kind === "unused") {
        expect(
          csp.has(host),
          `${host} is no longer in the CSP: drop this exception`,
        ).toBe(true);
        expect(
          code.has(host),
          `${host} is now requested from ${code.get(host)}: name it in the policy and drop the exception`,
        ).toBe(false);
        expect(
          sourceText.includes(host),
          `${host} now appears under src/: it is not unused any more`,
        ).toBe(false);
      } else {
        expect(
          code.has(host),
          `${host} is no longer in the code: drop this exception`,
        ).toBe(true);
      }
    }
  });

  const required = [...new Set([...csp, ...code.keys()])]
    .filter((host) => !(host in EXCEPTIONS))
    .sort();

  for (const [surface, text] of Object.entries(policySurfaces())) {
    it(`${surface} names every host`, () => {
      const missing = required.filter((host) => !namesHost(text, host));
      expect(
        missing,
        `hosts the app can contact but ${surface} does not name (add each to the policy, or add a reasoned exception): ${missing.join(", ")}`,
      ).toEqual([]);
    });
  }
});

describe("what QA found missing from the policy (S6-1)", () => {
  for (const [surface, text] of Object.entries(policySurfaces())) {
    it(`${surface} says a failed Local AI request can fall back to Gemini`, () => {
      expect(text).toMatch(/fall(?:s)? back to Gemini/i);
      expect(text).toMatch(/remov(?:e|ing) (?:your|the) (?:Gemini )?key/i);
    });

    it(`${surface} uses the provider links Reed verified`, () => {
      expect(text).toContain("https://aistudio.google.com/docs/terms");
      expect(text).toContain("https://render.com/docs/logging");
      expect(text).toContain(
        "https://www.microsoft.com/privacy/privacystatement",
      );
    });
  }
});

// ---------------------------------------------------------------------------
// Known false phrases
// ---------------------------------------------------------------------------

/**
 * "NEVER leaves your device" is matched in capitals only. Local AI screens
 * still say, in lower case, that what you type stays on your device while the
 * model runs on it, which is true. The capitals were the unqualified claim the
 * policy and security badge made.
 */
const FALSE_PHRASES = [
  /no data is stored/i,
  /does not transmit or store/i,
  /NEVER leaves your device/,
  /encrypted localStorage/i,
];

/**
 * Contradictions found by QA in the S6-1 review: screens and docs that told
 * the veteran something the policy, or the code, says is not so. Each pattern
 * is one of those sentences or a link the policy no longer uses.
 */
const CONTRADICTIONS = [
  /Only the extracted TEXT is sent to Google/i,
  /Everything exists only in your browser session/i,
  /Only the text you paste is sent to Google/i,
  /only the extracted text \(not the image\) is sent to AI/i,
  /100% Privacy Protected/i,
  /personal details are NOT sent/i,
  /Google does not store prompts/i,
  /No data is sent anywhere/i,
  /Data remains on your local device only/i,
  /in any remote location/i,
  /does not track you across sites/i,
  /No tracking across sites/i,
  /country-level location/i,
  /❌ Never sent/,
  /Zero (?:personal )?data collection/i,
  /Zero Cloud Dependencies/i,
  /ZERO DATA TRANSMISSION/,
  /Your searches never leave your device/i,
  /Search terms never leave your device/i,
  /ai\.google\.dev\/(?:gemini-api\/)?terms/i,
  /privacy\.microsoft\.com\/privacystatement/i,
  /archives\.gov\/global-pages\/privacy/i,
  /never leaves? your (?:device|computer)/i,
  /Nothing leaves your browser/i,
  /voice stays on your device/i,
  /Only the condition names/i,
  /never transmitted/i,
  /100% Private \(/i,
  /Zero data transmitted/i,
  /never PII/i,
  /No data ever leaves/i,
  /No data sent\b/i,
  /No data leaves your device/i,
  /never sent to any server/i,
  /All data stays (?:in your browser|on your device)/i,
  /ALL data stays on the veteran/i,
  /Your voice data stays on YOUR device/i,
  /Safari: 100% on-device/i,
];

const OLD_CONTRADICTION_SAMPLES = [
  "2. TEXT ONLY TO AI: Only the extracted TEXT is sent to Google's Gemini AI",
  "4. NO STORAGE: Everything exists only in your browser session.",
  "Only the text you paste is sent to Google's Gemini AI for analysis.",
  "Only the extracted text (not the image) is sent to AI for analysis.",
  "100% Privacy Protected",
  "Your name, medical records, and personal details are NOT sent.",
  "Google does not store prompts from free API tier for training",
  "No data is sent anywhere.",
  "Data remains on your local device only",
  "or in any remote location.",
  "GoatCounter says it uses no cookies and does not track you across sites",
  "Country-level location (no city or precise location)",
  "| Your name | ❌ Never sent |",
  "100% Private • Zero Cloud Dependencies",
  "https://ai.google.dev/gemini-api/terms",
  "Your data never leaves your device, and it even works offline",
  "run AI 100% on your device - your data never leaves your computer.",
  "Voice input is 100% on-device. Nothing leaves your browser.",
  "Start voice recording - your voice stays on your device",
  "1. WHAT IS SENT: Only the condition names you enter",
  "Yes. Data stays in your browser and is never transmitted.",
  "Warrant Council - 100% Private (coverage)",
  "Only condition names and symptom descriptions are sent - never PII.",
  "No data ever leaves.",
  "🔒 100% on-device • No data sent",
  "100% Private • No data leaves your device",
  "Your DD214 stays in your browser - it's never sent to any server.",
  "All data stays in your browser. We never store your personal information.",
  "Privacy: ALL data stays on the veteran's device.",
  "Your voice data stays on YOUR device",
  "Safari: 100% on-device processing",
];

describe("known false privacy phrases are gone (S6-1)", () => {
  it("the patterns match the old wording, so this guard is meaningful", () => {
    const old = [
      "No data is stored, transmitted, or processed including:",
      "This application operates entirely client-side and does not transmit or store PII.",
      "Your data NEVER leaves your device.",
      "stored LOCALLY ONLY using encrypted localStorage",
    ];
    for (const sample of old) {
      expect(
        FALSE_PHRASES.some((pattern) => pattern.test(sample)),
        `no pattern matches: ${sample}`,
      ).toBe(true);
    }
  });

  it("the contradiction patterns match the wording QA found", () => {
    const old = OLD_CONTRADICTION_SAMPLES;
    for (const sample of old) {
      expect(
        CONTRADICTIONS.some((pattern) => pattern.test(sample)),
        `no pattern matches: ${sample}`,
      ).toBe(true);
    }
  });

  const files = [
    ...walk(
      join(ROOT, "src"),
      (n) =>
        !isTestFile(n) && /\.(js|jsx|mjs|ts|tsx|json|md|html|txt)$/.test(n),
    ),
    ...walk(join(ROOT, "public"), (n) =>
      /\.(js|mjs|json|md|html|txt)$/.test(n),
    ),
    ...walk(join(ROOT, "docs", "legal"), (n) => /\.(md|html|txt)$/.test(n)),
    ...walk(join(ROOT, "docs", "privacy"), (n) => /\.(md|html|txt)$/.test(n)),
    join(ROOT, "README.md"),
  ];

  it("scans a real file set", () => {
    expect(files.length).toBeGreaterThan(500);
  });

  it("none of src, public, docs/legal, docs/privacy or the README contains one", () => {
    const hits = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const pattern of [...FALSE_PHRASES, ...CONTRADICTIONS]) {
        const match = pattern.exec(text);
        if (match) hits.push(`${relative(ROOT, file)}: "${match[0]}"`);
      }
    }
    expect(hits).toEqual([]);
  });
});
