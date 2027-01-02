import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { LanguageProvider } from "../../contexts/LanguageContext";
import { ThemeProvider } from "../../contexts/ThemeContext";
import MillionDollarDashboard from "../../components/MillionDollarDashboard";
import TermsOfServicePage from "../../components/TermsOfServicePage";
import PACTActNavigator from "../../components/PACTActNavigator";
import UserManual from "../../components/UserManual";
import { ToastContainer } from "../../components/Toast";
import FeatureLookup from "../../components/FeatureLookup";
import AboutUs from "../../components/AboutUs";
import CommunityRoadmap from "../../components/CommunityRoadmap";
import LegislativeWatchdog from "../../components/LegislativeWatchdog";
import RedTeam from "../../components/RedTeam";
import StateBenefitHunter from "../../components/StateBenefitHunter";
import SymptomLogger from "../../components/SymptomLogger";
import VAAITransparency from "../../components/VAAITransparency";
import WorkflowGuide from "../../components/WorkflowGuide";
import BackupManager from "../../components/BackupManager";
import IntelligenceBriefing from "../../components/IntelligenceBriefing";
import SimulatorFeedback from "../../components/SimulatorFeedback";

// The PDF library needs DOMMatrix, which jsdom does not have.
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: {},
  version: "0",
  getDocument: vi.fn(),
}));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "" }));

