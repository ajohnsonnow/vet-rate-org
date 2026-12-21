/**
 * When a document has several service periods (tours) that need a choice,
 * each panel says which incoming tour it is about, so a screen reader can tell
 * the panels and their "add" options apart. All people and dates are invented.
 */
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import TourChoicePanel, { TourAlreadySaved } from "./TourChoicePanel";

const saved = {
  id: "saved-1",
  serviceStartDate: "2004-04-12",
  serviceEndDate: "2007-01-02",
  branch: "Army",
};

const plan = (start, end) => ({
  kind: "ask",
  incoming: { start, end, branch: "Army" },
  candidates: [saved],
});

describe("TourChoicePanel with more than one tour to choose for", () => {
  it("names the incoming tour in each panel's group and in its add option", () => {
    render(
      <>
        <TourChoicePanel
          plan={plan("2004-04-12", "2008-04-11")}
          choice={null}
          onChoose={() => {}}
        />
        <TourChoicePanel
          plan={plan("2004-04-14", "2005-01-01")}
          choice={null}
          onChoose={() => {}}
        />
      </>,
    );

    const panels = screen.getAllByTestId("tour-choice-panel");
    expect(
      within(panels[0]).getByRole("group", {
        name: /April 12, 2004 to April 11, 2008/,
      }),
    ).toBeTruthy();
    expect(
      within(panels[1]).getByRole("group", {
        name: /April 14, 2004 to January 1, 2005/,
      }),
    ).toBeTruthy();

    const names = screen
      .getAllByRole("radio", { name: /^Add as a separate tour/ })
      .map((radio) => radio.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(2);
    expect(names[0]).toMatch(/April 12, 2004 to April 11, 2008/);
  });
});

describe("TourChoicePanel when the saved tour is already saved", () => {
  const sameDates = (over) => ({
    kind: "skip",
    incoming: {
      start: "2004-04-12",
      end: "2007-01-02",
      branch: "Army",
      characterOfService: "Honorable",
    },
    same: { ...saved, ...over },
  });
  const sentence = (over) => {
    const { unmount } = render(<TourAlreadySaved plan={sameDates(over)} />);
    const text = screen.getByTestId("tour-already-saved").textContent;
    unmount();
    return text;
  };

  it("says the veteran edited a tour only when the veteran did", () => {
    expect(sentence({ userEdited: true })).toMatch(/You edited it yourself/);
  });

  it("does not call a document's update the veteran's own edit, and still does not fill it", () => {
    const text = sentence({ userEdited: true, editedByDocument: true });
    expect(text).not.toMatch(/edited it yourself/);
    expect(text).toMatch(/updated it from a document earlier/);
    expect(text).toMatch(/will not be filled in/);
  });
});
