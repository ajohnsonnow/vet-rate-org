import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "../contexts/LanguageContext";
import TacticalCalculator from "./TacticalCalculator";
import { APP_TRANSLATIONS } from "../i18n/translations";
import { saveMyRatings } from "../utils/veteranProfile";
import {
  setupBeforeUnloadWarning,
  removeBeforeUnloadWarning,
} from "../utils/dataPersistence";

afterEach(() => {
  localStorage.clear();
  document.body.classList.remove("modal-open");
});

function renderCalculator(props = {}) {
  return render(
    <LanguageProvider>
      <TacticalCalculator
        onClose={() => {}}
        onReportBug={() => {}}
        capSimulatorResults={[]}
        onClearCapResults={() => {}}
        {...props}
      />
    </LanguageProvider>,
  );
}

describe("TacticalCalculator", () => {
  it("renders without crashing", async () => {
    renderCalculator();
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("lets a veteran add a condition and see it in the list", async () => {
    renderCalculator();
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    const bodyPartSelect = screen.getByLabelText(/body part/i);
    fireEvent.change(bodyPartSelect, { target: { value: "knee" } });

    const addButton = screen.getByRole("button", {
      name: /add to calculator/i,
    });
    fireEvent.click(addButton);

    expect(screen.getAllByText(/knee/i).length).toBeGreaterThan(0);
  });

  it("tells the veteran which sided conditions got no bilateral factor and why", async () => {
    renderCalculator({
      initialConditions: [
        {
          id: "a",
          name: "Condition A",
          rating: 20,
          side: "left",
          bodyPart: "other",
        },
        {
          id: "b",
          name: "Right knee",
          rating: 20,
          side: "right",
          bodyPart: "knee",
        },
      ],
    });
    const notice = await screen.findByRole("status", {
      name: /bilateral factor not applied/i,
    });
    expect(notice).toHaveTextContent("Condition A");
    expect(notice).toHaveTextContent(/arm or a leg condition/i);
    expect(notice).not.toHaveTextContent("Right knee");
  });

  it("shows no bilateral notice when a left and right knee pair up", async () => {
    renderCalculator({
      initialConditions: [
        {
          id: "a",
          name: "Left knee",
          rating: 20,
          side: "left",
          bodyPart: "knee",
        },
        {
          id: "b",
          name: "Right knee",
          rating: 20,
          side: "right",
          bodyPart: "knee",
        },
      ],
    });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: /bilateral factor not applied/i }),
    ).not.toBeInTheDocument();
  });
});

describe("TacticalCalculator My Ratings tab", () => {
  it("shows the bilateral notice for saved ratings, not only on the calculator tab", async () => {
    saveMyRatings([
      { name: "Left knee strain", rating: 10, side: "none", bodyPart: "other" },
      {
        name: "Right knee strain",
        rating: 10,
        side: "none",
        bodyPart: "other",
      },
    ]);
    renderCalculator();
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("tab", { name: /my ratings/i })[0]);
    const notice = await screen.findByRole("status", {
      name: /bilateral factor not applied/i,
    });
    expect(notice).toHaveTextContent("Left knee strain");
    expect(notice).toHaveTextContent("Right knee strain");
    expect(notice).toHaveTextContent(/no side is set/i);
  });
});

describe("TacticalCalculator bilateral strings", () => {
  it.each([
    "bilateralIssuesTitle",
    "bilateralIssueLimbUnknown",
    "bilateralIssueSideUnknown",
    "bilateralIssueSideNotSet",
    "bilateralIssueSideUnspecified",
    "bilateralIssueSeparateEntry",
    "bilateralIssueSingleEvaluation",
    "bilateralIssueNotChecked",
    "bilateralNotApplied",
    "bilateralHint",
    "bilateralExplanation",
    "whatIfBilateralRule",
  ])("%s has text in every locale", (key) => {
    const entry = APP_TRANSLATIONS.tacticalCalc[key];
    for (const locale of ["en", "es", "tl", "vi", "ko"]) {
      expect(entry?.[locale]?.length ?? 0).toBeGreaterThan(10);
    }
  });
});

describe("TacticalCalculator side hint", () => {
  it.each(["bilateralHint", "bilateralExplanation"])(
    "%s states the rule as 38 CFR 4.26(a) does, not as the same condition on both sides",
    (key) => {
      const entry = APP_TRANSLATIONS.tacticalCalc[key];
      expect(entry.en).toContain("each arm, or each leg");
      expect(entry.en).toContain("do not have to be the same condition");
      expect(entry.en).not.toMatch(/same condition on both/i);
      for (const locale of ["es", "tl", "vi", "ko"]) {
        expect(entry[locale]).not.toBe(entry.en);
        expect(entry[locale]).toContain("38 CFR § 4.26");
      }
      expect(entry.es).not.toContain("la misma condición en ambos lados");
    },
  );
});

