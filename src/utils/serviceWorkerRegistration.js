/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The one owner of the offline-shell service worker
 * (public/service-worker.js) on the page side: registering it, noticing an
 * update, and deciding what the page does when a worker takes control of it.
 * The caller decides whether any of it happens: main.jsx does so in
 * production builds only, so the dev server is never shadowed by a worker
 * cache.
 *
 * The takeover rules are serviceWorkerTakeover.js's: nothing reloads a page
 * without a click in that page.
 */

import { logger } from "./logger";
import { createTakeoverGuard } from "./serviceWorkerTakeover";

// The offer made last. The notice that shows it mounts with the app, and an
// offer can be made before that, so it is kept for whoever asks later.
let pendingOffer = null;

/**
 * The update offer most recently made on this page, or null if there has been
 * none: `{accept}` for a worker that is waiting behind this page's own, `{}`
 * once another tab has let a new worker take over. A listener that attaches
 * after the `sw-update-available` event reads it here.
 */
export function pendingServiceWorkerUpdate() {
  return pendingOffer;
}

function offer(detail) {
  pendingOffer = detail;
  window.dispatchEvent(new CustomEvent("sw-update-available", { detail }));
}

// The worker does not skipWaiting on its own, so the page has to accept an
// update by posting { type: "SKIP_WAITING" }. Accepting also marks this page
// as the one that asked, which is what lets the takeover reload it.
function offerUpdate(worker, takeover) {
  offer({
    accept: () => {
      takeover.markRequested();
      worker.postMessage({ type: "SKIP_WAITING" });
    },
  });
}

// A new worker is an update only if another one already controls the page: a
// first install replaces nothing.
function offerOnceInstalled(worker, takeover) {
  if (!worker) return;
  worker.addEventListener("statechange", () => {
    if (worker.state === "installed" && navigator.serviceWorker.controller) {
      offerUpdate(worker, takeover);
    }
  });
}

// The browser looks for a new worker when the page is navigated to, and
// registration here waits for the app to render. An update can be part-way
// through installing, or already waiting, by the time this runs.
function watchForUpdates(registration, takeover) {
  if (registration.waiting && navigator.serviceWorker.controller) {
    offerUpdate(registration.waiting, takeover);
  }
  offerOnceInstalled(registration.installing, takeover);
  registration.addEventListener("updatefound", () =>
    offerOnceInstalled(registration.installing, takeover),
  );
}

function register(takeover) {
  navigator.serviceWorker
    .register("/service-worker.js")
    .then((registration) => {
      logger.info("[SW] registered", { scope: registration.scope });
      watchForUpdates(registration, takeover);
    })
    .catch((error) => {
      console.warn("[SW] registration failed:", error.message);
    });
}

// A new worker takes over every open tab at once, whenever any one of them
// accepts it. That can be while this page is still loading its app, so the
// page's controller is read, and the change listened for, straight away
// rather than when the worker is registered.
function watchForTakeover(reload) {
  const takeover = createTakeoverGuard({
    hadController: Boolean(navigator.serviceWorker.controller),
    reload,
    announce: () => offer({}),
  });
  navigator.serviceWorker.addEventListener("controllerchange", () =>
    takeover.onControllerChange(),
  );
  return takeover;
}

function windowLoaded() {
  if (document.readyState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    window.addEventListener("load", resolve, { once: true });
  });
}

/**
 * Starts watching for a worker taking control of this page, and registers the
 * worker once `appRendered` has resolved and the window has loaded. Call it
 * as soon as the page's own code runs. Resolves true when it registered,
 * false when it did not.
 *
 * Registration is not on `load` alone: the entry chunk is small, so `load`
 * can fire while the app's own chunks are still downloading, and a worker
 * registered then installs alongside them and competes for a slow connection.
 *
 * If the app never renders (the import failed, or pre-boot stopped the page)
 * nothing is registered on this page load. A worker registered on an earlier
 * visit keeps working without it.
 */
export function registerServiceWorkerAfter(
  appRendered,
  { reload = () => window.location.reload() } = {},
) {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(false);
  }
  const takeover = watchForTakeover(reload);
  return appRendered.then(
    async () => {
      await windowLoaded();
      register(takeover);
      return true;
    },
    // The caller reports the failure; here it only means "do not register".
    () => false,
  );
}
