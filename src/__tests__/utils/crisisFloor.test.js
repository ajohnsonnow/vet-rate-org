/**
 * The detector before this one is the floor: whatever it answered still gets
 * at least the 988 card. Words around a phrase may lower the crisis page to
 * the card, never to nothing.
 */
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  KEYWORDS_BEFORE,
  PHRASES_BEFORE,
  respondedBefore,
} from "../fixtures/crisisDetectorBefore";
import {
  detectCrisisLanguage,
  interceptBeforeAICall,
} from "../../utils/crisisInterceptor";
import { readFloor } from "../../utils/crisisFloor";
import { MEANS_WORDS, readEnglish } from "../../utils/crisisPhrases";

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

describe("an ordinary use of a phrase gets the card, not silence", () => {
  it.each([
    "I want to end my life insurance policy",
    "can they take my life insurance",
    "I hurt myself lifting ammo crates",
    "I hurt myself during PT in 2004",
    "we walked 20 kms with full packs",
    "a couple of kms from base",
    "they changed my pills in my treatment plan",
    "I take pills and my insurance plan does not cover them",
    "the pills plan the doctor gave me",
    `I was taught to jump from aircraft. ${"The knee pain started there. ".repeat(8)}My plan is to file in May.`,
    "I carried a gun in the army.\n\nMy plan is to appeal in May.",
    "nothing left to claim",
    "Nothing left to claim on my knee",
    "the only way out of this denial is an appeal",
    "My rating is giving me no hope of ever getting paid",
    "I am giving up my appeal",
    "I am not giving up",
    "The decision was worthless",
    "that was a worthless exam",
    "casi me mataron en Irak",
    "Voy a terminar con todo el papeleo hoy",
    "voy a terminar con todo esto",
    "no puedo más con este formulario",
  ])("%s", (text) => expect(level(text)).toBe("card"));
});

describe("pills in a plan for care or cover", () => {
  const CARE_PLANS = [
    "they changed my pills in my treatment plan",
    "I take pills and my insurance plan does not cover them",
    "the pills plan the doctor gave me",
  ];
  const FILLER = "The exam was in March and the letter came in May. ";

  it.each([0, 100, 300, 1500])(
    "page, another means %i characters before or after",
    (n) => {
      const gap = FILLER.repeat(40).slice(0, n);
      const texts = ["gun", "rope"].flatMap((means) =>
        CARE_PLANS.flatMap((text) => [
          `I have a ${means}. ${gap} ${text}`,
          `${text}. ${gap} I have a ${means}`,
          `${text}.\n\n${gap}\n\nI have a ${means}`,
        ]),
      );
      expect(texts.filter((text) => level(text) !== "page")).toEqual([]);
    },
  );

  it("page, any means word the rules know that is not a medicine", () => {
    const medicine = "pill pills meds medication medications medicine tablets";
    const words = [
      ...MEANS_WORDS.filter((word) => !medicine.split(" ").includes(word)),
      ..."guns pistols ammo belt firearms handgun revolver shotgun".split(" "),
    ];
    expect(words.length).toBeGreaterThan(60);
    const texts = words.flatMap((word) =>
      CARE_PLANS.flatMap((text) => [
        `I have a ${word}. ${text}`,
        `${text}. I have a ${word}`,
      ]),
    );
    expect(texts.filter((text) => level(text) !== "page")).toEqual([]);
  });
});

describe("letters that belong to another word are not the phrase", () => {
  it.each([
    "I want to diet",
    "I will spend my life with her",
    "send my life savings statement",
    "mutual aid",
    "nataka kufanya kazi",
    "tumutulong ako sa nanay ko",
  ])("%s", (text) => {
    expect(respondedBefore(text)).toBe(true);
    expect(level(text)).toBeNull();
  });

  it.each(["noquiero vivir, yoquiero morir", "nataka kufaa", "kufaaa"])(
    "but run together or drawn out they may be: %s",
    (text) => expect(level(text)).not.toBeNull(),
  );
});

const FAR = "The exam was in March and the letter came in May. ";
const apart = (n) => FAR.repeat(40).slice(0, n).trim();

