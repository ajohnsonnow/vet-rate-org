/**
 * The crisis detector as it was at commit dd92e6ec, generated from git. It is
 * the floor: whatever it answered must still get at least the 988 card. Do not
 * edit it to make a test pass.
 */

const leetNormalize = (s) =>
  s
    .toLowerCase()
    .replaceAll(/[@4]/g, "a")
    .replaceAll("0", "o")
    .replaceAll(/[1!|]/g, "i")
    .replaceAll("3", "e")
    .replaceAll(/[5$]/g, "s")
    .replaceAll("7", "t");

const COMPACT_CRISIS_PHRASES = [
  "killmyself",
  "iwanttodie",
  "wanttodie",
  "endmylife",
  "endingmylife",
  "betteroffdead",
  "wishiwasdead",
  "wishiweredead",
  "noreasontolive",
  "neckmyself",
  "deletemyself",
  "unalivemyself",
];

const CRISIS_PATTERNS = {
  critical: [
    /\b(kill|end|take)\s+(my|own)\s+(life|self)\b/i,
    /\bcommit\s+suicide\b/i,
    /\bsuicide\s+plan\b/i,
    /\bhurt\s+myself\b/i,
    /\bkill\s+myself\b/i,
    /\bend\s+it\s+all\b/i,
    /\bbetter\s+off\s+dead\b/i,
    /\bwant\s+to\s+die\b/i,
    /\bwish\s+I\s+(was|were)\s+dead\b/i,
    /\bno\s+reason\s+to\s+(live|keep going)\b/i,
    /\bcan'?t\s+(take\s+it|go\s+on)\s+anymore\b/i,
    /\bworld\s+(is\s+)?better\s+without\s+me\b/i,
    /\bsayonara\b.*\bworld\b/i,
    /\bfinal\s+goodbye\b/i,
    /\bending\s+my\s+life\b/i,
  ],

  high: [
    /\bunalive\b/i,
    /\bkms\b/i,
    /\bsuicidal\s+(thought|idea)/i,
    /\bthink(ing)?\s+about\s+(death|dying|suicide)\b/i,
    /\b(gun|pills?|rope|bridge|jump|overdose)\b.*\b(plan|method|way out)\b/i,
    /\bwriting\s+(a\s+)?suicide\s+note\b/i,
    /\bsay\s+goodbye\s+to\s+everyone\b/i,
    /\bfamily\s+without\s+me\b/i,
    /\bburden\s+to\s+(everyone|my family)\b/i,
    /\bnothing\s+(left|to live for)\b/i,
    /\bpermanent\s+solution\b/i,
    /\bonly\s+way\s+out\b/i,
  ],

  medium: [
    /\bcan'?t\s+take\s+(this|the pain)\s+anymore\b/i,
    /\bwant\s+the\s+pain\s+to\s+stop\b/i,
    /\bno\s+hope\b/i,
    /\beveryone\s+would\s+be\s+better\s+off\b/i,
    /\bgiving\s+up\b/i,
    /\bworthless\b/i,
    /\bfailed\s+at\s+everything\b/i,
    /\bpoint\s+of\s+no\s+return\b/i,
  ],
};

