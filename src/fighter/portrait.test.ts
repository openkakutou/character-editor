import { describe, expect, it } from "vitest";
import { cutPortrait, keepProportions, proposeCrop } from "./portrait.ts";
import { STANDING, drawn } from "./test-pictures.ts";

describe("the frame proposed for a portrait", () => {
  it("is a square on the top of the body for the small one", () => {
    const frame = proposeCrop("small", STANDING);
    expect(frame.top).toBe(0);
    expect(frame.right - frame.left).toBe(frame.bottom - frame.top);
  });

  it("holds the whole body, in the proportions of the large one", () => {
    const frame = proposeCrop("large", STANDING);
    expect(frame.top).toBeLessThanOrEqual(0);
    expect(frame.bottom).toBeGreaterThanOrEqual(10);
    const ratio = (frame.right - frame.left) / (frame.bottom - frame.top);
    expect(ratio).toBeCloseTo(120 / 140, 1);
  });

  it("is given for a picture with nothing drawn too", () => {
    expect(proposeCrop("small", drawn(["...."])).right).toBeGreaterThan(0);
  });
});

describe("keepProportions", () => {
  it("follows the larger of the two sides and never gets too small", () => {
    const wide = keepProportions("small", {
      left: 0,
      top: 0,
      right: 30,
      bottom: 10,
    });
    expect(wide).toEqual({ left: 0, top: 0, right: 30, bottom: 30 });
    const tiny = keepProportions("small", {
      left: 5,
      top: 5,
      right: 6,
      bottom: 6,
    });
    expect(tiny.right - tiny.left).toBe(8);
  });
});

describe("a portrait cut out of a picture", () => {
  it("has the size the game asks for", () => {
    const small = cutPortrait(
      "small",
      STANDING,
      proposeCrop("small", STANDING),
    );
    expect([small.width, small.height]).toEqual([25, 25]);
    expect(small.pixels).toHaveLength(25 * 25 * 4);
    const large = cutPortrait(
      "large",
      STANDING,
      proposeCrop("large", STANDING),
    );
    expect([large.width, large.height]).toEqual([120, 140]);
  });

  it("repeats the pixels when enlarged: no colour is added, none is half drawn", () => {
    const { pixels } = cutPortrait("small", drawn(["#.", ".#"]), {
      left: 0,
      top: 0,
      right: 2,
      bottom: 2,
    });
    expect([...pixels.slice(0, 4)]).toEqual([200, 100, 50, 255]);
    expect([...pixels.slice(24 * 4, 25 * 4)]).toEqual([0, 0, 0, 0]);
    const alphas = new Set(pixels.filter((_, index) => index % 4 === 3));
    expect(alphas).toEqual(new Set([0, 255]));
  });

  it("averages the pixels when reduced", () => {
    const picture = drawn(new Array(50).fill("#".repeat(50)));
    for (let i = 0; i < picture.pixels.length; i += 8) picture.pixels[i] = 100;
    const { pixels } = cutPortrait("small", picture, {
      left: 0,
      top: 0,
      right: 50,
      bottom: 50,
    });
    expect([...pixels.slice(0, 4)]).toEqual([150, 100, 50, 255]);
  });

  it("leaves transparent what is outside the picture", () => {
    const { pixels } = cutPortrait("small", STANDING, {
      left: -100,
      top: -100,
      right: -75,
      bottom: -75,
    });
    expect(pixels.every((value) => value === 0)).toBe(true);
  });
});
