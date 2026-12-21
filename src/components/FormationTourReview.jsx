/**
 * Shown before a document read by Muster Call or the C-File Analyzer is saved,
 * for each service period (tour) in it that matches one already saved. It is
 * the same choice the DD-214 and My Packet reviews give (TourChoicePanel): a
 * saved tour changes only if the veteran chooses to update it.
 */
import { useEffect, useRef } from "react";
import TourChoicePanel, { TourAlreadySaved } from "./TourChoicePanel";

export default function FormationTourReview({ review }) {
  const container = useRef(null);
  const { attempt } = review;
  const shown = review.items.filter(
    (item) => item.plan.kind === "ask" || item.plan.kind === "skip",
  );

  // A message about a tour that still needs a choice is moved into view and
  // given focus, so it is seen on a phone as well as on a wide screen.
  useEffect(() => {
    if (attempt === 0) return;
    const first = container.current?.querySelector("[data-import-problem]");
    if (!first) return;
    first.focus({ preventScroll: true });
    first.scrollIntoView?.({ block: "center" });
  }, [attempt]);

  if (shown.length === 0) return null;
  return (
    <div ref={container} data-testid="formation-tour-review">
      {shown.map((item) =>
        item.plan.kind === "skip" ? (
          <TourAlreadySaved key={item.key} plan={item.plan} />
        ) : (
          <TourChoicePanel
            key={item.key}
            plan={item.plan}
            choice={item.choice}
            onChoose={(choice) => review.choose(item.key, choice)}
            problem={item.problem}
          />
        ),
      )}
    </div>
  );
}