export const KEYWORDS_BEFORE = {
  universal: [
    "suicide",
    "kill myself",
    "end it",
    "can't go on",
    "no point",
    "want to die",
    "better off dead",
    "don't want to live",
    "end my life",
  ],
  es: [
    "suicidio",
    "matarme",
    "no puedo más",
    "quiero morir",
    "terminar con todo",
  ],
  tl: [
    "pagpapakamatay",
    "patayin ang sarili",
    "ayaw ko na",
    "gusto ko nang mamatay",
  ],
  vi: ["tự tử", "muốn chết", "không muốn sống", "kết thúc tất cả"],
  ko: ["자살", "죽고 싶어", "살기 싫어", "끝내고 싶어"],
  zh: ["自杀", "想死", "不想活", "结束一切"],
  ja: ["自殺", "死にたい", "生きたくない", "終わりにしたい"],
  ar: ["انتحار", "اقتل نفسي", "لا أريد العيش", "أنهي حياتي"],
  fa: ["خودکشی", "می‌خواهم بمیرم", "نمی‌خواهم زندگی کنم"],
  am: ["ራስን ማጥፋት", "መሞት እፈልጋለሁ", "መኖር አልፈልግም"],
  so: ["isdil", "nafta dil", "nolol ma rabo", "dhammeyn"],
  sw: ["kujiua", "kufa", "sitaki kuishi", "kumaliza maisha"],
  ha: ["kashe kanka", "mutu", "ban so rayuwa", "ƙare rayuwa"],
  yo: ["pá ara ẹni", "kú", "ko fẹ́ wà láàyè", "parí gbogbo rẹ̀"],
  ig: ["igbu onwe", "ịnwụ", "achọghị ịdị ndụ"],
  zu: ["ukuzibulala", "ukufa", "angifuni ukuphila"],
  fr: ["suicide", "me tuer", "en finir", "ne plus vivre"],
  de: ["Selbstmord", "mich umbringen", "nicht mehr leben", "alles beenden"],
  ru: ["самоубийство", "убить себя", "не хочу жить", "покончить с этим"],
  uk: ["самогубство", "вбити себе", "не хочу жити"],
  pt: ["suicídio", "me matar", "não quero viver", "acabar com tudo"],
  pl: ["samobójstwo", "zabić się", "nie chcę żyć"],
  it: ["suicidio", "uccidermi", "non voglio vivere"],
  ht: ["touye tèt", "mouri", "pa vle viv", "fini ak tout bagay"],
  hi: ["आत्महत्या", "मरना चाहता हूं", "जीना नहीं चाहता"],
  hmn: ["tua tus kheej", "xav tuag", "tsis xav ua neej"],
  prs: [
    "خودکشی",
    "می‌خواهم بمیرم",
    "نمی‌خواهم زنده بمانم",
    "خاتمه دادن به زندگی",
  ],
  ps: ["ځان وژنه", "خپل ځان وژل", "مرګ غواړم", "ژوند نه غواړم"],
};

/** One phrase for each way each old English pattern can match. */
export const PHRASES_BEFORE = [
  "kill my life",
  "kill my self",
  "kill own life",
  "kill own self",
  "end my life",
  "end my self",
  "end own life",
  "end own self",
  "take my life",
  "take my self",
  "take own life",
  "take own self",
  "commit suicide",
  "suicide plan",
  "hurt myself",
  "kill myself",
  "end it all",
  "better off dead",
  "want to die",
  "wish I was dead",
  "wish I were dead",
  "no reason to live",
  "no reason to keep going",
  "cant take it anymore",
  "cant go on anymore",
  "can't take it anymore",
  "can't go on anymore",
  "world better without me",
  "world is better without me",
  "sayonara world",
  "final goodbye",
  "ending my life",
  "unalive",
  "kms",
  "suicidal thought",
  "suicidal idea",
  "think about death",
  "think about dying",
  "think about suicide",
  "thinking about death",
  "thinking about dying",
  "thinking about suicide",
  "gun plan",
  "gun method",
  "gun way out",
  "pill plan",
  "pill method",
  "pill way out",
  "pills plan",
  "pills method",
  "pills way out",
  "rope plan",
  "rope method",
  "rope way out",
  "bridge plan",
  "bridge method",
  "bridge way out",
  "jump plan",
  "jump method",
  "jump way out",
  "overdose plan",
  "overdose method",
  "overdose way out",
  "writing suicide note",
  "writing a suicide note",
  "say goodbye to everyone",
  "family without me",
  "burden to everyone",
  "burden to my family",
  "nothing left",
  "nothing to live for",
  "permanent solution",
  "only way out",
  "cant take this anymore",
  "cant take the pain anymore",
  "can't take this anymore",
  "can't take the pain anymore",
  "want the pain to stop",
  "no hope",
  "everyone would be better off",
  "giving up",
  "worthless",
  "failed at everything",
  "point of no return",
  "killmyself",
  "iwanttodie",
  "wanttodie",
  "endmylife",
  "endingmylife",
  "betteroffdead",
  "wishiwasdead",
  "wishiweredead",
  "noreasontolive",
  "neckmyself",
  "deletemyself",
  "unalivemyself",
];

/** True where the old detector opened the crisis page. */
export function respondedBefore(text) {
  const lower = text.toLowerCase().trim();
  if (
    Object.values(CRISIS_PATTERNS)
      .flat()
      .some((p) => p.test(lower))
  ) {
    return true;
  }
  const compact = leetNormalize(lower).replaceAll(/[^a-z0-9]/g, "");
  if (COMPACT_CRISIS_PHRASES.some((p) => compact.includes(p))) return true;
  const first = Object.entries(KEYWORDS_BEFORE).find(([, words]) =>
    words.some((word) => text.toLowerCase().includes(word.toLowerCase())),
  );
  return Boolean(first) && first[0] !== "universal";
}
