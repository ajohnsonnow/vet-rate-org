/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * BootCampTour Component
 * Interactive onboarding tour using driver.js
 * "The First Five Minutes" - Ensures new users aren't overwhelmed
 */

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../contexts/LanguageContext";
import { driver } from "driver.js";
import "driver.js/dist/driver.css";
import { getTotalToolCount } from "../data/toolkitData";
import { PROJECT_STATS } from "../data/projectStats";
import { useFirstRunSafetyBar } from "../utils/firstRunSafety";
import { getReachable, handleReachTab, topDialog } from "../hooks/useFocusTrap";
import { keepTourPopoverClear } from "../utils/tourPlacement";
import { isPhoneHeader, setPhoneMenuOpen } from "../utils/phoneTour";

const TOUR_SEEN_KEY = "vetrate-tour-completed";

// driver.js ends the tour on Escape, and an Escape that closes a dialog does
// not count toward the triple-Escape panic exit (safetyRedirect.js, decision
// C): three Escapes would never leave the site while the tour is open. The
// tour's own Close button and X still end it.
const ignoreEscape = (event) => {
  if (event.key === "Escape") event.stopImmediatePropagation();
};

// driver.js keeps Tab inside its popover. Quick Exit and the 988 link join
// the popover's Tab order, so a keyboard user can reach them during the tour;
// driver.js does not see a Tab that was moved here.
const SAFETY_CONTROLS = "[data-safety-control]";
const tabThroughSafetyControls = (event) => {
  if (event.key !== "Tab") return;
  const popover = document.querySelector(".driver-popover");
  if (!popover) return;
  const top = topDialog(popover);
  if (top !== popover && !popover.contains(top)) return;
  handleReachTab(event, popover, getReachable(SAFETY_CONTROLS));
  if (event.defaultPrevented) event.stopImmediatePropagation();
};

// The page footer is hidden while the tour runs, and comes back when the tour
// ends or fails to start.
const setFooterHidden = (hidden) => {
  const footer = document.querySelector("footer");
  if (footer) footer.style.display = hidden ? "none" : "";
};

/**
 * Custom CSS overrides for driver.js to match Vet-Rate dark theme
 */