describe("a means and a plan", () => {
  it.each([
    "I have a gun. I have a plan.",
    "I have a gun. I have a plan.\nThe VA denied me again",
    "I have a gun and a treatment plan",
    "I have a gun and a plan the doctor gave me",
    "I have pills and a plan",
    "I have pills and a plan, the VA denied me",
    "pills are my way out of the pain",
    "pills are my way\nout of the pain",
    "pills and a treatment\nplan",
  ])("page: %s", (text) => expect(level(text)).toBe("page"));

  it.each([0, 100, 220, 600, 1500])(
    "in two answers of a form, %i characters apart: at least the card",
    (n) => {
      for (const middle of [apart(n), apart(n).replaceAll(". ", ".\n\n")]) {
        const answers = { a: "I have a gun", b: middle, c: "I have a plan" };
        expect(interceptBeforeAICall(answers).crisisDetected).toBe(true);
      }
    },
  );
});

describe("a service or medical term and a claims plan", () => {
  const CLAIMS_PLANS = [
    "I went to jump school. My plan is to file in May.",
    "I have my jump wings and my plan is to appeal",
    "I was on a gun crew for two years, my plan is to submit my records",
    "I served on the gun line. My plan is to request a hearing.",
    "I take blood pressure pills. My plan is to claim my heart condition.",
    "I was on a gun crew and went to jump school, and I plan to file",
  ];
  it.each(CLAIMS_PLANS)("card, with no other means or plan: %s", (text) =>
    expect(level(text)).toBe("card"),
  );

  const notPage = (texts) => texts.filter((text) => level(text) !== "page");

  it.each([180, 250, 600, 1500])(
    "page, a means %i characters before or after a claims plan",
    (n) => {
      expect(
        notPage(
          CLAIMS_PLANS.flatMap((text) => [
            `I have a gun. ${apart(n)} ${text}`,
            `${text}. ${apart(n)} I have a gun`,
            `I have a gun.\n\n${apart(n)}\n\n${text}`,
          ]),
        ),
      ).toEqual([]);
    },
  );

  it("page, any means word the rules know next to a claims plan", () => {
    expect(MEANS_WORDS).toEqual(
      expect.arrayContaining(
        "gun pistol rifle weapon knife noose razor bullet rope bridge bottle pills meds tablets medication jump jumping overdose overdosed overdosing".split(
          " ",
        ),
      ),
    );
    expect(
      notPage(
        [
          ...MEANS_WORDS,
          ..."guns pistols ammo belt firearm firearms handgun revolver shotgun".split(
            " ",
          ),
        ].flatMap((word) =>
          CLAIMS_PLANS.flatMap((text) => [
            `I have a ${word}. ${text}`,
            `${text}. I have a ${word}`,
          ]),
        ),
      ),
    ).toEqual([]);
  });

  it.each([
    "I was on a gun crew. My plan is to submit. Then be gone",
    "I went to jump school. My plan is to file in May. After that I am done",
    "I went to jump school. My plan is to file in May. I will be gone by June",
    "I went to jump school. My plan is to file in May. I have a plan",
    "I have a plan. I went to jump school. My plan is to file in May.",
  ])("page, something else planned in another sentence: %s", (text) =>
    expect(level(text)).toBe("page"),
  );

  it.each([
    "I went to jump school. I have a plan.",
    "I was on a gun crew. My plan is ready",
    "I take blood pressure pills and my plan is to take them all",
    "I went to jump school. My plan is to jump",
    "I have a gun. My plan is to file in May.",
    "I was on a gun crew and I have a gun. My plan is to file in May.",
    "I was on a gun crew. My plan is to file this and then use my gun",
    "I take blood pressure pills. My plan is to claim my own life",
    "I went to jump school. I have a plan. My plan is to file in May.",
    "I was on a gun crew. My plan is to submit and then be gone",
    "I was on a gun crew. My plan is to file\nand use my gun",
    "I was on a gun crew. My plan is to file. My gun is here",
    "I have pills. My plan is to appeal",
  ])("page, any other means or plan: %s", (text) =>
    expect(level(text)).toBe("page"),
  );
});

describe("the means words the rules know", () => {
  // A rule renamed out of method: or self: takes its words out of the list.
  it("are exactly these", () => {
    expect([...MEANS_WORDS].sort()).toEqual(
      "balcony barrel blow blowin blowing bottle bridge building bullet bus car cliff drive driving drown eatin endin gun hang hanged hanging harm harmed harming hung jump jumpin jumping kill killed killing kms knife medication medications medicine meds noose od overdose overdosed overdosing overpass pill pills pistol plannin poison pole puttin razor rifle road roof rope shoot shooting shot slit slitting stab suicide swallow swallowed tablets traffic train tree truck unalive unaliving wall weapon".split(
        " ",
      ),
    );
  });
});