beforeEach(() => {
  localStorage.setItem("vetrate_language", "es");
  vi.stubGlobal("matchMedia", (query) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.body.classList.remove("modal-open");
});

const inSpanish = (ui) =>
  render(
    <ThemeProvider>
      <LanguageProvider>{ui}</LanguageProvider>
    </ThemeProvider>,
  );

// These are the named icon buttons; footers with visible text are below.
const englishCloses = () =>
  document.querySelectorAll('button[aria-label^="Close"]');
describe("close buttons are named in the chosen language", () => {
  it.each([
    ["Million Dollar Dashboard", MillionDollarDashboard],
    ["Terms of Service", TermsOfServicePage],
    ["PACT Act Navigator", PACTActNavigator],
  ])("%s", (_name, Tool) => {
    inSpanish(<Tool onClose={() => {}} />);

    expect(screen.getAllByRole("button", { name: "Cerrar" })).not.toHaveLength(
      0,
    );
    expect(englishCloses()).toHaveLength(0);
  });

  it("names the Field Manual's own close buttons with its translated name", () => {
    inSpanish(<UserManual onClose={() => {}} />);

    expect(
      document.querySelectorAll('button[aria-label="Cerrar Manual"]'),
    ).toHaveLength(2);
    expect(englishCloses()).toHaveLength(0);
  });

  it("names a notification's close button", () => {
    inSpanish(
      <ToastContainer
        toasts={[
          {
            id: 1,
            title: "t",
            message: "m",
            action: { label: "Retry" },
            duration: 0,
          },
        ]}
        onClose={() => {}}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Cerrar", description: "t m" }),
    ).toBeInTheDocument();
  });

  it("keeps a header's close marked, so a pinned Close can still hide it", () => {
    inSpanish(<TermsOfServicePage onClose={() => {}} />);

    const [close] = screen.getAllByRole("button", { name: "Cerrar" });
    expect(close.closest("[data-header-close]")).not.toBeNull();
  });

  it("marks the Feature Lookup header close too", async () => {
    inSpanish(<FeatureLookup onClose={() => {}} />);

    const closes = await screen.findAllByRole("button", { name: "Cerrar" });
    for (const close of closes) {
      expect(close.closest("[data-header-close]")).not.toBeNull();
    }
  });

  it("is still Close where no language is provided", () => {
    render(<TermsOfServicePage onClose={() => {}} />);

    expect(screen.getAllByRole("button", { name: "Close" })).not.toHaveLength(
      0,
    );
  });
});

// A stable object, so a render loop in the briefing (tested on its own) cannot
// hang these tests.
const DATA = {};

const buttonsReading = (text) =>
  screen
    .queryAllByRole("button")
    .filter((button) => button.textContent.trim() === text);

describe("a close button's visible word is in the chosen language", () => {
  it.each([
    ["About Us", AboutUs],
    ["Community Roadmap", CommunityRoadmap],
    ["Legislative Watchdog", LegislativeWatchdog],
    ["Red Team", RedTeam],
    ["State Benefit Hunter", StateBenefitHunter],
    ["Symptom Logger", SymptomLogger],
    ["Terms of Service", TermsOfServicePage],
    ["VA AI Transparency", VAAITransparency],
    ["Workflow Guide", WorkflowGuide],
  ])("%s", (_name, Tool) => {
    inSpanish(<Tool onClose={() => {}} />);

    expect(buttonsReading("Cerrar")).not.toHaveLength(0);
    expect(buttonsReading("Close")).toHaveLength(0);
  });

  it("is still Close where no language is provided", () => {
    render(<TermsOfServicePage onClose={() => {}} />);

    expect(buttonsReading("Close")).toHaveLength(1);
  });

  const result = {
    predictedRating: 10,
    ratingRationale: "r",
    gaps: [],
    actionItems: [],
    warnings: [],
  };
  const press = (name) => fireEvent.click(screen.getByRole("button", { name }));

  it.each([
    [
      "Close Stats",
      "Cerrar estadísticas",
      <BackupManager onClose={() => {}} />,
      () => press("Ver estadísticas de almacenamiento"),
    ],
    [
      "Close this form",
      "Cerrar este formulario",
      <CommunityRoadmap onClose={() => {}} />,
      () => press("Suggest a feature"),
    ],
    [
      "Discard & Close",
      "Descartar y cerrar",
      <IntelligenceBriefing isOpen extractedData={DATA} onClose={() => {}} />,
      () => press("Cancel"),
    ],
    [
      "Close Simulator",
      "Cerrar simulador",
      <SimulatorFeedback result={result} onClose={() => {}} />,
      () => {},
    ],
  ])("%s", (english, spanish, ui, reveal) => {
    inSpanish(ui);
    reveal();

    expect(buttonsReading(spanish)).toHaveLength(1);
    expect(buttonsReading(english)).toHaveLength(0);
  });

  it("keeps the longer labels in English where no language is provided", () => {
    render(<SimulatorFeedback result={result} onClose={() => {}} />);

    expect(buttonsReading("Close Simulator")).toHaveLength(1);
  });
});

describe("the discard warning and the stats button are in the chosen language", () => {
  it("translates the whole discard warning", () => {
    inSpanish(
      <IntelligenceBriefing isOpen extractedData={DATA} onClose={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(
      screen.getByRole("dialog", { name: /¿Descartar los cambios\?/ }),
    ).toBeInTheDocument();
    expect(buttonsReading("Seguir editando")).toHaveLength(1);
    expect(
      screen.getByText(/perderá toda la información extraída/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Keep Editing|Discard Changes/)).toBeNull();
  });

  it("names the storage stats button", () => {
    inSpanish(<BackupManager onClose={() => {}} />);

    expect(buttonsReading("Ver estadísticas de almacenamiento")).toHaveLength(
      1,
    );
    expect(buttonsReading("View Storage Stats")).toHaveLength(0);
  });
});

describe("the source never writes a close button's word as a literal", () => {
  it("is not written as a literal on any button", () => {
    const literalClose =
      />\s*(Close|\{\s*(["'`])Close\2\s*\})\s*(<\/(span|strong|em|b)>\s*)?<\/\w*[Bb]utton>/;
    const literal = ["src/components", "src/features"].flatMap((dir) =>
      readdirSync(path.resolve(process.cwd(), dir), { recursive: true })
        .map(String)
        .filter((file) => file.endsWith(".jsx") && !file.includes(".test."))
        .filter((file) =>
          literalClose.test(
            readFileSync(path.resolve(process.cwd(), dir, file), "utf8"),
          ),
        )
        .map((file) => path.posix.join(dir, file.replaceAll("\\", "/"))),
    );

    expect(literal, "use useCloseLabel() for a visible Close").toEqual([]);
  });
});
