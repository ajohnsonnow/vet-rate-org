/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The root of the app graph. main.jsx reaches it only through a dynamic
 * import(), after the pre-boot (vsoPreboot.js) has finished: every module
 * imported from here may read storage as soon as it is evaluated.
 */

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ThemeProvider } from "./contexts/ThemeContext";
import { VaAuthProvider } from "./contexts/VaAuthContext";
import VaAuthCallback from "./auth/VaAuthCallback";
import VaSandboxTest from "./components/debug/VaSandboxTest";
import { isVaApiEnabled } from "./config/vaAuth";

function routeElement({ isOAuthCallback, isSandboxTest }) {
  if (isVaApiEnabled()) {
    if (isOAuthCallback) return <VaAuthCallback />;
    if (isSandboxTest) return <VaSandboxTest />;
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
