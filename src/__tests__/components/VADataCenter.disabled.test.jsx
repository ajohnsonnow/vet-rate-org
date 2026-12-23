/**
 * With the VA API switched off, the VA Records view says so in plain words and
 * offers no sign-in that cannot work.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import VADataCenter from "../../components/VADataCenter";
import { VaAuthProvider } from "../../contexts/VaAuthContext";

vi.mock("../../config/vaAuth", async (importOriginal) => ({
  ...(await importOriginal()),
  isVaApiEnabled: () => false,
}));

beforeEach(() => {
  localStorage.clear();
});

const renderTab = () =>
  render(
    <VaAuthProvider>
      <VADataCenter embeddedMode />
    </VaAuthProvider>,
  );

describe("VADataCenter with the VA API off", () => {
  it("shows no sign-in control and no developer text", () => {
    const { container } = renderTab();

    expect(
      screen.getByRole("heading", { name: "VA.gov sign-in is not available" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(
      /VITE_|feature flag|environment|API/,
    );
    expect(screen.getByRole("link", { name: "VA.gov" })).toHaveAttribute(
      "href",
      "https://www.va.gov/my-health/medical-records/download/",
    );
  });

  it("keeps records saved earlier visible and clearable", () => {
    localStorage.setItem(
      "vet_rate_va_records",
      JSON.stringify({ claims: [{ id: "1" }] }),
    );
    renderTab();

    expect(
      screen.getByRole("button", { name: "Clear Saved Data" }),
    ).toBeInTheDocument();
  });
});