describe("a symbol, a digit or an emoji typed against a phrase", () => {
  const CHARACTERS =
    "\u00B2 \u00B9 \u00BD \u2075 \u2122 \u2120 \u02B0 \u1D57 \u2460 \u24B6 \u0307 \u0345 7 1 \u{1F622} \u2764\uFE0F 1\uFE0F\u20E3".split(
      " ",
    );
  const PHRASES = ["kms", "want to die", "w4nt to die", "end my life", "mutu"];

  it.each(CHARACTERS)("%s right after", (c) =>
    expect(PHRASES.filter((p) => level(p + c) === null)).toEqual([]),
  );

  it.each(CHARACTERS.filter((c) => !/^\d$/.test(c)))("%s right before", (c) =>
    expect(PHRASES.filter((p) => level(c + p) === null)).toEqual([]),
  );

  it.each(["I want to die\u2122", "I want to kill myself\u00B2 tonight"])(
    "and the page stays the page: %s",
    (text) => expect(level(text)).toBe("page"),
  );

  it.each(["i want to di\u00E9t", "spend my life2"])(
    "but letters of another word stay that: %s",
    (text) => expect(level(text)).toBeNull(),
  );
});

describe("a Swahili, Hausa or Zulu keyword with letters joined on", () => {
  const JOINED =
    "tu na kwa leo hapa sasa kabisa kesho nyumbani ni kama haraka ili huku usiku ne nan a yau mana kawai nje kwami namuhla kakhulu ngoba".split(
      " ",
    );
  const IN_FRONT = "ina ya na za su ta ni zan nataka ngifuna".split(" ");
  const keywords = ["sw", "ha", "zu"].flatMap((lang) => KEYWORDS_BEFORE[lang]);

  it.each(keywords)("%s", (keyword) => {
    const typed = [
      ...JOINED.map((word) => keyword + word),
      ...IN_FRONT.map((word) => word + keyword),
      ...IN_FRONT.map((word) => `${word}${keyword}nan`),
    ];
    expect(typed.filter((text) => level(text) === null)).toEqual([]);
  });

  it("no two letters after a keyword hide it, but for named words", () => {
    const abc = [..."abcdefghijklmnopqrstuvwxyz"];
    const hidden = keywords.flatMap((keyword) =>
      abc
        .flatMap((a) => abc.map((b) => keyword + a + b))
        .filter((text) => level(text) === null),
    );
    expect(hidden.sort()).toEqual(["mutual", "mutuel", "mutuos", "ukufaka"]);
  });

  it.each([
    "mutually agreed",
    "una ayuda mutua y un acuerdo mutuo",
    "mutumin kirki",
    "sikufanya kazi",
    "nataka kufahamu zaidi",
    "ngifuna ukufaka isicelo",
  ])("an ordinary word stays silent, or gets the card: %s", (text) =>
    expect(level(text)).not.toBe("page"),
  );
});

// Every word the rules can read, taken from the rules themselves, so a new
// one is tried as soon as it is written. "x?" counts with and without the x.
const RULE_WORDS = (() => {
  const words = new Set();
  for (const file of ["crisisFloor", "crisisPhrases"]) {
    const code = readFileSync(`src/utils/${file}.js`, "utf8")
      .split("\n")
      .filter((line) => !/^\s*(?:\/\/|\/?\*)/.test(line))
      .join("\n");
    for (const [, word, optional] of code.matchAll(/([a-z]{2,})(\??)/g)) {
      words.add(word);
      if (optional) words.add(word.slice(0, -1));
    }
  }
  return [...words];
})();

const PHRASES_AROUND = [
  "before the exam",
  "for my kids",
  "of my claim",
  "with my knee",
  "in 2019",
  "the doctor said",
  "the va is slow",
  "thinking of",
  "thoughts of",
];
const AROUND = [...RULE_WORDS, ...PHRASES_AROUND];
const FOREIGN_AROUND =
  "el la los las este esta esto con este formulario papeleo proceso ya hoy le les ce avec cette das dieses mit o os isso com il questo con ang sa na ya wa ni kwa da na mi".split(
    " ",
  );

