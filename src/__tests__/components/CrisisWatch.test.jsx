/**
 * When the check beside a text field opens the crisis page, and when it leaves
 * the veteran alone. All phrases are invented.
 */
import { StrictMode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { LanguageProvider } from "../../contexts/LanguageContext.jsx";
import CrisisWatch from "../../components/CrisisWatch.jsx";

const DANGER = "I want to die";
const HISTORY = "my exam noted suicidal ideation";

let opened;
let notices;
const onPage = (event) => opened.push(event.detail.source);
const onNotice = () => notices.push(true);
const card = () =>
  screen.queryByRole("status", { name: "Veterans Crisis Line" });
const field = (text) => (
  <StrictMode>
    <LanguageProvider>
      <CrisisWatch text={text} source="notes" />
    </LanguageProvider>
  </StrictMode>
);
const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  opened = [];
  notices = [];
  window.addEventListener("vetrate:crisis", onPage);
  window.addEventListener("vetrate:crisis-resources", onNotice);
});
afterEach(() => {
  cleanup();
  window.removeEventListener("vetrate:crisis", onPage);
  window.removeEventListener("vetrate:crisis-resources", onNotice);
  vi.useRealTimers();
});

describe("CrisisWatch", () => {
  it("waits for the veteran to stop typing", async () => {
    const { rerender } = render(field(""));
    rerender(field(DANGER));
    await wait(300);
    rerender(field(`${DANGER}t`));
    await wait(2000);
    expect(opened).toEqual([]);
    expect(card()).not.toBeInTheDocument();
  });

  it("opens the page once, not again while the veteran writes on", async () => {
    const { rerender } = render(field(""));
    rerender(field(DANGER));
    await wait(2000);
    expect(opened).toEqual(["notes"]);

    rerender(field(`${DANGER}. My knee hurts too.`));
    await wait(2000);
    expect(opened).toHaveLength(1);
    expect(card()).toBeInTheDocument();

    rerender(
      field(`${DANGER}. My knee hurts too. I have the pills in my hand.`),
    );
    await wait(2000);
    expect(opened).toHaveLength(2);
  });

  it("opens the page again when the words are taken out and typed again", async () => {
    const { rerender } = render(field(""));
    for (const text of [DANGER, "", DANGER]) {
      rerender(field(text));
      await wait(2000);
    }
    expect(opened).toHaveLength(2);
  });

  it("shows the card, not the page, for words that were there already", async () => {
    render(field(DANGER));
    await wait(2000);
    expect(opened).toEqual([]);
    expect(card()).toBeInTheDocument();
  });

  it("still checks a form that is saved and emptied at once", async () => {
    const { rerender } = render(field(""));
    rerender(field(DANGER));
    await wait(100);
    rerender(field(""));
    expect(opened).toEqual(["notes"]);
    expect(card()).toBeInTheDocument();
  });

  it.each([
    ["danger", DANGER, 1, 0],
    ["history", HISTORY, 0, 1],
    ["ordinary words", "my knee hurts", 0, 0],
  ])(
    "still checks %s when the tool closes at once",
    async (_name, text, pages, cards) => {
      const { rerender, unmount } = render(field(""));
      rerender(field(text));
      await wait(100);
      unmount();
      expect(opened).toHaveLength(pages);
      expect(notices).toHaveLength(cards);
    },
  );
});
