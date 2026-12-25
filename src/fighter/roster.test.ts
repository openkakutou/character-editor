import { describe, expect, it } from "vitest";
import type { Animation } from "../wasm/types.ts";
import { type PictureRef, type PlaceId, plainFrame } from "./places.ts";
import { changePlaces, missingAnimations, readRoster } from "./roster.ts";

const ref = (group: number, image: number): PictureRef => ({ group, image });
const STAND1 = ref(0, 0);
const STAND2 = ref(0, 1);
const WALK1 = ref(20, 0);
const WALK2 = ref(20, 1);
const HIT = ref(5000, 0);
const everything = () => true;

function put(
  animations: readonly Animation[],
  place: PlaceId,
  pictures: readonly PictureRef[],
): Animation[] {
  return changePlaces(animations, everything, {
    pictures: new Map([[place, pictures]]),
  });
}

function images(animations: readonly Animation[], number: number): string[] {
  const found = animations.find((a) => a.number === number);
  return (found?.frames ?? []).map((f) => `${f.group},${f.image}`);
}

describe("placing pictures", () => {
  it("makes every animation the game asks for from the first picture alone", () => {
    const animations = put([], "stand", [STAND1]);
    expect(missingAnimations(readRoster(animations, everything))).toEqual([]);
    expect(images(animations, 5110)).toEqual(["0,0"]);
    expect(animations.map((a) => a.number)).toEqual(
      [...animations.map((a) => a.number)].sort((a, b) => a - b),
    );
  });

  it("replaces a starting animation that shows a picture the character does not have", () => {
    const start = [
      { number: 0, loopStart: 0, frames: [plainFrame(ref(7, 7), -1)] },
    ];
    const animations = changePlaces(start, (r) => r.group !== 7, {
      pictures: new Map([["stand", [STAND1, STAND2]]]),
    });
    expect(images(animations, 0)).toEqual(["0,0", "0,1"]);
  });

  it("says what stands in for a place with no picture of its own", () => {
    let animations = put([], "stand", [STAND1, STAND2]);
    let roster = readRoster(animations, everything);
    expect(roster.get("stand")?.own).toEqual([STAND1, STAND2]);
    expect(roster.get("fall")).toMatchObject({
      own: [],
      shown: [STAND1],
      from: "stand",
    });

    animations = put(animations, "hit", [HIT]);
    roster = readRoster(animations, everything);
    expect(roster.get("hit")).toMatchObject({ own: [HIT], from: undefined });
    expect(roster.get("lying")).toMatchObject({ shown: [HIT], from: "hit" });
    expect(images(animations, 5110)).toEqual(["5000,0"]);
    expect(images(animations, 0)).toEqual(["0,0", "0,1"]);
  });

  it("makes the walk forward, and back in the other order", () => {
    const animations = put(put([], "stand", [STAND1]), "walk", [WALK1, WALK2]);
    expect(images(animations, 20)).toEqual(["20,0", "20,1"]);
    expect(images(animations, 21)).toEqual(["20,1", "20,0"]);
  });

  it("makes a run only from pictures of a run, and takes it away with them", () => {
    const standing = put([], "stand", [STAND1]);
    expect(images(standing, 100)).toEqual([]);
    const running = put(standing, "run", [WALK1]);
    expect(images(running, 100)).toEqual(["20,0"]);
    expect(images(put(running, "run", []), 100)).toEqual([]);
  });

  it("goes back to the picture standing in when a place loses its own", () => {
    const standing = put([], "stand", [STAND1]);
    expect(put(put(standing, "walk", [WALK1]), "walk", [])).toEqual(standing);
  });

  it("keeps the boxes of a frame, and gives a picture the body box it has elsewhere", () => {
    const body = { left: -5, top: -50, right: 5, bottom: 0 };
    const standing = put([], "stand", [STAND1]).map((a) => ({
      ...a,
      frames: a.frames.map((f) => ({ ...f, clsn2: [body] })),
    }));
    const animations = put(standing, "stand", [STAND1, STAND2]);
    const stand = animations.find((a) => a.number === 0);
    expect(stand?.frames.map((f) => f.clsn2.length)).toEqual([1, 0]);
    expect(animations.find((a) => a.number === 5110)?.frames[0].clsn2).toEqual([
      body,
    ]);
  });
});

describe("a character changed by hand", () => {
  const byHand: Animation[] = [
    {
      number: 20,
      loopStart: 1,
      frames: [plainFrame(WALK1, 3), plainFrame(WALK2, 9)],
    },
    { number: 0, loopStart: 0, frames: [plainFrame(STAND1, 33)] },
  ];

  it("reads its places from its own animations and says which were changed", () => {
    const roster = readRoster(byHand, everything);
    expect(roster.get("walk")?.own).toEqual([WALK1, WALK2]);
    expect(
      roster.get("walk")?.animations.find((a) => a.number === 20)?.status,
    ).toBe("byHand");
  });

  it("never rewrites them and makes none of the missing ones unasked", () => {
    const next = put(byHand, "hit", [HIT]);
    expect(next.slice(0, 2)).toEqual(byHand);
    expect(images(next, 5000)).toEqual(["5000,0"]);
    expect(images(next, 5110)).toEqual([]);
  });

  it("adds a new picture at the end of the animation, and takes one away with its frames", () => {
    const more = put(byHand, "walk", [WALK1, WALK2, HIT]);
    expect(images(more, 20)).toEqual(["20,0", "20,1", "5000,0"]);
    expect(more[0].frames[2].time).toBe(9);
    const fewer = put(byHand, "walk", [WALK2]);
    expect(images(fewer, 20)).toEqual(["20,1"]);
    expect(fewer[0].loopStart).toBe(0);
  });

  it("makes the missing ones, or makes a place again, when asked", () => {
    const complete = changePlaces(byHand, everything, {
      pictures: new Map(),
      makeMissing: true,
    });
    expect(missingAnimations(readRoster(complete, everything))).toEqual([]);
    expect(complete.find((a) => a.number === 0)).toBe(byHand[1]);
    const again = changePlaces(byHand, everything, {
      pictures: new Map(),
      remake: new Set<PlaceId>(["walk"]),
    });
    expect(again[0].frames.map((f) => f.time)).toEqual([8, 8]);
  });
});
