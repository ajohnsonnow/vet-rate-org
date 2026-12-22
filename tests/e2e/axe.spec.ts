import { readFileSync } from "node:fs";
import { test, expect, Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { dismissDisclaimer } from "./helpers";
import { bootForSweep } from "./sweep";

// Current release, read from package.json (Playwright's cwd is the repo root).
// Used by the returning-user fixture to suppress the What's New modal.
const APP_VERSION: string = JSON.parse(
  readFileSync("package.json", "utf-8"),
).version;

/**
 * Accessibility gate (audit cycle S9–S17, Sprint S12; simulators added in
 * WS-5). Runs axe-core against the home page plus the modals in
 * MODAL_SURFACES and fails on any serious/critical WCAG 2.0/2.1/2.2 A + AA
 * violation. The list is a subset: the app has more `open*` window-event
 * listeners than it names, and those surfaces are not scanned here.
 *
 * Scope rationale: the S12 Definition of Done is "axe = 0 serious/critical on
 * top-20 (CI-gated)"; WS-5 extended the list with the three interactive
 * simulators. We gate on serious + critical only; moderate/minor findings are
 * tracked in the SR manual checklist (S12_SR_MANUAL_CHECKLIST.md), not
 * CI-blocking, to keep the gate signal high and avoid a day-one red wall of
 * cosmetic findings.
 *
 * Honest limit: axe is a static-rule engine — it cannot judge whether a label
 * reads sensibly, focus order makes sense, or a live region announces at the
 * right moment. Those are owner-run NVDA/VoiceOver/TalkBack checklist items.
 */

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const BLOCKING_IMPACTS = new Set(["serious", "critical"]);

/**
 * Gated surfaces. AIAssistant, DocumentIntelligenceBriefing, and
 * VeteranTranslator are intentionally absent: each is flow/prop-gated, not
 * opened by a bare `open*` event, so they are manual-verify through the proven
 * shell (same status as in mobile.spec.ts). Everything below mounts on a
 * single dispatched event in a standard build — including the three
 * interactive simulators added by WS-5 (each has a window-event listener in
 * its lazy feature cluster).
 */
const MODAL_SURFACES: { label: string; event: string; ready?: string }[] = [
  // Migrated to ResponsiveModal (full dialog contract from the shell).
  { label: "Privacy Policy", event: "openPrivacyPolicy" },
  { label: "Contact Us", event: "openContactUs" },
  { label: "VSO Finder", event: "openVSOFinder" },
  { label: "Symptom Logger", event: "openSymptomLogger" },
  { label: "State Benefit Hunter", event: "openStateBenefitHunter" },
  { label: "Decision Decoder", event: "openDecisionDecoder" },
  { label: "Legislative Watchdog", event: "openLegislativeWatchdog" },
  { label: "Workflow Guide", event: "openWorkflowGuide" },
  { label: "DD214 Analyzer", event: "openDD214Analyzer" },
  { label: "Community Roadmap", event: "openCommunityRoadmap" },
  { label: "VA AI Transparency", event: "openVAAITransparency" },
  { label: "Terms of Service Page", event: "openTermsOfService" },
  // Migrated in S10 to the shell; assert the dialog is a11y-clean on open.
  { label: "My Packet", event: "openMyPacket" },
  { label: "TDIU Builder", event: "openTDIUBuilder" },
  { label: "BDD Builder", event: "openBDDBuilder" },
  { label: "PACT Act Navigator", event: "openPACTActNavigator" },
  { label: "FOIA Generator", event: "openFOIAGenerator" },
  { label: "Tactical Calculator", event: "openTacticalCalculator" },
  // S12 BVA-data tool migrated to the shell.
  { label: "Appeals Lane Advisor", event: "openAppealsLaneAdvisor" },
  // WS-5: the three interactive simulators.
  {
    label: "What-If Sandbox",
    event: "openWhatIfSandbox",
    ready: 'button[draggable="true"]',
  },
  { label: "The Tribunal", event: "openTheTribunal" },
  { label: "Body Map Selector", event: "openBodyMapSelector" },
];

/**
 * Screens whose controls once shipped without a name, a label or enough
 * contrast (audit A11Y-07, A11Y-08). They open with saved claims and ratings in
 * place, in both themes and at desktop and phone widths, because several
 * findings only appear with data on screen (the per-claim status selects in My
 * Packet) or at one width (the Field Manual icon button on a phone).
 */
const NAMED_CONTROL_SURFACES: {
  label: string;
  event: string;
  ready?: string;
}[] = [
  { label: "Publications Library", event: "openPublicationsLibrary" },
  { label: "Field Manual", event: "openUserManual" },
  { label: "Evidence Gap Finder", event: "openEvidenceGapVisualizer" },
  { label: "Risk Assessment", event: "openRiskAssessment" },
  { label: "My Packet", event: "openMyPacket" },
  { label: "Feature Request", event: "openFeatureRequest" },
  { label: "Bug Squasher", event: "openBugSquasher" },
  { label: "Remand Risk Checker", event: "openRemandRiskChecker" },
  { label: "Knowledge Base", event: "openVKBViewer" },
  { label: "Cloud Sync", event: "openCloudSyncManager" },
  { label: "Claim Navigator", event: "openClaimNavigator" },
  { label: "Million Dollar Dashboard", event: "openMillionDollarDashboard" },
  { label: "Pain Painter", event: "openPainPainter" },
  { label: "Ask the Regs", event: "openAskTheRegs" },
  {
    label: "Community Roadmap",
    event: "openCommunityRoadmap",
    ready: "span.font-mono",
  },
  { label: "AI Settings", event: "openAISettings" },
  { label: "Global Command Search", event: "openGlobalCommandSearch" },
  { label: "Tactical Calculator", event: "openTacticalCalculator" },
  { label: "Symptom Logger", event: "openSymptomLogger" },
];

const SCREEN_SIZES = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
] as const;