describe("TacticalCalculator What-If tab", () => {
  it("What-If pairs the proposed condition by its own body part and side", async () => {
    renderCalculator({
      initialConditions: [
        {
          id: "a",
          name: "Left shoulder",
          rating: 20,
          side: "left",
          bodyPart: "shoulder",
        },
      ],
    });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("tab", { name: /what-if/i })[0]);

    expect(
      screen.getByText(/both arms or both legs have a compensable rating/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/bilateral factor boost/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/raw score: 44%/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/body part/i), {
      target: { value: "elbow" },
    });
    fireEvent.change(screen.getByLabelText(/^side$/i), {
      target: { value: "right" },
    });
    expect(screen.getByText(/raw score: 48%/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/body part/i), {
      target: { value: "knee" },
    });
    expect(screen.getByText(/raw score: 44%/i)).toBeInTheDocument();
  });
});

describe("TacticalCalculator bilateral claims follow the calculator result", () => {
  const knee = (id, side) => ({
    id,
    name: `Knee ${id}`,
    rating: 20,
    side,
    bodyPart: "knee",
  });
  const rightShoulder = {
    id: "s",
    name: "Shoulder s",
    rating: 20,
    side: "right",
    bodyPart: "shoulder",
  };
  const BADGE = /bilateral \(/i;
  const WILL_APPLY = /bilateral factor will apply/i;
  const NOT_APPLIED = /no bilateral factor for this condition as entered/i;

  it("shows the side without a bilateral badge when the entry is not in the group", async () => {
    renderCalculator({ initialConditions: [knee("a", "left"), rightShoulder] });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText(BADGE)).not.toBeInTheDocument();
    expect(screen.getByText("Left")).toBeInTheDocument();
    expect(screen.getByText("Right")).toBeInTheDocument();
  });

  it("shows the bilateral badge on entries the calculator grouped", async () => {
    renderCalculator({
      initialConditions: [knee("a", "left"), knee("b", "right")],
    });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getAllByText(BADGE)).toHaveLength(2);
  });

  it("the edit panel claims the factor only while the edited entry is in the group", async () => {
    renderCalculator({
      initialConditions: [knee("a", "left"), knee("b", "right")],
    });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
    expect(await screen.findByText(WILL_APPLY)).toBeInTheDocument();
    expect(screen.queryByText(NOT_APPLIED)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/body part \/ system/i), {
      target: { value: "shoulder" },
    });
    expect(screen.queryByText(WILL_APPLY)).not.toBeInTheDocument();
    expect(screen.getByText(NOT_APPLIED)).toBeInTheDocument();
  });
});

const SAVED = [
  { id: "s1", name: "Left knee", rating: 40, side: "left", bodyPart: "knee" },
  { id: "s2", name: "Tinnitus", rating: 30, side: "none", bodyPart: "other" },
];
const openTab = async (name) => {
  renderCalculator();
  await screen.findByRole("dialog");
  fireEvent.click(screen.getByRole("tab", { name }));
};

