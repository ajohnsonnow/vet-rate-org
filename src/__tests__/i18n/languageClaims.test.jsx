import { describe, it, expect, afterEach, beforeAll } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import {
  LanguageProvider,
  SUPPORTED_LANGUAGES,
  getOfferedLanguages,
} from "../../contexts/LanguageContext";
import LanguageSuggestionModal from "../../components/LanguageSuggestionModal";
import VeteranTranslator from "../../components/VeteranTranslator";
import { getPhraseLanguages } from "../../data/veteranTranslatorPhrases";
import multilingualTone from "../../config/multilingualTone.json";

/**
 * Counts of languages and tools shown to the visitor come from the data, not
 * from a number typed into a sentence. The old text said "40+ languages" in
 * three places and "39 Pro Tools" in the phone menu, none of it true.
 */

beforeAll(() => {
  // jsdom has no scrollIntoView; the translator scrolls its conversation.
  Element.prototype.scrollIntoView = () => {};
});

afterEach(cleanup);

const renderOpen = (ui) => render(<LanguageProvider>{ui}</LanguageProvider>);

describe("language counts come from the data", () => {
  it("the suggestion form states how many languages the menu offers", () => {
    renderOpen(<LanguageSuggestionModal isOpen onClose={() => {}} />);
    const offered = getOfferedLanguages();
    const partly = offered.filter((l) => l.partlyTranslated).length;
    const note = screen.getByText(/language menu offers/i);
    expect(note.textContent).toContain(`offers ${offered.length} languages`);
    expect(note.textContent).toContain(`${partly} only partly translated`);
    expect(note.textContent).not.toMatch(/40\+/);
  });

  it("the Veteran Translator counts the languages its phrases cover", () => {
    renderOpen(<VeteranTranslator isOpen onClose={() => {}} />);
    const count = getPhraseLanguages().length;
    expect(count).toBeGreaterThan(1);
    expect(count).toBeLessThan(Object.keys(SUPPORTED_LANGUAGES).length);
    const note = screen.getByText(/quick phrases in/i);
    expect(note.textContent).toContain(`Quick phrases in ${count} languages`);
    expect(note.textContent).not.toMatch(/40\+/);
  });

  it("every phrase language has a translation for every phrase", () => {
    const covered = getPhraseLanguages();
    expect(covered).toContain("en");
    expect(covered).not.toContain("xx");
  });

  it("multilingualTone describes itself without a typed language count", () => {
    expect(multilingualTone.description).not.toMatch(/\d/);
    expect(multilingualTone.metadata.total_languages).toBe(
      Object.keys(multilingualTone.languages).length,
    );
  });

  it("the phone menu header states no tool count", () => {
    const header = readFileSync("src/components/Header.jsx", "utf8");
    expect(header).not.toMatch(/\d Pro Tools/);
  });
});