/**
 * Set the returning-user fixture so the only dialog on screen is the one under
 * test. A returning user has also seen the first-visit affiliation prompt; pass
 * `affiliationPromptSeen: false` to boot the way a first visit does, with that
 * prompt (itself a `[role="dialog"]`) open over the page.
 */
async function bootReturningUser(
  page: Page,
  { affiliationPromptSeen = true } = {},
): Promise<void> {
  await page.addInitScript(
    ({ appVersion, promptSeen }) => {
      localStorage.setItem("vet-rate-tos-accepted", "true");
      localStorage.setItem("vet_rate_last_seen_version", appVersion);
      localStorage.setItem("vetrate-tour-completed", "true");
      // Suppress the first-visit DisclaimerSplash so it can never linger into a
      // sibling dialog's scan. Without this the splash mounts on every test and
      // its (now-fixed) BETA badge contrast was caught intermittently against
      // whichever modal was under test — a "flaky→passed" masking of a real
      // violation. The splash itself is gated separately by its own test below.
      localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
      if (promptSeen) {
        localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
      }
    },
    { appVersion: APP_VERSION, promptSeen: affiliationPromptSeen },
  );
  await page.goto("/");
  await dismissDisclaimer(page);
}

const DIALOG = '[role="dialog"]';
const SCAN_TARGET = "data-axe-scan-target";

/**
 * Dispatch a modal-open window event until the dialog it opens is mounted,
 * re-firing on every poll tick. The owning feature clusters are lazy-loaded, so
 * a single dispatch sent before the listener attaches is silently lost; every
 * open handler is an idempotent `setShow(true)`, so re-dispatching is safe.
 *
 * The fixture leaves no other dialog open, so "the dialog" is unambiguous: it
 * waits for exactly one `[role="dialog"]`, marks it as the scan target, and
 * waits until its content has stopped changing. An event that opens nothing
 * (a misspelt name, a handler that was removed) times out and fails the test;
 * a different dialog can never be scanned in its place.
 */
