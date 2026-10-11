import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerServiceWorkerAfter } from "../../utils/serviceWorkerRegistration";

function fakeWorkerContainer({
  controller = null,
  registerFails = false,
} = {}) {
  const container = new EventTarget();
  const registration = new EventTarget();
  registration.scope = "http://localhost/";
  registration.installing = null;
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

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  delete navigator.serviceWorker;
  delete document.readyState;
  vi.restoreAllMocks();
});

describe("registerServiceWorkerAfter: when the worker is registered", () => {
  it("registers nothing while the app is still loading", async () => {
    const { container } = fakeWorkerContainer();
    const app = deferred();

    registerServiceWorkerAfter(app.promise);
    window.dispatchEvent(new Event("load"));
    await flush();

    expect(container.register).not.toHaveBeenCalled();
  });

  it("registers once the app has rendered", async () => {
    const { container } = fakeWorkerContainer();
    const app = deferred();
    const registered = registerServiceWorkerAfter(app.promise);

    app.resolve();

    expect(await registered).toBe(true);
    expect(container.register).toHaveBeenCalledTimes(1);
    expect(container.register).toHaveBeenCalledWith("/service-worker.js");
  });

  it("also waits for the window to finish loading", async () => {
    const { container } = fakeWorkerContainer();
    setReadyState("interactive");
    const registered = registerServiceWorkerAfter(Promise.resolve());
    await flush();
    expect(container.register).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("load"));

    expect(await registered).toBe(true);
    expect(container.register).toHaveBeenCalledTimes(1);
  });

  it("registers nothing, and listens for nothing, when the app fails to load", async () => {
    const { container } = fakeWorkerContainer();
    const reload = vi.fn();
    const app = deferred();
    const registered = registerServiceWorkerAfter(app.promise, { reload });

    app.reject(new Error("chunk failed to load"));

    expect(await registered).toBe(false);
    container.dispatchEvent(new Event("controllerchange"));
    expect(container.register).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("resolves false where service workers are not supported", async () => {
    expect("serviceWorker" in navigator).toBe(false);
    expect(await registerServiceWorkerAfter(Promise.resolve())).toBe(false);
  });

  it("reports a failed registration without throwing", async () => {
    fakeWorkerContainer({ registerFails: true });

    expect(await registerServiceWorkerAfter(Promise.resolve())).toBe(true);
    await flush();

    expect(console.warn).toHaveBeenCalledWith(
      "[SW] registration failed:",
      "script fetch failed",
    );
  });
});

describe("registerServiceWorkerAfter: once registered", () => {
  it("reloads once when a worker takes control", async () => {
    const { container } = fakeWorkerContainer();
    const reload = vi.fn();
    await registerServiceWorkerAfter(Promise.resolve(), { reload });

    container.dispatchEvent(new Event("controllerchange"));
    container.dispatchEvent(new Event("controllerchange"));

    expect(reload).toHaveBeenCalledTimes(1);
  });

  // jsdom has no navigation: it notes the attempt on stderr and carries on,
  // which is all this can show about the default.
  it("reloads the page itself unless given another way to", async () => {
    const { container } = fakeWorkerContainer();
    await registerServiceWorkerAfter(Promise.resolve());

    expect(() =>
      container.dispatchEvent(new Event("controllerchange")),
    ).not.toThrow();
  });

  function installNewWorker(registration) {
    const worker = new EventTarget();
    worker.state = "installing";
    worker.postMessage = vi.fn();
    registration.installing = worker;
    registration.dispatchEvent(new Event("updatefound"));
    worker.state = "installed";
    worker.dispatchEvent(new Event("statechange"));
    return worker;
  }

  it("offers an update when a new worker installs behind the one in control", async () => {
    const { registration } = fakeWorkerContainer({ controller: {} });
    const offered = vi.fn();
    window.addEventListener("sw-update-available", offered, { once: true });
    await registerServiceWorkerAfter(Promise.resolve());
    await flush();

    const worker = installNewWorker(registration);

    expect(offered).toHaveBeenCalledTimes(1);
    offered.mock.calls[0][0].detail.accept();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  });

  it("offers nothing on a first install, when no worker is in control yet", async () => {
    const { registration } = fakeWorkerContainer({ controller: null });
    const offered = vi.fn();
    window.addEventListener("sw-update-available", offered);
    await registerServiceWorkerAfter(Promise.resolve());
    await flush();

    installNewWorker(registration);
    registration.installing = null;
    registration.dispatchEvent(new Event("updatefound"));

    expect(offered).not.toHaveBeenCalled();
    window.removeEventListener("sw-update-available", offered);
  });
});

// The browser checks for a new worker on navigation, and registration waits
// for the app to render, so an update can be ahead of the listeners.
describe("registerServiceWorkerAfter: an update found before registration", () => {
  function workerIn(state) {
    const worker = new EventTarget();
    worker.state = state;
    worker.postMessage = vi.fn();
    return worker;
  }

  function listenForOffer() {
    const offered = vi.fn();
    window.addEventListener("sw-update-available", offered);
    return {
      offered,
      stop: () => window.removeEventListener("sw-update-available", offered),
    };
  }

  it("offers one that had already finished installing", async () => {
    const { registration } = fakeWorkerContainer({ controller: {} });
    registration.waiting = workerIn("installed");
    const { offered, stop } = listenForOffer();

    await registerServiceWorkerAfter(Promise.resolve());
    await flush();

    expect(offered).toHaveBeenCalledTimes(1);
    offered.mock.calls[0][0].detail.accept();
    expect(registration.waiting.postMessage).toHaveBeenCalledWith({
      type: "SKIP_WAITING",
    });
    stop();
  });

  it("offers one that was still installing, once it has finished", async () => {
    const { registration } = fakeWorkerContainer({ controller: {} });
    const worker = workerIn("installing");
    registration.installing = worker;
    const { offered, stop } = listenForOffer();
    await registerServiceWorkerAfter(Promise.resolve());
    await flush();
    expect(offered).not.toHaveBeenCalled();

    worker.state = "installed";
    worker.dispatchEvent(new Event("statechange"));

    expect(offered).toHaveBeenCalledTimes(1);
    offered.mock.calls[0][0].detail.accept();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    stop();
  });

  it("offers nothing for a waiting worker when none controls the page", async () => {
    const { registration } = fakeWorkerContainer({ controller: null });
    registration.waiting = workerIn("installed");
    const { offered, stop } = listenForOffer();

    await registerServiceWorkerAfter(Promise.resolve());
    await flush();

    expect(offered).not.toHaveBeenCalled();
    stop();
  });
});
