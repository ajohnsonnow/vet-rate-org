/**
 * Minimal Web Locks stand-in: exclusive and shared locks by name, granted in
 * the order they were asked for and held until the callback's promise
 * settles. A shared request is granted alongside other shared holders; an
 * exclusive one waits until nothing is held, and whatever was asked for after
 * it waits behind it.
 *
 * `owner` tags a request so a test can drop everything a "page" holds or has
 * queued, the way a browser does when that page unloads.
 */
export function createFakeLocks() {
  const locks = new Map();

  function stateOf(name) {
    if (!locks.has(name)) locks.set(name, { held: [], queue: [] });
    return locks.get(name);
  }

  function canGrant(state, request) {
    if (state.held.length === 0) return true;
    return (
      request.mode === "shared" &&
      state.held.every((holder) => holder.mode === "shared")
    );
  }

  function pump(name) {
    const state = stateOf(name);
    while (state.queue.length > 0 && canGrant(state, state.queue[0])) {
      const request = state.queue.shift();
      state.held.push(request);
      const release = () => {
        const index = state.held.indexOf(request);
        if (index !== -1) {
          state.held.splice(index, 1);
          pump(name);
        }
      };
      Promise.resolve()
        .then(() => request.callback({ name, mode: request.mode }))
        .then(request.resolve, request.reject)
        .finally(release);
    }
  }

  function manager(owner) {
    return {
      request(name, optionsOrCallback, maybeCallback) {
        const callback = maybeCallback ?? optionsOrCallback;
        const mode = maybeCallback
          ? (optionsOrCallback.mode ?? "exclusive")
          : "exclusive";
        return new Promise((resolve, reject) => {
          stateOf(name).queue.push({ owner, mode, callback, resolve, reject });
          pump(name);
        });
      },
    };
  }

  return {
    manager,
    held: (name) => stateOf(name).held.length > 0,
    holders: (name) =>
      stateOf(name).held.map(({ owner, mode }) => ({ owner, mode })),
    waiting: (name) => stateOf(name).queue.length,
    releaseOwner(owner) {
      for (const [name, state] of locks) {
        state.held = state.held.filter((request) => request.owner !== owner);
        state.queue = state.queue.filter((request) => request.owner !== owner);
        pump(name);
      }
    },
  };
}
