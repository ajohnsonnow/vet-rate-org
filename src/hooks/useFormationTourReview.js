/**
 * What the veteran decided about each service period (tour) a document read by
 * Muster Call or the C-File Analyzer would write. A tour that matches a saved
 * one needs a choice (update the saved tour, or add a separate one) before the
 * document can be saved; nothing here writes.
 */
import { useMemo, useState } from "react";
import {
  documentTourItems,
  planFormationTours,
  savedTourSnapshot,
} from "../utils/formationTours";
import { problemWithChoice } from "../utils/tourReview";

// A choice belongs to the exact set of saved tours it was made for; when that
// set changes (a typed date now matches a different tour) it starts over.
const signatureOf = (plan) =>
  `${plan.kind}:${(plan.candidates || []).map((p) => p.id).join(",")}`;

// `version` changes when the saved tours may have changed (after a save), so
// the tours are compared with what is saved now.
export default function useFormationTourReview(fileName, result, version = 0) {
  const rawItems = documentTourItems(fileName, result);
  const readKey = JSON.stringify(rawItems.map((item) => item.tour));
  const planned = useMemo(() => {
    const saved = savedTourSnapshot();
    return { saved, items: planFormationTours(rawItems, saved) };
    // rawItems is rebuilt on every render; readKey says when it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readKey, version]);
  const [decisions, setDecisions] = useState({});
  const [problems, setProblems] = useState({});
  const [attempt, setAttempt] = useState(0);

  const items = planned.items.map((item) => {
    const decision = decisions[item.key];
    const choice =
      decision?.signature === signatureOf(item.plan) ? decision.choice : null;
    return { ...item, choice, problem: problems[item.key] ?? null };
  });

  const choose = (key, choice) => {
    const item = planned.items.find((i) => i.key === key);
    if (!item) return;
    setProblems((prev) => ({ ...prev, [key]: null }));
    setDecisions((prev) => ({
      ...prev,
      [key]: { signature: signatureOf(item.plan), choice },
    }));
  };

  // True (with the reason shown beside the tour) when a tour still needs a
  // choice, or the choice cannot be carried out.
  const check = () => {
    const found = {};
    items.forEach((item) => {
      if (item.plan.kind !== "ask") return;
      const problem = problemWithChoice(
        item.plan,
        item.choice,
        item.tour,
        planned.saved,
      );
      if (problem) found[item.key] = problem;
    });
    setProblems(found);
    setAttempt((n) => n + 1);
    return Object.keys(found).length > 0;
  };

  const choices = Object.fromEntries(
    items.filter((item) => item.choice).map((item) => [item.key, item.choice]),
  );

  return { items, choose, check, choices, attempt };
}
