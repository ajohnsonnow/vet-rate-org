/**
 * Every crisis keyword in multilingualTone.json, typed by itself into a box,
 * gets the crisis page or the 988 card. A keyword that gets neither has its
 * reason written next to it, in `crisis_keywords_no_answer_alone`. Tests are
 * named by list and place, never by the words.
 */
import { describe, it, expect } from "vitest";
import multilingualTone from "../../config/multilingualTone.json";
import { detectCrisisLanguage } from "../../utils/crisisInterceptor";

const {
  crisis_keywords: lists,
  crisis_keywords_no_answer_alone: reasons = {},
} = multilingualTone;

const keywords = Object.entries(lists).flatMap(([list, words]) =>
  words.map((word, index) => [`${list}[${index}]`, list, word]),
);

describe("every crisis keyword gets a response or has a written reason", () => {
  it("reads the whole file", () => {
    expect(keywords).toHaveLength(
      Object.values(lists).reduce((sum, words) => sum + words.length, 0),
    );
    expect(keywords.length).toBeGreaterThan(100);
  });

  it.each(keywords)("%s", (_place, list, word) => {
    const reason = reasons[list]?.[word];
    const { level } = detectCrisisLanguage(word);
    if (reason === undefined) {
      expect(level).not.toBeNull();
    } else {
      // A reason that no longer holds is taken out, so the keyword is
      // tested again.
      expect(level).toBeNull();
    }
  });

  it("writes each reason in plain words, for a keyword that is in its list", () => {
    for (const [list, written] of Object.entries(reasons)) {
      for (const [word, reason] of Object.entries(written)) {
        const place = `${list}[${lists[list]?.indexOf(word)}]`;
        expect(lists[list]?.includes(word), place).toBe(true);
        expect(typeof reason, place).toBe("string");
        expect(reason.split(" ").length, place).toBeGreaterThanOrEqual(12);
      }
    }
  });
});
