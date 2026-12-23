import { useState } from "react";
import {
  Shield,
  Lock,
  Eye,
  Code,
  Network,
  AlertCircle,
  CheckCircle,
  X,
} from "lucide-react";
import ResponsiveModal from "./common/ResponsiveModal";
import ScrollRegion from "./common/ScrollRegion";

/**
 * SecurityBadge - Prominent, always-visible proof of client-side security
 *
 * Addresses trust concerns by providing:
 * - Visible security status
 * - What the app does with your data
 * - How to verify yourself
 * - What skeptics should check
 */
const SecurityBadge = () => {
  const [showModal, setShowModal] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");

  return (
    <>
      {/* Floating Badge. `above-mobile-nav` (index.css) lifts it clear of the
          70px MobileBottomNav's rightmost "Missions" item on phones - the
          same rule the AI bubble / bug button use - and hides it while a
          dialog is open (it would already be obscured underneath the
          full-screen modal on phones, same as those buttons). */}
      <button
        onClick={() => setShowModal(true)}
        className="above-mobile-nav fixed bottom-4 right-4 z-50 bg-gradient-to-r from-green-500 to-blue-500 text-white px-4 py-3 rounded-full shadow-lg hover:shadow-xl transform hover:scale-105 transition-all duration-200 flex items-center gap-2 font-semibold"
        aria-label="Private by default - View Security Proof"
      >
        <Shield className="w-5 h-5" />
        <span className="hidden sm:inline">🔒 Private by default</span>
        <span className="sm:hidden">🔒</span>
      </button>

      {showModal && (
        <SecurityProofModal
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onClose={() => setShowModal(false)}
        />
      )}
    </>
  );
};

// Modal shell: header/tabs + active tab content
const SecurityProofModal = ({ activeTab, onTabChange, onClose }) => (
  <ResponsiveModal
    isOpen
    onClose={onClose}
    size="xl"
    zIndex={9999}
    labelledBy="security-proof-title"
    header={
      <SecurityModalHeader
        activeTab={activeTab}
        onTabChange={onTabChange}
        onClose={onClose}
      />
    }
  >
    {activeTab === "overview" && <OverviewTab />}
    {activeTab === "proof" && <ProofTab />}
    {activeTab === "verify" && <VerifyTab />}
    {activeTab === "faq" && <FAQTab />}
  </ResponsiveModal>
);

