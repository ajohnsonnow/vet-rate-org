import { describe, it, expect } from "vitest";
import {
  VET_RATE_APP_CONTEXT,
  buildSystemPrompt,
} from "../../utils/aiSystemPrompts";
import { getTotalToolCount } from "../../data/toolkitData";

// The tool list in the prompt is typed by hand, and naming every tool would
// push the prompt past its size budget (promptBudget.test.js), so while names
// are missing the heading has to say so.
const lines = VET_RATE_APP_CONTEXT.split("\n");
const start = lines.findIndex((line) => /\d{1,4} tools/.test(line));
const end = lines.findIndex((line) => line.includes("Your current role"));
const heading = lines[start];
const listed = lines.slice(start, end).filter((line) => line.startsWith("- "));

describe("the system prompt's tool list", () => {
  it("states the toolkit's own total, in the prompt that is sent", () => {
    expect(heading).toContain(`${getTotalToolCount()} tools`);
    expect(buildSystemPrompt({ task: "general" })).toContain(heading);
  });

  it("says it is not complete exactly while tools are missing from it", () => {
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.length).toBeLessThanOrEqual(getTotalToolCount());
    expect(heading.includes("not complete")).toBe(
      listed.length < getTotalToolCount(),
    );
  });
});
