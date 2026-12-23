/**
 * VIS2-05: every rule reads the veteran's statements, so with none saved the
 * engine has checked nothing and must not report an all-clear.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import ConsistencyEngine from "./ConsistencyEngine";

afterEach(() => {
  localStorage.clear();
  document.body.classList.remove("modal-open");
});

const open = () => render(<ConsistencyEngine onClose={() => {}} />);

describe("Consistency Engine with nothing to check", () => {
  it.each([
    ["an empty packet", {}],
    [
      "ratings and claims but no statement",
      {
        vet_rate_my_ratings: '[{"name":"Knee","rating":10}]',
        vet_rate_saved_claims: '[{"id":"c1","conditionName":"Knee"}]',
      },
    ],
  ])("says so for %s", (_name, stored) => {
    Object.entries(stored).forEach(([k, v]) => localStorage.setItem(k, v));
    open();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(/nothing to check yet: add/i);
    expect(dialog).not.toHaveTextContent(/all clear|internally consistent/i);
  });

  it("still reports the result once there is a statement", () => {
    localStorage.setItem(
      "vet_rate_statements",
      '{"c1":{"condition":"Knee","statement":"My knee hurts."}}',
    );
    open();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(/all clear/i);
    expect(dialog).not.toHaveTextContent(/nothing to check/i);
  });
});