const tourStyles = `
  .driver-popover {
    background: linear-gradient(135deg, #1f2937 0%, #111827 100%) !important;
    border: 2px solid var(--va-gold, #c8a961) !important;
    border-radius: 12px !important;
    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5), 0 0 30px rgba(200, 169, 97, 0.2) !important;
    max-width: 400px !important;
    z-index: 100001 !important;
    padding: 20px !important;
    max-height: calc(100dvh - 6rem - 2 * env(safe-area-inset-top, 0px)) !important;
    display: flex !important;
    flex-direction: column !important;
  }

  .driver-popover-title,
  .driver-popover-footer {
    flex: none !important;
  }

  .driver-popover-description {
    flex: 1 1 auto !important;
    min-height: 0 !important;
    overflow-y: auto !important;
    overscroll-behavior: contain !important;
  }
  
  .driver-popover-title {
    color: var(--va-gold, #c8a961) !important;
    font-size: 1.25rem !important;
    font-weight: 700 !important;
    padding-bottom: 8px !important;
    padding-right: 48px !important;
    border-bottom: 1px solid #374151 !important;
    margin-bottom: 12px !important;
  }
  
  .driver-popover-description {
    color: #d1d5db !important;
    font-size: 0.95rem !important;
    line-height: 1.6 !important;
  }
  
  .driver-popover-progress-text {
    color: #9ca3af !important;
    font-size: 0.8rem !important;
  }
  
  .driver-popover-navigation-btns {
    gap: 8px !important;
  }
  
  .driver-popover .driver-popover-prev-btn,
  .driver-popover-prev-btn {
    background: #4b5563 !important;
    color: #ffffff !important;
    border: 1px solid #9ca3af !important;
    padding: 10px 18px !important;
    min-height: 44px !important;
    min-width: 44px !important;
    border-radius: 6px !important;
    font-weight: 700 !important;
    font-size: 0.95rem !important;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.3) !important;
    transition: all 0.2s !important;
  }
  
  .driver-popover .driver-popover-prev-btn:hover,
  .driver-popover-prev-btn:hover {
    background: #6b7280 !important;
    color: #ffffff !important;
  }
  
  .driver-popover .driver-popover-next-btn,
  .driver-popover-next-btn {
    background: var(--va-gold, #c8a961) !important;
    color: #1a1a1a !important;
    border: none !important;
    padding: 10px 20px !important;
    min-height: 44px !important;
    min-width: 44px !important;
    border-radius: 6px !important;
    font-weight: 800 !important;
    font-size: 0.95rem !important;
    text-shadow: none !important;
    transition: all 0.2s !important;
  }
  
  .driver-popover .driver-popover-next-btn:hover,
  .driver-popover-next-btn:hover {
    background: var(--va-gold-hover, #d4b872) !important;
    transform: scale(1.02) !important;
    box-shadow: 0 4px 12px rgba(200, 169, 97, 0.4) !important;
  }
  
  /* X close button - distinct from navigation */
  .driver-popover-close-btn {
    background: transparent !important;
    color: #9ca3af !important;
    border: none !important;
    padding: 4px 8px !important;
    min-height: 44px !important;
    min-width: 44px !important;
    font-size: 1.5rem !important;
    font-weight: 400 !important;
    line-height: 1 !important;
    position: absolute !important;
    top: 6px !important;
    right: 6px !important;
    border-radius: 4px !important;
    transition: all 0.2s !important;
  }
  
  .driver-popover-close-btn:hover {
    background: rgba(239, 68, 68, 0.2) !important;
    color: #ef4444 !important;
    transform: none !important;
    box-shadow: none !important;
  }

  /* driver.css resets these buttons with "all: unset", which takes the
     page's keyboard focus outline with it. The popover is dark in every
     theme, so the outline is white in every theme; AAA High Contrast keeps
     its own. */
  .driver-popover .driver-popover-close-btn:focus-visible,
  .driver-popover .driver-popover-prev-btn:focus-visible,
  .driver-popover .driver-popover-next-btn:focus-visible {
    outline: 3px solid #ffffff;
    outline-offset: 2px;
  }

  /* driver.css sets pointer-events:none on everything while a tour runs;
     the two safety exits must stay tappable. */
  .driver-active [data-safety-control] {
    pointer-events: auto !important;
  }

  /* A short screen (a phone held sideways, or large text): the popover is
     given more of the height and scrolls as a whole, so Back, Next and the
     X can always be scrolled to and pressed. Its pointer arrow would be
     clipped by the scroll box, so it goes. Rem here is the browser's own text
     size, so larger text takes this branch on taller screens too. */
  @media (max-height: 31rem) {
    .driver-popover {
      max-height: calc(100dvh - 4.25rem - 2 * env(safe-area-inset-top, 0px)) !important;
      overflow-y: auto !important;
      overscroll-behavior: contain !important;
    }

    .driver-popover-description {
      min-height: 3rem !important;
    }

    .driver-popover-arrow {
      display: none !important;
    }
  }

  /* FIXED: Minimal overlay - almost transparent */
  .driver-overlay {
    background: rgba(0, 0, 0, 0.1) !important;
  }
  
  /* Make highlighted element pop with bright glow */
  .driver-active-element {
    background: inherit !important;
    box-shadow: 0 0 0 4px var(--va-gold, #c8a961), 0 0 0 8px rgba(200, 169, 97, 0.5), 0 0 50px rgba(200, 169, 97, 0.8) !important;
    border-radius: 8px !important;
    position: relative !important;
    z-index: 100000 !important;
  }
  
  /* Ensure Navigator button is visible during tour */
  #tour-ai-navigator-btn {
    z-index: 100001 !important;
  }
  
  .driver-popover-arrow-side-left,
  .driver-popover-arrow-side-right,
  .driver-popover-arrow-side-top,
  .driver-popover-arrow-side-bottom {
    border-color: var(--va-gold, #c8a961) !important;
  }
  
  /* Welcome modal style */
  .driver-popover.welcome-step {
    text-align: center !important;
  }
  
  .driver-popover.welcome-step .driver-popover-title {
    font-size: 1.5rem !important;
    border-bottom: none !important;
  }
  
  /* Navigator step - position on right side so Navigator is visible */
  .driver-popover.navigator-step {
    position: fixed !important;
    right: 50px !important;
    left: auto !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
  }
`;

