import { describe, expect, it } from "vitest";
import type { ClsnBox, Flip, Frame, Sprite } from "../wasm/types.ts";
import { composeAnimationBox } from "./animation-box.ts";

// Every expected value below is worked out by hand from the rule, not read
// back from the function. A sprite of `width` x `height` pixels with its
// axis at (axisX, axisY) from its top-left corner, drawn with the frame's
// offset (x, y) from the fixed origin (y grows downward):
//   no flip : left = x - axisX,           right = left + width
//   H flip  : left = x - (width - axisX), right = x + axisX   (mirrored about the axis)
//   no flip : top  = y - axisY,           bottom = top + height
//   V flip  : top  = y - (height - axisY), bottom = y + axisY
// The offset itself is never mirrored (Ikemen GO anim.go: the parser negates
// an H/V frame's offset and Draw negates it again).

function sprite(
  group: number,
  image: number,
  width: number,
  height: number,
  axisX: number,
  axisY: number,
): Sprite {
  return { group, image, width, height, axisX, axisY, palette: 0 };
}

function frame(
  group: number,
  image: number,
  x: number,
  y: number,
  flip: Flip = "",
  clsn1: ClsnBox[] = [],
  clsn2: ClsnBox[] = [],
): Frame {
  return { group, image, x, y, time: 1, flip, blend: "", clsn1, clsn2 };
}

function sprites(...list: Sprite[]): Map<string, Sprite> {
  return new Map(list.map((s) => [`${s.group},${s.image}`, s]));
}

const NO_EXTRAS = { includeClsn: false, includeOrigin: false };
const ten20 = sprite(0, 0, 10, 20, 4, 18);