async function openModalByEvent(
  page: Page,
  event: string,
  ready?: string,
): Promise<void> {
  const dialogs = page.locator(DIALOG);
  await expect
    .poll(
      async () => {
        await page.evaluate((evt) => {
          window.dispatchEvent(new CustomEvent(evt));
        }, event);
        return dialogs.count();
      },
      { timeout: 15000, message: `no dialog opened for "${event}"` },
    )
    .toBeGreaterThan(0);
  await expect(dialogs, `"${event}" opened more than one dialog`).toHaveCount(
    1,
  );

  // The dialog mounts a frame or two before its (often React.lazy) content
  // paints. Wait for the dialog to be visible AND for real interactive content
  // to render inside it, so axe never scans an empty Suspense shell — a race
  // that previously masked a real violation behind a "flaky→passed" run.
  const dialog = dialogs.first();
  await dialog.waitFor({ state: "visible" });
  await dialog
    .locator(
      "button:visible, a:visible, h1:visible, h2:visible, h3:visible, input:visible, [role='button']:visible",
    )
    .first()
    .waitFor({ state: "visible" });
  if (ready) await dialog.locator(ready).first().waitFor({ state: "visible" });

  await dialog.evaluate(
    (el, attr) => el.setAttribute(attr, "true"),
    SCAN_TARGET,
  );
  const stillBusy = await dialog.evaluate(
    (el, { quietMs, deadlineMs }) =>
      new Promise<string | null>((resolve) => {
        const describe = (node: Element | null | undefined) =>
          node
            ? `${node.tagName.toLowerCase()}.${String(
                node.getAttribute("class") ?? "",
              )
                .split(/\s+/)
                .slice(0, 3)
                .join(".")}`
            : "(detached)";
        // A loading state is busy while a spinner or aria-busy region is
        // visible, or a finite animation or transition is still running.
        // Looping animations (a pulse, a spinner's rotation) never finish, so
        // they are only counted through the spinner and aria-busy checks.
        // A dialog that loads behind plain text or a looping skeleton shows
        // none of these signals: give its surface a `ready` selector.
        const busyNow = () => {
          const busy: string[] = [];
          el.querySelectorAll('.animate-spin, [aria-busy="true"]').forEach(
            (node) => {
              if (
                (node as HTMLElement).checkVisibility({
                  visibilityProperty: true,
                })
              )
                busy.push(`loading indicator ${describe(node)}`);
            },
          );
          for (const animation of el.getAnimations({ subtree: true })) {
            const running =
              animation.playState === "running" ||
              animation.playState === "pending";
            const target = (animation.effect as KeyframeEffect | null)?.target;
            if (
              running &&
              animation.effect?.getComputedTiming().iterations !== Infinity
            )
              busy.push(`running animation on ${describe(target)}`);
          }
          return busy;
        };
        let lastBusy: string[] = [];
        let quiet: ReturnType<typeof setTimeout>;
        const finish = (result: string | null) => {
          observer.disconnect();
          clearTimeout(quiet);
          clearTimeout(deadline);
          resolve(result);
        };
        const arm = () => {
          clearTimeout(quiet);
          quiet = setTimeout(() => {
            lastBusy = busyNow();
            if (lastBusy.length > 0) return arm();
            finish(null);
          }, quietMs);
        };
        const observer = new MutationObserver(arm);
        const deadline = setTimeout(
          () =>
            finish(
              lastBusy.length > 0
                ? lastBusy.join("; ")
                : `its content was still changing after ${deadlineMs} ms`,
            ),
          deadlineMs,
        );
        observer.observe(el, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
        arm();
      }),
    { quietMs: 300, deadlineMs: 8000 },
  );
  expect(
    stillBusy,
    `the dialog for "${event}" never finished loading, so it was not scanned: ${stillBusy}`,
  ).toBeNull();
}

/** Human-readable one-liner per violation for the failure message. */
function summarize(
  violations: {
    id: string;
    impact?: string | null;
    help: string;
    nodes: { target: readonly unknown[] }[];
  }[],
): string {
  if (violations.length === 0) return "no serious/critical violations";
  return violations
    .map((v) => {
      const targets = v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(" "))
        .join(" | ");
      return `  • ${v.id} [${v.impact}] ×${v.nodes.length} — ${v.help}\n      ${targets}`;
    })
    .join("\n");
}

/**
 * Open a modal by event and return its blocking (serious/critical) violations.
 * A heavy lazy modal can briefly remount under React's dev StrictMode
 * double-invoke, so the scan target marker occasionally disappears the instant
 * axe scans ("No elements found for include") — an infra race, not a finding.
 * Re-open and retry on that specific error only; any real violation still
 * surfaces through the returned list, so this never masks one.
 */
async function scanDialogViolations(page: Page, event: string, ready?: string) {
  await expect(
    page.locator(DIALOG),
    "a dialog is already open before the event, so it could be scanned in place of the one under test",
  ).toHaveCount(0);
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    await openModalByEvent(page, event, ready);
    try {
      const results = await new AxeBuilder({ page })
        .include(`[${SCAN_TARGET}]`)
        .withTags(WCAG_TAGS)
        .analyze();
      return results.violations.filter((v) =>
        BLOCKING_IMPACTS.has(v.impact ?? ""),
      );
    } catch (err) {
      if (!String(err).includes("No elements found for include")) throw err;
      lastError = err;
    }
  }
  throw lastError;
}

/**
 * First-visit DisclaimerSplash — the very first dialog every user sees, before
 * any other surface. Booted WITHOUT the disclaimer-acknowledged key so the
 * splash is the surface under test (the returning-user fixture suppresses it
 * everywhere else). Gated explicitly so its contrast can never regress unseen.
 */
