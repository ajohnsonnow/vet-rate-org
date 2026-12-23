/**
 * Crisis strings ship in every language and show in the saved language even
 * when that language's file failed and the page fell back to English. The
 * element holding such a string carries the string's own language, so a
 * screen reader reads it in that language and not as English.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { APP_TRANSLATIONS } from "../../i18n/translations";

const KO_FILE = "../../generated/i18n/lang/ko.json";

vi.mock("../../utils/unifiedAIService", async (importOriginal) => ({
  ...(await importOriginal()),
  generateAI: vi.fn(async () => {
    throw new Error("CRISIS_DETECTED");
  }),
}));

let seen = null;
async function renderInKoreanWithoutItsFile(element) {
  vi.doMock(KO_FILE, () => {
    throw new Error("Failed to fetch dynamically imported module");
  });
  localStorage.setItem("vetrate_language", "ko");
  const { LanguageProvider, useLanguage } =
    await import("../../contexts/LanguageContext");
  const { HelperModeProvider } =
    await import("../../contexts/HelperModeContext");
  function Probe() {
    seen = useLanguage();
    return null;
  }
  const Component = await element();
  render(
    <LanguageProvider>
      <HelperModeProvider>
        <Probe />
        <Component />
      </HelperModeProvider>
    </LanguageProvider>,
  );
  await waitFor(() => expect(seen.failedLanguage).toBe("ko"));
  expect(document.documentElement.lang).toBe("en");
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  seen = null;
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.doUnmock(KO_FILE);
  vi.restoreAllMocks();
});

describe("crisis text on an English page whose saved language is Korean", () => {
  it("is marked Korean in the 988 notice, the 988 card and the first-run crisis link, with Quick Exit left in English", async () => {
    await renderInKoreanWithoutItsFile(async () => {
      const { default: CrisisNotice } =
        await import("../../features/crisis/CrisisNotice");
      const { default: CrisisCard } =
        await import("../../components/CrisisCard");
      const { default: FirstRunCrisisLink } =
        await import("../../components/FirstRunCrisisLink");
      const { default: QuickExitButton } =
        await import("../../components/QuickExitButton");
      const { useFirstRunSafetyBar } =
        await import("../../utils/firstRunSafety");
      return function Page() {
        useFirstRunSafetyBar(true);
        return (
          <>
            <QuickExitButton />
            <FirstRunCrisisLink />
            <div data-testid="tool">
              <CrisisCard />
            </div>
            <CrisisNotice onDismiss={() => {}} />
          </>
        );
      };
    });
    const { crisis, header } = APP_TRANSLATIONS;

    const notice = document.querySelector("section[data-crisis-help]");
    expect(notice).toHaveAttribute("lang", "ko");
    expect(notice).toHaveAttribute("dir", "ltr");
    expect(notice).toHaveTextContent(crisis.message.ko);
    const noticeCall = notice.querySelector('a[href^="tel:"]');
    expect(noticeCall.closest("[lang]")).toHaveAttribute("lang", "en");

    const card = screen.getByTestId("tool").firstChild;
    expect(card).toHaveAttribute("lang", "ko");
    expect(card).toHaveTextContent(crisis.message.ko);
    const cardCall = card.querySelector('a[href^="tel:"]');
    expect(cardCall.closest("[lang]")).toHaveAttribute("lang", "en");

    const dock = screen.getByTestId("first-run-crisis-link");
    expect(dock.closest("[lang]")).toHaveAttribute("lang", "ko");
    expect(dock).toHaveTextContent(header.crisisBannerText.ko.split(" | ")[0]);

    const quickExit = screen.getByRole("button", { name: /quick exit/i });
    expect(quickExit.closest("[lang]")).toBe(document.documentElement);
    expect(quickExit).toHaveTextContent("Quick Exit");
  });
});

describe("crisis text in tools on an English page whose saved language is Korean", () => {
  it("is marked Korean in the VA resources crisis banner and crisis line card", async () => {
    await renderInKoreanWithoutItsFile(async () => {
      const { default: VAResources } =
        await import("../../components/VAResources");
      return () => <VAResources onClose={() => {}} />;
    });
    const ko = APP_TRANSLATIONS.vaResources;

    const bannerName = screen.getByText(ko.veteransCrisisLine.ko);
    expect(bannerName).toHaveAttribute("lang", "ko");
    expect(bannerName).toHaveAttribute("dir", "ltr");
    expect(screen.getByText(ko.dialPress1.ko)).toHaveAttribute("lang", "ko");
    expect(
      screen.getByText(ko.mentalHealthDesc.ko).closest("[lang]"),
    ).toHaveAttribute("lang", "ko");
    expect(screen.getByText(ko.mentalHealthPTSD.en).closest("[lang]")).toBe(
      document.documentElement,
    );
  });

  it("is marked Korean in the assistant's reply to a crisis stop", async () => {
    await renderInKoreanWithoutItsFile(async () => {
      const { default: AIAssistant } =
        await import("../../components/AIAssistant");
      return () => <AIAssistant currentTool="Home" onClose={() => {}} />;
    });
    const box = await screen.findByPlaceholderText(/Ask me anything/i);
    fireEvent.change(box, { target: { value: "A question" } });
    fireEvent.click(screen.getByRole("button", { name: /send/i }));

    const [, callLine] =
      APP_TRANSLATIONS.aiAssistant.errorCrisis.ko.match(/\*\*(.+?)\*\*/);
    const reply = await screen.findByText(callLine);
    expect(reply.closest("[lang]")).toHaveAttribute("lang", "ko");
    expect(reply.closest("[lang]")).toHaveAttribute("dir", "ltr");
    expect(screen.getByText("A question").closest("[lang]")).toBe(
      document.documentElement,
    );
  });
});
