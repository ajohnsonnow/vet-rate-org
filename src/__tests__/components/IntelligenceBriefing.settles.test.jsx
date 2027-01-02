import { describe, it, expect, vi } from "vitest";
import { Profiler } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import IntelligenceBriefing from "../../components/IntelligenceBriefing";

const DATA = { fullName: "Jane" };

describe("Intelligence Briefing", () => {
  it("settles when it opens with no extracted data", () => {
    let commits = 0;
    // A loop would render without end, so the test stops it by throwing.
    const count = () => {
      commits += 1;
      if (commits > 50) throw new Error("Intelligence Briefing never settles");
    };

    expect(() =>
      render(
        <Profiler id="briefing" onRender={count}>
          <IntelligenceBriefing isOpen onClose={() => {}} />
        </Profiler>,
      ),
    ).not.toThrow();
    expect(commits).toBeLessThan(10);
  });
});

describe("Intelligence Briefing fields", () => {
  it("keeps what the veteran types, and commits it", async () => {
    const onConfirm = vi.fn();
    render(
      <IntelligenceBriefing
        isOpen
        extractedData={DATA}
        onClose={() => {}}
        onConfirm={onConfirm}
      />,
    );
    const name = screen.getByLabelText("Full Name");

    fireEvent.change(name, { target: { value: "Janet" } });

    expect(name).toHaveValue("Janet");
    fireEvent.click(
      screen.getByRole("button", { name: /Commit to My Packet/ }),
    );
    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ fullName: "Janet" }),
      ),
    );
  });
});
