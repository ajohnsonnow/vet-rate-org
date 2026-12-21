import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

import SearchResultCard from "../../components/SearchResultCard";
import { searchConditions } from "../../services/knowledgeQuery";

afterEach(cleanup);

const cardFor = (term) => {
  const [result] = searchConditions(term);
  render(<SearchResultCard result={result} onSelect={() => {}} />);
  return screen.getByRole("button", { name: /View details for/ });
};

describe("a search card for a condition with no percentages of its own", () => {
  it.each(["CRPS", "RSD", "complex regional pain syndrome"])(
    "%s shows the explanation on the card",
    (term) => {
      const card = cardFor(term);
      expect(card.textContent).toContain("No percentages of its own");
      expect(card.textContent).toContain(
        "(CRPS), also called reflex sympathetic dystrophy (RSD), has no diagnostic code of its own",
      );
      expect(card.textContent).toContain("38 CFR § 4.20");
    },
  );

  it("is announced with the card, whose own label replaces its text", () => {
    const card = cardFor("CRPS");
    expect(card).toHaveAccessibleDescription(
      expect.stringContaining("has no diagnostic code of its own"),
    );
  });

  it("a condition with percentages shows no such note", () => {
    const card = cardFor("tinnitus");
    expect(card.textContent).not.toContain("No percentages of its own");
    expect(card.getAttribute("aria-describedby")).toBeNull();
  });
});