test("Disclaimer splash dialog (first visit)", async ({ page }) => {
  await page.addInitScript((appVersion) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vet_rate_last_seen_version", appVersion);
    localStorage.setItem("vetrate-tour-completed", "true");
  }, APP_VERSION);

  // The splash is entangled with the onboarding flow: it can dismiss within the
  // brief window axe takes to inject and evaluate `.include()`, so a single scan
  // sometimes finds the dialog gone ("No elements found"). Reload and retry on
  // that infra error only — a real contrast violation still surfaces and fails.
  const splashSel = '[role="dialog"][aria-labelledby="splash-title"]';
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto("/");
    await page.locator(splashSel).waitFor({ state: "visible" });
    try {
      const results = await new AxeBuilder({ page })
        .include(splashSel)
        .withTags(WCAG_TAGS)
        .analyze();
      const blocking = results.violations.filter((v) =>
        BLOCKING_IMPACTS.has(v.impact ?? ""),
      );
      expect(blocking, summarize(blocking)).toEqual([]);
      return;
    } catch (err) {
      if (!String(err).includes("No elements found for include")) throw err;
      lastError = err;
    }
  }
  throw lastError;
});

/**
 * B-M03: AffiliationPickerPrompt — first-visit optional onboarding step shown
 * after DisclaimerSplash is acknowledged but before the BootCamp tour. Previously
 * absent from CI gating; a real palette/contrast regression could ship unseen.
 */
test("AffiliationPickerPrompt dialog (first-visit onboarding)", async ({
  page,
}) => {
  await page.addInitScript((appVersion) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    localStorage.setItem("vet_rate_last_seen_version", appVersion);
    localStorage.setItem("vetrate-tour-completed", "true");
    // Disclaimer done → prompt becomes the next surface. Do NOT set
    // vetrate_affiliation-prompt-seen so the prompt actually renders.
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
  }, APP_VERSION);

  await page.goto("/");
  const affiliationSel =
    '[role="dialog"][aria-labelledby="affiliation-prompt-title"]';
  await page.locator(affiliationSel).waitFor({ state: "visible" });

  const results = await new AxeBuilder({ page })
    .include(affiliationSel)
    .withTags(WCAG_TAGS)
    .analyze();
  const blocking = results.violations.filter((v) =>
    BLOCKING_IMPACTS.has(v.impact ?? ""),
  );
  expect(blocking, summarize(blocking)).toEqual([]);
});

test("home page behind the first-visit affiliation prompt", async ({
  page,
}) => {
  await bootReturningUser(page, { affiliationPromptSeen: false });
  await page
    .locator('[role="dialog"][aria-labelledby="affiliation-prompt-title"]')
    .waitFor({ state: "visible" });
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blocking = results.violations.filter((v) =>
    BLOCKING_IMPACTS.has(v.impact ?? ""),
  );
  expect(blocking, summarize(blocking)).toEqual([]);
});

test.describe("axe: WCAG 2.2 AA — serious/critical", () => {
  test.beforeEach(async ({ page }) => {
    await bootReturningUser(page);
  });

  test("home page", async ({ page }) => {
    await expect(
      page.locator(DIALOG),
      "the returning-user fixture leaves no dialog open",
    ).toHaveCount(0);
    await page.getByRole("banner").waitFor({ state: "visible" });
    await page
      .locator('button[aria-label*="Security Proof"]')
      .waitFor({ state: "visible" });
    const results = await new AxeBuilder({ page })
      .withTags(WCAG_TAGS)
      .analyze();
    const blocking = results.violations.filter((v) =>
      BLOCKING_IMPACTS.has(v.impact ?? ""),
    );
    expect(blocking, summarize(blocking)).toEqual([]);
  });

  for (const surface of MODAL_SURFACES) {
    test(`${surface.label} dialog`, async ({ page }) => {
      const blocking = await scanDialogViolations(
        page,
        surface.event,
        surface.ready,
      );
      expect(blocking, summarize(blocking)).toEqual([]);
    });
  }
});

for (const theme of ["light", "dark"] as const) {
  for (const size of SCREEN_SIZES) {
    test.describe(`axe: names, labels and contrast (${theme}, ${size.name})`, () => {
      test.use({ viewport: { width: size.width, height: size.height } });

      test.beforeEach(async ({ page }) => {
        await bootForSweep(page, theme);
      });

      for (const surface of NAMED_CONTROL_SURFACES) {
        test(`${surface.label} dialog`, async ({ page }) => {
          const blocking = await scanDialogViolations(
            page,
            surface.event,
            surface.ready,
          );
          expect(blocking, summarize(blocking)).toEqual([]);
        });
      }
    });
  }
}
