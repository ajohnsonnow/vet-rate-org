/**
 * Shown in an import review when a service period (tour) read from a
 * document or a paste looks like one already saved. It puts the saved tour
 * and the new one side by side and asks the veteran to choose. Nothing is
 * chosen for them, and a saved tour changes only if they choose to update
 * it.
 */
import { useId } from "react";
import {
  describeTour,
  isEditedByDocument,
  longDay,
  tourFacts,
} from "../utils/tourReview";

const ROWS = [
  ["Start date", (f) => (f.start ? longDay(f.start) : "not given")],
  ["End date", (f) => (f.end ? longDay(f.end) : "not given")],
  ["Branch", (f) => f.branch || "not given"],
  ["Character of service", (f) => f.characterOfService || "not given"],
];

function TourFacts({ title, facts, tone }) {
  return (
    <div className={`min-w-0 rounded-md border p-3 ${tone}`}>
      <p className="text-sm font-semibold text-gray-900 dark:text-white">
        {title}
      </p>
      <dl className="mt-1 space-y-0.5 text-sm text-gray-800 dark:text-gray-200">
        {ROWS.map(([label, read]) => (
          <div key={label} className="flex flex-wrap gap-x-2">
            <dt className="text-gray-600 dark:text-gray-400">{label}:</dt>
            <dd className="min-w-0 break-words">{read(facts)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ChoiceOption({ name, value, checked, onChange, label, children }) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-gray-300 bg-white p-3 dark:border-gray-600 dark:bg-gray-800">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        aria-label={label}
        className="mt-1 h-5 w-5 shrink-0"
      />
      <span className="min-w-0 flex-1 text-sm text-gray-900 dark:text-white">
        <span className="font-semibold">{label}</span>
        {children}
      </span>
    </label>
  );
}

// The details this review ticked that the saved tour has no value for.
function detailsTheSavedTourLacks(plan) {
  const saved = tourFacts(plan.same);
  const lacking = [];
  if (!saved.branch && plan.incoming.branch) lacking.push("branch");
  if (!saved.characterOfService && plan.incoming.characterOfService) {
    lacking.push("character of service");
  }
  return lacking;
}

function FillSentence({ plan }) {
  const lacking = detailsTheSavedTourLacks(plan);
  if (lacking.length === 0) return null;
  const list = lacking.join(" and ");
  if (isEditedByDocument(plan.same)) {
    return ` You updated it from a document earlier, so its missing ${list} will not be filled in.`;
  }
  return plan.same.userEdited
    ? ` You edited it yourself, so its missing ${list} will not be filled in.`
    : ` Its missing ${list} will be filled in from this review. A saved value is never changed.`;
}

export function TourAlreadySaved({ plan }) {
  return (
    <p
      role="status"
      data-testid="tour-already-saved"
      className="mb-6 rounded-lg border border-blue-300 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-700 dark:bg-blue-900/30 dark:text-blue-100"
    >
      This service period ({describeTour(tourFacts(plan.same))}) is already
      saved, so it will not be added again.
      <FillSentence plan={plan} />
    </p>
  );
}

function PanelIntro({ headingId, lone }) {
  return (
    <>
      <h3
        id={headingId}
        className="text-lg font-semibold text-gray-900 dark:text-white"
      >
        {lone
          ? "Which saved service period does this belong to?"
          : "This looks like a service period you already saved"}
      </h3>
      <p className="mt-1 text-sm text-gray-800 dark:text-gray-200">
        {lone
          ? "Only one service date was ticked, so it cannot be matched to a service period by itself. "
          : ""}
        A saved service period changes only if you choose to update it. Choose
        one option to continue.
      </p>
    </>
  );
}

function UpdateOption({ saved, incoming, choice, onChoose, groupName }) {
  return (
    <ChoiceOption
      name={groupName}
      value={saved.id}
      checked={choice?.action === "update" && choice.periodId === saved.id}
      onChange={() => onChoose({ action: "update", periodId: saved.id })}
      label={`Update the saved tour: ${describeTour(tourFacts(saved))}`}
    >
      <span className="mt-2 grid gap-2 sm:grid-cols-2">
        <TourFacts
          title="Saved now"
          facts={tourFacts(saved)}
          tone="border-gray-300 bg-gray-50 dark:border-gray-600 dark:bg-gray-900/30"
        />
        <TourFacts
          title="New, from this review"
          facts={incoming}
          tone="border-indigo-300 bg-indigo-50 dark:border-indigo-600 dark:bg-indigo-900/20"
        />
      </span>
    </ChoiceOption>
  );
}

export default function TourChoicePanel({ plan, choice, onChoose, problem }) {
  const headingId = useId();
  const groupName = useId();
  const lone = !(plan.incoming.start && plan.incoming.end);
  return (
    <section
      aria-labelledby={headingId}
      data-testid="tour-choice-panel"
      className="mb-6 rounded-lg border-2 border-amber-500 bg-amber-50 p-4 dark:border-amber-400 dark:bg-amber-900/20"
    >
      <PanelIntro headingId={headingId} lone={lone} />
      <fieldset className="mt-3 space-y-3">
        <legend className="sr-only">
          What should happen to this service period (
          {describeTour(plan.incoming)})?
        </legend>
        {plan.candidates.map((saved) => (
          <UpdateOption
            key={saved.id}
            saved={saved}
            incoming={plan.incoming}
            choice={choice}
            onChoose={onChoose}
            groupName={groupName}
          />
        ))}
        <ChoiceOption
          name={groupName}
          value="add"
          checked={choice?.action === "add"}
          onChange={() => onChoose({ action: "add" })}
          label={`Add as a separate tour: ${describeTour(plan.incoming)}`}
        >
          <span className="mt-1 block text-gray-700 dark:text-gray-300">
            Your saved service periods stay as they are. This one is added next
            to them.
          </span>
        </ChoiceOption>
      </fieldset>
      {problem && (
        <p
          role="alert"
          tabIndex={-1}
          data-import-problem="true"
          data-testid="tour-choice-problem"
          className="mt-3 text-sm font-medium text-red-700 dark:text-red-300"
        >
          {problem}
        </p>
      )}
    </section>
  );
}