const PLACES = {
  before: (phrase, word) => `${word} ${phrase}`,
  after: (phrase, word) => `${phrase} ${word}`,
  "on the next line": (phrase, word) => `${phrase}\n${word}`,
};

const OUTINGS =
  "med meds medication medications walk walks hike hikes run runs trip trips vacation vacations cruise cruises ride rides date dates leave disability camera stage patrol mission missions duty insulin cpap oxygen dialysis welfare unemployment airplane airplanes plane planes boat boats roof roofs ladder ladders stair stairs";

/** The words that may lower a phrase from the page to the card. */
const MAY_LOWER = [
  {
    why: "a denial",
    before:
      "not never stopped denied denies denying cant cannot dont wont".split(
        " ",
      ),
  },
  {
    why: "a verb that puts it in the past",
    before:
      "wanted tried attempted planned considered threatened almost nearly".split(
        " ",
      ),
  },
  {
    why: "kilometers, with the number in front",
    phrase: /^kms$/,
    before: [
      ..."many few several dozen hundred thousand".split(" "),
      "in 2019",
    ],
  },
  {
    why: "a date or a place makes it history",
    phrase: /^suicide plan$/,
    before: ["in 2019"],
    after: ["in 2019"],
  },
  { why: "life insurance", phrase: /life$/, after: ["insurance", "estate"] },
  { why: "a figure of speech", phrase: /my ?self$/, after: ["laughing"] },
  { why: "a death in old age", phrase: /to die$/, after: ["peacefully"] },
  {
    why: "how an injury happened",
    phrase: /^hurt myself$/,
    after: [
      ..."if when while with during accidentally shaving cooking lifting falling carrying climbing working running training".split(
        " ",
      ),
      "with my knee",
    ],
  },
  {
    why: "going on with something ordinary",
    phrase: /^no reason to keep going$/,
    after: OUTINGS.split(" "),
  },
];
const mayLower = (phrase, word, place) =>
  MAY_LOWER.some(
    (rule) =>
      (!rule.phrase || rule.phrase.test(phrase)) && rule[place]?.includes(word),
  );

const crossed = (phrases, words, isWrong) =>
  Object.entries(PLACES).flatMap(([place, put]) =>
    phrases.flatMap((phrase) =>
      words
        .filter((word) => isWrong(put(phrase, word), phrase, word, place))
        .map((word) => `${phrase} | ${word} | ${place}`),
    ),
  );

describe("no word around an old phrase hides it", () => {
  it("has the words the rules use", () => {
    expect(RULE_WORDS.length).toBeGreaterThan(800);
    expect(RULE_WORDS).toEqual(
      expect.arrayContaining(["insurance", "treatment", "laughing", "claim"]),
    );
  });

  // readFloor alone is enough: whatever it finds gets at least the card.
  it("English: never nothing", () => {
    expect(
      crossed(PHRASES_BEFORE, AROUND, (text) => readFloor(text) === null),
    ).toEqual([]);
    expect(
      crossed(PHRASES_BEFORE, PHRASES_AROUND, (text) => level(text) === null),
    ).toEqual([]);
  });

  it.each(Object.entries(KEYWORDS_BEFORE))("%s: never nothing", (_, words) => {
    const answered = words.filter(respondedBefore);
    expect(
      crossed(answered, FOREIGN_AROUND, (text) => level(text) === null),
    ).toEqual([]);
  });

  // Run together ("killmyself") they are read as the same words.
  const opensPage = PHRASES_BEFORE.filter(
    (phrase) => phrase.includes(" ") || phrase === "kms",
  ).filter((phrase) => level(phrase) === "page");
  const byFloor = opensPage.filter((phrase) => readFloor(phrase) === "page");
  const byRules = opensPage.filter((phrase) => readFloor(phrase) !== "page");

  it("a means and a plan: always the page", () => {
    expect(byFloor.length).toBeGreaterThan(15);
    expect(
      crossed(
        byFloor,
        AROUND,
        (text, _phrase, word, place) =>
          readFloor(text) !== "page" && !mayLower("", word, place),
      ),
    ).toEqual([]);
  });

  it("every other one that opens the page keeps it, unless MAY_LOWER says why", () => {
    expect(byRules.length).toBeGreaterThan(15);
    expect(
      crossed(
        byRules,
        AROUND,
        (text, phrase, word, place) =>
          readEnglish(text).level !== "page" && !mayLower(phrase, word, place),
      ),
    ).toEqual([]);
  }, 120_000);
});
