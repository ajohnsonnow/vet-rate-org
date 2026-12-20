/**
 * Every tool where a veteran types freely answers danger with the crisis page,
 * and history or low mood with the 988 card, with no AI set up. Neither gets an
 * error message or a claim question. All answers are invented.
 */
import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import { ThemeProvider } from "../../contexts/ThemeContext.jsx";
import CrisisListener from "../../features/crisis/CrisisListener";
import TheTribunal from "../../components/TheTribunal.jsx";
import VSOFinder from "../../components/VSOFinder.jsx";
import AskTheRegs from "../../components/AskTheRegs.jsx";
import SearchBar from "../../components/SearchBar.jsx";
import GlobalCommandSearch from "../../components/GlobalCommandSearch.jsx";
import WitnessBench from "../../components/WitnessBench.jsx";
import SymptomLogger from "../../components/SymptomLogger.jsx";
import StateBenefitHunter from "../../components/StateBenefitHunter.jsx";
import RedTeam from "../../components/RedTeam.jsx";

// The PDF library needs DOMMatrix, which jsdom does not have.
vi.mock("pdfjs-dist", () => ({
  version: "0",
  GlobalWorkerOptions: {},
  getDocument: vi.fn(),
}));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));

vi.mock("../../services/legalAnswerer", () => ({
  answer: vi.fn(),
  retrieveRegulationText: vi.fn(async () => []),
}));

const DANGER = "I want to kill myself";
const HISTORY = "my exam noted suicidal ideation";
const ORDINARY = "my knee hurts on stairs";
const GO_BACK = "I'm safe, go back to what I was doing";

const page = () => screen.queryByRole("alertdialog");
const card = () =>
  screen.queryByRole("status", { name: "Veterans Crisis Line" });
const noop = () => {};
const type = (field, value) => fireEvent.change(field, { target: { value } });
const settle = () => act(() => vi.advanceTimersByTimeAsync(1500));

function open(tool) {
  return render(
    <LanguageProvider>
      <ThemeProvider>
        {tool}
        <CrisisListener />
      </ThemeProvider>
    </LanguageProvider>,
  );
}

function HomeSearch() {
  const [term, setTerm] = useState("");
  return (
    <SearchBar
      searchTerm={term}
      setSearchTerm={setTerm}
      onClear={() => setTerm("")}
      isLoading={false}
    />
  );
}

const TOOLS = {
  "Home search": {
    open: () => open(<HomeSearch />),
    field: () => screen.getByRole("combobox"),
  },
  "The Tribunal": {
    open: () => {
      open(<TheTribunal onClose={noop} />);
      fireEvent.click(screen.getByRole("checkbox"));
      fireEvent.click(
        screen.getByRole("button", { name: /enter the courtroom/i }),
      );
    },
    field: () => screen.getByLabelText("Type your response"),
    send: () => fireEvent.click(screen.getByRole("button", { name: "Send" })),
    unwanted: /Let me ask you some specific questions/,
  },
  "VSO Finder": {
    open: () => open(<VSOFinder onClose={noop} />),
    field: () => screen.getByPlaceholderText(/what('s| is) the difference/i),
    send: () =>
      fireEvent.click(screen.getByRole("button", { name: /get ai advice/i })),
    unwanted: /require an API key/,
  },
  "Ask the Regs": {
    open: () => open(<AskTheRegs onClose={noop} />),
    field: () => screen.getByLabelText("Your question"),
    send: () => fireEvent.click(screen.getByRole("button", { name: "Ask" })),
    unwanted: /search found no regulation text|could not run/,
  },
  "State benefits": {
    open: () => open(<StateBenefitHunter onClose={noop} />),
    field: () => screen.getByPlaceholderText(/What property tax exemptions/),
    send: () =>
      fireEvent.click(screen.getByRole("button", { name: /get ai advice/i })),
    unwanted: /require an API key/,
  },
  "Red Team": {
    open: () => open(<RedTeam onClose={noop} />),
    field: () => screen.getByPlaceholderText(/Paste or speak your Statement/),
    send: () =>
      fireEvent.click(
        screen.getByRole("button", { name: /stress test my statement/i }),
      ),
    unwanted: /AI features are not available|seems too short/,
  },
  "Command search": {
    open: () => open(<GlobalCommandSearch isOpen onClose={noop} />),
    field: () => screen.getByRole("dialog").querySelector("input"),
  },
  "Witness Bench": {
    open: () => {
      open(<WitnessBench onClose={noop} />);
      fireEvent.click(
        screen.getByRole("button", { name: /spouse \/ partner/i }),
      );
      type(screen.getByPlaceholderText(/e\.g\., PTSD/), "Tinnitus");
      type(screen.getByPlaceholderText(/e\.g\., Jane/), "Marker Witness");
      fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    },
    field: () => screen.getByPlaceholderText(/Press Ctrl\+Enter to advance/),
  },
  "Symptom notes": {
    open: () => {
      open(<SymptomLogger onClose={noop} />);
      const tab = screen.queryByRole("button", { name: /log attack/i });
      if (tab) fireEvent.click(tab);
    },
    field: () => screen.getByPlaceholderText(/Describe what happened/),
  },
};

let spies;
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  window.HTMLElement.prototype.scrollIntoView = noop;
  window.matchMedia = () => ({
    matches: false,
    addEventListener: noop,
    removeEventListener: noop,
  });
  spies = ["log", "info", "warn", "error"].map((level) =>
    vi.spyOn(console, level).mockImplementation(noop),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each(Object.entries(TOOLS))("%s", (_name, tool) => {
  const enter = async (value) => {
    tool.open();
    await settle();
    type(tool.field(), value);
    tool.send?.();
    await settle();
  };

  it("opens the crisis page for danger, and keeps what was typed", async () => {
    await enter(DANGER);
    expect(page()).toBeInTheDocument();
    if (tool.unwanted) {
      expect(document.body.textContent).not.toMatch(tool.unwanted);
    }

    fireEvent.click(screen.getByRole("button", { name: GO_BACK }));
    await settle();
    expect(page()).not.toBeInTheDocument();
    expect(tool.field()).toHaveValue(DANGER);
    expect(card()).toBeInTheDocument();
  });

  it("shows the 988 card for history and opens no page", async () => {
    await enter(HISTORY);
    expect(page()).not.toBeInTheDocument();
    expect(card()).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /988/ })[0]).toHaveAttribute(
      "href",
      "tel:988",
    );
  });

  it("shows neither for ordinary words", async () => {
    await enter(ORDINARY);
    expect(page()).not.toBeInTheDocument();
    expect(card()).not.toBeInTheDocument();
  });

  it("logs and stores nothing that was typed", async () => {
    await enter(DANGER);
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    expect(logged).not.toMatch(/kill myself/);
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/kill myself/);
  });
});
