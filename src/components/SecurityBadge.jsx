import { lazy, Suspense, useState } from "react";
import { Shield } from "lucide-react";
import ErrorBoundary from "./common/ErrorBoundary";
import LoadingBunker from "./LoadingBunker";

const SecurityProofModal = lazy(() => import("./SecurityProofModal"));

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

      <ErrorBoundary name="Security proof" overlay>
        {showModal && (
          <Suspense fallback={<LoadingBunker />}>
            <SecurityProofModal
              activeTab={activeTab}
              onTabChange={setActiveTab}
              onClose={() => setShowModal(false)}
            />
          </Suspense>
        )}
      </ErrorBoundary>
    </>
  );
};

export default SecurityBadge;