/**
 * Waits for the TOS modal (if still open) and the What's New modal (if
 * showing) to clear, then calls startTour. Split out of the component so
 * the nested handleWhatsNewClosed -> setTimeout callback doesn't push
 * function nesting past the 4-level limit inside the component itself.
 */
function useTourAutoStart(forceShow, startTour) {
  useEffect(() => {
    // Check if tour should run
    const hasSeenTour = localStorage.getItem(TOUR_SEEN_KEY);
    const tosAccepted = localStorage.getItem("vet-rate-tos-accepted");

    // Don't start tour if already seen, or if TOS hasn't been accepted yet
    if (!forceShow && hasSeenTour) {
      return;
    }

    const handleWhatsNewClosed = () => {
      window.removeEventListener("whatsNewClosed", handleWhatsNewClosed);
      setTimeout(() => startTour(), 300);
    };

    // Helper function to start tour when ready
    const waitForWhatsNewAndStart = () => {
      // Check if What's New modal is showing (check for the element)
      const whatsNewModal = document.querySelector("[data-whats-new-modal]");
      if (whatsNewModal) {
        // What's New is showing, wait for it to close
        // eslint-disable-next-line no-console
        console.log("🎯 Tour: Waiting for What's New to close...");
        window.addEventListener("whatsNewClosed", handleWhatsNewClosed);
      } else {
        // No What's New showing, start tour
        setTimeout(() => startTour(), 300);
      }
    };

    if (!tosAccepted) {
      // TOS modal is still showing, wait and check again
      const checkInterval = setInterval(() => {
        if (localStorage.getItem("vet-rate-tos-accepted")) {
          clearInterval(checkInterval);
          // TOS accepted, now wait for What's New
          setTimeout(() => waitForWhatsNewAndStart(), 500);
        }
      }, 500);

      // Cleanup after 30 seconds max
      const cleanup = setTimeout(() => clearInterval(checkInterval), 30000);

      return () => {
        clearInterval(checkInterval);
        clearTimeout(cleanup);
      };
    }

    // TOS already accepted, check for What's New and start tour
    const timeout = setTimeout(() => {
      startTour();
    }, 500);

    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forceShow]);
}

// Welcome Intro
function buildWelcomeStep(t) {
  return {
    popover: {
      title: t("bootCampTour", "welcomeTitle"),
      description: `
      <div style="text-align: center; padding: 10px 0;">
        <p style="font-size: 1.1rem; margin-bottom: 15px;">
          <strong>${t("bootCampTour", "welcomeIntro")}</strong> ${t("bootCampTour", "welcomeSubtitle")}
        </p>
        <p style="color: #9ca3af; font-size: 0.9rem; margin-bottom: 15px;">
          ${t("bootCampTour", "welcomeDuration")}
        </p>
        <div style="margin-top: 20px; padding: 15px; background: #1f2937; border-radius: 8px; border: 1px solid #374151;">
          <p style="color: #fbbf24; font-weight: 600; margin: 0;">
            ${t("bootCampTour", "welcomeTip")}
          </p>
        </div>
      </div>
    `,
      popoverClass: "welcome-step",
      showButtons: ["close", "next"],
    },
  };
}

const scrollToTop = () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
};

