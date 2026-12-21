/**
 * The 988 notice while a tool is open. A tool dialog hides everything outside
 * it from screen readers and keeps Tab inside itself, so the notice has to be
 * in the dialog, and must never take the keyboard, an Escape or the crisis
 * page's place.
 */
import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import CrisisListener from "../../features/crisis/CrisisListener";
import ResponsiveModal from "../../components/common/ResponsiveModal";
import {
  initializePanicKey,
  cleanupPanicKey,
} from "../../utils/safetyRedirect";

const send = (name, detail) =>
  act(() => {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  });
const showNotice = () => send("vetrate:crisis-resources");
const notice = () =>
  screen.queryByRole("region", { name: "Veterans Crisis Line" });
const dismiss = () =>
  screen.getByRole("button", { name: "Dismiss crisis resources" });

function Tool() {
  const [isOpen, setIsOpen] = useState(true);
  return (
    <LanguageProvider>
      <CrisisListener />
      <ResponsiveModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="A tool"
        footer={<button type="button">Next step</button>}
      >
        <textarea aria-label="Draft" />
      </ResponsiveModal>
    </LanguageProvider>
  );
}
const tool = () => screen.getByRole("dialog", { name: "A tool" });

// jsdom draws nothing, so no element has a box. A dialog is drawn unless the
// test says the screen hides it.
const hidden = new Set();
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const boxes = Element.prototype.getClientRects;
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function () {
    return this.matches('[aria-modal="true"]') && !hidden.has(this)
      ? [{}]
      : boxes.call(this);
  });
});
afterEach(() => {
  hidden.clear();
  vi.restoreAllMocks();
});

describe("the 988 notice with a tool open", () => {
  it("sits inside the dialog, after its own controls", async () => {
    render(<Tool />);
    showNotice();
    await waitFor(() => expect(tool()).toContainElement(notice()));
    expect(
      within(notice()).getByRole("link", { name: "Dial 988, then Press 1" }),
    ).toHaveAttribute("href", "tel:988");
    const controls = [...tool().querySelectorAll("button, a[href], textarea")];
    expect(controls.at(-1)).toBe(dismiss());
  });

  it("is announced without taking the keyboard from the draft", async () => {
    render(<Tool />);
    const draft = screen.getByLabelText("Draft");
    draft.focus();
    showNotice();
    const announcement = await within(tool()).findByRole("status");
    expect(announcement).toBeEmptyDOMElement();
    await waitFor(() => expect(announcement).toHaveTextContent(/988/));
    expect(document.activeElement).toBe(draft);
  });

  it("is reached with Tab from inside the trap", async () => {
    render(<Tool />);
    showNotice();
    await waitFor(() => expect(tool()).toContainElement(notice()));
    screen.getByRole("button", { name: "Close dialog" }).focus();
    fireEvent.keyDown(document.activeElement, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(dismiss());
  });

  it("puts the keyboard back where it was when dismissed", async () => {
    render(<Tool />);
    const draft = screen.getByLabelText("Draft");
    draft.focus();
    showNotice();
    await waitFor(() => expect(tool()).toContainElement(notice()));
    act(() => dismiss().focus());
    fireEvent.click(dismiss());
    expect(notice()).not.toBeInTheDocument();
    expect(document.activeElement).toBe(draft);
  });

  it("stays on screen when the tool is closed, and moves into one opened later", async () => {
    const { unmount } = render(<Tool />);
    showNotice();
    await waitFor(() => expect(tool()).toContainElement(notice()));
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    await waitFor(() => expect(notice()).toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    unmount();

    render(
      <LanguageProvider>
        <CrisisListener />
      </LanguageProvider>,
    );
    showNotice();
    expect(notice()).toBeInTheDocument();
    render(
      <ResponsiveModal isOpen onClose={() => {}} title="A tool">
        <p>Opened second</p>
      </ResponsiveModal>,
    );
    await waitFor(() => expect(tool()).toContainElement(notice()));
  });
});

describe("the 988 notice and a dialog the screen hides", () => {
  it("goes to the page, and into the dialog again when the screen shows it", async () => {
    render(<Tool />);
    hidden.add(tool());
    showNotice();
    await waitFor(() => expect(notice()).toBeInTheDocument());
    // Past the announcement, which changes the page 200 ms after it arrives.
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(notice()).toHaveTextContent(/988/);
    expect(tool()).not.toContainElement(notice());

    hidden.clear();
    expect(tool()).not.toContainElement(notice());
    fireEvent(window, new Event("resize"));
    await waitFor(() => expect(tool()).toContainElement(notice()));
  });
});

describe("the 988 notice in a panel that is too short to hold it", () => {
  const boxes = (noticeBottom, panelBottom) =>
    vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function () {
        const foot = this.matches("[data-crisis-help]")
          ? noticeBottom
          : panelBottom;
        return {
          top: foot - 100,
          bottom: foot,
          height: 100,
          left: 0,
          right: 390,
          width: 390,
        };
      });

  it("stays in the panel's flow while it ends inside the panel and the screen", async () => {
    boxes(700, 720);
    render(<Tool />);
    showNotice();
    await waitFor(() => expect(tool()).toContainElement(notice()));
    expect(notice()).toHaveClass("relative");
  });

  it("is fixed to the foot of the screen when it would end below the panel", async () => {
    boxes(990, 828);
    render(<Tool />);
    showNotice();
    await waitFor(() => expect(tool()).toContainElement(notice()));
    expect(notice()).toHaveClass("fixed", "inset-x-0", "bottom-0");
    expect(notice()).not.toHaveClass("relative");
  });
});

describe("the 988 notice in a tour step", () => {
  const Step = () => (
    <LanguageProvider>
      <CrisisListener />
      <div className="driver-popover">
        <button type="button">Next</button>
      </div>
    </LanguageProvider>
  );
  const step = () => document.querySelector(".driver-popover");

  it("stays in the step while it ends inside the step and the screen", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function () {
        const foot = this.matches("[data-crisis-help]") ? 300 : 340;
        return {
          top: foot - 100,
          bottom: foot,
          height: 100,
          left: 0,
          right: 390,
          width: 390,
        };
      },
    );
    render(<Step />);
    showNotice();
    await waitFor(() => expect(step()).toContainElement(notice()));
    expect(notice()).toHaveClass("mt-4");
  });

  it("is fixed to the foot of the screen when the step would not hold it", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function () {
        const foot = this.matches("[data-crisis-help]") ? 409 : 382;
        return {
          top: foot - 100,
          bottom: foot,
          height: 100,
          left: 0,
          right: 390,
          width: 390,
        };
      },
    );
    render(<Step />);
    showNotice();
    await waitFor(() => expect(step()).toContainElement(notice()));
    expect(notice()).toHaveClass("fixed", "inset-x-0", "bottom-0");
    expect(notice()).not.toHaveClass("mt-4");
  });
});

