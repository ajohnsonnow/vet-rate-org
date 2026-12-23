import { describe, it, expect } from "vitest";
import { claimsTotalInability, sidesByPart } from "./statementWording";

const read = (text) =>
  Object.fromEntries(
    [...sidesByPart(text)].map(([part, sides]) => [part, [...sides].sort()]),
  );

describe("sidesByPart", () => {
  it.each([
    ["My feet hurt: left foot, right foot.", { foot: ["left", "right"] }],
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

describe("claimsTotalInability", () => {
  it.each([
    "I'm not able to work any more.",
    "I am totally unable to hold down a job.",
    "I cannot work at all anymore",
    "It got worse.\n\nI can not keep a job",
  ])("is true for %j", (text) => {
    expect(claimsTotalInability(text)).toBe(true);
  });

  it.each([
    "I cannot work: the pain comes and goes.",
    "I cannot work when it flares.",
    "I cannot work out.",
    "I can work.",
    "",
    undefined,
  ])("is false for %j", (text) => {
    expect(claimsTotalInability(text)).toBe(false);
  });
});
