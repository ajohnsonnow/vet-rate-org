import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import CrisisModal from "./CrisisModal";
import { LanguageProvider } from "../contexts/LanguageContext";
import multilingualTone from "../config/multilingualTone.json";

const messageElement = () =>
  document.querySelector("#crisis-modal-description p");

function renderModal() {
  return render(
    <LanguageProvider>
      <CrisisModal severity="critical" />
    </LanguageProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = "";
});
afterEach(cleanup);

describe("the language the crisis message is marked with", () => {
  it("a saved language that is hidden marks its crisis message with that language and direction", () => {
    localStorage.setItem("vetrate_language", "ar");
    renderModal();
    const message = messageElement();
    expect(message).toHaveTextContent(
      multilingualTone.languages.ar.crisis_message,
    );
    expect(message).toHaveAttribute("lang", "ar");
    expect(message).toHaveAttribute("dir", "rtl");
    expect(document.documentElement.lang).toBe("en");
  });

  it("the rest of the page stays marked English", () => {
    localStorage.setItem("vetrate_language", "ar");
    renderModal();
    expect(screen.getByRole("heading", { level: 1 }).closest("[lang]")).toBe(
      document.documentElement,
    );
  });

  it("an offered language marks its message with that language", () => {
    localStorage.setItem("vetrate_language", "ko");
    renderModal();
    expect(messageElement()).toHaveAttribute("lang", "ko");
  });

  it("English is marked en", () => {
    renderModal();
    expect(messageElement()).toHaveAttribute("lang", "en");
  });
});