// Modal title bar + tab navigation
const SecurityModalHeader = ({ activeTab, onTabChange, onClose }) => (
  <>
    <div className="bg-gradient-to-r from-green-600 to-blue-600 text-white p-6">
      <div className="flex items-start justify-between">
        <div>
          <h2
            id="security-proof-title"
            className="text-3xl font-bold flex items-center gap-3 mb-2"
          >
            <Shield className="w-8 h-8" />
            Security Proof - Zero BS Transparency
          </h2>
          <p className="text-green-100 text-sm">
            Don&apos;t trust us. Verify us. Here&apos;s exactly how.
          </p>
        </div>
        <button
          onClick={onClose}
          className="text-white hover:bg-white/20 rounded-full p-2 transition-colors"
          aria-label="Close dialog"
        >
          <X className="w-6 h-6" />
        </button>
      </div>
    </div>

    {/* Tabs */}
    <div className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 px-6">
      <div className="flex gap-2 overflow-x-auto">
        {[
          { id: "overview", label: "Overview", icon: Eye },
          { id: "proof", label: "Technical Proof", icon: Network },
          { id: "verify", label: "Verify Yourself", icon: Code },
          { id: "faq", label: "Skeptic FAQ", icon: AlertCircle },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={`px-4 py-3 font-medium border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === tab.id
                ? "border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400"
                : "border-transparent text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200"
            }`}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  </>
);

// What stays on the device, and how it is stored
const DeviceDataCard = () => (
  <div className="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-4 rounded-lg">
    <h4 className="font-bold mb-3 dark:text-gray-100">
      What Stays on Your Device (not sent to us):
    </h4>
    <ul className="space-y-2">
      {[
        "Your name, DOB, SSN (removed before anything goes to Gemini)",
        "Your medical conditions, symptoms and service dates (unless you use an AI tool with a Gemini key)",
        "Your personal statements and buddy letters (unless you use Enhance with AI with a Gemini key)",
        "The full text of your uploaded PDFs and C-Files",
        "Your rating calculations",
        "Your saved packets",
        "Everything you type or create (unless you use an AI tool with a Gemini key)",
      ].map((item) => (
        <li key={item} className="flex items-start gap-2 dark:text-gray-200">
          <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
    <p className="text-sm mt-3 dark:text-gray-300">
      What the app saves is not encrypted on your device, and files you download
      are not encrypted either. Only backups you send to your own Google Drive,
      Dropbox or OneDrive are encrypted first.
    </p>
  </div>
);

// What goes to Google Gemini when the user opts in
const OptionalAICard = () => (
  <div className="bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700 p-4 rounded-lg">
    <h4 className="font-bold text-blue-900 dark:text-blue-100 mb-2">
      Optional AI Feature:
    </h4>
    <p className="text-sm text-blue-800 dark:text-blue-200 mb-2">
      If you save your own Gemini API key and use an AI tool such as
      &quot;Enhance with AI&quot; (100% optional),{" "}
      <strong>the context the tool builds and the text you type</strong> go to
      Google Gemini. The app first removes the values saved in your profile
      (name, date of birth, SSN and similar), but a name you only type into an
      AI tool is not removed, and text you paste into a chat or question box
      counts as typed text. The full text of a document is read only on your
      device, but what the app read from your documents and saved (conditions,
      decisions, diagnoses, treatments and medications, examiner opinions, the
      names of examiners and doctors on those documents, exam and service dates,
      evidence VA asked for, C-File findings, DD-214 service details) is part of
      the context. Names of examiners and doctors are not removed. Use Local AI
      to keep it on your device. A Local AI request that fails can fall back to
      Gemini while a key is saved, so remove the key to guarantee no Gemini use.
    </p>
    <p className="text-sm text-blue-800 dark:text-blue-200">
      <strong>You control this:</strong> Gemini works only with your own API key
      (free). The key stays in your browser and goes only to Google. We never
      receive it.
    </p>
  </div>
);

// Overview Tab Content
const OverviewTab = () => (
  <div className="space-y-6">
    <div className="bg-green-50 dark:bg-green-900/30 border-l-4 border-green-500 p-4">
      <h3 className="font-bold text-green-900 dark:text-green-100 mb-2 flex items-center gap-2">
        <CheckCircle className="w-5 h-5" />
        How Your Data Is Handled
      </h3>
      <p className="text-green-800 dark:text-green-200">
        <strong>
          What you enter is stored on your device, not on our servers.
        </strong>{" "}
        The app runs in your browser, and we don&apos;t have servers that
        collect your information. What it saves is not encrypted on your device.
        Data leaves your device only when you turn on an optional outside
        service, such as Google Gemini or a cloud backup. The Privacy Policy
        (section 8) lists every outside service, its hosts, what is sent and
        when.
      </p>
    </div>

    <div className="grid md:grid-cols-2 gap-4">
      <SecurityFeature
        icon={Lock}
        title="Runs in Your Browser"
        description="The app runs in your browser. We have no backend, API server or database that receives what you enter."
        color="blue"
      />
      <SecurityFeature
        icon={Network}
        title="Privacy-First Analytics"
        description="Only basic page views via GoatCounter, and only after you accept the Terms. See our public stats!"
        color="purple"
      />
      <SecurityFeature
        icon={Eye}
        title="Open Source"
        description="All code is on GitHub. Read every line. Fork it. Audit it."
        color="green"
      />
      <SecurityFeature
        icon={Shield}
        title="Verifiable"
        description="Use browser dev tools to see exactly what network requests are made, and when."
        color="orange"
      />
    </div>

    <DeviceDataCard />

    <OptionalAICard />
  </div>
);

// Technical stack summary block
const TechStackDiagram = () => (
  <div className="bg-gray-900 text-green-400 p-4 rounded-lg font-mono text-sm mb-4">
    <div className="mb-2 text-gray-400">{"// Our entire stack:"}</div>
    <div>Frontend: React (Vite) ✅</div>
    <div>
      Backend: <span className="line-through">None</span> ❌
    </div>
    <div>
      Database: <span className="line-through">None</span> ❌
    </div>
    <div>
      API Server: <span className="line-through">None</span> ❌
    </div>
    <div>Analytics: GoatCounter (after you accept the Terms) 🔒</div>
    <div className="mt-2 text-gray-400">
      {"// Just static files served to your browser"}
    </div>
  </div>
);

// One row of the network table
const NetworkRow = ({ request, purpose, purposeBold, data, dataClass }) => (
  <tr>
    <td className="border border-gray-300 dark:border-gray-600 p-2">
      {request}
    </td>
    <td
      className={`border border-gray-300 dark:border-gray-600 p-2${purposeBold ? " font-bold" : ""}`}
    >
      {purpose}
    </td>
    <td
      className={`border border-gray-300 dark:border-gray-600 p-2 ${dataClass || ""}`}
    >
      {data}
    </td>
  </tr>
);

// Table of network requests the app can make
const NetworkActivityTable = () => (
  <ScrollRegion label="Network requests the app can make">
    <table className="w-full text-sm border-collapse border border-gray-300 dark:border-gray-600 mt-2">
      <thead className="bg-gray-100 dark:bg-gray-700">
        <tr>
          <th className="border border-gray-300 dark:border-gray-600 p-2 text-left dark:text-gray-100">
            Request
          </th>
          <th className="border border-gray-300 dark:border-gray-600 p-2 text-left dark:text-gray-100">
            Purpose
          </th>
          <th className="border border-gray-300 dark:border-gray-600 p-2 text-left dark:text-gray-100">
            Your Data?
          </th>
        </tr>
      </thead>
      <tbody className="dark:bg-gray-800 dark:text-gray-200">
        <NetworkRow
          request="vet-rate.org/assets/..."
          purpose="Loading app files (JS/CSS)"
          data="❌ No"
          dataClass="text-green-700 dark:text-green-400 font-bold"
        />
        <NetworkRow
          request="ecfr.gov/..."
          purpose="External link to VA regulations"
          data="❌ No"
          dataClass="text-green-700 dark:text-green-400 font-bold"
        />
        <NetworkRow
          request="generativelanguage.googleapis.com"
          purpose="AI tools (only with your own Gemini key)"
          data="⚠️ The context the tool builds and what you type, after removals"
          dataClass="text-yellow-700 dark:text-yellow-400"
        />
        <NetworkRow
          request="gc.zgo.at (GoatCounter)"
          purpose="Page-view analytics (only after you accept the Terms)"
          data="❌ Nothing you enter"
          dataClass="text-green-700 dark:text-green-400 font-bold"
        />
        <NetworkRow
          request="Google Drive, Dropbox, OneDrive, Hugging Face, jsDelivr, GitHub, Federal Register, VA APIs"
          purpose="Only when you use that feature. See Privacy Policy, section 8"
          data="⚠️ Depends on the feature"
          dataClass="text-yellow-700 dark:text-yellow-400"
        />
        <NetworkRow
          request={<em>Any host not listed there</em>}
          purpose="Should NOT exist"
          purposeBold
          data="🚨 Report it!"
          dataClass="text-red-700 dark:text-red-400 font-bold"
        />
      </tbody>
    </table>
  </ScrollRegion>
);

const GoatCounterNotice = () => (
  <div className="bg-blue-50 dark:bg-blue-900/30 border-l-4 border-blue-500 p-4 mt-4 mb-4">
    <p className="font-bold text-blue-900 dark:text-blue-200">
      🔒 About GoatCounter Analytics:
    </p>
    <ul className="list-disc ml-5 mt-2 text-blue-800 dark:text-blue-300 text-sm">
      <li>
        Loads only after you accept the Terms, and never when your browser sends
        Global Privacy Control or Do Not Track
      </li>
      <li>Open-source analytics tool</li>
      <li>
        GoatCounter says it uses no cookies or other browser storage, stores no
        IP addresses and shares nothing with third parties
      </li>
      <li>It counts page views, referrers, and screen sizes</li>
      <li>
        See:{" "}
        <a
          href="https://www.goatcounter.com/help/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          GoatCounter Privacy Policy
        </a>
      </li>
    </ul>
    <p className="text-xs text-blue-700 dark:text-blue-400 mt-2 italic">
      📱 Fun fact: GoatCounter helped us realize how many veterans use mobile
      devices - sorry for the early UI struggles, small screen folks! We&apos;re
      on it! 🫡
    </p>
  </div>
);

const SuspiciousTrafficWarning = () => (
  <div className="bg-red-50 dark:bg-red-900/30 border-l-4 border-red-500 p-4 mt-4">
    <p className="font-bold text-red-900 dark:text-red-200">
      🚨 If you see requests to:
    </p>
    <ul className="list-disc ml-5 mt-2 text-red-800 dark:text-red-300 text-sm">
      <li>analytics.google.com</li>
      <li>facebook.com/pixel</li>
      <li>Any other tracking domain</li>
      <li>Any unknown API</li>
    </ul>
    <p className="mt-2 text-red-800 dark:text-red-300 font-semibold">
      → Report it immediately via Bug Squasher. That would mean we&apos;ve been
      compromised.
    </p>
  </div>
);

// Technical Proof Tab
const ProofTab = () => (
  <div className="space-y-6">
    <div className="prose max-w-none dark:prose-invert">
      <h3 className="text-xl font-bold mb-4 dark:text-gray-100">
        Technical Architecture Proof
      </h3>

      <TechStackDiagram />

      <h4 className="font-bold mt-6 mb-2 dark:text-gray-100">Hosting Model:</h4>
      <div className="bg-yellow-50 dark:bg-yellow-900/30 border-l-4 border-yellow-500 p-4">
        <p className="text-sm dark:text-yellow-200">
          <strong>Render.com Static Site:</strong> We use Render&apos;s static
          site hosting, which serves pre-built HTML/CSS/JS files. This is NOT a
          server that can process or store your data - it&apos;s like serving
          files from a USB drive.
        </p>
      </div>

      <h4 className="font-bold mt-6 mb-2 dark:text-gray-100">
        Network Activity You&apos;ll See:
      </h4>
      <NetworkActivityTable />

      <GoatCounterNotice />

      <SuspiciousTrafficWarning />
    </div>
  </div>
);

// The six-step "verify it yourself" walkthrough
const VerificationStepsList = () => (
  <div className="space-y-6">
    <VerificationStep
      number={1}
      title="Open Browser Developer Tools"
      steps={[
        "Right-click anywhere on the page",
        'Select "Inspect" or "Inspect Element"',
        "Or press F12 (Windows) or Cmd+Option+I (Mac)",
      ]}
    />

    <VerificationStep
      number={2}
      title="Open Network Tab"
      steps={[
        'Click the "Network" tab in DevTools',
        "Refresh the page (F5 or Cmd+R)",
        "Watch what requests are made",
      ]}
    />

    <VerificationStep
      number={3}
      title="Enter Sensitive Info"
      steps={[
        "Enter fake personal data (name, SSN, etc.)",
        "Search for conditions",
        "Save a packet",
        "Generate a form",
      ]}
    />

    <VerificationStep
      number={4}
      title="Check Network Activity"
      steps={[
        "Look at the Network tab",
        "You should see no request to us that carries what you entered (we have no server for it)",
        "Requests to outside hosts appear only for features you turned on (see Privacy Policy, section 8)",
        "Click any request to see what was sent",
      ]}
    />

    <VerificationStep
      number={5}
      title="Check Local Storage"
      steps={[
        'Click "Application" (Chrome) or "Storage" (Firefox) tab',
        'Expand "Local Storage"',
        "Click on vet-rate.org",
        "See your data? It is stored on your device, not on our servers. It is not encrypted.",
      ]}
    />

    <VerificationStep
      number={6}
      title="Audit the Code (Advanced)"
      steps={[
        "Visit: github.com/ajohnsonnow/vet-rate-org",
        "Read the source code",
        'Search for "fetch", "axios", "api" - see what they call',
        "Fork it and host it yourself if you want",
      ]}
    />
  </div>
);

// "What you should find" + "red flags" summary boxes
const VerifyOutcomeSummary = () => (
  <>
    <div className="bg-green-50 dark:bg-green-900/30 border border-green-500 p-4 rounded-lg mt-6">
      <h4 className="font-bold text-green-900 dark:text-green-200 mb-2">
        ✅ What You Should Find:
      </h4>
      <ul className="space-y-1 text-sm text-green-800 dark:text-green-300">
        <li>
          • No requests that carry your data, unless you turned on Gemini or a
          cloud backup
        </li>
        <li>• No tracking cookies</li>
        <li>• Analytics (GoatCounter) only after you accept the Terms</li>
        <li>• Your saved data in localStorage and IndexedDB (your device)</li>
        <li>• Source code matches what you see</li>
      </ul>
    </div>

    <div className="bg-red-50 dark:bg-red-900/30 border border-red-500 p-4 rounded-lg mt-4">
      <h4 className="font-bold text-red-900 dark:text-red-200 mb-2">
        🚨 Red Flags (Report These):
      </h4>
      <ul className="space-y-1 text-sm text-red-800 dark:text-red-300">
        <li>• Requests to unknown domains</li>
        <li>• POST requests with form data</li>
        <li>• Tracking pixels loading</li>
        <li>• Data sent to third parties</li>
        <li>• Code doesn&apos;t match GitHub repo</li>
      </ul>
    </div>
  </>
);

// Verify Yourself Tab
const VerifyTab = () => (
  <div className="space-y-6">
    <div className="prose max-w-none dark:prose-invert">
      <h3 className="text-xl font-bold mb-4 dark:text-gray-100">
        Don&apos;t Trust - Verify
      </h3>

      <div className="bg-blue-50 dark:bg-blue-900/30 border-l-4 border-blue-500 p-4 mb-6">
        <p className="font-semibold text-blue-900 dark:text-blue-200">
          Anyone can claim they&apos;re private. Here&apos;s how to PROVE we are
          (or catch us if we&apos;re not).
        </p>
      </div>

      <VerificationStepsList />

      <VerifyOutcomeSummary />
    </div>
  </div>
);

const FAQFreeAnswer = () => (
  <div className="space-y-2 text-sm">
    <p>
      <strong>Not here.</strong> That business model requires collecting your
      data to sell or monetize. We can&apos;t sell what we don&apos;t have.
    </p>
    <p>
      <strong>Why it&apos;s free:</strong>
    </p>
    <ul className="list-disc ml-5 space-y-1">
      <li>Built by a veteran for veterans (me, AJ Johnson)</li>
      <li>Static hosting costs ~$0/month (Render free tier)</li>
      <li>No servers = no infrastructure costs</li>
      <li>No employees to pay (just me volunteering time)</li>
      <li>Open source - community can verify everything</li>
    </ul>
    <p className="font-semibold mt-2">
      The &quot;product&quot; is helping veterans get what they deserve without
      predatory claim sharks taking 20-30% of your backpay.
    </p>
  </div>
);

const FAQMoneyAnswer = () => (
  <div className="space-y-2 text-sm">
    <p>
      <strong>I don&apos;t.</strong> This is a passion project, not a business.
    </p>
    <p>
      There&apos;s a donation link for those who want to support
      hosting/development, but it&apos;s 100% optional. No features are
      paywalled. No subscriptions. No upsells.
    </p>
    <p className="font-semibold">
      Veterans shouldn&apos;t have to pay to understand their benefits. Full
      stop.
    </p>
  </div>
);

const FAQTrainingAnswer = () => (
  <div className="space-y-2 text-sm">
    <p>
      <strong>We don&apos;t train any models.</strong> When you use AI features:
    </p>
    <ul className="list-disc ml-5 space-y-1">
      <li>You provide your own API key (Google Gemini - free tier)</li>
      <li>
        The context a tool builds and the text you type are sent, after your
        saved profile values are removed
      </li>
      <li>Sent directly from YOUR browser to Google&apos;s servers</li>
      <li>We never see the requests or responses</li>
      <li>100% optional - everything works without AI</li>
    </ul>
    <p className="font-semibold mt-2">
      Google&apos;s privacy policy applies to their API, not ours (because we
      don&apos;t have servers).
    </p>
  </div>
);

const FAQRegulationsAnswer = () => (
  <div className="space-y-2 text-sm">
    <p>
      <strong>Good catch!</strong> Yes, disability ratings and regulations
      change. Here&apos;s how we handle it:
    </p>
    <ul className="list-disc ml-5 space-y-1">
      <li>All disability data comes from public CFR sources (ecfr.gov)</li>
      <li>We update the static JSON files when regulations change</li>
      <li>
        You download the updated files when you visit (like any website update)
      </li>
      <li>No continuous sync required - the data is the site itself</li>
    </ul>
    <p className="font-semibold mt-2">
      Think of it like downloading a phone app update - new data replaces old,
      but your personal info stays local.
    </p>
  </div>
);

const FAQTrustAnswer = () => (
  <div className="space-y-2 text-sm">
    <p>
      <strong>GOOD.</strong> You shouldn&apos;t blindly trust anyone.
      That&apos;s why:
    </p>
    <ul className="list-disc ml-5 space-y-1">
      <li>All code is open source on GitHub</li>
      <li>You can audit every line yourself</li>
      <li>You can use browser DevTools to watch network traffic</li>
      <li>You can fork the repo and host it yourself</li>
      <li>Security researchers can (and should) audit it</li>
    </ul>
    <p className="font-semibold mt-2">
      Don&apos;t trust my words - verify with your own eyes. See the
      &quot;Verify Yourself&quot; tab above.
    </p>
  </div>
);

const FAQBreachAnswer = () => (
  <div className="space-y-2 text-sm">
    <p>
      <strong>Can&apos;t breach what doesn&apos;t exist.</strong>
    </p>
    <p>
      Traditional breaches happen when companies store your data on servers and
      those servers get hacked. We have:
    </p>
    <ul className="list-disc ml-5 space-y-1">
      <li>❌ No user database</li>
      <li>❌ No authentication server</li>
      <li>❌ No API server processing data</li>
      <li>❌ No record of what you enter</li>
      <li>✅ Just static files (HTML/CSS/JS)</li>
    </ul>
    <p className="font-semibold mt-2">
      Data we never receive can&apos;t be breached on our side. What you save
      stays on your device and is not encrypted there, so the main risk is your
      own device. If you use Gemini or a cloud backup, those providers hold what
      you send them under their own privacy policies.
    </p>
  </div>
);

// Comparison table used inside FAQComparisonAnswer
const VetRateComparisonTable = () => (
  <ScrollRegion label="How Vet-Rate compares">
    <table className="w-full border-collapse border border-gray-300 dark:border-gray-600 mt-2 text-xs">
      <thead className="bg-gray-100 dark:bg-gray-700">
        <tr>
          <th className="border border-gray-300 dark:border-gray-600 p-2 dark:text-gray-100">
            Feature
          </th>
          <th className="border border-gray-300 dark:border-gray-600 p-2 dark:text-gray-100">
            Typical VA Tools
          </th>
          <th className="border border-gray-300 dark:border-gray-600 p-2 dark:text-gray-100">
            Vet-Rate.org
          </th>
        </tr>
      </thead>
      <tbody className="dark:bg-gray-800">
        <tr>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            Account Required
          </td>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            ✅ Yes
          </td>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            ❌ No
          </td>
        </tr>
        <tr>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            Email Collection
          </td>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            ✅ Yes
          </td>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            ❌ No
          </td>
        </tr>
        <tr>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            Your Data Stored on Servers
          </td>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            ✅ Yes
          </td>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            ❌ Not on ours
          </td>
        </tr>
        <tr>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            Open Source
          </td>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            ❌ No
          </td>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            ✅ Yes
          </td>
        </tr>
        <tr>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            Verifiable
          </td>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            ❌ No
          </td>
          <td className="border border-gray-300 dark:border-gray-600 p-2">
            ✅ Yes (DevTools)
          </td>
        </tr>
      </tbody>
    </table>
  </ScrollRegion>
);

const FAQComparisonAnswer = () => (
  <div className="space-y-2 text-sm">
    <p>
      <strong>Don&apos;t.</strong> Verify. But here&apos;s the difference:
    </p>
    <VetRateComparisonTable />
    <p className="font-semibold mt-2">
      But don&apos;t take this table as truth - verify each claim yourself.
    </p>
  </div>
);

// FAQ Tab
const FAQTab = () => (
  <div className="space-y-6">
    <h3 className="text-xl font-bold mb-4 dark:text-gray-100">
      Addressing Healthy Skepticism
    </h3>

    <FAQItem
      question="If it's free, I'm the product. Right?"
      answer={<FAQFreeAnswer />}
    />

    <FAQItem
      question="How do you make money then?"
      answer={<FAQMoneyAnswer />}
    />

    <FAQItem
      question="The LLM needs data to train. You must be collecting something."
      answer={<FAQTrainingAnswer />}
    />

    <FAQItem
      question="Can't be entirely client-side - regulations change."
      answer={<FAQRegulationsAnswer />}
    />

    <FAQItem
      question="I don't trust Reddit strangers. Show me proof."
      answer={<FAQTrustAnswer />}
    />

    <FAQItem
      question="What if there's a data breach later?"
      answer={<FAQBreachAnswer />}
    />

    <FAQItem
      question="Why should I believe you over other 'free' VA tools?"
      answer={<FAQComparisonAnswer />}
    />
  </div>
);

// Helper Components
const SecurityFeature = ({ icon: Icon, title, description, color }) => {
  const colorClasses = {
    blue: "bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-700 text-blue-900 dark:text-blue-100",
    purple:
      "bg-purple-50 dark:bg-purple-900/30 border-purple-200 dark:border-purple-700 text-purple-900 dark:text-purple-100",
    green:
      "bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-700 text-green-900 dark:text-green-100",
    orange:
      "bg-orange-50 dark:bg-orange-900/30 border-orange-200 dark:border-orange-700 text-orange-900 dark:text-orange-100",
  };

  return (
    <div className={`border p-4 rounded-lg ${colorClasses[color]}`}>
      <Icon className="w-6 h-6 mb-2" />
      <h4 className="font-bold mb-1">{title}</h4>
      <p className="text-sm opacity-90">{description}</p>
    </div>
  );
};

const VerificationStep = ({ number, title, steps }) => (
  <div className="border-l-4 border-blue-500 pl-4">
    <h4 className="font-bold text-lg mb-2 dark:text-gray-100">
      Step {number}: {title}
    </h4>
    <ul className="space-y-1 text-sm dark:text-gray-300">
      {steps.map((step, i) => (
        <li key={step} className="flex items-start gap-2">
          <span className="text-blue-600 dark:text-blue-400 font-bold flex-shrink-0">
            {i + 1}.
          </span>
          <span>{step}</span>
        </li>
      ))}
    </ul>
  </div>
);

const FAQItem = ({ question, answer }) => (
  <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 hover:border-blue-300 dark:hover:border-blue-500 transition-colors dark:bg-gray-800/50">
    <h4 className="font-bold text-lg mb-2 text-gray-900 dark:text-gray-100">
      ❓ {question}
    </h4>
    <div className="text-gray-700 dark:text-gray-300">{answer}</div>
  </div>
);

export default SecurityBadge;
