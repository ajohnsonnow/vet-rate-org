/**
 * Runs `task` once the page has loaded and the browser is idle, so
 * background downloads never compete with the first screen. Falls back to
 * setTimeout where requestIdleCallback is missing (Safari).
 * Returns a cancel function.
 */
export function afterFirstScreen(task, { timeout = 3000 } = {}) {
  let cancelled = false;
  let idleId = null;
  let timerId = null;

  const run = () => {
    if (!cancelled) task();
  };

  const schedule = () => {
    if (cancelled) return;
    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(run, { timeout });
    } else {
      timerId = window.setTimeout(run, 1);
    }
  };

  if (document.readyState === "complete") {
    schedule();
  } else {
    window.addEventListener("load", schedule, { once: true });
  }

  return () => {
    cancelled = true;
    window.removeEventListener("load", schedule);
    if (idleId !== null) window.cancelIdleCallback?.(idleId);
    if (timerId !== null) window.clearTimeout(timerId);
  };
}
