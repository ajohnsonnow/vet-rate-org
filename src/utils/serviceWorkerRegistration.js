/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Registration of the offline-shell service worker
 * (public/service-worker.js). The caller decides whether to register at all:
 * main.jsx does so in production builds only, so the dev server is never
 * shadowed by a worker cache.
 */

// The worker does not skipWaiting on its own, so the page has to accept an
// update by posting { type: "SKIP_WAITING" }. This event is what a component
// subscribes to in order to offer that.
function offerUpdate(worker) {
  window.dispatchEvent(
    new CustomEvent("sw-update-available", {
      detail: {
        accept: () => worker.postMessage({ type: "SKIP_WAITING" }),
      },
    }),
  );
}

// A new worker is an update only if another one already controls the page: a
// first install replaces nothing.
function offerOnceInstalled(worker) {
  if (!worker) return;
  worker.addEventListener("statechange", () => {
    if (worker.state === "installed" && navigator.serviceWorker.controller) {
      offerUpdate(worker);
    }
  });
}

// The browser looks for a new worker when the page is navigated to, and
// registration here waits for the app to render. An update can be part-way
// through installing, or already waiting, by the time this runs.
function watchForUpdates(registration) {
  if (registration.waiting && navigator.serviceWorker.controller) {
    offerUpdate(registration.waiting);
  }
  offerOnceInstalled(registration.installing);
  registration.addEventListener("updatefound", () =>
    offerOnceInstalled(registration.installing),
  );
}

function register(reload) {
  navigator.serviceWorker
    .register("/service-worker.js")
    .then((registration) => {
      // eslint-disable-next-line no-console
      console.log("[SW] registered:", registration.scope);
      watchForUpdates(registration);
    })
    .catch((error) => {
      console.warn("[SW] registration failed:", error.message);
    });

  // Reload once when a worker takes control, so the bundle it serves is the
  // one running.
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded) return;
    reloaded = true;
    reload();
  });
}

function windowLoaded() {
  if (document.readyState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    window.addEventListener("load", resolve, { once: true });
  });
}

/**
 * Registers the worker once `appRendered` has resolved and the window has
 * loaded. Resolves true when it registered, false when it did not.
 *
 * Not on `load` alone: the entry chunk is small, so `load` can fire while the
 * app's own chunks are still downloading. A worker registered then installs
 * alongside them, competing for a slow connection, and when it takes control
 * the page reloads and the app's download starts again.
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
  return appRendered.then(
    async () => {
      await windowLoaded();
      register(reload);
      return true;
    },
    // The caller reports the failure; here it only means "do not register".
    () => false,
  );
}
