/**
 * Minimal Web Locks stand-in: exclusive, first-come-first-served locks by
 * name, held until the callback's promise settles. `owner` tags a request so
 * a test can drop everything a "page" holds or has queued, the way a browser
 * does when that page unloads.
 */
export function createFakeLocks() {
  const queues = new Map();

  function pump(name) {
    const queue = queues.get(name);
    const next = queue?.[0];
    if (!next || next.running) return;
    next.running = true;
    const finish = () => {
      if (queue[0] === next) {
        queue.shift();
        pump(name);
      }
    };
    Promise.resolve()
      .then(() => next.callback({ name, mode: "exclusive" }))
      .then(next.resolve, next.reject)
      .finally(finish);
  }

  function manager(owner) {
    return {
      request(name, callback) {
        return new Promise((resolve, reject) => {
          if (!queues.has(name)) queues.set(name, []);
          queues
            .get(name)
            .push({ owner, callback, resolve, reject, running: false });
          pump(name);
        });
      },
    };
  }

  return {
    manager,
    held: (name) => queues.get(name)?.[0]?.running === true,
    waiting: (name) => Math.max((queues.get(name)?.length ?? 0) - 1, 0),
    releaseOwner(owner) {
      for (const [name, queue] of queues) {
        queues.set(
          name,
          queue.filter((entry) => entry.owner !== owner),
        );
        pump(name);
      }
    },
  };
}
