import { describe, it, expect, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import ClaimNavigator from "./ClaimNavigator";

afterEach(() => {
  localStorage.clear();
  document.body.classList.remove("modal-open");
});

describe("ClaimNavigator", () => {
  it("renders past the loading screen without crashing", async () => {
    render(<ClaimNavigator onClose={() => {}} />);
    expect(await screen.findByText("Claim Navigator")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("shows the empty-state dashboard when there are no stored claims", async () => {
    render(<ClaimNavigator onClose={() => {}} />);
    expect(await screen.findByText("Claim Navigator")).toBeInTheDocument();
    expect(screen.getAllByText(/New Claim/i).length).toBeGreaterThan(0);
  });
});

describe("ClaimNavigator dashboard says only what is true (VIS1-07)", () => {
  const open = async () => {
    render(<ClaimNavigator onClose={() => {}} />);
    await screen.findByText("Claim Navigator");
  };

  it("covers the page behind it completely", async () => {
    await open();
    const classes = screen.getByRole("dialog").className.split(" ");
    expect(classes).toContain("bg-slate-900");
    expect(classes).not.toContain("bg-slate-900/95");
  });

  it("gives the readiness percent that matches its own caption", async () => {
    localStorage.setItem(
      "vet_rate_saved_claims",
      JSON.stringify([{ id: "c1", conditionName: "Tinnitus" }]),
    );
    await open();
    const caption = screen.getByText(/1 of 7 key milestones completed/i);
    expect(caption.parentElement).toHaveTextContent("14%");
  });

  it("shows no coming-soon placeholder", async () => {
    await open();
    expect(screen.getByRole("dialog")).not.toHaveTextContent(
      /coming soon|community insights|reddit-style tips/i,
    );
  });

  it("names the header's icon-only export and import controls", async () => {
    await open();
    expect(
      screen.getByRole("button", { name: "Export Claims" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Import Claims")).toHaveAttribute(
      "type",
      "file",
    );
  });
});
