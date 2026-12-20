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
    expect(link).toHaveAttribute("href", "https://www.veteranscrisisline.net/");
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
    expect(screen.getByTestId("first-run-crisis-link").className).toContain(
      "z-[100002]",
    );
    render(<QuickExitButton />);
    expect(
      screen.getByRole("button", { name: /quick exit/i }).className,
    ).toContain("z-[100002]");
  });
});
