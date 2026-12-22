import { dispatchToolById } from "../utils/dispatchToolById";
import { nextStepsForDecision } from "../utils/decisionNextSteps";

/**
 * "What to do next" at the end of a decoded letter: one button per step,
 * each opening the app's own tool for that kind of decision. The decoder
 * closes first so the next tool is not stacked behind it.
 */
export default function DecisionNextSteps({ decisionType, onClose }) {
  const steps = nextStepsForDecision(decisionType);
  const open = (toolId) => {
    onClose?.();
    dispatchToolById(toolId);
  };
  return (
    <section
      aria-labelledby="decision-next-steps-heading"
      className="bg-indigo-50 dark:bg-indigo-900/20 rounded-xl p-4 border border-indigo-200 dark:border-indigo-700 min-w-0"
    >
      <h4
        id="decision-next-steps-heading"
        className="font-semibold text-indigo-900 dark:text-indigo-100 mb-3"
      >
        What to do next
      </h4>
      <ul className="space-y-3 list-none p-0">
        {steps.map((step) => (
          <li key={step.toolId} className="min-w-0">
            <button
              type="button"
              onClick={() => open(step.toolId)}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-semibold text-sm text-left break-words"
            >
              Open the {step.label}
            </button>
            <p className="text-sm text-indigo-900 dark:text-indigo-100 mt-1">
              {step.why}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
