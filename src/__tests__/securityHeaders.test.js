import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p) => readFileSync(join(process.cwd(), p), "utf8");

// The cloud API origins the Dropbox/OneDrive backup feature fetches (D-H11).
// Google Drive's googleapis.com was already allowed; these were missing, so the
// CSP blocked every token/upload/list call and the feature was dead in prod.
const CLOUD_ORIGINS = [
  "https://api.dropboxapi.com",
  "https://content.dropboxapi.com",
  "https://login.microsoftonline.com",
  "https://graph.microsoft.com",
];

describe("render.yaml manages the live site and nothing else", () => {
  const yaml = read("render.yaml");

  it("defines one service, under the name the live site has on Render", () => {
    const services = [...yaml.matchAll(/^ {2}- type: .+\n {4}name: (.+)$/gm)];
    expect(yaml.match(/^ {2}- type: /gm) || []).toHaveLength(1);
    expect(services.map((m) => m[1].trim())).toEqual(["Vet-Rate.org"]);
  });

  it("deploys only after the checks on main pass", () => {
    expect(yaml).toMatch(/^ {4}autoDeployTrigger: checksPass$/m);
  });

  it("sends the old /terms address to the Terms page", () => {
    const route = yaml.match(
      /- type: redirect\r?\n\s+source: \/terms\r?\n\s+destination: (\S+)/,
    );
    expect(route?.[1]).toBe("/terms-of-service.html");
    expect(read(`public${route[1]}`)).toContain("Terms of Service");
  });
});

describe("render.yaml security headers (D-H08/D-H13/D-M15/D-M16)", () => {
  const yaml = read("render.yaml");

  it("delivers a Content-Security-Policy header", () => {
    expect(yaml.match(/name: Content-Security-Policy/g) || []).toHaveLength(1);
  });

  it("delivers HSTS (D-M15)", () => {
    expect(yaml.match(/name: Strict-Transport-Security/g) || []).toHaveLength(
      1,
    );
    expect(yaml).toMatch(/max-age=\d{7,}/);
  });

  it("no longer sends the deprecated X-XSS-Protection header (D-M16)", () => {
    // The header entry itself is gone (an explanatory comment may still name it).
    expect(yaml).not.toContain("name: X-XSS-Protection");
  });

  it("CSP sets frame-ancestors for clickjacking protection (D-H13)", () => {
    expect(yaml.match(/frame-ancestors 'self'/g) || []).toHaveLength(1);
  });

  it("CSP connect-src includes the cloud backup origins (D-H11)", () => {
    for (const origin of CLOUD_ORIGINS) {
      expect(yaml, `render.yaml CSP missing ${origin}`).toContain(origin);
    }
  });
});

function parseCsp(policy) {
  const directives = {};
  for (const part of policy.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) directives[name] = sources.sort();
  }
  return directives;
}

// A browser enforces the <meta> policy and the header policy together, and a
// request must pass both. A source the header leaves out is blocked in
// production even though index.html allows it.
describe("render.yaml CSP header allows what the index.html meta policy allows", () => {
  const meta = parseCsp(
    (read("index.html").match(
      /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/,
    ) || [])[1] || "",
  );
  const headers = [
    ...read("render.yaml").matchAll(
      /name: Content-Security-Policy\s+value: "([^"]+)"/g,
    ),
  ].map((m) => parseCsp(m[1]));

  it("found the meta policy and the header policy", () => {
    expect(Object.keys(meta).length).toBeGreaterThan(5);
    expect(headers).toHaveLength(1);
  });

  it("lists the same sources directive by directive, plus frame-ancestors", () => {
    for (const header of headers) {
      const { "frame-ancestors": frameAncestors, ...rest } = header;
      expect(frameAncestors).toEqual(["'self'"]);
      expect(rest).toEqual(meta);
    }
  });
});

describe("render.yaml headers leave the app's own features working", () => {
  const yaml = read("render.yaml");

  it("keeps the microphone for the app itself, which voice input needs", () => {
    const values = [
      ...yaml.matchAll(/name: Permissions-Policy\s+value: (.+)/g),
    ].map((m) => m[1].trim());
    expect(values).toEqual(["geolocation=(), microphone=(self), camera=()"]);
  });

  it("sends no cross-origin isolation headers while cloud sign-in polls its pop-up", () => {
    expect(yaml).not.toContain("name: Cross-Origin-Opener-Policy");
    expect(yaml).not.toContain("name: Cross-Origin-Embedder-Policy");
  });
});

describe("CSP connect-src vs. actual fetch origins (D-H11)", () => {
  const indexHtml = read("index.html");
  const connectSrc = (indexHtml.match(/connect-src([^;]*);/) || [])[1] || "";

  it("the meta CSP includes the cloud backup origins", () => {
    for (const origin of CLOUD_ORIGINS) {
      expect(connectSrc, `meta connect-src missing ${origin}`).toContain(
        origin,
      );
    }
  });

  it("neither policy allows a form relay service", () => {
    expect(connectSrc).not.toMatch(/formsubmit/i);
    expect(read("render.yaml")).not.toMatch(/formsubmit/i);
  });

  it("every https host fetched by multiCloudStorage is allowed by connect-src", () => {
    const src = read("src/utils/multiCloudStorage.js");
    const re = /fetch\(\s*["'`]https:\/\/([a-z0-9.-]+)/gi;
    const hosts = [...new Set([...src.matchAll(re)].map((m) => m[1]))];
    expect(
      hosts.length,
      "fetch-host extraction returned nothing",
    ).toBeGreaterThan(0);
    for (const host of hosts) {
      expect(
        connectSrc.includes(`https://${host}`),
        `connect-src does not allow fetched host ${host}`,
      ).toBe(true);
    }
  });
});

// The Stress Relief Division's DOOM easter egg used to embed
// archive.org/dos.zone in a same-page iframe; that iframe is gone (it's now
// a plain new-tab link - see StressReliefDivision.jsx), but the CSP
// allowlist entries for it stayed behind. Nothing in src/ frames either
// origin any more, so the "no third party inside the app" rule is only
// enforced in practice, not by policy, until this allowlist matches.
describe("CSP frame-src has no dead third-party allowlist entries (D-frame)", () => {
  const indexHtml = read("index.html");
  const yaml = read("render.yaml");
  const frameSrcBlocks = [
    (indexHtml.match(/frame-src([^;]*);/) || [])[1] || "",
    ...(yaml.match(/frame-src[^;]*;/g) || []),
  ];

  it("found frame-src to check in both index.html and render.yaml", () => {
    expect(frameSrcBlocks.filter(Boolean).length).toBeGreaterThanOrEqual(2);
  });

  it("no longer allows framing archive.org or dos.zone", () => {
    for (const block of frameSrcBlocks) {
      expect(block).not.toContain("archive.org");
      expect(block).not.toContain("dos.zone");
    }
  });

  it("still allows the real cross-origin frame the app uses (Google OAuth)", () => {
    for (const block of frameSrcBlocks) {
      expect(block).toContain("https://accounts.google.com");
    }
  });
});
