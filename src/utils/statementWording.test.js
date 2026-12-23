import { describe, it, expect } from "vitest";
import {
  claimsTotalInability,
  findOppositeSides,
  sidesByPart,
} from "./statementWording";

const read = (text) =>
  Object.fromEntries(
    [...sidesByPart(text)].map(([part, sides]) => [part, [...sides].sort()]),
  );

describe("sidesByPart", () => {
  it.each([
    ["My feet hurt: left foot, right foot.", {}],
    ["My left and right knee.", { knee: ["left", "right"] }],
    ["My right/left shoulder.", { shoulder: ["left", "right"] }],
    ["A right-knee brace.", { knee: ["right"] }],
    ["Rt knee and Lt ankle.", { knee: ["right"], ankle: ["left"] }],
    ["Both knees: left knee, right knee.", {}],
    ["Both of my feet. The left foot and right foot.", {}],
    ["Both my knees and ankles: left ankle, right ankle.", {}],
    ["Bilateral lower leg pain, left leg and right leg.", {}],
    ["Both knee and hip: left hip, right hip.", { hip: ["left", "right"] }],
    ["Both knees hurt. Left elbow, right elbow.", { elbow: ["left", "right"] }],
    ["My left feet and right eyes.", { foot: ["left"], eye: ["right"] }],
    ["My left injured knee.", { knee: ["left"] }],
    ["Turn left, knee bent.", {}],
    ["I am right hand-dominant.", {}],
    ["On the left hand side of my back.", {}],
    ["I left my unit right away.", {}],
    [undefined, {}],
  ])("reads %j", (text, expected) => {
    expect(read(text)).toEqual(expected);
  });
});

describe("findOppositeSides", () => {
  it("names the part and both sides", () => {
    expect(findOppositeSides("Right Knee", "My left knee hurts.")).toEqual({
      part: "knee",
      named: "right",
      mentioned: "left",
    });
  });

  it.each([
    "My left knee hurts. So does my right knee.",
    "My left knee hurts, and pain runs down my right side.",
    "My left knee hurts, as does the one on my right.",
    "My left arm hurts.",
    "My left knee hurts, and now my right total knee replacement does too.",
    "My left knee was first. My right artificial knee followed.",
    "My right knee's cartilage is gone because of my left knee.",
    "I injured my left knee. The right is now worse.",
    "My left knee gave out and then my right.",
    "My left knee hurts, and so does each knee.",
    "Either knee can lock, mostly the left knee.",
  ])("is null for a right knee and %j", (text) => {
    expect(findOppositeSides("Right Knee", text)).toBeNull();
  });

  it.each([
    "I hurt my right arm and my left knee.",
    "I asked for the right treatment for my left knee.",
    "Right after that my left knee swelled.",
    "I was right about it. Knee braces help my left knee.",
  ])("stays quiet when the word right appears at all: %j", (text) => {
    // Any use of the claimed side's word silences the check; a miss costs less
    // than a false alarm.
    expect(findOppositeSides("Right Knee", text)).toBeNull();
  });

  it.each([
    "My left knee gave out, and the opposite knee hurts now.",
    "My left knee went first, and now my right does too.",
    "My left knee is bad. Now I have pain in both.",
    "My left knee caused the right-sided knee pain.",
    "Since my left knee surgery, both sides hurt.",
    "My left knee swelled, and the right has started to swell.",
    "My left knee was injured first and the right followed.",
    "My left knee pain spread to the other leg.",
  ])(
    "is null for a right knee when the text points at the other side: %j",
    (text) => {
      expect(findOppositeSides("Right Knee", text)).toBeNull();
    },
  );

  it("still finds a right knee statement that speaks only of the left", () => {
    expect(
      findOppositeSides("Right Knee", "My left knee gives out and swells.")
        ?.mentioned,
    ).toBe("left");
  });

  it("reads a long chain of sides in linear time", () => {
    const text = "left and ".repeat(22000) + "knee";
    const started = performance.now();
    sidesByPart(text);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("claimsTotalInability", () => {
  it.each([
    "I'm not able to work any more.",
    "I am totally unable to hold down a job.",
    "I cannot work at all anymore",
    "I cannot work.",
    "Effect on my work: I cannot work.",
    "It got worse.\n\nI can not keep a job",
  ])("is true for %j", (text) => {
    expect(claimsTotalInability(text)).toBe(true);
  });

  it.each([
    "I cannot work: the pain comes and goes.",
    "I cannot work when it flares.",
    "I cannot work out.",
    "If I sit too long: I cannot work.",
    "Some days: I cannot work.",
    "Sometimes: I cannot work.",
    "On bad days: I cannot work.",
    "When my back flares:\n\nI cannot work.",
    "I can work.",
    "",
    undefined,
  ])("is false for %j", (text) => {
    expect(claimsTotalInability(text)).toBe(false);
  });
});
