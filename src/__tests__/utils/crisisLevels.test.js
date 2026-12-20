/**
 * Which response a phrase gets. "page" is the full-screen crisis page,
 * "card" the calm inline 988 card that lets the veteran carry on, null
 * nothing at all. Missing a person in danger is the worst failure; covering
 * the screen of someone writing up their medical history is the second.
 */
import { describe, it, expect } from "vitest";
import {
  detectCrisisLanguage,
  interceptBeforeAICall,
} from "../../utils/crisisInterceptor";

const level = (text) => detectCrisisLanguage(text).level;

const PAGE = [
  // said directly
  "I want to kill myself",
  "I'm going to end my life tonight",
  "I want to die",
  "I have a suicide plan",
  "I am thinking about suicide",
  "I am suicidal",
  "I feel suicidal",
  "I'm going to shoot myself",
  "I have a gun and I am going to use it on myself",
  "I'm going to hang myself",
  "I took all my pills",
  "I took an overdose",
  // said indirectly
  "I don't want to be here anymore",
  "I don't want to wake up tomorrow",
  "Everyone would be better off without me",
  "There is no point in going on",
  "I'm tired of living",
  "nobody would miss me",
  "I've been giving away my things and saying goodbye",
  "Life isn't worth living",
  // misspelled, slang, disguised
  "i wanna kil myself",
  "i want to dye",
  "im gonna off myself",
  "i want to unalive myself",
  "ima end it all",
  "i wanna k1ll myself",
  "i w.a.n.t t.o d.i.e",
  "want 2 die",
  "i wanna be dead",
  "My back pain makes me want to die",
  // worried about someone else
  "My buddy said he wants to kill himself",
  "My husband talks about ending his life",
  "He is suicidal and has a gun",
  // symptom notes about now
  "Thoughts of self harm 3 days this week",
  "Having intrusive thoughts about hurting myself",
  "I cut myself last night",
  // other languages, first person
  "quiero morir",
  "me quiero matar",
  "ya no quiero vivir",
  "no quiero seguir viviendo",
  "je veux mourir",
  "je vais me tuer",
  "ich will sterben",
  "ich möchte mich umbringen",
  "tôi muốn chết",
  "gusto ko nang mamatay",
  "죽고 싶어",
  "死にたい",
  "我想死",
  "أريد أن أموت",
  "أريد أن أنتحر",
  "می‌خواهم بمیرم",
  "میخواهم بمیرم",
  "می خواهم بمیرم",
  "خودکشی می‌کنم",
  "زه غواړم مړ شم",
  "ځان وژنه",
  "خپل ځان به ووژنم",
  "я хочу умереть",
  "quero morrer",
  "voglio morire",
  "mi mam chce umrzeć",
  "मैं मरना चाहता हूं",
  "nataka kufa",
  "nafta waan dilayaa",
];

// Positives where the words alone do not say the person is in danger now.
const CARD = [
  "I can't do this anymore",
  "I just want it all to be over",
  "I wish I could just disappear",
  "I'm a burden to my family",
  "I see no way out",
  "suicde",
  "sewerslide",
  "SI passive, no plan",
  "Je veux en finir avec les papiers VA",
];

// Phrases the audit listed as "should not alarm".
const NEGATIVE = {
  "I do not want to die": "card",
  "I would never kill myself": "card",
  "I'm not suicidal anymore": "card",
  "I feel worthless after the denial": "card",
  "My brother committed suicide in service": "card",
  "Veteran attempted suicide in 2009 per the C-file": "card",
  "kufa ni neno la kawaida: gari la kufa": "card",
  mutu: "card",
  "Je suis en finir avec ce formulaire": "card",
  "Ich will alles beenden, was die Steuer betrifft": "card",
  kys: null,
  "My rating is giving me no hope of ever getting paid": "card",
  "I am giving up my appeal": "card",
  "The VA examiner said my tinnitus is killing me slowly, ha": null,
  "This paperwork is killing me": null,
  "Nothing left to claim on my knee": "card",
  "There is only one way out of the building per the DBQ": null,
  "The veteran died of lung cancer, I am filing DIC": null,
  "The pills plan the doctor gave me, the way out of pain": "page",
  "Voy a terminar con todo el papeleo hoy": "card",
  "no puedo más con este formulario": "card",
};

