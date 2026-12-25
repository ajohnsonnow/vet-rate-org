import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import TermsOfServiceModal from "../../components/TermsOfServiceModal";

describe("the full terms link on the acceptance screen", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("vetrate_disclaimer-acknowledged", "true");
  });

  it("opens a page the site serves, at the address it shows", async () => {
    render(<TermsOfServiceModal />);
    const link = await screen.findByRole("link", { name: /Vet-Rate\.org\// });
    const path = link.getAttribute("href");

    expect(existsSync(join(process.cwd(), "public", path))).toBe(true);
    expect(link.textContent.trim()).toBe(`Vet-Rate.org${path}`);
  });
});