describe("composeAnimationBox", () => {
  it("is a 1x1 box with no placement for an animation with nothing to draw", () => {
    const box = composeAnimationBox(
      [frame(-1, -1, 0, 0), frame(9, 9, 0, 0)],
      sprites(ten20),
      NO_EXTRAS,
    );

    expect(box).toEqual({
      width: 1,
      height: 1,
      originX: 0,
      originY: 0,
      placements: [null, null],
    });
  });

  it("holds one sprite exactly, with the origin on its axis", () => {
    const box = composeAnimationBox(
      [frame(0, 0, 0, 0)],
      sprites(ten20),
      NO_EXTRAS,
    );

    expect(box).toEqual({
      width: 10,
      height: 20,
      originX: 4,
      originY: 18,
      placements: [
        { x: 0, y: 0, width: 10, height: 20, flipH: false, flipV: false },
      ],
    });
  });

  it("moves a frame by its offset and grows the box to the union of all the frames", () => {
    // frame 1: left -4, top -18, right 6, bottom 2
    // frame 2 (offset 5,-3): left 1, top -21, right 11, bottom -1
    // union: left -4, top -21, right 11, bottom 2 -> 15 x 23, origin (4, 21)
    const box = composeAnimationBox(
      [frame(0, 0, 0, 0), frame(0, 0, 5, -3)],
      sprites(ten20),
      NO_EXTRAS,
    );

    expect(box.width).toBe(15);
    expect(box.height).toBe(23);
    expect(box.originX).toBe(4);
    expect(box.originY).toBe(21);
    expect(box.placements[0]).toMatchObject({ x: 0, y: 3 });
    expect(box.placements[1]).toMatchObject({ x: 5, y: 0 });
  });

  it("keeps the axis at the same box position whatever the sprite sizes are", () => {
    const small = sprite(0, 1, 6, 8, 3, 8);
    const box = composeAnimationBox(
      [frame(0, 0, 0, 0), frame(0, 1, 0, 0)],
      sprites(ten20, small),
      NO_EXTRAS,
    );

    // axis in box coordinates = placement + sprite axis
    expect((box.placements[0]?.x ?? 0) + 4).toBe(box.originX);
    expect((box.placements[0]?.y ?? 0) + 18).toBe(box.originY);
    expect((box.placements[1]?.x ?? 0) + 3).toBe(box.originX);
    expect((box.placements[1]?.y ?? 0) + 8).toBe(box.originY);
  });

  it("mirrors a horizontally flipped sprite about its axis: it reaches width - axisX to the left", () => {
    // left = -(10 - 4) = -6, right = 4 -> 10 wide, origin x = 6
    const box = composeAnimationBox(
      [frame(0, 0, 0, 0, "H")],
      sprites(ten20),
      NO_EXTRAS,
    );

    expect(box.originX).toBe(6);
    expect(box.originY).toBe(18);
    expect(box.placements[0]).toEqual({
      x: 0,
      y: 0,
      width: 10,
      height: 20,
      flipH: true,
      flipV: false,
    });
  });

  it("mirrors a vertically flipped sprite about its axis: it reaches height - axisY upward", () => {
    // top = -(20 - 18) = -2, bottom = 18 -> origin y = 2
    const box = composeAnimationBox(
      [frame(0, 0, 0, 0, "V")],
      sprites(ten20),
      NO_EXTRAS,
    );

    expect(box.originX).toBe(4);
    expect(box.originY).toBe(2);
    expect(box.placements[0]).toEqual({
      x: 0,
      y: 0,
      width: 10,
      height: 20,
      flipH: false,
      flipV: true,
    });
  });

  it("does not mirror the frame's offset under a flip, only the image", () => {
    // HV flip with offset (2,3): left = 2 - 6 = -4, right = 6, top = 3 - 2 = 1, bottom = 21
    const box = composeAnimationBox(
      [frame(0, 0, 2, 3, "HV")],
      sprites(ten20),
      NO_EXTRAS,
    );

    expect(box.originX).toBe(4);
    expect(box.originY).toBe(-1);
    expect(box.placements[0]).toEqual({
      x: 0,
      y: 0,
      width: 10,
      height: 20,
      flipH: true,
      flipV: true,
    });
  });

  it("can keep room for the axis mark: the origin and 4 pixels around it (to 5 on the far side) are inside the box", () => {
    // HV flip, offset (2,3): rectangle left -4, right 6, top 1, bottom 21.
    // Mark area: left -4, top -4, right 5, bottom 5.
    // Union: left -4, right 6 -> 10 wide; top -4, bottom 21 -> 25 high; origin (4, 4).
    const box = composeAnimationBox([frame(0, 0, 2, 3, "HV")], sprites(ten20), {
      includeClsn: false,
      includeOrigin: true,
    });

    expect(box.width).toBe(10);
    expect(box.height).toBe(25);
    expect(box.originX).toBe(4);
    expect(box.originY).toBe(4);
    expect(box.placements[0]).toMatchObject({ x: 0, y: 5 });
  });

  it("leaves a sprite that already surrounds the origin alone when room for the mark is asked", () => {
    // sprite 10x20, axis (4,18): left -4..6, top -18..2: the mark area needs bottom 5 -> 23 high
    const box = composeAnimationBox([frame(0, 0, 0, 0)], sprites(ten20), {
      includeClsn: false,
      includeOrigin: true,
    });

    expect(box.width).toBe(10);
    expect(box.height).toBe(23);
    expect(box.originY).toBe(18);
  });

  it("adds the collision boxes of every frame when they are shown, around the same origin", () => {
    // sprite alone: left -4, top -18, right 6, bottom 2
    // box given with its corners reversed: left -10, top -30, right 20, bottom 0
    const clsn: ClsnBox = { left: 20, top: 0, right: -10, bottom: -30 };
    const frames = [frame(0, 0, 0, 0, "", [clsn])];

    const shown = composeAnimationBox(frames, sprites(ten20), {
      includeClsn: true,
      includeOrigin: false,
    });
    const hidden = composeAnimationBox(frames, sprites(ten20), NO_EXTRAS);

    expect(shown.width).toBe(30); // -10 .. 20
    expect(shown.height).toBe(32); // -30 .. 2
    expect(shown.originX).toBe(10);
    expect(shown.originY).toBe(30);
    expect(hidden.width).toBe(10);
  });

  it("does not move the collision boxes of a flipped frame (Ikemen GO draws them from the character's facing, not the frame's flip)", () => {
    const clsn2: ClsnBox = { left: -5, top: -25, right: 15, bottom: 0 };
    const flipped = composeAnimationBox(
      [frame(0, 0, 0, 0, "H", [], [clsn2])],
      sprites(ten20),
      {
        includeClsn: true,
        includeOrigin: false,
      },
    );

    // sprite left -6..4, box -5..15 -> -6 .. 15 = 21 wide, origin x 6
    expect(flipped.width).toBe(21);
    expect(flipped.originX).toBe(6);
  });

  it("counts a frame whose sprite is missing for nothing, collision boxes included", () => {
    const clsn: ClsnBox = { left: -100, top: -100, right: 100, bottom: 100 };
    const box = composeAnimationBox(
      [frame(7, 7, 50, 50, "", [clsn]), frame(0, 0, 0, 0)],
      sprites(ten20),
      { includeClsn: true, includeOrigin: false },
    );

    expect(box.width).toBe(10);
    expect(box.height).toBe(20);
    expect(box.placements[0]).toBeNull();
  });

  it("keeps one placement per frame, in the frames' order, null for a blank frame", () => {
    const box = composeAnimationBox(
      [frame(0, 0, 0, 0), frame(-1, -1, 0, 0), frame(0, 0, 1, 0)],
      sprites(ten20),
      NO_EXTRAS,
    );

    expect(box.placements.map((p) => p !== null)).toEqual([true, false, true]);
  });
});
