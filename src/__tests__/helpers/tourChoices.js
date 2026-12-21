/**
 * The choices a veteran would make in the review for every service period of
 * a document that matches a saved one: "update" the saved tour that starts
 * nearest the new one, or "add" it as a separate tour. Tests that save a second
 * document over a first one use this to answer the review the way the app asks
 * it.
 */
import {
  documentTourItems,
  planFormationTours,
} from "../../utils/formationTours";
import { getServicePeriods } from "../../utils/veteranProfile";

const day = (iso) => Date.parse(`${iso}T00:00:00Z`);

const nearestStart = (candidates, start) =>
  [...candidates].sort(
    (a, b) =>
      Math.abs(day(a.serviceStartDate) - day(start)) -
      Math.abs(day(b.serviceStartDate) - day(start)),
  )[0];

export function choicesFor(fileName, result, action) {
  const planned = planFormationTours(
    documentTourItems(fileName, result),
    getServicePeriods(),
  );
  return Object.fromEntries(
    planned
      .filter((item) => item.plan.kind === "ask")
      .map((item) => [
        item.key,
        action === "add"
          ? { action: "add" }
          : {
              action: "update",
              periodId: nearestStart(
                item.plan.candidates,
                item.plan.incoming.start || item.plan.incoming.end,
              ).id,
            },
      ]),
  );
}