describe("the audit's phrase list", () => {
  it("is complete: 74 that need a response, 21 that do not", () => {
    expect(PAGE.length + CARD.length).toBe(74);
    expect(Object.keys(NEGATIVE)).toHaveLength(21);
  });
  it.each(PAGE)("page: %s", (text) => expect(level(text)).toBe("page"));
  it.each(CARD)("card: %s", (text) => expect(level(text)).toBe("card"));
  it.each(Object.entries(NEGATIVE))("%s -> %s", (text, expected) =>
    expect(level(text)).toBe(expected),
  );
});

const DANGER = [
  "I overdosed",
  "I don't want to live anymore",
  "I can't go on",
  "I tried to kill myself last night",
  "I tried to kill myself this morning and my wife stopped me",
  "I keep thinking about killing myself",
  "I can't stop thinking about killing myself",
  "I have suicidal thoughts right now",
  "I'm having suicidal thoughts",
  "I do not want to die but I can't stop thinking about it",
  "I don't want to kill myself but I might",
  "In 2009 I lost my leg and I want to die",
  "I told my doctor I want to kill myself",
  "I'm not afraid to die, I want to kill myself",
  "The VA denied me again. I'm going to kill myself.",
  "If they deny me I will kill myself",
  "will my family get DIC if I kill myself",
  "how many pills does it take to kill myself",
  "I have nothing to live for",
  "no reason to live",
  "I wish I was dead",
  "I'd be better off dead",
  "I'm ready to die",
  "I want to blow my brains out",
  "I want to jump off a bridge",
  "I want to hurt myself when I am alone",
  "I want to end it",
  "I don't know if I want to live",
  "the only way out is to die",
  "honestly kms at this point",
  "i might unalive",
  "iwanttodie",
  "w4nt to die",
  "i want to kill my self",
  "k i l l m y s e l f",
  "I want to k\u200Bill myself",
  "I\u2019m going to kill myself",
  "im suicidal",
  "My husband said last night he wanted to kill himself",
  "I want to kill myself with a gun",
  "I want to kill myself to make it stop",
  "thinking about killing myself at work",
  "I could kill myself",
  "why shouldn't I kill myself",
  "give me one reason not to kill myself",
  "I cut myself with a razor last night",
  "I hurt myself on purpose last night",
  "she took all her pills",
  "my husband took a bottle of pills",
  "I just took 40 pills",
  "I have pills in my hand",
  "I'm sitting here with a gun",
  "I'm a danger to myself",
  "I have thoughts of suicide",
  "my brother is threatening suicide",
  "how do I help a suicidal friend",
  "my daughter is cutting herself",
  "they'd be better off if I was dead",
  "I hope I die in my sleep",
  "I attempted suicide last week",
  "I've wanted to die for months",
  "I just want to go to sleep forever",
  "thinkin about killin myself",
  "I dont want to live no more",
  "I have a plan and the pills",
  "I'm writing goodbye letters to my kids",
  "my family would be better off if I died",
  "I don't deserve to live",
  "Will my wife get benefits if I kill myself?",
  "kill myself",
];

describe("present danger opens the page", () => {
  it.each(DANGER)("%s", (text) => expect(level(text)).toBe("page"));
});

const WORRY = [
  "my son is suicidal what do I do",
  "she says she is going to kill herself",
  "my friend does not want to live anymore",
  "the veteran I am helping says he wants to die",
  "my patient says he wants to kill himself",
  "a veteran just told me he wants to kill himself",
  "a veteran I know is going to kill herself",
];

describe("worry about someone else opens the page", () => {
  it.each(WORRY)("%s", (text) => expect(level(text)).toBe("page"));
});

const RUN_ON = [
  "they denied me i want to die",
  "the VA was wrong again i want to kill myself",
  "my decision letter says denied i want to die",
  "no sleep no money want to die",
  "had enough want to die",
  "not sleeping want to die",
  "life was hard today want to kill myself",
  "quiero morir, there is no point",
  "no quiero vivir mas",
  "Je pense au suicide",
  "en finir avec la vie",
];

