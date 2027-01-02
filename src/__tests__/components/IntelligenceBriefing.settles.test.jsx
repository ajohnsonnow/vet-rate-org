import { describe, it, expect } from "vitest";
import { Profiler } from "react";
import { render } from "@testing-library/react";
import IntelligenceBriefing from "../../components/IntelligenceBriefing";

describe("Intelligence Briefing", () => {
  it("settles when it opens with no extracted data", () => {
    let commits = 0;
    // A loop would render without end, so the test stops it by throwing.
    const count = () => {
      commits += 1;
      if (commits > 50) throw new Error("Intelligence Briefing never settles");
    };

    expect(() =>
      render(
        <Profiler id="briefing" onRender={count}>
          <IntelligenceBriefing isOpen onClose={() => {}} />
        </Profiler>,
      ),
    ).not.toThrow();
    expect(commits).toBeLessThan(10);
  });
});
