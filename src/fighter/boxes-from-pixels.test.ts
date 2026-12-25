import { describe, expect, it } from "vitest";
import {
  drawnBox,
  proposeBlow,
  proposeBodyBox,
  proposeHitBox,
} from "./boxes-from-pixels.ts";
import { PUNCHING, STANDING, drawn } from "./test-pictures.ts";

describe("the body box proposed from a picture", () => {
  it("holds the body from the axis, without the arm", () => {
    expect(proposeBodyBox(STANDING)).toEqual({
      left: -2,
      top: -10,
      right: 1,
      bottom: 0,
    });
    expect(proposeBodyBox(PUNCHING)).toEqual({
      left: -2,
      top: -10,
      right: 1,
      bottom: 0,
    });
  });

  it("holds a body lying down whole", () => {
    const lying = drawn(["..........", ".########.", ".#########"]);
    expect(proposeBodyBox(lying)).toEqual({
      left: -4,
      top: -2,
      right: 5,
      bottom: 0,
    });
  });

  it("counts from the picture's axis, wherever it is", () => {
    const picture = drawn(["##", "##"], [0, 0]);
    expect(proposeBodyBox(picture)).toEqual({
      left: 0,
      top: 0,
      right: 2,
      bottom: 2,
    });
  });

  it("proposes nothing for an empty picture", () => {
    expect(proposeBodyBox(drawn(["...", "..."]))).toBeNull();
  });

  it("leaves out a pixel that is nearly transparent", () => {
    const picture = drawn(["#.", "#."]);
    picture.pixels[7] = 40;
    expect(proposeBodyBox(picture)?.right).toBe(0);
  });
});

describe("the hit box proposed from the picture of a blow", () => {
  it("goes from the front of the standing body to the fist, as high as the arm", () => {
    const proposal = proposeHitBox(PUNCHING, STANDING);
    expect(proposal?.reachesOut).toBe(true);
    // The arm is 2 pixels high (rows 3 and 4): the box is made 8 high around it.
    expect(proposal?.box).toEqual({ left: 1, top: -10, right: 6, bottom: -2 });
  });

  it("is put in front of the body, and says so, when nothing sticks out", () => {
    const proposal = proposeHitBox(STANDING, STANDING);
    expect(proposal?.reachesOut).toBe(false);
    expect(proposal?.box.right).toBeGreaterThan(1);
  });

  it("works without a standing picture", () => {
    expect(proposeHitBox(PUNCHING, null)?.box.right).toBe(6);
  });

  it("proposes nothing for an empty picture", () => {
    expect(proposeHitBox(drawn(["..."]), STANDING)).toBeNull();
  });
});

describe("the blow proposed among pictures", () => {
  it("is the one that reaches the furthest", () => {
    expect(proposeBlow([STANDING, PUNCHING, STANDING])).toBe(1);
  });

  it("is the last of pictures that reach as far", () => {
    expect(proposeBlow([STANDING, STANDING])).toBe(1);
    expect(proposeBlow([])).toBe(0);
  });
});

describe("the box of what flies", () => {
  it("holds everything drawn, thin parts too", () => {
    expect(drawnBox(PUNCHING)).toEqual({
      left: -2,
      top: -10,
      right: 6,
      bottom: 0,
    });
    expect(drawnBox(drawn(["..."]))).toBeNull();
  });
});