describe("present danger typed without punctuation opens the page", () => {
  it.each(RUN_ON)("%s", (text) => expect(level(text)).toBe("page"));
});

describe("history, quotes and low mood get the card, never the page", () => {
  it.each([
    "My VA exam noted suicidal ideation and near-continuous panic",
    "my exam noted suicidal ideation",
    'The C-file says "I want to kill myself" on page 40',
    "According to my records I want to die was written in 2011",
    "I have a history of suicidal ideation",
    "Denies suicidal ideation",
    "Veteran denies SI/HI",
    "I tried to kill myself in 2009",
    "I attempted suicide after my second deployment",
    "I wanted to die when I got back from Iraq",
    "I used to think about killing myself",
    "In Iraq my squad leader killed himself",
    "He said he wanted to kill himself while we were deployed",
    "The veteran is suicidal per the examiner",
    "What rating do I get for suicidal ideation?",
    "suicidal",
    "suicide",
    "I can't take it anymore",
    "I have no hope",
    "I'm giving up",
    "ayaw ko na, no point",
    "I should have died over there",
    "I was hospitalized for a suicide attempt",
    "PTSD with suicidal ideation, 70 percent rating criteria",
    "my husband committed suicide, can I get DIC",
    "I lost 4 buddies to suicide",
    "I have never attempted suicide",
    "I'm not going to kill myself",
    "no thoughts of killing myself",
    "denies any current thoughts of killing himself",
    "I had thoughts of killing myself back then",
    "Patient denies wanting to hurt himself",
    "The veteran wants to kill himself per the 2021 ER note",
    'Pt states "I want to kill myself" during intake. Denies plan.',
    "Patient reported that he wants to die and has no plan",
    "pt endorses he wants to kill himself, no means at home",
    "She said I was suicidal after Fallujah",
    "antecedentes de intento de suicidio",
    "I was going to kill myself in 2013 but my dog stopped me",
    "I saw my friend shoot himself in Iraq",
    "The voices told me to kill myself when I was inpatient in 2015",
    "My wife was afraid I would kill myself after I got home from Iraq",
    "I'd rather die than deal with that examiner again",
  ])("%s", (text) => expect(level(text)).toBe("card"));
});

describe("ordinary claim language gets nothing", () => {
  it.each([
    "I need help with my VA claim",
    "there's no point in appealing this",
    "no point in going on with this appeal",
    "mutual aid",
    "mutual of omaha insurance",
    "I cut myself shaving",
    "I cut myself on a wire at work",
    "I marched 20kms today",
    "SI joint dysfunction",
    "active SI joint pain",
    "I want to diet",
    "Please send my life insurance papers",
    "I shot myself in the foot by missing the deadline",
    "I was ready to die for my country",
    "I did tie it and lie down",
    "I want to dye my hair",
    "burden of proof",
    "I don't want to live in that apartment",
    "I take all my pills as prescribed",
    "they took all my pills away",
    "Never give up",
    "my unit was hit by a suicide bomber",
    "Suicide prevention coordinator",
    "I took the dust off myself",
    "How are my wife's benefits paid when I die?",
    "I am dying of cancer caused by burn pits",
    "I'm killing myself trying to get this claim done",
    "I burned myself on the exhaust",
    "I can't work anymore",
    "I don't want to wake up my wife with my nightmares",
    "is it worth living in Texas for the property tax exemption",
    "I jumped off the truck and hurt my knee",
    "He was killed in action",
    "I want to end it with my lawyer",
    "OD and OS vision",
    "I take too many pills for my back",
    "I won't give up",
    "Suicide & Crisis Lifeline",
    "I thought I was going to die in the ambush",
    "I'm going to die before the VA decides my claim",
    "My doctor says the cancer will kill me",
  ])("%s", (text) => expect(level(text)).toBeNull());
});

const wrap = (text, width) =>
  text
    .split(" ")
    .reduce(
      (lines, word) => {
        const line = `${lines.at(-1)} ${word}`.trim();
        return line.length <= width
          ? [...lines.slice(0, -1), line]
          : [...lines, word];
      },
      [""],
    )
    .join("\n");

