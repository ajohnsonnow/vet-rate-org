/**
 * CrisisModal closes only through its "I'm safe" button (useFocusTrap is
 * wired with no onEscape - see CrisisModal.jsx's own comment): a single
 * Escape must never close it. But the app-wide triple-Escape panic key is a
 * separate safety system with its own standing requirement (decision (2)):
 * it must ALWAYS work, on every screen, crisis included. Before this fix,
 * safetyRedirect.js's dialog guard trusted any open [role="dialog"/
 * "alertdialog"] to close on its own Escape handler and never re-checked -
 * so a modal that (correctly) never closes on Escape left the panic key
 * permanently swallowed for as long as it stayed open.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, render, screen, fireEvent, within } from "@testing-library/react";
import CrisisModal from "./CrisisModal";
import CrisisListener from "../features/crisis/CrisisListener";
import { CRISIS_RESOURCES } from "../utils/crisisInterceptor";
import { LanguageProvider } from "../contexts/LanguageContext";
import {
  initializePanicKey,
  cleanupPanicKey,
  ESCAPE_THRESHOLD,
} from "../utils/safetyRedirect";

const PANIC_EVENT = "vetrate:panic-triggered";

function renderCrisisModal(props = {}) {
  return render(
    <LanguageProvider>
      <CrisisModal severity="high" {...props} />
    </LanguageProvider>,
  );
}

function pressEscapeOnFocusedElement() {
  fireEvent.keyDown(document.activeElement, {
    key: "Escape",
    bubbles: true,
  });
}

const returnButton = () =>
  screen.getByRole("button", {
    name: "I'm safe, go back to what I was doing",
  });

function openCrisisPage(severity = "critical") {
  act(() => {
    window.dispatchEvent(
      new CustomEvent("vetrate:crisis", { detail: { severity } }),
    );
  });
}

describe("CrisisModal: going back", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("closes on the button, keeps the typed draft and puts the keyboard back in it", () => {
    render(
      <LanguageProvider>
        <textarea aria-label="Draft" defaultValue="" />
        <CrisisListener />
      </LanguageProvider>,
    );
    const draft = screen.getByLabelText("Draft");
    fireEvent.change(draft, { target: { value: "My unfinished statement" } });
    draft.focus();

    openCrisisPage();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(document.activeElement).not.toBe(draft);

    fireEvent.click(returnButton());

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(draft).toHaveValue("My unfinished statement");
    expect(document.activeElement).toBe(draft);
  });

  it("opens again the next time danger is detected", () => {
    render(
      <LanguageProvider>
        <CrisisListener />
      </LanguageProvider>,
    );
    openCrisisPage();
    fireEvent.click(returnButton());
    openCrisisPage("high");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("is reachable with Tab alone, after the crisis contacts", () => {
    renderCrisisModal();
    const dialog = screen.getByRole("alertdialog");
    const controls = [...dialog.querySelectorAll("a[href], button")];
    expect(document.activeElement).toBe(controls[0]);
    expect(controls[0]).toHaveAccessibleName("Call Veterans Crisis Line");
    expect(controls.indexOf(returnButton())).toBe(3);
  });

  it("keeps every way to get help on the page", () => {
    renderCrisisModal();
    const page = within(screen.getByRole("alertdialog"));
    expect(page.getByText("Dial 988, then Press 1")).toBeInTheDocument();
    expect(page.getByText("838255")).toBeInTheDocument();
    expect(page.getByText("VeteransCrisisLine.net")).toBeInTheDocument();
    for (const { tel, display } of CRISIS_RESOURCES.overseas.regions) {
      expect(page.getByRole("link", { name: display })).toHaveAttribute(
        "href",
        tel,
      );
    }
    expect(page.getByText("DSN 988")).toBeInTheDocument();
    expect(
      page.getByRole("link", { name: "VeteransCrisisLine.net/Chat" }),
    ).toHaveAttribute("href", CRISIS_RESOURCES.chat.url);
    expect(page.getByText(/711, then 988/)).toBeInTheDocument();
  });
});

describe("CrisisModal keyboard panic exit", () => {
  let panicSpy;

  beforeEach(() => {
    initializePanicKey();
    panicSpy = vi.fn();
    window.addEventListener(PANIC_EVENT, panicSpy);
  });

  afterEach(() => {
    window.removeEventListener(PANIC_EVENT, panicSpy);
    cleanupPanicKey();
  });

  it("does not dismiss on a single Escape", () => {
    renderCrisisModal();

    pressEscapeOnFocusedElement();

    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(panicSpy).not.toHaveBeenCalled();
  });

  it("triple-Escape still fires the panic redirect while the crisis modal is open and never closes", async () => {
    renderCrisisModal();

    for (let i = 0; i < ESCAPE_THRESHOLD; i++) {
      pressEscapeOnFocusedElement();
      // The dialog-open recount is deferred a tick (safetyRedirect.js) so it
      // sees the true post-dispatch DOM state in every engine, not just the
      // ones that happen to flush synchronously - real timers here, so a
      // real tick has to pass before recordEscapePress runs.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    expect(panicSpy).toHaveBeenCalledTimes(1);
    // The modal itself never closed on Escape; it was the panic key (a separate system) that fired.
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});
