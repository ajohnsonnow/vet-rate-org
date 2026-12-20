import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { LanguageProvider } from "../contexts/LanguageContext";
import FirstRunCrisisLink from "./FirstRunCrisisLink";
import ResponsiveModal from "./common/ResponsiveModal";
import QuickExitButton from "./QuickExitButton";

const renderWith = (modalProps) =>
  render(
    <LanguageProvider>
      <FirstRunCrisisLink />
      <ResponsiveModal isOpen onClose={() => {}} title="T" {...modalProps}>
        body
      </ResponsiveModal>
    </LanguageProvider>,
  );

describe("FirstRunCrisisLink", () => {
  it("shows a 988 link while a dialog that asks for it is open", () => {
    renderWith({ crisisLink: true });
    const link = screen.getByTestId("first-run-crisis-link");
    expect(link).toHaveTextContent("988");
  });

  it("dials 988 so it works with no connection, and says to press 1", () => {
    renderWith({ crisisLink: true });
    const link = screen.getByTestId("first-run-crisis-link");
    expect(link).toHaveAttribute("href", "tel:988");
    expect(link).toHaveAttribute(
      "aria-label",
      "Veterans Crisis Line: Call 988, Press 1",
    );
    expect(link).toHaveAttribute("data-safety-control");
  });

  it("keeps the text line and the online chat as links of their own", () => {
    renderWith({ crisisLink: true });
    const text = screen.getByTestId("first-run-crisis-text");
    expect(text).toHaveAttribute("href", "sms:838255");
    expect(text).toHaveTextContent("Text 838255");
    const chat = screen.getByTestId("first-run-crisis-chat");
    expect(chat.getAttribute("href")).toMatch(
      /^https:\/\/www\.veteranscrisisline\.net\//,
    );
    expect(chat).toHaveTextContent("Chat online 24/7");
    expect(text).toHaveAttribute("data-safety-control");
    expect(chat).toHaveAttribute("data-safety-control");
  });

  it("is not shown for an ordinary dialog", () => {
    renderWith({});
    expect(screen.queryByTestId("first-run-crisis-link")).toBeNull();
  });

  it("goes away when the dialog closes", () => {
    const { rerender } = renderWith({ crisisLink: true });
    expect(screen.getByTestId("first-run-crisis-link")).toBeInTheDocument();
    rerender(
      <LanguageProvider>
        <FirstRunCrisisLink />
        <ResponsiveModal isOpen={false} onClose={() => {}} title="T" crisisLink>
          body
        </ResponsiveModal>
      </LanguageProvider>,
    );
    expect(screen.queryByTestId("first-run-crisis-link")).toBeNull();
  });

  it("stays above the tour's popover (z-index 100001) like Quick Exit", () => {
    renderWith({ crisisLink: true });
    expect(
      screen.getByTestId("first-run-crisis-link").closest(".first-run-dock")
        .className,
    ).toContain("z-[100002]");
    render(<QuickExitButton />);
    expect(
      screen.getByRole("button", { name: /quick exit/i }).className,
    ).toContain("z-[100002]");
  });
});