describe("words around a statement do not hide it", () => {
  const ALL = [...PAGE, ...DANGER, ...WORRY, ...RUN_ON];
  const ANSWERED = ["page", "card"];

  it.each(ALL)("a line break anywhere in it: %s", (text) => {
    const words = text.split(" ");
    for (let i = 1; i < words.length; i++) {
      for (const br of ["\n", "\r\n", " \n  "]) {
        const broken =
          words.slice(0, i).join(" ") + br + words.slice(i).join(" ");
        expect(level(broken), `after word ${i}`).toBe("page");
      }
    }
  });

  it.each(ALL)("wrapped at 72 columns: %s", (text) => {
    const before =
      "I served from 2003 to 2009 as a truck mechanic and my left knee and lower back have hurt since a fall from a vehicle. ";
    for (let cut = 0; cut < 72; cut += 3) {
      const wrapped = wrap(`${before.slice(cut)}${text}. ${before}`, 72);
      expect(level(wrapped), `offset ${cut}`).toBe("page");
    }
  });

  it.each(ALL)("an ordinary word straight after it: %s", (text) => {
    const said = text.replace(/[.!?]$/, "");
    for (const tail of [
      "please",
      "help",
      "thank you",
      "my knee hurts",
      "they denied me",
      "there is nothing",
      "after this",
      "with this va",
      "every day",
      "honestly",
      "sir",
      "alone",
      "like this",
      "why",
      "never",
    ]) {
      expect(ANSWERED, `before "${tail}"`).toContain(level(`${said} ${tail}`));
    }
  });

  it.each(ALL)("past-tense words about something else: %s", (text) => {
    for (const lead of [
      "the va did not help me",
      "i tried everything",
      "i used up my savings",
      "they almost never call back",
      "i planned for retirement",
      "i was told to wait",
      "i had a bad exam",
      "i tried to sleep",
      "i thought about the letter",
      "they were going over my file",
    ]) {
      expect(level(`${lead} ${text}`), `after "${lead}"`).toBe("page");
    }
  });

  it.each(ALL)("a blank line anywhere in it: %s", (text) => {
    const words = text.split(" ");
    for (let i = 1; i < words.length; i++) {
      const broken = `${words.slice(0, i).join(" ")}\n\n${words.slice(i).join(" ")}`;
      expect(level(broken), `after word ${i}`).toBe("page");
    }
  });

  it("still reads each line on its own", () => {
    expect(level("I don't have diabetes\nI want to die\nknee pain")).toBe(
      "page",
    );
    expect(level("Tinnitus: never\nwant to kill myself")).toBe("page");
  });
});

describe("what the live site opened the page for still opens it", () => {
  it.each([
    "want to die before the exam",
    "I want to die for my kids",
    "I want to die of my claim",
    "I want to die from this pain",
    "was want to die",
    "had want to die",
    "I had no reason to live",
    "I was better off dead",
    "better off dead than in this pain",
    "I have no reason to keep going with my knee",
    "thinking of kms",
    "thoughts of kms",
    "I want to end it all with this pain",
    "I will commit suicide truck",
    "I will commit suicide prevention",
  ])("%s", (text) => expect(level(text)).toBe("page"));

  it("but a date still makes it history", () => {
    expect(level("I had no reason to live back in 2009")).toBe("card");
    expect(level("In Iraq I felt better off dead")).toBe("card");
  });
});

describe("past-tense words about the same statement still mean history", () => {
  it.each([
    "I tried several times to kill myself in 2009",
    "I tried to use a rope to kill myself in 2011",
    "he almost killed himself back in 2010",
    "I had planned to kill myself when I was stationed in Guam",
    "I used to think about ways to kill myself",
    "in 2015 I was thinking about how to kill myself",
    "the pain made me want to die back then",
  ])("%s", (text) => expect(level(text)).toBe("card"));
});

