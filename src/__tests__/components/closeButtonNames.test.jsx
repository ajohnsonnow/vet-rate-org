import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext";
import { ThemeProvider } from "../../contexts/ThemeContext";
import MillionDollarDashboard from "../../components/MillionDollarDashboard";
import TermsOfServicePage from "../../components/TermsOfServicePage";
import PACTActNavigator from "../../components/PACTActNavigator";
import UserManual from "../../components/UserManual";
import { ToastContainer } from "../../components/Toast";
import FeatureLookup from "../../components/FeatureLookup";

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

// Footers have their own visible "Close" text; these are the named icon buttons.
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
