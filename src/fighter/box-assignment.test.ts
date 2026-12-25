import { describe, expect, it } from "vitest";
import {
  boxedAnimations,
  fillBodyBoxes,
  readPictureBoxes,
  setPictureBoxes,
} from "./box-assignment.ts";
import { plainFrame } from "./places.ts";

const A = { group: 0, image: 0 };
const B = { group: 0, image: 1 };
const BOX = { left: -5, top: -50, right: 5, bottom: 0 };
const OTHER = { left: 0, top: 0, right: 1, bottom: 1 };
const NUMBERS = new Set([0, 20]);

const animations = [
  {
    number: 0,
    loopStart: 0,
    frames: [plainFrame(A, 1), { ...plainFrame(B, 1), clsn2: [OTHER] }],
  },
  { number: 20, loopStart: 0, frames: [plainFrame(A, 1)] },
  { number: 7777, loopStart: 0, frames: [plainFrame(A, 1)] },
];

describe("boxes given to pictures", () => {
  it("fill the frames that have none, and only in the animations looked after", () => {
    const next = fillBodyBoxes(animations, NUMBERS, () => [BOX]);
    expect(next[0].frames.map((f) => f.clsn2)).toEqual([[BOX], [OTHER]]);
    expect(next[1].frames[0].clsn2).toEqual([BOX]);
    expect(next[2]).toBe(animations[2]);
  });

  it("move wherever the picture shows, but not where it was given another box", () => {
    const filled = fillBodyBoxes(animations, NUMBERS, () => [BOX]);
    filled[1].frames[0].clsn2 = [OTHER];
    const moved = { ...BOX, right: 9 };
    const next = setPictureBoxes(filled, NUMBERS, A, "clsn2", [BOX], [moved]);
    expect(next[0].frames[0].clsn2).toEqual([moved]);
    expect(next[1].frames[0].clsn2).toEqual([OTHER]);
  });

  it("put no hit box on a frame of the same picture that does not strike", () => {
    const strike = [
      {
        number: 0,
        loopStart: 0,
        frames: [plainFrame(A, 1), { ...plainFrame(A, 1), clsn1: [BOX] }],
      },
    ];
    const next = setPictureBoxes(strike, NUMBERS, A, "clsn1", [BOX], [OTHER]);
    expect(next[0].frames.map((f) => f.clsn1)).toEqual([[], [OTHER]]);
  });

  it("are read with how many frames lack a body box", () => {
    expect(readPictureBoxes(animations.slice(0, 2))).toEqual([
      { ref: A, clsn1: [], clsn2: [], framesWithoutBody: 2 },
      { ref: B, clsn1: [], clsn2: [OTHER], framesWithoutBody: 0 },
    ]);
  });
});

describe("boxedAnimations", () => {
  it("holds the places' animations, those of the attacking states and those of what they throw", () => {
    const attack = {
      number: 7777,
      moveType: "A",
      anim: 7777,
      controllers: [] as object[],
    };
    const idle = { ...attack, moveType: "I" };
    const thrower = {
      ...idle,
      controllers: [{ type: "Projectile", parameters: { projanim: "7777" } }],
    };
    const numbers = (state: object) =>
      boxedAnimations(animations, [state] as never).map((a) => a.number);
    expect(numbers(attack)).toEqual([0, 20, 7777]);
    expect(numbers(idle)).toEqual([0, 20]);
    expect(numbers(thrower)).toEqual([0, 20, 7777]);
  });
});
