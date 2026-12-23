/**
 * VIS3-09: What's New shows the release notes for the running version with
 * their date, not a fixed list of old features marked new.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext";
import VersionDropdown from "../../components/VersionDropdown";
import { useUpdateOrchestrator } from "../../features/update/useUpdateOrchestrator";
import changelogData from "../../data/changelog.json";
import { APP_VERSION } from "../../utils/version";

vi.mock("../../utils/updateChecker", () => ({
  startUpdateChecker: () => {},
  stopUpdateChecker: () => {},
  applyUpdate: () => {},
}));

afterEach(() => {
  localStorage.clear();
  document.body.classList.remove("modal-open");
});

const release = changelogData.updates.find((u) => u.version === APP_VERSION);
const RELEASE_DATE = new Date(`${release.date}T00:00:00Z`).toLocaleDateString(
  "en-US",
  { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" },
);
const STALE = /fine-tuned|warrant council|wllama|JUST FIXED|just deployed/i;

function expectRealNotes(container) {
  release.changelog.forEach(({ title }) => {
    expect(container).toHaveTextContent(title);
  });
  expect(container).toHaveTextContent(RELEASE_DATE);
  expect(container).not.toHaveTextContent(STALE);
  expect(container.textContent).not.toMatch(/\bNEW\b/);
}

describe("What's New", () => {
  it("the after-update dialog shows this version's dated notes", async () => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    function Host() {
      return useUpdateOrchestrator().whatsNewModal;
    }
    render(
      <LanguageProvider>
        <Host />
      </LanguageProvider>,
    );
    expectRealNotes(await screen.findByRole("dialog"));
  });

  // The guided tour waits on this flag, and the notes arrive a moment later.
  it("counts as open as soon as it starts loading", async () => {
    localStorage.setItem("vet-rate-tos-accepted", "true");
    const seen = [];
    function Host() {
      const { whatsNewOpen, whatsNewModal } = useUpdateOrchestrator();
      seen.push(whatsNewOpen);
      return whatsNewModal;
    }
    render(
      <LanguageProvider>
        <Host />
      </LanguageProvider>,
    );
    expect(seen.at(-1)).toBe(true);
    await screen.findByRole("dialog");
  });

  it("the header version menu shows the same notes", async () => {
    const { container } = render(<VersionDropdown />);
    fireEvent.click(await screen.findByRole("button", { expanded: false }));
    await screen.findByText(release.changelog[0].title);
    expectRealNotes(container);
  });
});
