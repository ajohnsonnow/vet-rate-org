/**
 * Vet-Rate.org - Crisis check for a field that is not sent anywhere
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { useEffect, useRef, useState } from "react";
import CrisisCard from "./CrisisCard";
import { detectCrisisLanguage } from "../utils/crisisInterceptor";
import { openCrisisPage } from "../utils/crisisWatch";

// Long enough that "I want to die" is not read while "I want to diet" is still
// being typed.
const SETTLE_MS = 900;

/**
 * Put next to a text field. Present danger opens the crisis page when it is
 * newly typed: not for words that were there already, and not again on each
 * key after the veteran has gone back. Any other match shows the 988 card.
 */
export default function CrisisWatch({ text, source }) {
  const [atStart] = useState(() => detectCrisisLanguage(text));
  const [level, setLevel] = useState(atStart.level);
  const danger = useRef(atStart.danger);
  const checked = useRef(text);
  const waiting = useRef("");

  useEffect(() => {
    const check = (typed) => {
      const result = detectCrisisLanguage(typed);
      if (result.danger > danger.current) {
        openCrisisPage(result.severity, source);
      }
      danger.current = result.danger;
      checked.current = typed;
      waiting.current = "";
      setLevel(result.level);
    };

    if (!text?.trim()) {
      // A form that was saved quickly is emptied before the wait is over.
      if (waiting.current) check(waiting.current);
      danger.current = 0;
      checked.current = text;
      return undefined;
    }
    if (text === checked.current) {
      waiting.current = "";
      return undefined;
    }
    waiting.current = text;
    const timer = setTimeout(() => check(text), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [text, source]);

  useEffect(
    () => () => {
      if (!waiting.current) return;
      const result = detectCrisisLanguage(waiting.current);
      waiting.current = "";
      if (result.danger > danger.current) {
        openCrisisPage(result.severity, source);
      } else if (result.level) {
        window.dispatchEvent(new CustomEvent("vetrate:crisis-resources"));
      }
    },
    [source],
  );

  return level ? <CrisisCard /> : null;
}
