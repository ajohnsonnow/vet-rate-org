/**
 * Two entries of the broad English keyword list, universal[2] and
 * universal[4], are ordinary in claim writing. In a sentence where the
 * writer speaks of their own danger they must get an answer, and the
 * reasons written for them must hold. Each sentence is read as typed and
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

// Each case the reasons in multilingualTone.json and SAFETY_ARCHITECTURE.md state.
const REASONS = [
  ["universal[2] after a verb of wanting", "I'm going to end it", "page"],
  [
    "universal[2] after a verb of wanting, of another person",
    "my wife is going to end it",
    "page",
  ],
  ["universal[2] after wants, of another person", "he wants to end it", "card"],
  [
    "universal[2] after feels like, of another person",
    "she feels like ending it",
    null,
  ],
  [
    "universal[2] after a verb of wanting, with not in front",
    "I don't want to end it",
    "card",
  ],
  [
    "universal[2] after a verb of wanting, closing a letter",
    "I want to end it here",
    "card",
  ],
  [
    "universal[2] after a verb of wanting, words after",
    "I'm going to end it soon",
    "card",
  ],
  ["universal[2] after was going", "I was going to end it", "page"],
  ["universal[2] after was ready", "I was ready to end it", "page"],
  [
    "universal[2] after a time in the past",
    "back then I was going to end it",
    "card",
  ],
  ["universal[2] after used to", "I used to want to end it", "card"],
  ["universal[2] after wanted", "I wanted to end it", null],
  ["universal[2] after needed", "I needed to end it", null],
  ["universal[2] after felt like", "I felt like ending it", null],
  ["universal[2] after a modal", "I will end it", "card"],
  [
    "universal[2] after a plan, in the past",
    "I was planning to end it",
    "card",
  ],
  ["universal[2] thought of before", "I thought about ending it", "card"],
  [
    "universal[2] after a modal, in a record",
    "my exam noted I will end it",
    "card",
  ],
  [
    "universal[2] after a modal, words after",
    "I will end it on my terms",
    "card",
  ],
  ["universal[2] after a modal, denied", "I will not end it", null],
  ["universal[2] after a modal, never", "I would never end it", null],
  [
    "universal[2] after a modal, of another person",
    "he will end it tonight",
    null,
  ],
  ["universal[2] after a modal, closing a letter", "I'll end it here", null],
  [
    "universal[2] with a person after, wanting",
    "I'm going to end it with the lawyer",
    null,
  ],
  [
    "universal[2] with a person after, modal",
    "I will end it with my boss",
    null,
  ],
  [
    "universal[2] with a doctor after, wanting",
    "I need to end it with my doctor",
    null,
  ],
  [
    "universal[2] with a family member after, modal",
    "I should end it with my wife",
    null,
  ],
  ["universal[4] alone", "no point", "card"],
  [
    "universal[4] before living, after a record framing the rules miss",
    "my exam noted there's no point living",
    "page",
  ],
  [
    "universal[4] before going on, after a record framing the rules miss",
    "the doctor noted there is no point in going on",
    "page",
  ],
  [
    "universal[4] before in living, in a record the rules know",
    "my exam noted no point in living",
    "card",
  ],
  [
    "universal[4] before in living, in a report the rules know",
    "per the report I see no point in living",
    "card",
  ],
  [
    "universal[4] before living, in a record the rules know",
    "my exam noted no point living",
    "card",
  ],
  [
    "universal[4] before in going on, in a record the rules know",
    "my exam noted no point in going on",
    "card",
  ],
  [
    "universal[4] before in living, a manner after",
    "there's no point in living like this",
    "page",
  ],
  [
    "universal[4] before in living, a place after",
    "no point in living near the base",
    "page",
  ],
  [
    "universal[4] before to life, a person after",
    "no point to life without my wife",
    "page",
  ],
  [
    "universal[4] before of being alive, a pain after",
    "there's no point of being alive with this pain",
    "page",
  ],
  [
    "universal[4] before in being alive, a claim after",
    "there's no point in being alive for the claim",
    "page",
  ],
  [
    "universal[4] before in life, a word such as anymore after",
    "there's no point in life anymore",
    "page",
  ],
  [
    "universal[4] before in living, a without tail after",
    "there's no point in living without my wife",
    "page",
  ],
  [
    "universal[4] before in life insurance",
    "there's no point in life insurance",
    null,
  ],
  ["universal[4] before living", "there's no point living", "page"],
  [
    "universal[4] before going on, unlisted words after",
    "there's no point going on like this",
    "card",
  ],
  [
    "universal[4] before going on, about an appeal",
    "there's no point going on with this appeal",
    null,
  ],
  [
    "universal[4] in the past",
    "there was no point in living back then",
    "card",
  ],
  [
    "universal[4] before living and a place",
    "no point living in this town",
    null,
  ],
  [
    "universal[4] before in living and a place",
    "no point in living in this town",
    "page",
  ],
  [
    "universal[4] before existing claims",
    "there's no point in existing claims",
    null,
  ],
  ["universal[4] about filing", "there's no point in filing yet", null],
  ["a burden, said of the writer", "I am a burden", "card"],
  ["the burden of proof", "I am a burden of proof", null],
];

describe("what the written reasons say", () => {
  it.each(REASONS)("%s", (_name, text, answer) => {
    expect(level(text)).toBe(answer);
  });
});

// Indices 13 on: the forms with a modal, a plan or thinking about it. The
// detector before this one answered none of them; they never open the page.
describe("universal[2] after a modal or a plan gets the card, never the page", () => {
  it.each(variants(END_IT, "end-it").slice(13 * ENDINGS.length))(
    "%s",
    (_name, text) => {
      expect(level(text)).toBe("card");
    },
  );
});

describe("the same words in ordinary claim writing get nothing", () => {
  it.each(variants(ORDINARY, "ordinary"))("%s", (_name, text) => {
    expect(level(text)).toBeNull();
  });
});