describe("tabs agree with each other when ratings are saved (VIS1-05)", () => {
  it("asks to load saved ratings on Paycheck instead of showing $0.00", async () => {
    saveMyRatings(SAVED);
    await openTab(/paycheck/i);
    expect(
      screen.getByText(/load your saved ratings first/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/base rate \(0%\)/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /load now/i }));
    expect(screen.getByRole("tab", { name: /paycheck/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText(/base rate \(60%\)/i)).toBeInTheDocument();
  });

  it("asks the same on What-If instead of projecting from 0%", async () => {
    saveMyRatings(SAVED);
    await openTab(/what-if/i);
    expect(
      screen.getByText(/load your saved ratings first/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/rating change/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /load now/i }));
    expect(screen.getByText(/rating change/i)).toBeInTheDocument();
  });

  // A phone shows only the top of the panel, so the prompt cannot sit under
  // the inputs.
  it.each([
    [/paycheck/i, /your dependents/i],
    [/what-if/i, /what if i got/i],
  ])("puts the prompt above the inputs on %s", async (tab, inputs) => {
    saveMyRatings(SAVED);
    await openTab(tab);
    const prompt = screen.getByText(/load your saved ratings first/i);
    expect(
      prompt.compareDocumentPosition(
        screen.getByRole("heading", { name: inputs }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it.each([
    ["ratings are saved but not loaded", () => saveMyRatings(SAVED)],
    ["nothing is saved", () => {}],
  ])("quotes no dependent amounts while %s", async (_name, arrange) => {
    arrange();
    await openTab(/paycheck/i);
    const dialog = screen.getByRole("dialog");
    expect(dialog).not.toHaveTextContent(/at your rating/i);
    expect(dialog).not.toHaveTextContent(/\/mo/);
    expect(screen.getByRole("checkbox", { name: /married/i })).toBeEnabled();
  });

  it("quotes dependent amounts once ratings are loaded", async () => {
    saveMyRatings(SAVED);
    await openTab(/paycheck/i);
    fireEvent.click(screen.getByRole("button", { name: /load now/i }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/at your rating/i);
  });

  it("keeps Paycheck as it was when nothing is saved", async () => {
    await openTab(/paycheck/i);
    expect(
      screen.queryByText(/load your saved ratings first/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/monthly compensation/i)).toBeInTheDocument();
  });
});

describe("gap analysis and records count (VIS1-05)", () => {
  it("shows no gap analysis while there is nothing to measure", async () => {
    renderCalculator();
    await screen.findByRole("dialog");
    expect(screen.queryByText(/gap analysis/i, { selector: "h4" })).toBeNull();
    expect(screen.queryByText(/gap to/i)).not.toBeInTheDocument();
  });

  it("shows the gap analysis once there is a condition", async () => {
    renderCalculator({ initialConditions: [SAVED[1]] });
    await screen.findByRole("dialog");
    expect(screen.getByText(/gap to 40%/i)).toBeInTheDocument();
  });

  it("says why the records count differs from My Ratings", async () => {
    saveMyRatings(SAVED);
    localStorage.setItem(
      "vet_rate_saved_claims",
      JSON.stringify([
        { id: "c1", conditionName: "Lumbar strain", selectedRating: 20 },
      ]),
    );
    renderCalculator();
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("tab", { name: /calculator/i }));
    expect(
      await screen.findByText(
        /1 rated condition .*not in My Ratings or this list/i,
      ),
    ).toBeInTheDocument();
  });
});

describe("draft of the calculator rows and dependents (FLOW-3)", () => {
  const DRAFT_KEY = "vet_rate_calculator_draft";
  const openCalculator = async () => {
    const view = renderCalculator();
    await screen.findByRole("dialog");
    return view;
  };
  const addKnee = () => {
    fireEvent.change(screen.getByLabelText(/body part/i), {
      target: { value: "knee" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add to calculator/i }));
  };
  const rowCount = (n) =>
    screen.getByText(
      new RegExp(String.raw`your rated conditions \(${n}\)`, "i"),
    );
  const marriedBox = () => screen.getByRole("checkbox", { name: /married/i });

  it("brings back rows and dependents after the calculator is closed", async () => {
    const first = await openCalculator();
    addKnee();
    fireEvent.click(screen.getByRole("tab", { name: /paycheck/i }));
    fireEvent.click(marriedBox());
    first.unmount();

    await openCalculator();
    expect(rowCount(1)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /paycheck/i }));
    expect(marriedBox()).toBeChecked();
  });

  it("deletes the draft when the veteran presses Clear All", async () => {
    const first = await openCalculator();
    addKnee();
    fireEvent.click(screen.getByRole("tab", { name: /paycheck/i }));
    fireEvent.click(marriedBox());
    fireEvent.click(screen.getByRole("tab", { name: /calculator/i }));
    expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /clear all/i }));
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    first.unmount();

    await openCalculator();
    expect(rowCount(0)).toBeInTheDocument();
  });

  it("stores nothing for a calculator nobody has typed into", async () => {
    await openCalculator();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it.each([
    "not json",
    "null",
    "[]",
    '{"conditions":"x","dependents":7}',
    '{"conditions":[null,{"name":{}}],"dependents":{"childrenUnder18":-3}}',
    '{"conditions":[{"name":"ObjRating","rating":{"a":1}}]}',
    '{"conditions":[{"name":"ObjSide","rating":10,"side":{"a":1}}]}',
    '{"conditions":[{"name":"NoRating"},{"name":"Word","rating":"ten"}]}',
  ])("still opens, empty, when the stored draft is %s", async (text) => {
    localStorage.setItem(DRAFT_KEY, text);
    await openCalculator();
    expect(rowCount(0)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /paycheck/i }));
    expect(marriedBox()).not.toBeChecked();
    expect(screen.queryByText("-3")).not.toBeInTheDocument();
  });

  it("does not make the browser ask before leaving, so Quick Exit is never held", async () => {
    setupBeforeUnloadWarning();
    try {
      await openCalculator();
      addKnee();
      expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull();
      const leaving = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(leaving);
      expect(leaving.defaultPrevented).toBe(false);
    } finally {
      removeBeforeUnloadWarning();
    }
  });
});

describe("a draft row the calculator can read", () => {
  it("keeps a row whose rating is a numeric string", async () => {
    localStorage.setItem(
      "vet_rate_calculator_draft",
      '{"conditions":[{"id":"a","name":"Text rating","rating":"20"}]}',
    );
    renderCalculator();
    await screen.findByRole("dialog");
    expect(
      screen.getByText(/your rated conditions \(1\)/i),
    ).toBeInTheDocument();
  });
});