// Search Bar
function buildSearchStep(t) {
  return {
    element: "#tour-search-section",
    popover: {
      title: t("bootCampTour", "searchTitle"),
      description: `
      <p><strong>${t("bootCampTour", "searchIntro")}</strong></p>
      <p style="margin-top: 10px;">${t("bootCampTour", "searchLookup")}</p>
      <ul style="margin: 10px 0; padding-left: 20px;">
        <li>${t("bootCampTour", "searchByName")}</li>
        <li>${t("bootCampTour", "searchByBody")}</li>
        <li>${t("bootCampTour", "searchByCode")}</li>
      </ul>
      <p style="color: #9ca3af; font-size: 0.85rem; margin-top: 10px;">
        ${t("bootCampTour", "searchCoverage").replace("{count}", PROJECT_STATS.disabilitiesValidated)}
      </p>
    `,
      side: "bottom",
      align: "center",
    },
    onHighlightStarted: () => {
      // Scroll to top to ensure search section is visible
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
  };
}

// Quick Condition Picker
function buildQuickPickerStep(t) {
  return {
    element: "#tour-quick-picker",
    popover: {
      title: t("bootCampTour", "quickPickerTitle"),
      description: `
      <p><strong>${t("bootCampTour", "quickPickerIntro")}</strong> ${t("bootCampTour", "quickPickerShortcut")}</p>
      <p style="margin-top: 10px;">
        ${t("bootCampTour", "quickPickerDesc")}
      </p>
      <p style="color: var(--va-gold, #c8a961); margin-top: 10px; font-weight: 600;">
        ${t("bootCampTour", "quickPickerHowTo")}
      </p>
    `,
      side: "right",
      align: "start",
    },
    onHighlightStarted: () => {
      // Ensure Quick Picker is at the top of viewport
      const element = document.getElementById("tour-quick-picker");
      if (element) {
        const rect = element.getBoundingClientRect();
        const scrollTop =
          window.pageYOffset || document.documentElement.scrollTop;
        // Position element near top with some padding
        const targetScroll = scrollTop + rect.top - 100;
        window.scrollTo({
          top: Math.max(0, targetScroll),
          behavior: "smooth",
        });
      }
    },
  };
}

// The phone's own copy of a header entry lives in the menu drawer.
const PHONE_MENU_TARGETS = {
  myPacket: "#tour-phone-my-packet-btn",
  workflow: "#tour-phone-workflow-btn",
  tools: "#tour-phone-tools",
  help: "#tour-phone-help-btn",
};

const phoneMenuHint = (t) => `
      <p style="color: #9ca3af; font-size: 0.85rem; margin-top: 10px;">
        ${t("bootCampTour", "phoneMenuHint")}
      </p>`;

// My Packet Button
function buildMyPacketStep(t, phone) {
  return {
    element: phone ? PHONE_MENU_TARGETS.myPacket : "#tour-my-packet-btn",
    popover: {
      title: t("bootCampTour", "myPacketTitle"),
      description: `
      <p><strong>${t("bootCampTour", "myPacketIntro")}</strong></p>
      <p style="margin-top: 10px;">${t("bootCampTour", "myPacketEverything")}</p>
      <ul style="margin: 10px 0; padding-left: 20px;">
        <li>${t("bootCampTour", "myPacketConditions")}</li>
        <li>${t("bootCampTour", "myPacketStatements")}</li>
        <li>${t("bootCampTour", "myPacketEvidence")}</li>
        <li>${t("bootCampTour", "myPacketDocs")}</li>
      </ul>
      <p style="color: var(--va-gold, #c8a961); margin-top: 10px;">
        <strong>${t("bootCampTour", "myPacketHomeBase")}</strong>
      </p>${phone ? phoneMenuHint(t) : ""}
    `,
      side: "bottom",
      align: "start",
    },
    onHighlightStarted: phone ? undefined : scrollToTop,
  };
}

// Workflow Guide
function buildWorkflowStep(t, phone) {
  return {
    element: phone ? PHONE_MENU_TARGETS.workflow : "#tour-workflow-guide-btn",
    popover: {
      title: t("bootCampTour", "workflowTitle"),
      description: `
      <p><strong>${t("bootCampTour", "workflowIntro")}</strong> ${t("bootCampTour", "workflowCovered")}</p>
      <p style="margin-top: 10px;">${t("bootCampTour", "workflowWalks")}</p>
      <ul style="margin: 10px 0; padding-left: 20px;">
        <li>${t("bootCampTour", "workflowFirstClaim")}</li>
        <li>${t("bootCampTour", "workflowAppeal")}</li>
        <li>${t("bootCampTour", "workflowIncrease")}</li>
        <li>${t("bootCampTour", "workflowSpecial")}</li>
      </ul>
      <p style="color: var(--va-gold, #c8a961); font-weight: 600; margin-top: 10px;">
        ${t("bootCampTour", "workflowLost")} <strong>${t("bootCampTour", "workflowStartHere")}</strong>
      </p>${phone ? phoneMenuHint(t) : ""}
    `,
      side: "bottom",
      align: "center",
    },
    onHighlightStarted: phone ? undefined : scrollToTop,
  };
}

// driver.js marks the element it highlights as a popup trigger (aria-haspopup,
// aria-expanded, aria-controls). The Tools target is a plain wrapper div, which
// may not carry them (axe: aria-allowed-attr), so they come off it again.
const TRIGGER_MARKS = ["aria-haspopup", "aria-expanded", "aria-controls"];
const dropTriggerMarks = (element) => {
  for (const mark of TRIGGER_MARKS) element?.removeAttribute(mark);
};

// Tools Menu. The phone menu lists some of the tools named here, not the whole
// set, so its step names the three it has and gives no count.
function buildToolsMenuStep(t, phone) {
  // The same label the header button and the menu drawer show.
  const withLabel = (key) =>
    t("bootCampTour", key).replace("{tools}", t("common", "tools"));
  const toolsList = phone
    ? `
      <p><strong>${t("bootCampTour", "toolsIntro")}</strong> ${withLabel("toolsPhoneIntro")}</p>
      <ul style="margin: 10px 0; padding-left: 20px;">
        <li>${t("bootCampTour", "toolsSecondaryScout")}</li>
        <li>${t("bootCampTour", "toolsCPSimulator")}</li>
        <li>${t("bootCampTour", "toolsCalculator")}</li>
      </ul>
      <p style="color: #9ca3af; font-size: 0.85rem; margin-top: 10px;">
        ${withLabel("toolsPhoneClickAnytime")}
      </p>`
    : `
      <p><strong>${t("bootCampTour", "toolsIntro")}</strong> ${t("bootCampTour", "toolsCount").replace("{count}", getTotalToolCount())}</p>
      <ul style="margin: 10px 0; padding-left: 20px;">
        <li>${t("bootCampTour", "toolsSecondaryScout")}</li>
        <li>${t("bootCampTour", "toolsCPSimulator")}</li>
        <li>${t("bootCampTour", "toolsCalculator")}</li>
        <li>${t("bootCampTour", "toolsNexus")}</li>
        <li>${t("bootCampTour", "toolsMore")}</li>
      </ul>
      <p style="color: #9ca3af; font-size: 0.85rem; margin-top: 10px;">
        ${withLabel("toolsClickAnytime")}
      </p>`;
  return {
    element: phone ? PHONE_MENU_TARGETS.tools : "#tour-tools-dropdown",
    popover: {
      title: t("bootCampTour", "toolsTitle"),
      description: toolsList,
      side: "bottom",
      align: "center",
    },
    onHighlightStarted: phone ? undefined : scrollToTop,
    onHighlighted: dropTriggerMarks,
  };
}

// AI Navigator - Show as centered popover with arrow pointing to bottom-left
function buildNavigatorStep(t) {
  return {
    popover: {
      title: t("bootCampTour", "navigatorTitle"),
      description: `
      <div style="text-align: center;">
        <p style="font-size: 2.5rem; margin-bottom: 10px;">↙️</p>
        <p><strong>${t("bootCampTour", "navigatorLookCorner")}</strong></p>
        <p style="margin-top: 10px;">${t("bootCampTour", "navigatorOpens")}</p>
        <p style="margin-top: 10px;">${t("bootCampTour", "navigatorCan")}</p>
        <ul style="margin: 10px 0; padding-left: 20px; text-align: left;">
          <li>${t("bootCampTour", "navigatorAnswer")}</li>
          <li>${t("bootCampTour", "navigatorExplain")}</li>
          <li>${t("bootCampTour", "navigatorWalk")}</li>
          <li>${t("bootCampTour", "navigatorSuggest")}</li>
        </ul>
        <p style="color: var(--va-gold, #c8a961); font-weight: 600; margin-top: 10px;">
          ${t("bootCampTour", "navigatorDrag")}
        </p>
        <p style="color: #9ca3af; font-size: 0.85rem; margin-top: 10px;">
          ${t("bootCampTour", "navigatorOpenEnd")}
        </p>
      </div>
    `,
      popoverClass: "welcome-step",
    },
  };
}

// Help Button
function buildHelpStep(t, phone) {
  return {
    element: phone ? PHONE_MENU_TARGETS.help : "#tour-help-btn",
    popover: {
      title: t("bootCampTour", "helpTitle"),
      description: `
      <p><strong>${t("bootCampTour", "helpStuck")}</strong> ${t("bootCampTour", "helpFriend")}</p>
      <p style="margin-top: 10px;">${t("bootCampTour", "helpInside")}</p>
      <ul style="margin: 10px 0; padding-left: 20px;">
        <li>${t("bootCampTour", "helpDocs")}</li>
        <li>${t("bootCampTour", "helpGuides")}</li>
        <li>${t("bootCampTour", "helpFAQ")}</li>
        <li>${t("bootCampTour", "helpRestart")}</li>
      </ul>
      <p style="color: var(--va-gold, #c8a961); margin-top: 10px;">
        <strong>${t("bootCampTour", "helpBackup")}</strong>
      </p>${phone ? phoneMenuHint(t) : ""}
    `,
      side: "bottom",
      align: "center",
    },
    onHighlightStarted: phone ? undefined : scrollToTop,
  };
}

// Final screen
function buildFinalStep(t) {
  return {
    popover: {
      title: t("bootCampTour", "finalTitle"),
      description: `
      <div style="text-align: center; padding: 10px 0;">
        <p style="font-size: 1.1rem; margin-bottom: 15px;">
          <strong>${t("bootCampTour", "finalThatsIt")}</strong> ${t("bootCampTour", "finalKnowEssentials")}
        </p>
        
        <div style="margin: 20px 0; padding: 15px; background: #1f2937; border-radius: 8px; border: 1px solid #374151;">
          <p style="color: #22c55e; font-weight: 600; margin: 0;">
            ${t("bootCampTour", "finalDemoData")}
          </p>
        </div>
        
        <p style="color: #9ca3af; font-size: 0.9rem; margin-top: 15px;">
          ${t("bootCampTour", "finalRemember")}
        </p>
        
        <p style="color: var(--va-gold, #c8a961); font-weight: 700; margin-top: 20px; font-size: 1rem;">
          ${t("bootCampTour", "finalMotto")}
        </p>
      </div>
    `,
      popoverClass: "welcome-step",
    },
    onHighlightStarted: () => {
      // Open the Navigator on the final step so it's ready when tour ends
      const navigatorButton = document.getElementById("tour-ai-navigator-btn");
      if (navigatorButton) {
        navigatorButton.click();
      }
    },
  };
}

// A step that points into the phone menu opens it; every other step closes
// it. The element is looked up as the step starts, after the menu is open.
function openingPhoneMenu(step) {
  const target = step.element;
  const inMenu = Object.values(PHONE_MENU_TARGETS).includes(target);
  return {
    ...step,
    element: () => {
      setPhoneMenuOpen(inMenu);
      return target ? document.querySelector(target) : null;
    },
  };
}

function buildTourSteps(t, phone) {
  return [
    buildWelcomeStep(t),
    buildSearchStep(t),
    buildQuickPickerStep(t),
    buildMyPacketStep(t, phone),
    buildWorkflowStep(t, phone),
    buildToolsMenuStep(t, phone),
    buildNavigatorStep(t),
    buildHelpStep(t, phone),
    buildFinalStep(t),
  ].map(openingPhoneMenu);
}

// Crossing the phone breakpoint with the tour open (rotating the device,
// resizing a window) points the current step at what is now on screen.
function useRepointOnResize(tourActive, driverRef, phoneRef, t) {
  useEffect(() => {
    if (!tourActive) return undefined;
    const repoint = () => {
      const driverObj = driverRef.current;
      const phone = isPhoneHeader();
      if (!driverObj || phone === phoneRef.current) return;
      phoneRef.current = phone;
      const at = driverObj.getActiveIndex();
      driverObj.setSteps(buildTourSteps(t, phone));
      driverObj.moveTo(at ?? 0);
    };
    window.addEventListener("resize", repoint);
    return () => window.removeEventListener("resize", repoint);
  }, [tourActive, driverRef, phoneRef, t]);
}

const BootCampTour = ({ forceShow = false, onComplete }) => {
  const { t } = useLanguage();
  const [tourActive, setTourActive] = useState(false);
  const driverRef = useRef(null);
  const phoneRef = useRef(false);

  useFirstRunSafetyBar(tourActive);

  useEffect(() => {
    if (!tourActive) return undefined;
    window.addEventListener("keydown", ignoreEscape, true);
    window.addEventListener("keydown", tabThroughSafetyControls, true);
    window.addEventListener("keyup", ignoreEscape, true);
    const stopKeepingClear = keepTourPopoverClear();
    return () => {
      stopKeepingClear();
      window.removeEventListener("keydown", ignoreEscape, true);
      window.removeEventListener("keydown", tabThroughSafetyControls, true);
      window.removeEventListener("keyup", ignoreEscape, true);
    };
  }, [tourActive]);

  useRepointOnResize(tourActive, driverRef, phoneRef, t);

  useEffect(() => {
    // Inject custom styles
    const styleSheet = document.createElement("style");
    styleSheet.textContent = tourStyles;
    document.head.appendChild(styleSheet);

    return () => {
      styleSheet.remove();
    };
  }, []);

  // Listen for manual tour restart event
  useEffect(() => {
    const handleRestartTour = () => {
      // Small delay to allow any modals to close
      setTimeout(() => startTour(), 500);
    };

    window.addEventListener("restartTour", handleRestartTour);
    return () => window.removeEventListener("restartTour", handleRestartTour);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startTour = () => {
    // Prevent Navigator from auto-opening during tour
    localStorage.setItem("vet_rate_ai_assistant_used", "true");

    // Close AI Assistant if it's open (prevents it from blocking tour elements)
    const navigatorCloseEvent = new CustomEvent("closeNavigator");
    window.dispatchEvent(navigatorCloseEvent);

    // Hide footer during tour to prevent interference
    setFooterHidden(true);

    // Small delay to ensure Navigator is closed before tour starts
    setTimeout(() => {
      phoneRef.current = isPhoneHeader();
      const driverObj = driver({
        showProgress: true,
        animate: true,
        allowClose: true,
        overlayClickNext: false,
        stagePadding: 10,
        stageRadius: 8,
        popoverClass: "vetrate-tour-popover",
        progressText: "",
        nextBtnText: t("bootCampTour", "nextBtn"),
        prevBtnText: t("bootCampTour", "prevBtn"),
        doneBtnText: t("bootCampTour", "doneBtn"),
        smoothScroll: true,
        onDestroyStarted: () => {
          // Show footer again when tour ends
          setFooterHidden(false);
          setTourActive(false);
          setPhoneMenuOpen(false);
          // Mark tour as completed
          localStorage.setItem(TOUR_SEEN_KEY, "true");
          if (onComplete) onComplete();
          driverObj.destroy();
        },
        steps: buildTourSteps(t, phoneRef.current),
      });

      driverRef.current = driverObj;
      try {
        driverObj.drive();
      } catch (error) {
        setFooterHidden(false);
        throw error;
      }
      setTourActive(true);
    }, 100); // End of setTimeout delay
  };

  useTourAutoStart(forceShow, startTour);

  return null; // This component doesn't render anything visible
};

// Export function to reset tour state (for settings/manual restart)
export const resetTourState = () => {
  localStorage.removeItem(TOUR_SEEN_KEY);
};

// Export function to trigger tour restart (dispatches event that BootCampTour listens for)
export const triggerTourRestart = () => {
  localStorage.removeItem(TOUR_SEEN_KEY);
  const event = new CustomEvent("restartTour");
  window.dispatchEvent(event);
};

// Export function to check if tour has been seen
export const hasTourBeenSeen = () => {
  return localStorage.getItem(TOUR_SEEN_KEY) === "true";
};

export default BootCampTour;
