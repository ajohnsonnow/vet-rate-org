/**
 * The AI status badge's tip ("No AI configured - Click to set up") stayed open
 * at rest whenever the badge held the focus a dialog gave its first control,
 * and its box caught taps meant for the controls under it. The tip is for a
 * hovering pointer and for keyboard focus; it never takes a tap.
 */
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import Tooltip from "../../../components/common/Tooltip.jsx";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe("Tooltip: when it opens, and what it catches", () => {
  it("does not open for focus that is not keyboard focus", async () => {
    render(
      <Tooltip content="No AI configured" placement="bottom">
        <button>badge</button>
      </Tooltip>,
    );
    // fireEvent.focus raises the event without focusing the element, so the
    // button does not match :focus-visible, as for a pointer press.
    fireEvent.focus(screen.getByRole("button", { name: "badge" }));
    await act(() => wait(400));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("opens for keyboard focus", async () => {
    render(
      <Tooltip content="No AI configured" placement="bottom">
        <button>badge</button>
      </Tooltip>,
    );
    act(() => screen.getByRole("button", { name: "badge" }).focus());
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "No AI configured",
    );
  });

  it("opens on hover and lets a tap through to what is under it", async () => {
    render(
      <Tooltip content="No AI configured" placement="bottom">
        <button>badge</button>
      </Tooltip>,
    );
    fireEvent.mouseEnter(screen.getByRole("button", { name: "badge" }));
    const tip = await screen.findByRole("tooltip");
    expect(tip.className).toContain("pointer-events-none");
    expect(tip.className).not.toContain("pointer-events-auto");
  });
});
