/**
 * Vet-Rate.org - Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * The root of the one page shown instead of the app: the notice that this
 * browser is blocking site storage. main.jsx loads it with a dynamic import(),
 * as it does the app, so React and the notice stay out of the entry chunk and
 * the panic key is installed no later for their being here.
 *
 * It must not import the app, a provider or anything else that reads storage
 * when it is evaluated or rendered: that is what throws on this page.
 * src/__tests__/vsoPrebootGraph.test.js pins what it may load.
 */
import ReactDOM from "react-dom/client";
import StorageBlockedNotice from "./components/StorageBlockedNotice";

export function renderStorageBlocked(container) {
  ReactDOM.createRoot(container).render(<StorageBlockedNotice />);
}
