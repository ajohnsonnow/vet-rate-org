/**
 * Pieces moved off the first screen load on first use, show a loading state
 * while their code arrives, and show the app's error message (never a blank
 * screen) when it can't be fetched.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react";

const CHUNK_FAILURE = "Failed to fetch dynamically imported module";

// Hoisted, so they are in place before anything imports the orchestrator; a
// vi.doMock here could lose a race with the import under load and let the
// real WhatsNewModal render. vitest keeps a hoisted factory's module across
// vi.resetModules, so changelog.json reads each test's `changelogFile` when
// the orchestrator uses it; a throw there is the file failing to load.
const whatsNew = vi.hoisted(() => ({ changelogFile: null }));
vi.mock("../../utils/changelogGenerator", () => ({
  generateWhatsNewChangelog: () => ({ changelog: [] }),
}));
vi.mock("../../utils/updateChecker", () => ({
  startUpdateChecker: () => {},
  stopUpdateChecker: () => {},
  applyUpdate: () => {},
}));
vi.mock("../../components/WhatsNewModal", () => ({
  default: ({ changelog }) => (
    <div role="dialog" aria-label="stub">
      {changelog.map((c) => c.title).join(",")}
    </div>
  ),
}));
vi.mock("../../data/changelog.json", () => ({
  get default() {
    return whatsNew.changelogFile();
  },
}));

const loadingStub = () => ({
  default: () => <p role="status">loading stub</p>,
});

let releaseChunk;
const heldChunk = (Component) => {
  const gate = new Promise((resolve) => {
    releaseChunk = resolve;
  });
  return async () => {
    await gate;
    return { default: Component };
  };
};

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.doUnmock("../../components/SecurityProofModal");
  vi.doUnmock("../../components/LoadingBunker");
  vi.doUnmock("../../components/VeteranTranslator");
  vi.doUnmock("../../components/AdminPanel");
  vi.doUnmock("../../contexts/AdminAuthContext");
  vi.doUnmock("../../components/BootCampTour");
  vi.doUnmock("../../components/DisclaimerSplash");
  vi.restoreAllMocks();
});

describe("SecurityBadge proof dialog", () => {
  const renderBadge = async () => {
    vi.doMock("../../components/LoadingBunker", loadingStub);
    const { default: SecurityBadge } =
      await import("../../components/SecurityBadge");
    render(<SecurityBadge />);
    return screen.getByRole("button", { name: /view security proof/i });
  };

  it("loads the dialog on the first press, with a loading state meanwhile", async () => {
    const loaded = vi.fn();
    vi.doMock("../../components/SecurityProofModal", () => {
      loaded();
      return {
        default: () => (
          <div role="dialog" aria-label="stub">
            proof dialog
          </div>
        ),
      };
    });
    const badge = await renderBadge();
    expect(loaded).not.toHaveBeenCalled();

    fireEvent.click(badge);
    expect(screen.getByRole("status")).toHaveTextContent("loading stub");
    expect(await screen.findByRole("dialog")).toHaveTextContent("proof dialog");
    expect(loaded).toHaveBeenCalledTimes(1);
  });

  it("shows the error message, and keeps the badge, when the dialog can't load", async () => {
    vi.doMock("../../components/SecurityProofModal", () => {
      throw new Error(CHUNK_FAILURE);
    });
    const badge = await renderBadge();
    fireEvent.click(badge);

    expect(
      await screen.findByTestId("error-boundary-fallback"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /view security proof/i }),
    ).toBeInTheDocument();
  });
});

describe("LanguageSelector tools", () => {
  const openTranslator = async () => {
    const { default: LanguageSelector } =
      await import("../../components/LanguageSelector");
    const { LanguageProvider } = await import("../../contexts/LanguageContext");
    render(
      <LanguageProvider>
        <LanguageSelector variant="compact" />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /^EN - / }));
    fireEvent.click(screen.getByText("Translator"));
  };

  it("loads the Veteran Translator when it is opened", async () => {
    vi.doMock("../../components/VeteranTranslator", () => ({
      default: ({ isOpen }) =>
        isOpen ? (
          <div role="dialog" aria-label="stub">
            translator
          </div>
        ) : null,
    }));
    await openTranslator();
    expect(await screen.findByRole("dialog")).toHaveTextContent("translator");
  });

  it("shows the error message when the translator can't load", async () => {
    vi.doMock("../../components/VeteranTranslator", () => {
      throw new Error(CHUNK_FAILURE);
    });
    await openTranslator();
    expect(
      await screen.findByTestId("error-boundary-fallback"),
    ).toBeInTheDocument();
  });
});

describe("Admin panel", () => {
  const renderGate = async (auth) => {
    vi.doMock("../../contexts/AdminAuthContext", () => ({
      useAdminAuth: () => auth,
    }));
    vi.doMock("../../components/LoadingBunker", loadingStub);
    const { default: Gate } =
      await import("../../features/modals/AdminPanelWhenOpened");
    const view = render(<Gate />);
    return () => view.rerender(<Gate />);
  };

  it("isn't fetched until a signed-in admin opens it", async () => {
    const loaded = vi.fn();
    vi.doMock("../../components/AdminPanel", () => {
      loaded();
      return {
        default: () => (
          <div role="dialog" aria-label="stub">
            admin panel
          </div>
        ),
      };
    });
    const auth = { showAdminPanel: false, isAuthenticated: true };
    const rerender = await renderGate(auth);
    await act(async () => {});
    expect(loaded).not.toHaveBeenCalled();

    auth.showAdminPanel = true;
    rerender();
    expect(screen.getByRole("status")).toHaveTextContent("loading stub");
    expect(await screen.findByRole("dialog")).toHaveTextContent("admin panel");
    expect(loaded).toHaveBeenCalledTimes(1);
  });
});

describe("Boot Camp tour", () => {
  const renderGate = async () => {
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
    localStorage.setItem("vetrate_affiliation-prompt-seen", "true");
    vi.doMock("../../components/DisclaimerSplash", () => ({
      default: () => <p>splash</p>,
    }));
    const { default: OnboardingGate } =
      await import("../../features/onboarding/OnboardingGate");
    render(<OnboardingGate whatsNewOpen={false} />);
  };

  it("loads after the gate renders, without holding up the screen", async () => {
    vi.doMock("../../components/BootCampTour", () => ({
      default: () => <p>tour loaded</p>,
    }));
    await renderGate();
    expect(screen.getByText("splash")).toBeInTheDocument();
    expect(await screen.findByText("tour loaded")).toBeInTheDocument();
  });

  it("shows nothing in the page, and logs the error, when the tour can't load", async () => {
    vi.doMock("../../components/BootCampTour", () => {
      throw new Error(CHUNK_FAILURE);
    });
    await renderGate();
    const { getConsoleErrors } = await import("../../utils/bugReportUtils");
    await waitFor(() =>
      expect(
        getConsoleErrors().some((e) =>
          e.message.startsWith("[ErrorBoundary:Boot Camp Tour]"),
        ),
      ).toBe(true),
    );
    expect(screen.queryByTestId("error-boundary-fallback")).toBeNull();
    expect(screen.queryByText(/hit a snag/i)).toBeNull();
    expect(screen.getByText("splash")).toBeInTheDocument();
  });

  it("isn't loaded once the tour is completed, until someone restarts it", async () => {
    const loaded = vi.fn();
    vi.doMock("../../components/BootCampTour", async (orig) => {
      loaded();
      return { ...(await orig()), default: () => <p>tour loaded</p> };
    });
    localStorage.setItem("vetrate-tour-completed", "true");
    await renderGate();
    await act(async () => {});
    expect(loaded).not.toHaveBeenCalled();
    expect(screen.queryByText("tour loaded")).toBeNull();

    const { triggerTourRestart } =
      await import("../../components/BootCampTour");
    act(() => triggerTourRestart());
    expect(await screen.findByText("tour loaded")).toBeInTheDocument();
  });
});

describe("What's New fallback changelog", () => {
  const mountOrchestrator = async (changelogModule) => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    whatsNew.changelogFile = changelogModule;
    const { useUpdateOrchestrator } =
      await import("../../features/update/useUpdateOrchestrator");
    const { APP_VERSION } = await import("../../utils/version");
    function Host() {
      return useUpdateOrchestrator().whatsNewModal;
    }
    render(<Host />);
    return APP_VERSION;
  };

  it("loads changelog.json only when the curated list is empty", async () => {
    const { APP_VERSION } = await import("../../utils/version");
    await mountOrchestrator(() => ({
      updates: [
        { version: APP_VERSION, changelog: [{ title: "from the file" }] },
      ],
    }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "from the file",
    );
  });

  it("shows nothing, and does not throw, when changelog.json can't load", async () => {
    await mountOrchestrator(() => {
      throw new Error(CHUNK_FAILURE);
    });
    await waitFor(() =>
      expect(console.warn).toHaveBeenCalledWith(
        "Could not load the changelog:",
        expect.any(Error),
      ),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("VA sign-in routes", () => {
  it("show a loading state, then the page", async () => {
    const hadMatchMedia = "matchMedia" in window;
    window.matchMedia ??= (query) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    });
    vi.doMock("../../config/vaAuth", async (orig) => ({
      ...(await orig()),
      isVaApiEnabled: () => true,
    }));
    vi.doMock(
      "../../auth/VaAuthCallback",
      heldChunk(() => <p>callback</p>),
    );
    const { renderApp } = await import("../../appRoot");
    const container = document.createElement("div");
    document.body.append(container);

    await act(async () => {
      renderApp(container, { isOAuthCallback: true, isSandboxTest: false });
    });
    expect(container.querySelector('[role="status"]')).not.toBeNull();

    await act(async () => releaseChunk());
    await waitFor(() => expect(container.textContent).toContain("callback"));
    vi.doUnmock("../../config/vaAuth");
    vi.doUnmock("../../auth/VaAuthCallback");
    if (!hadMatchMedia) delete window.matchMedia;
  });
});
