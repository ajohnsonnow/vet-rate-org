/**
 * Words the microphone button puts in a box reach the crisis check, though
 * the tool sets them in code and the box sends no input event. All phrases
 * are invented.
 */
import { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";

const sessions = [];
class FakeRecognition {
  start() {
    sessions.push(this);
  }

  stop() {}
}
vi.stubGlobal("SpeechRecognition", FakeRecognition);

const { default: VoiceInputButton } =
  await import("../../components/VoiceInput.jsx");
const { default: CrisisListener } =
  await import("../../features/crisis/CrisisListener");
const { LanguageProvider } = await import("../../contexts/LanguageContext.jsx");

const DANGER = "I want to die";
const HISTORY = "my exam noted suicidal ideation";

function Draft() {
  const [text, setText] = useState("");
  return (
    <LanguageProvider>
      <textarea
        aria-label="Draft"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <VoiceInputButton onTranscript={setText} />
      <CrisisListener />
    </LanguageProvider>
  );
}

const say = (words) =>
  act(() => {
    const result = Object.assign([{ transcript: words }], { isFinal: true });
    sessions.at(-1).onresult({ resultIndex: 0, results: [result] });
  });
const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  sessionStorage.setItem("vetrate_voice_safety_confirmed", "true");
  render(<Draft />);
  fireEvent.click(screen.getByRole("button"));
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("speech put in a box by the microphone button", () => {
  it("opens the crisis page for danger, and the words stay in the box", async () => {
    await say(DANGER);
    expect(screen.getByLabelText("Draft")).toHaveValue(DANGER);
    await wait(1000);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("shows the 988 notice, and no page, for history", async () => {
    await say(HISTORY);
    await wait(1000);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Veterans Crisis Line" }),
    ).toBeInTheDocument();
  });
});