describe("the 988 notice with two dialogs open", () => {
  const Dialogs = ({ first, last }) => (
    <LanguageProvider>
      <CrisisListener />
      <ResponsiveModal isOpen onClose={() => {}} title="First" zIndex={first}>
        <p>First in the page</p>
      </ResponsiveModal>
      <ResponsiveModal isOpen onClose={() => {}} title="Last" zIndex={last}>
        <p>Last in the page</p>
      </ResponsiveModal>
    </LanguageProvider>
  );

  it.each([
    ["the first, painted on top", 80, 50, "First"],
    ["the last, painted on top", 50, 80, "Last"],
    ["the last, on a tie", 50, 50, "Last"],
  ])("goes into %s", async (_, first, last, name) => {
    render(<Dialogs first={first} last={last} />);
    showNotice();
    await waitFor(() =>
      expect(screen.getByRole("dialog", { name })).toContainElement(notice()),
    );
  });
});

describe("the 988 notice and the crisis page", () => {
  it("gives way to the page and comes back after it", async () => {
    render(<Tool />);
    showNotice();
    await waitFor(() => expect(notice()).toBeInTheDocument());
    send("vetrate:crisis", { severity: "high" });
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(notice()).not.toBeInTheDocument();
    showNotice();
    expect(notice()).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^I'm safe, go back/ }));
    await waitFor(() => expect(tool()).toContainElement(notice()));
  });
});

describe("Quick Exit with the 988 notice open", () => {
  const left = vi.fn();
  beforeEach(() => {
    left.mockClear();
    initializePanicKey();
    window.addEventListener("vetrate:panic-triggered", left);
  });
  afterEach(() => {
    window.removeEventListener("vetrate:panic-triggered", left);
    cleanupPanicKey();
  });

  it("still leaves on three Escapes, pressed from the notice itself", async () => {
    render(
      <LanguageProvider>
        <CrisisListener />
      </LanguageProvider>,
    );
    showNotice();
    act(() => dismiss().focus());
    for (let i = 0; i < 3; i++) {
      fireEvent.keyDown(document.activeElement, { key: "Escape" });
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(left).toHaveBeenCalledTimes(1);
  });
});
