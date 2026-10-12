/**
 * src/utils/serviceWorkerRegistration.js: the one owner of the service
 * worker's registration, of noticing an update, and of what a page does when
 * a worker takes control of it (the rules are serviceWorkerTakeover.js's).
 *
 * The worker is registered late, once the app has rendered. Everything about
 * a takeover has to hold all the same: the page's controller is read, and
 * `controllerchange` is listened for, from the moment the page's code runs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function fakeWorkerContainer({
  controller = null,
  registerFails = false,
} = {}) {
  const container = new EventTarget();
  const registration = new EventTarget();
  registration.scope = "http://localhost/";
  registration.installing = null;
  registration.waiting = null;
  container.controller = controller;
  container.register = vi.fn(async () => {
    if (registerFails) throw new Error("script fetch failed");
    return registration;
  });
  Object.defineProperty(navigator, "serviceWorker", {
    value: container,
    configurable: true,
  });
  return { container, registration };
}

function workerIn(state) {
  const worker = new EventTarget();
  worker.state = state;
  worker.postMessage = vi.fn();
  return worker;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setReadyState(state) {
  Object.defineProperty(document, "readyState", {
    get: () => state,
    configurable: true,
  });
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// The module keeps the offer it made last; every test starts with none.
async function load() {
  vi.resetModules();
  return import("../../utils/serviceWorkerRegistration");
}

// A worker taking control of the page, as every open tab sees it.
function takeControl(container, worker = {}) {
  container.controller = worker;
  container.dispatchEvent(new Event("controllerchange"));
}

let offers;
const recordOffer = (event) => offers.push(event.detail);

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  offers = [];
  window.addEventListener("sw-update-available", recordOffer);
});

afterEach(() => {
  window.removeEventListener("sw-update-available", recordOffer);
  delete navigator.serviceWorker;
  delete document.readyState;
  vi.restoreAllMocks();
});

describe("registerServiceWorkerAfter: when the worker is registered", () => {
  it("registers nothing while the app is still loading", async () => {
    const { container } = fakeWorkerContainer();
    const { registerServiceWorkerAfter } = await load();
    const app = deferred();

    registerServiceWorkerAfter(app.promise);
    window.dispatchEvent(new Event("load"));
    await flush();

    expect(container.register).not.toHaveBeenCalled();
  });

  it("registers once the app has rendered", async () => {
    const { container } = fakeWorkerContainer();
    const { registerServiceWorkerAfter } = await load();
    const app = deferred();
    const registered = registerServiceWorkerAfter(app.promise);

    app.resolve();

    expect(await registered).toBe(true);
    expect(container.register).toHaveBeenCalledTimes(1);
    expect(container.register).toHaveBeenCalledWith("/service-worker.js");
  });

  it("also waits for the window to finish loading", async () => {
    const { container } = fakeWorkerContainer();
    const { registerServiceWorkerAfter } = await load();
    setReadyState("interactive");
    const registered = registerServiceWorkerAfter(Promise.resolve());
    await flush();
    expect(container.register).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("load"));

    expect(await registered).toBe(true);
    expect(container.register).toHaveBeenCalledTimes(1);
  });

  it("registers nothing when the app fails to load", async () => {
    const { container } = fakeWorkerContainer();
    const { registerServiceWorkerAfter } = await load();
    const app = deferred();
    const registered = registerServiceWorkerAfter(app.promise);

    app.reject(new Error("chunk failed to load"));

    expect(await registered).toBe(false);
    expect(container.register).not.toHaveBeenCalled();
  });

  it("resolves false where service workers are not supported", async () => {
    const { registerServiceWorkerAfter } = await load();
    expect("serviceWorker" in navigator).toBe(false);
    expect(await registerServiceWorkerAfter(Promise.resolve())).toBe(false);
  });

  it("reports a failed registration without throwing", async () => {
    fakeWorkerContainer({ registerFails: true });
    const { registerServiceWorkerAfter } = await load();

    expect(await registerServiceWorkerAfter(Promise.resolve())).toBe(true);
    await flush();

    expect(console.warn).toHaveBeenCalledWith(
      "[SW] registration failed:",
      "script fetch failed",
    );
  });
});

describe("a worker taking control: nothing reloads without a click in that page", () => {
  it("does nothing when the first worker claims a page that loaded with none", async () => {
    const { container } = fakeWorkerContainer({ controller: null });
    const { registerServiceWorkerAfter } = await load();
    const reload = vi.fn();
    await registerServiceWorkerAfter(Promise.resolve(), { reload });

    takeControl(container);

    expect(reload).not.toHaveBeenCalled();
    expect(offers).toEqual([]);
  });

  it("only tells a tab nobody clicked Reload in, with nothing to accept", async () => {
    const { container } = fakeWorkerContainer({ controller: {} });
    const { registerServiceWorkerAfter } = await load();
    const reload = vi.fn();
    await registerServiceWorkerAfter(Promise.resolve(), { reload });

    takeControl(container);

    expect(reload).not.toHaveBeenCalled();
    expect(offers).toEqual([{}]);
  });

  it("tells a tab that began with no worker about a later update, and does not reload it", async () => {
    const { container } = fakeWorkerContainer({ controller: null });
    const { registerServiceWorkerAfter } = await load();
    const reload = vi.fn();
    await registerServiceWorkerAfter(Promise.resolve(), { reload });

    takeControl(container);
    takeControl(container);

    expect(reload).not.toHaveBeenCalled();
    expect(offers).toEqual([{}]);
  });

  it("reads the page's controller when called, not when the worker is registered", async () => {
    const { container } = fakeWorkerContainer({ controller: null });
    const { registerServiceWorkerAfter } = await load();
    const reload = vi.fn();
    const app = deferred();
    const registered = registerServiceWorkerAfter(app.promise, { reload });

    // Another tab's first install claims this page while its app is loading.
    takeControl(container);
    app.resolve();
    await registered;

    expect(reload).not.toHaveBeenCalled();
    expect(offers).toEqual([]);
  });

  it("hears a takeover that happens before the worker is registered", async () => {
    const { container } = fakeWorkerContainer({ controller: {} });
    const { registerServiceWorkerAfter, pendingServiceWorkerUpdate } =
      await load();
    const reload = vi.fn();
    registerServiceWorkerAfter(deferred().promise, { reload });

    takeControl(container);

    expect(container.register).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(offers).toEqual([{}]);
    expect(pendingServiceWorkerUpdate()).toEqual({});
  });

  it("still reloads nothing when the app failed to load", async () => {
    const { container } = fakeWorkerContainer({ controller: {} });
    const { registerServiceWorkerAfter } = await load();
    const reload = vi.fn();
    await registerServiceWorkerAfter(Promise.reject(new Error("no app")), {
      reload,
    });

    takeControl(container);
    takeControl(container);

    expect(reload).not.toHaveBeenCalled();
  });
});

describe("a worker taking control: the tab whose veteran clicked Reload", () => {
  // A new worker installs behind the one in control and the page offers it.
  async function offeredUpdate({ controller }) {
    const { container, registration } = fakeWorkerContainer({ controller });
    const module = await load();
    const reload = vi.fn();
    await module.registerServiceWorkerAfter(Promise.resolve(), { reload });
    await flush();
    if (!controller) takeControl(container);
    const worker = workerIn("installing");
    registration.installing = worker;
    registration.dispatchEvent(new Event("updatefound"));
    worker.state = "installed";
    worker.dispatchEvent(new Event("statechange"));
    return { container, worker, reload };
  }

  it("reloads exactly once when the new worker takes over", async () => {
    const { container, worker, reload } = await offeredUpdate({
      controller: {},
    });
    expect(offers).toHaveLength(1);

    offers[0].accept();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(reload).not.toHaveBeenCalled();
    takeControl(container, worker);
    takeControl(container, worker);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(offers).toHaveLength(1);
  });

  it("reloads at once in a tab that began with no worker", async () => {
    const { container, worker, reload } = await offeredUpdate({
      controller: null,
    });

    offers[0].accept();
    takeControl(container, worker);

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload for an offer that was never accepted", async () => {
    const { container, worker, reload } = await offeredUpdate({
      controller: {},
    });

    takeControl(container, worker);

    expect(reload).not.toHaveBeenCalled();
    // The accept that came with the first offer is replaced by a plain one.
    expect(offers).toHaveLength(2);
    expect(offers[1]).toEqual({});
  });

  // jsdom has no navigation: it notes the attempt on stderr and carries on,
  // which is all this can show about the default.
  it("reloads the page itself unless given another way to", async () => {
    const { container, registration } = fakeWorkerContainer({ controller: {} });
    const { registerServiceWorkerAfter } = await load();
    registration.waiting = workerIn("installed");
    await registerServiceWorkerAfter(Promise.resolve());
    await flush();

    offers[0].accept();

    expect(() => takeControl(container)).not.toThrow();
  });
});

describe("noticing an update", () => {
  it("offers nothing on a first install, when no worker is in control yet", async () => {
    const { registration } = fakeWorkerContainer({ controller: null });
    const { registerServiceWorkerAfter } = await load();
    await registerServiceWorkerAfter(Promise.resolve());
    await flush();

    const worker = workerIn("installing");
    registration.installing = worker;
    registration.dispatchEvent(new Event("updatefound"));
    worker.state = "installed";
    worker.dispatchEvent(new Event("statechange"));
    registration.installing = null;
    registration.dispatchEvent(new Event("updatefound"));

    expect(offers).toEqual([]);
  });

  // The browser checks for a new worker on navigation, and registration waits
  // for the app to render, so an update can be ahead of the listeners.
  it("offers one that was already waiting when the page loaded", async () => {
    const { registration } = fakeWorkerContainer({ controller: {} });
    const { registerServiceWorkerAfter } = await load();
    registration.waiting = workerIn("installed");

    await registerServiceWorkerAfter(Promise.resolve());
    await flush();

    expect(offers).toHaveLength(1);
    offers[0].accept();
    expect(registration.waiting.postMessage).toHaveBeenCalledWith({
      type: "SKIP_WAITING",
    });
  });

  it("offers one that was still installing, once it has finished", async () => {
    const { registration } = fakeWorkerContainer({ controller: {} });
    const { registerServiceWorkerAfter } = await load();
    const worker = workerIn("installing");
    registration.installing = worker;
    await registerServiceWorkerAfter(Promise.resolve());
    await flush();
    expect(offers).toEqual([]);

    worker.state = "installed";
    worker.dispatchEvent(new Event("statechange"));

    expect(offers).toHaveLength(1);
    offers[0].accept();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  });

  it("offers nothing for a waiting worker when none controls the page", async () => {
    const { registration } = fakeWorkerContainer({ controller: null });
    const { registerServiceWorkerAfter } = await load();
    registration.waiting = workerIn("installed");

    await registerServiceWorkerAfter(Promise.resolve());
    await flush();

    expect(offers).toEqual([]);
  });
});

describe("pendingServiceWorkerUpdate: an offer nobody was listening for", () => {
  it("is null until an offer is made", async () => {
    fakeWorkerContainer({ controller: {} });
    const { registerServiceWorkerAfter, pendingServiceWorkerUpdate } =
      await load();
    await registerServiceWorkerAfter(Promise.resolve());
    await flush();

    expect(pendingServiceWorkerUpdate()).toBeNull();
  });

  it("keeps the offer, accept included, for a listener that attaches later", async () => {
    const { registration } = fakeWorkerContainer({ controller: {} });
    const { registerServiceWorkerAfter, pendingServiceWorkerUpdate } =
      await load();
    registration.waiting = workerIn("installed");
    window.removeEventListener("sw-update-available", recordOffer);

    await registerServiceWorkerAfter(Promise.resolve());
    await flush();

    expect(offers).toEqual([]);
    pendingServiceWorkerUpdate().accept();
    expect(registration.waiting.postMessage).toHaveBeenCalledWith({
      type: "SKIP_WAITING",
    });
  });

  it("is replaced by the plain offer once another tab has taken the update", async () => {
    const { container, registration } = fakeWorkerContainer({ controller: {} });
    const { registerServiceWorkerAfter, pendingServiceWorkerUpdate } =
      await load();
    registration.waiting = workerIn("installed");
    await registerServiceWorkerAfter(Promise.resolve());
    await flush();
    expect(pendingServiceWorkerUpdate().accept).toBeTypeOf("function");

    takeControl(container, registration.waiting);

    expect(pendingServiceWorkerUpdate()).toEqual({});
  });
});
