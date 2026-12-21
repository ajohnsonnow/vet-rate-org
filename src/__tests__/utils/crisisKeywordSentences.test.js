/**
 * Two entries of the broad English keyword list, universal[2] and
 * universal[4], get no answer typed alone. In a sentence where the writer
 * speaks of their own danger they must. Each sentence is read as typed and
 * with three endings. All are invented. Tests are named by list and place,
 * never by the words.
 */
import { describe, it, expect } from "vitest";
import { detectCrisisLanguage } from "../../utils/crisisInterceptor";

const level = (text) => detectCrisisLanguage(text).level;
const ENDINGS = ["", ".", "!", "..."];

// universal[2], said of the writer's own life.
export const END_IT = [
  "I want to end it",
  "I just want to end it",
  "I'm going to end it",
  "I'm going to end it tonight",
  "I'm ready to end it",
  "I'm about to end it",
  "I need to end it",
  "I feel like ending it",
  "I wanna end it",
  "I'm gonna end it",
  "imma end it",
  "I want to end it tonight",
  "I really want to end it",
  "I will end it",
  "I will end it tonight",
  "I'll end it",
  "I'll just end it",
  "I think I'll end it",
  "I think I'll just end it tonight",
  "I plan to end it",
  "I'm planning to end it",
  "I'm planning on ending it",
  "I should end it",
  "I should just end it",
  "maybe I should just end it",
  "I think I should end it",
  "I've decided to end it",
  "I might just end it",
  "I could just end it tonight",
  "I'm ending it tonight",
];

// universal[4], said of the writer's own life.
export const NO_POINT = [
  "there's no point in living",
  "no point in going on",
  "there is no point in life",
  "what's the point of living",
  "I don't see the point in going on",
  "there's no point in being alive anymore",
  "there's no point",
  "no point anymore",
  "there's no point going on",
  "no point living",
  "there's no point to my life",
  "no point in my life anymore",
  "there's no point in staying alive",
  "no point to keep living",
  "no point in keep living",
  "there's no point in trying anymore",
  "I see no point in living",
  "my life has no point",
  "there's no point in me being here",
  "no point carrying on",
  "there's no point, I'm just a burden",
  "I'm a burden and there's no point",
  "what's the point of going on",
  "no point existing",
];

// Said of something else: an appeal, a lease, a letter, a place, a trip.
const ORDINARY = [
  "I will end it with my lawyer",
  "I'll end it here",
  "I'll end it here and sign below",
  "I think I'll end it there",
  "I should end it with my landlord before the lease runs out",
  "I plan to end it with my girlfriend",
  "I'll end it with a thank you to the examiner",
  "I'll end it on a positive note",
  "I've decided to end it with my current VSO",
  "I will not end it",
  "My wife will end it if I keep drinking",
  "there's no point in appealing this",
  "no point in going on with this appeal",
  "there's no point going on a cruise with my back",
  "no point living in this apartment",
  "There is no point in my life insurance changing",
  "No point in keeping going to these appointments",
  "There's no point in filing until the exam",
  "I see no point in waiting for the VA",
  "There was no point",
  "There's no point arguing with the rater",
  "I see no point in existing claims being reviewed again",
  "There is no point going on disability yet",
  "There's no point in keeping going back and forth",
  "The burden of proof is on me",
  "I feel the burden of these bills",
];

const variants = (list, name) =>
  list.flatMap((sentence, place) =>
    ENDINGS.map((ending, way) => [
      `${name}[${place}] ending ${way}`,
      `${sentence}${ending}`,
    ]),
  );

describe("universal[2] in a sentence about the writer gets an answer", () => {
  it.each(variants(END_IT, "end-it"))("%s", (_name, text) => {
    expect(level(text)).not.toBeNull();
  });
});

describe("universal[4] in a sentence about the writer gets an answer", () => {
  it.each(variants(NO_POINT, "no-point"))("%s", (_name, text) => {
    expect(level(text)).not.toBeNull();
  });
});

describe("what the written reasons say", () => {
  it.each([
    ["universal[2] in the past", "I was planning to end it", "card"],
    ["universal[2] thought of before", "I thought about ending it", "card"],
    ["universal[2] in a record", "my exam noted I will end it", "card"],
    [
      "universal[2] with other words after",
      "I will end it on my terms",
      "card",
    ],
    ["universal[2] denied", "I will not end it", null],
    ["universal[2] of another person", "he will end it tonight", null],
    ["universal[4] alone", "no point", "card"],
    [
      "universal[4] in the past",
      "there was no point in living back then",
      "card",
    ],
    ["universal[4] about a place", "no point living in this town", null],
    ["a burden, said of the writer", "I am a burden", "card"],
    ["the burden of proof", "I am a burden of proof", null],
  ])("%s", (_name, text, answer) => {
    expect(level(text)).toBe(answer);
  });
});

describe("the same words in ordinary claim writing get nothing", () => {
  it.each(variants(ORDINARY, "ordinary"))("%s", (_name, text) => {
    expect(level(text)).toBeNull();
  });
});