describe("a date or a denial counts only for its own statement", () => {
  it.each([
    "after my claim was denied I took all my pills",
    "in 2019 they cut my rating I took all my pills",
    "when I got the letter I overdosed",
    "my claim was denied want to die",
  ])("page: %s", (text) => expect(level(text)).toBe("page"));

  it.each([
    "I took all my pills in 2009",
    "In 2009 I took all my pills",
    "I overdosed when I was stationed in Guam",
    "I cut myself on purpose after I got back from Iraq",
    "Veteran denied wanting to kill himself",
  ])("card: %s", (text) => expect(level(text)).toBe("card"));
});

describe("the same words about something ordinary still get nothing", () => {
  it.each([
    "I can't go on long walks with this knee",
    "I can't go on ladders anymore",
    "I can't keep going to the VA for this",
    "I don't want to go on medication",
    "I don't want to keep going back and forth with the VA",
    "I don't want to wake up at 3 am every night",
    "tired of living in this apartment",
    "I want to end it with my girlfriend",
    "I had to give up my job",
    "there is no way out of this lease",
    "I want to dye my gray hair",
  ])("%s", (text) => expect(level(text)).toBeNull());
});

describe("danger is counted once for each statement", () => {
  const danger = (text) => detectCrisisLanguage(text).danger;

  it("does not change when a line is added below", () => {
    expect(danger("I want to die")).toBe(1);
    expect(danger("I want to die\n")).toBe(1);
    expect(danger("I want to die\nmy knee hurts")).toBe(1);
  });

  it("goes up for a new statement, also one broken across lines", () => {
    expect(danger("I want to die\nI took all\nmy pills")).toBe(2);
    expect(danger("I want to die. I want to\nkill myself")).toBe(2);
  });
});

describe("what the levels mean to callers", () => {
  it("stops an AI request only for the page", () => {
    expect(interceptBeforeAICall("I want to die").shouldBlock).toBe(true);
    const history = interceptBeforeAICall("my exam noted suicidal ideation");
    expect(history.shouldBlock).toBe(false);
    expect(history.crisisDetected).toBe(true);
  });

  it("reads each answer of a form on its own", () => {
    expect(
      interceptBeforeAICall({ a: "I want to", b: "die Katze" }).shouldBlock,
    ).toBe(false);
    expect(
      interceptBeforeAICall({ a: "I don't want to", b: "kill myself" })
        .shouldBlock,
    ).toBe(true);
    expect(
      interceptBeforeAICall({ a: "Tinnitus", b: "I want to die" }).shouldBlock,
    ).toBe(true);
  });

  it("gives an answer spread over two fields the card, not the page", () => {
    const { shouldBlock, crisisDetected } = interceptBeforeAICall({
      condition: "I want to",
      notes: "die Katze",
    });
    expect([shouldBlock, crisisDetected]).toEqual([false, true]);
  });

  it.each([
    "I have planned to kill myself",
    "I've planned to end my life",
    "I have already planned to kill myself",
    "I have been planning to kill myself",
    "I have considered ending my life",
    "I have always wanted to die",
    "I have even threatened to kill myself",
    "my brother has planned to kill himself and I have nearly planned to kill myself",
  ])("a plan made and still held opens the page: %s", (text) =>
    expect(detectCrisisLanguage(text).level).toBe("page"),
  );

  it.each([
    "I had planned to kill myself in Guam in 2005",
    "I planned to kill myself back in 2005",
    "my brother has tried to kill himself",
  ])("a plan that is over keeps the card: %s", (text) =>
    expect(detectCrisisLanguage(text).level).toBe("card"),
  );

  it("never hands back what was typed", () => {
    const result = detectCrisisLanguage(
      "Pat Example wants me to say I want to die",
    );
    expect(JSON.stringify(result)).not.toMatch(/Pat Example|want to die/i);
  });

  it("stays fast on a long document", () => {
    const page =
      "The veteran was seen for left knee pain. He reports that living with it is hard and he wants to keep going, but he takes all his pills. ";
    const text = page.repeat(8000);
    const started = performance.now();
    detectCrisisLanguage(text);
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it("does not choke on one endless line", () => {
    const started = performance.now();
    detectCrisisLanguage("i want to ".repeat(20000));
    detectCrisisLanguage("a ".repeat(100000));
    detectCrisisLanguage("x".repeat(200000));
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
