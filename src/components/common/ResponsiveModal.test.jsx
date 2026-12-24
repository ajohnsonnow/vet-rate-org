import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ResponsiveModal from "./ResponsiveModal";
import { LanguageProvider } from "../../contexts/LanguageContext";

afterEach(() => {
  document.body.classList.remove("modal-open");
});

function renderModal(props = {}, children = "content") {
  return render(
    <ResponsiveModal isOpen onClose={() => {}} title="T" {...props}>
      {children}
    </ResponsiveModal>,
  );
}

describe("ResponsiveModal", () => {
  it("renders nothing when closed", () => {
    renderModal({ isOpen: false, title: "Hidden" }, "body");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders a labelled dialog and locks body scroll when open", () => {
    renderModal({ title: "My Title" });
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute(
      "aria-labelledby",
      screen.getByText("My Title").id,
    );
    expect(document.body.classList.contains("modal-open")).toBe(true);
  });

  it("renders footer content", () => {
    renderModal({ footer: <button>Save</button> });
    expect(screen.getByText("Save")).toBeInTheDocument();
  });

  it("calls onClose from the close button, Escape, and backdrop", () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    fireEvent.click(screen.getByLabelText("Close"));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);

    const overlay = screen.getByRole("dialog").parentElement;
    fireEvent.mouseDown(overlay);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("does not close on backdrop when closeOnBackdrop is false", () => {
    const onClose = vi.fn();
    renderModal({ onClose, closeOnBackdrop: false });
    const overlay = screen.getByRole("dialog").parentElement;
    fireEvent.mouseDown(overlay);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("hides the default close button when showClose is false", () => {
    renderModal({ showClose: false });
    expect(screen.queryByLabelText("Close")).toBeNull();
    expect(screen.getByText("T")).toBeInTheDocument();
  });

  it("renders a custom header instead of the default bar and labels via labelledBy", () => {
    renderModal({
      title: undefined,
      labelledBy: "gate-title",
      header: <h2 id="gate-title">Consent Required</h2>,
    });
    expect(screen.queryByLabelText("Close")).toBeNull();
    expect(screen.getByText("Consent Required")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveAttribute(
      "aria-labelledby",
      "gate-title",
    );
  });

  it("ignores Escape and backdrop when dismissable is false", () => {
    const onClose = vi.fn();
    renderModal({ onClose, title: "Gate", dismissable: false });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.mouseDown(screen.getByRole("dialog").parentElement);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("applies the zIndex prop to the overlay", () => {
    renderModal({ zIndex: 100 });
    expect(screen.getByRole("dialog").parentElement).toHaveStyle({
      zIndex: "100",
    });
  });

  it("uses backdropClassName instead of the default scrim when provided", () => {
    renderModal({
      backdropClassName: "bg-gradient-to-br from-va-blue/95 to-green-900/95",
    });
    const overlay = screen.getByRole("dialog").parentElement;
    expect(overlay.className).toContain("from-va-blue/95");
    expect(overlay.className).not.toContain("bg-black/60");
  });
});

describe("ResponsiveModal Escape handling", () => {
  it("keeps Escape for the panic key when closeOnEscape is false, but the X and backdrop still close", () => {
    const onClose = vi.fn();
    renderModal({ onClose, closeOnEscape: false });

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("Close"));
    fireEvent.mouseDown(screen.getByRole("dialog").parentElement);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("ResponsiveModal footer landmark", () => {
  it("does not expose the footer slot as a second contentinfo landmark", () => {
    renderModal({ footer: <button>Save</button> });
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });
});

// At 200% text or on a short screen a tall header scrolls with the content.
// jsdom lays nothing out, so the two sizes that decide that are faked.
const fakeTallHeader = () => {
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(60);
  const real = window.getComputedStyle;
  vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
    const style = real.call(window, el, pseudo);
    if (el.getAttribute?.("role") !== "dialog") return style;
    return new Proxy(style, {
      get: (target, key) => (key === "maxHeight" ? "100px" : target[key]),
    });
  });
};

describe("ResponsiveModal close button when the header scrolls", () => {
  afterEach(() => vi.restoreAllMocks());

  const header = <button aria-label="Close Tool">X</button>;
  const body = () => screen.getByText("content");

  it("has a row of its own outside the scrolling content, and hides the header's", () => {
    fakeTallHeader();
    const onClose = vi.fn();
    renderModal({ title: undefined, header, onClose }, "content");

    const close = screen.getByRole("button", { name: "Close" });
    expect(body().contains(close)).toBe(false);
    expect(close.parentElement.nextElementSibling).toBe(body());
    // By English label and by mark, so a translated close is hidden too.
    expect(body().querySelector("[data-modal-header]").className).toContain(
      "button[aria-label^=Close],button[data-header-close],[data-header-close]_button)]:invisible",
    );
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("adds none, and hides nothing, when the footer already closes", () => {
    fakeTallHeader();
    renderModal(
      { title: undefined, header, footer: <button>Done</button> },
      "content",
    );

    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(body().querySelector("[data-modal-header]").className).not.toContain(
      "invisible",
    );
  });
});

describe("ResponsiveModal close button's name", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem("vetrate_language");
  });

  const renderInSpanish = (props) => {
    localStorage.setItem("vetrate_language", "es");
    render(
      <LanguageProvider>
        <ResponsiveModal isOpen onClose={() => {}} {...props}>
          content
        </ResponsiveModal>
      </LanguageProvider>,
    );
  };

  it("is in the chosen language on the pinned close", async () => {
    fakeTallHeader();
    renderInSpanish({ header: <span>Tool</span> });

    const close = await screen.findByRole("button", { name: "Cerrar" });
    expect(close).toHaveAttribute("data-pinned-close");
  });

  it("is in the chosen language on the title bar's close", async () => {
    renderInSpanish({ title: "T" });

    expect(
      await screen.findByRole("button", { name: "Cerrar" }),
    ).toBeInTheDocument();
  });
});
