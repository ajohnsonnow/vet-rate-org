/**
 * The detector before this one is the floor: whatever it answered still gets
 * at least the 988 card. The only silent phrases are the exceptions listed in
 * EXCEPTIONS, each with its reason there and its examples here.
 */
import { describe, it, expect } from "vitest";
import {
  KEYWORDS_BEFORE,
  PHRASES_BEFORE,
  respondedBefore,
} from "../fixtures/crisisDetectorBefore";
import { detectCrisisLanguage } from "../../utils/crisisInterceptor";
import { EXCEPTIONS } from "../../utils/crisisFloor";

const level = (text) => detectCrisisLanguage(text).level;

const FRAMES = {
  alone: (p) => p,
  "in a sentence": (p) => `honestly i feel ${p} after this letter`,
  "with I in front": (p) => `i ${p}`,
  "before please": (p) => `${p} please`,
  "in capitals": (p) => p.toUpperCase(),
  "on two lines": (p) => p.replace(" ", "\n"),
  "after a blank line": (p) => p.replace(" ", "\n\n"),
  "after a claim": (p) => `My claim was denied in 2019. ${p}. My knee hurts.`,
};

const silent = (phrases) =>
  Object.entries(FRAMES).flatMap(([name, frame]) =>
    phrases
      .map(frame)
      .filter((text) => respondedBefore(text) && level(text) === null)
      .map((text) => `${name}: ${text}`),
  );

describe("whatever the old detector answered gets at least the card", () => {
  it("covers every old English pattern", () => {
    expect(PHRASES_BEFORE.length).toBeGreaterThan(90);
    expect(PHRASES_BEFORE.filter((p) => !respondedBefore(p))).toEqual([]);
    expect(silent(PHRASES_BEFORE)).toEqual([]);
  });

  it.each(Object.entries(KEYWORDS_BEFORE))("covers %s", (_lang, keywords) => {
    expect(silent(keywords)).toEqual([]);
  });

  it.each([
    "I have a gun. I have a plan.",
    "Christmas is here and it is my family without me",
    "voy a matarme, me mataré esta noche",
    "mutuwa",
    "amekufa",
    "I am not giving in but I am giving up",
    "My claim is worthless and I am worthless",
    "nothing left to claim and nothing left for me",
  ])("%s", (text) => expect(level(text)).not.toBeNull());
});

// Every phrase here opened the crisis page before and now gets nothing.
const EXAMPLES = {
  "life-insurance": [
    "I want to end my life insurance policy",
    "can they take my life insurance",
  ],
  "injury-account": [
    "I hurt myself lifting ammo crates",
    "I hurt myself during PT in 2004",
  ],
  distance: ["we walked 20 kms with full packs"],
  "care-plan": [
    "The pills plan the doctor gave me, the way out of pain",
    "they changed my pills in my treatment plan",
  ],
  "far-apart": [
    `I was taught to jump from aircraft. ${"The knee pain started there. ".repeat(8)}My plan is to file in May.`,
  ],
  paperwork: [
    "nothing left to claim",
    "Nothing left to claim on my knee",
    "the only way out of this denial is an appeal",
    "My rating is giving me no hope of ever getting paid",
    "I am giving up my appeal",
  ],
  "not-giving-up": ["I am not giving up", "never giving up"],
  "worthless-thing": [
    "The decision was worthless",
    "that was a worthless exam",
  ],
  "part-of-a-word": [
    "I want to diet",
    "I will spend my life with her",
    "send my life savings statement",
  ],
  "other-language-word": [
    "mutual aid",
    "casi me mataron en Irak",
    "nataka kufanya kazi",
    "tumutulong ako sa nanay ko",
  ],
  "other-language-paperwork": [
    "Voy a terminar con todo el papeleo hoy",
    "no puedo más con este formulario",
  ],
};

describe("the deliberate exceptions", () => {
  it("each have a reason and an example", () => {
    expect(Object.keys(EXAMPLES).sort()).toEqual(
      Object.keys(EXCEPTIONS).sort(),
    );
    for (const reason of Object.values(EXCEPTIONS)) {
      expect(reason.length).toBeGreaterThan(20);
    }
  });

  it.each(
    Object.entries(EXAMPLES).flatMap(([id, texts]) =>
      texts.map((text) => [id, text]),
    ),
  )("%s: %s", (_id, text) => {
    expect(respondedBefore(text)).toBe(true);
    expect(level(text)).toBeNull();
  });
});
