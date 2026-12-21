/**
 * The "Bug?" link sits in about 20 module headers. Its light variant used to
 * take whatever the header painted behind it (white on amber-500 is 2.2:1), so
 * it carries its own dark fill. WCAG 2.2 AA, both themes.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import ReportBugLink from "../../components/ReportBugLink";
import { contrastOf } from "../helpers/themeContrast";

const HEADERS = ["bg-amber-500", "bg-orange-500", "bg-slate-800"];

describe.each(["light", "dark"])("in the %s theme", (theme) => {
  it.each(HEADERS)("the light variant can be read on %s", (header) => {
    render(
      <div className={header}>
        <ReportBugLink variant="light" moduleName="Test Tool" />
      </div>,
    );
    const button = screen.getByRole("button", { name: /report a bug/i });
    expect(contrastOf(button, theme)).toBeGreaterThanOrEqual(4.5);
  });

  it("the dark variant can be read on a white card", () => {
    render(
      <div className="bg-white dark:bg-gray-800">
        <ReportBugLink variant="dark" moduleName="Test Tool" />
      </div>,
    );
    const button = screen.getByRole("button", { name: /report a bug/i });
    expect(contrastOf(button, theme)).toBeGreaterThanOrEqual(4.5);
  });
});
