/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The root of the app graph. main.jsx reaches it only through a dynamic
 * import(), after the pre-boot (vsoPreboot.js) has finished: every module
 * imported from here may read storage as soon as it is evaluated.
 */

import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ThemeProvider } from "./contexts/ThemeContext";
import { VaAuthProvider } from "./contexts/VaAuthContext";
import ErrorBoundary from "./components/common/ErrorBoundary";
import { isVaApiEnabled } from "./config/vaAuth";

const VaAuthCallback = lazy(() => import("./auth/VaAuthCallback"));
const VaSandboxTest = lazy(() => import("./components/debug/VaSandboxTest"));

function vaRoute(Page) {
  return (
    <ErrorBoundary name="VA sign-in" level="app">
      <Suspense fallback={<p role="status">Loading…</p>}>
        <Page />
      </Suspense>
    </ErrorBoundary>
  );
}

function routeElement({ isOAuthCallback, isSandboxTest }) {
  if (isVaApiEnabled()) {
    if (isOAuthCallback) return vaRoute(VaAuthCallback);
    if (isSandboxTest) return vaRoute(VaSandboxTest);
  }
  return <App />;
}

export function renderApp(container, route) {
  ReactDOM.createRoot(container).render(
    <React.StrictMode>
      <ThemeProvider>
        <VaAuthProvider>{routeElement(route)}</VaAuthProvider>
      </ThemeProvider>
    </React.StrictMode>,
  );
}
