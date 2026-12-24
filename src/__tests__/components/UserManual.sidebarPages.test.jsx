/**
 * Every Field Manual sidebar entry opens a page of its own, headed with the
 * entry's name. An entry with no page used to show the Home page instead.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import UserManual from "../../components/UserManual";
import { LanguageProvider } from "../../contexts/LanguageContext";
import { ThemeProvider } from "../../contexts/ThemeContext";
import { getTotalToolCount } from "../../data/toolkitData";

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

function renderManual() {
  render(
    <LanguageProvider>
      <ThemeProvider>
        <UserManual onClose={() => {}} />
      </ThemeProvider>
    </LanguageProvider>,
  );
  return screen.getByRole("navigation", { name: "Field Manual sections" });
}

// Plain selectors in the walk: role and text queries over a page this large,
// once per entry, run past the test timeout on a busy machine.
const pageHeading = () => document.querySelector("h1.text-3xl").textContent;

// The label without the icon or the expand arrow.
const labelOf = (button) =>
  (button.querySelector("span span:last-child") ?? button.lastElementChild)
    ?.textContent ?? button.textContent;

// Category labels have no button of their own.
const topButtons = (nav) =>
  [...nav.children]
    .map((row) => row.querySelector(":scope > button"))
    .filter(Boolean);

// Clicks every entry, opening each section so its child entries exist. The
// Home text is noted too: a translated heading can name the entry while the
// body under it is still the Home page.
function walkSidebar(nav) {
  const visited = [];
  const open = (button, label) => {
    fireEvent.click(button);
    visited.push({
      label,
      heading: pageHeading(),
      homeBody: document.body.textContent.includes(
        "comprehensive field manual for",
      ),
    });
  };
  for (const button of topButtons(nav)) {
    const label = labelOf(button);
    if (!button.hasAttribute("aria-expanded")) {
      open(button, label);
      continue;
    }
    if (button.getAttribute("aria-expanded") === "false")
      fireEvent.click(button);
    const [overview, ...children] =
      button.nextElementSibling.querySelectorAll("button");
    open(overview, label);
    for (const child of children) open(child, child.textContent);
  }
  return visited;
}

describe("UserManual sidebar", () => {
  it("opens a page headed with the entry's name for every entry", () => {
    const visited = walkSidebar(renderManual());

    expect(visited.length).toBeGreaterThan(100);
    const wrong = visited.filter(
      ({ label, heading, homeBody }) =>
        heading !== label || homeBody !== (label === "Home"),
    );
    expect(wrong).toEqual([]);
  });

  it("lists no entry twice at the top level", () => {
    const labels = topButtons(renderManual()).map(labelOf);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("states the toolkit's own tool count, with no plus sign", () => {
    renderManual();
    const count = getTotalToolCount();
    expect(screen.getByText(`${count} powerful tools`)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: `${count} Tools at a Glance` }),
    ).toBeInTheDocument();
  });
});
