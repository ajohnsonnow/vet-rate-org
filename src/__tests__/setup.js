import { afterEach } from "vitest";
import { cleanup, configure } from "@testing-library/react";
import "@testing-library/jest-dom";

// The default 1s wait is too short on a shared CI runner under coverage:
// tests that pass locally timed out there in waitFor/findBy, a different one
// each run. A passing wait still returns as soon as it is satisfied.
configure({ asyncUtilTimeout: 5000 });

// jsdom's `localStorage` differs by Node version: on some runtimes it is absent
// or lacks the Storage methods (providers that read it on mount blow up); on
// others (e.g. Node 20) it is a real `Storage` whose `setItem` is a
// non-configurable prototype method that `vi.spyOn(localStorage, "setItem")`
// cannot replace — so fault-injection tests that spy on setItem silently no-op
// (the simulated crash never fires and the operation "succeeds"). Install a
// deterministic in-memory shim unconditionally so every runtime sees the same
// spy-able localStorage. defineProperty overrides jsdom's accessor; the plain
// assignment is a fallback for runtimes where localStorage is a writable global.
{
  const store = new Map();
  const shim = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
  try {
    Object.defineProperty(globalThis, "localStorage", {
      value: shim,
      writable: true,
      configurable: true,
    });
  } catch {
    globalThis.localStorage = shim;
  }
}

afterEach(() => {
  cleanup();
});

// In the app, every language except English loads when it is chosen. Tests
// that render in a language check its text, not its loading, so all of them
// are loaded here first and a saved language shows on the first render.
// src/__tests__/i18n/languageLoading.test.jsx covers the loading itself, on a
// fresh copy of the module.
{
  const { loadLocale } = await import("../contexts/LanguageContext");
  const { default: meta } = await import("../generated/i18n/meta.json");
  await Promise.all(Object.keys(meta.coverage).map((code) => loadLocale(code)));
}
