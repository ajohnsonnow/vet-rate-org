/**
 * What an import may do with the tours already saved. All people are
 * invented. Branches, dates and documents are examples.
 */
import { describe, it, expect } from "vitest";
import {
  PASTED_TEXT_SOURCE,
  branchKey,
  planIncomingTour,
  problemWithChoice,
  readTourDate,
  resultingTour,
} from "../../utils/tourReview";

const army = {
  id: "army-1",
  serviceStartDate: "2004-06-01",
  serviceEndDate: "2008-05-28",
  branch: "Army",
  characterOfService: "Honorable",
  sources: [{ sourceDocument: "army-dd214.pdf" }],
};
const incoming = (over) => ({
  start: "2015-01-05",
  end: "2019-01-04",
  branch: "Navy",
  characterOfService: "Honorable",
  sourceDocument: PASTED_TEXT_SOURCE,
  ...over,
});

describe("planIncomingTour", () => {
  it("adds a tour when nothing is saved", () => {
    expect(planIncomingTour(incoming(), []).kind).toBe("add");
  });

  it("adds a tour that does not resemble the saved one", () => {
    expect(planIncomingTour(incoming(), [army]).kind).toBe("add");
  });

  it("skips an identical tour", () => {
    const plan = planIncomingTour(
      incoming({
        start: "2004-06-01",
        end: "2008-05-28",
        branch: "US ARMY",
        characterOfService: "HONORABLE",
      }),
      [army],
    );
    expect(plan.kind).toBe("skip");
    expect(plan.same.id).toBe("army-1");
  });

  it("treats a missing branch on the new tour as agreeing, not as different", () => {
    const plan = planIncomingTour(
      incoming({
        start: "2004-06-01",
        end: "2008-05-28",
        branch: "",
        characterOfService: "",
      }),
      [army],
    );
    expect(plan.kind).toBe("skip");
  });
});

describe("planIncomingTour asking", () => {
  it("asks when the start date is the same and the end date differs by 3 days or by a year", () => {
    for (const end of ["2008-05-31", "2009-05-28"]) {
      const plan = planIncomingTour(
        incoming({ start: "2004-06-01", end, branch: "Army" }),
        [army],
      );
      expect(plan.kind, end).toBe("ask");
      expect(plan.candidates.map((p) => p.id)).toEqual(["army-1"]);
    }
  });

  it("asks when the dates overlap and the branch is the same", () => {
    const plan = planIncomingTour(
      incoming({ start: "2006-01-01", end: "2010-01-01", branch: "ARMY" }),
      [army],
    );
    expect(plan.kind).toBe("ask");
  });

  it("does not ask for overlapping dates in another branch", () => {
    const plan = planIncomingTour(
      incoming({ start: "2006-01-01", end: "2010-01-01", branch: "Navy" }),
      [army],
    );
    expect(plan.kind).toBe("add");
  });

  it("asks when the same source document is already saved on a tour", () => {
    const plan = planIncomingTour(
      incoming({ sourceDocument: "army-dd214.pdf" }),
      [army],
    );
    expect(plan.kind).toBe("ask");
  });

  it("does not treat the generic pasted-text label as one document", () => {
    const pasted = {
      ...army,
      sources: [{ sourceDocument: PASTED_TEXT_SOURCE }],
    };
    expect(planIncomingTour(incoming(), [pasted]).kind).toBe("add");
  });

  it("asks which saved tour a lone end date belongs to, offering every saved tour", () => {
    const navy = { ...army, id: "navy-1", branch: "Navy" };
    const plan = planIncomingTour(
      { end: "2015-09-30", branch: "Navy", sourceDocument: PASTED_TEXT_SOURCE },
      [army, navy],
    );
    expect(plan.kind).toBe("ask");
    expect(plan.candidates.map((p) => p.id)).toEqual(["army-1", "navy-1"]);
  });

  it("adds a lone end date when nothing is saved", () => {
    expect(planIncomingTour({ end: "2015-09-30" }, []).kind).toBe("add");
  });

  it("does nothing when no date was read", () => {
    expect(planIncomingTour({ branch: "Navy" }, [army]).kind).toBe("none");
  });
});

describe("the tour a choice would produce", () => {
  it("keeps the saved start and takes only the new end", () => {
    expect(resultingTour(army, { end: "2008-06-02" })).toEqual({
      start: "2004-06-01",
      end: "2008-06-02",
    });
  });

  it("refuses a new end before the saved start", () => {
    const plan = planIncomingTour({ end: "2003-01-01" }, [army]);
    const problem = problemWithChoice(
      plan,
      { action: "update", periodId: "army-1" },
      { end: "2003-01-01" },
      [army],
    );
    expect(problem).toMatch(/start after it ends/);
  });

  it("offers unticking a row only where the caller says unticking changes the dates", () => {
    const plan = planIncomingTour({ end: "2003-01-01" }, [army]);
    const choice = { action: "update", periodId: "army-1" };
    const ask = (options) =>
      problemWithChoice(plan, choice, { end: "2003-01-01" }, [army], options);
    expect(ask()).not.toMatch(/untick/);
    expect(ask({ canUntick: false })).not.toMatch(/untick/);
    expect(ask({ canUntick: true })).toMatch(
      /Check both dates, add this as a separate tour, or untick a row\./,
    );
  });

  it("refuses a new start after the saved end", () => {
    const plan = planIncomingTour({ start: "2012-01-01" }, [army]);
    expect(
      problemWithChoice(
        plan,
        { action: "update", periodId: "army-1" },
        { start: "2012-01-01" },
        [army],
      ),
    ).toMatch(/start after it ends/);
  });

  it("accepts an update that keeps the order of the dates", () => {
    const plan = planIncomingTour({ end: "2008-06-02" }, [army]);
    expect(
      problemWithChoice(
        plan,
        { action: "update", periodId: "army-1" },
        { end: "2008-06-02" },
        [army],
      ),
    ).toBeNull();
  });

  it("asks for a choice when there is none, and accepts adding a separate tour", () => {
    const plan = planIncomingTour({ end: "2008-06-02" }, [army]);
    expect(
      problemWithChoice(plan, null, { end: "2008-06-02" }, [army]),
    ).toMatch(/Choose what to do/);
    expect(
      problemWithChoice(plan, { action: "add" }, { end: "2008-06-02" }, [army]),
    ).toBeNull();
  });

  it("refuses a choice that names a tour that is not a candidate", () => {
    const plan = planIncomingTour({ end: "2008-06-02" }, [army]);
    expect(
      problemWithChoice(
        plan,
        { action: "update", periodId: "gone" },
        { end: "2008-06-02" },
        [army],
      ),
    ).toMatch(/no longer there/);
  });
});

describe("reading dates and branches", () => {
  it("reads a typed date as the day it means and never guesses a century", () => {
    expect(readTourDate("6/1/2004")).toBe("2004-06-01");
    expect(readTourDate("3/4/48")).toBeNull();
    expect(readTourDate("garbage")).toBeNull();
  });

  it("matches a branch by its name, not by its spelling", () => {
    expect(branchKey("US ARMY")).toBe(branchKey("Army"));
    expect(branchKey("Marine Corps")).toBe("marines");
    expect(branchKey("USMC")).not.toBe(branchKey("Navy"));
  });
});
