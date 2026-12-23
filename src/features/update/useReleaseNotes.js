import { useState, useEffect } from "react";
import { generateWhatsNewChangelog } from "../../utils/changelogGenerator";

/**
 * The release notes for a version menu, loaded the first time it opens.
 * null while they are on their way.
 */
export function useReleaseNotes(isOpen) {
  const [notes, setNotes] = useState(null);
  useEffect(() => {
    if (!isOpen) return undefined;
    let alive = true;
    const show = (next) => {
      if (alive) setNotes(next);
    };
    Promise.resolve(generateWhatsNewChangelog())
      .then(show)
      .catch((err) => {
        console.warn("Could not load the changelog:", err);
        show({ date: null, changelog: [] });
      });
    return () => {
      alive = false;
    };
  }, [isOpen]);
  return notes;
}
